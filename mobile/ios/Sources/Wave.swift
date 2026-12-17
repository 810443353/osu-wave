import SwiftUI
import AVFoundation
import MediaPlayer
import UniformTypeIdentifiers

final class Player: NSObject, ObservableObject, AVAudioPlayerDelegate {
    @Published var current: Song?
    @Published var playing = false
    @Published var error = ""
    @Published var artwork: UIImage?
    private var systemArt: MPMediaItemArtwork?
    private var artID = UUID()
    var elapsed: Double { audio?.currentTime ?? 0 }
    var length: Double { audio?.duration ?? 0 }
    func seek(_ seconds: Double) {
        audio?.currentTime = min(length, max(0, seconds))
        publish()
    }

    func refreshArt() {
        let token = UUID()
        artID = token
        artwork = nil
        guard let file = current?.file else { return }
        let url = Self.folder.appendingPathComponent(file + ".jpg")
        DispatchQueue.global(qos: .utility).async {
            let image = UIImage(contentsOfFile: url.path)?.preparingForDisplay()
            DispatchQueue.main.async {
                guard self.artID == token else { return }
                self.artwork = image
                self.systemArt = image.map { cover in
                    MPMediaItemArtwork(boundsSize: cover.size) { _ in cover }
                }
                self.publish()
            }
        }
    }
    private var audio: AVAudioPlayer?
    private var queue: [Song] = []
    private var index = 0

    static var folder: URL {
        FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
            .appendingPathComponent("Wave", isDirectory: true)
    }

    override init() {
        super.init()
        let controls = MPRemoteCommandCenter.shared()
        func bind(_ command: MPRemoteCommand, _ action: @escaping (Player) -> Void) {
            command.isEnabled = true
            command.addTarget { [weak self] _ in
                DispatchQueue.main.async { if let self { action(self) } }
                return .success
            }
        }
        bind(controls.playCommand) { $0.resume() }
        bind(controls.pauseCommand) { $0.pause() }
        bind(controls.nextTrackCommand) { $0.skip(1) }
        bind(controls.previousTrackCommand) { $0.skip(-1) }
        NotificationCenter.default.addObserver(self, selector: #selector(route),
            name: AVAudioSession.routeChangeNotification, object: nil)
        NotificationCenter.default.addObserver(self, selector: #selector(interrupted),
            name: AVAudioSession.interruptionNotification, object: nil)
    }

    @objc private func route(_ note: Notification) {
        if note.userInfo?[AVAudioSessionRouteChangeReasonKey] as? UInt == AVAudioSession.RouteChangeReason.oldDeviceUnavailable.rawValue {
            DispatchQueue.main.async { self.pause() }
        }
    }
    @objc private func interrupted(_ note: Notification) {
        if note.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt == AVAudioSession.InterruptionType.began.rawValue {
            DispatchQueue.main.async { self.pause() }
        }
    }

    func start(_ rows: [Song], at offset: Int) {
        queue = rows.filter { $0.file != nil }
        index = rows.prefix(offset).filter { $0.file != nil }.count
        load()
    }

    private func load() {
        guard queue.indices.contains(index), let file = queue[index].file else { return }
        audio?.stop()
        audio = nil
        current = nil
        systemArt = nil
        playing = false
        MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
        do {
            audio = try AVAudioPlayer(contentsOf: Self.folder.appendingPathComponent(file))
            audio?.delegate = self
            current = queue[index]
            refreshArt()
            resume()
        } catch { self.error = "Не удалось открыть аудио" }
    }
    func skip(_ by: Int) {
        guard !queue.isEmpty else { return }
        index = (index + by + queue.count) % queue.count
        load()
    }
    func pause() {
        audio?.pause()
        playing = false
        publish()
    }
    func resume() {
        guard let audio else { return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback)
            try session.setActive(true)
            playing = audio.play()
            if !playing { error = "Не удалось запустить трек" }
            publish()
        } catch { self.error = "Аудиовыход недоступен" }
    }
    private func publish() {
        guard let song = current, let audio else { return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: song.title, MPMediaItemPropertyArtist: song.artist,
            MPMediaItemPropertyPlaybackDuration: audio.duration,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: audio.currentTime,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? 1.0 : 0.0
        ]
        if let systemArt { info[MPMediaItemPropertyArtwork] = systemArt }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }
    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        guard player === audio else { return }
        if flag && index + 1 < queue.count { skip(1) }
        else {
            playing = false
            current = nil
            systemArt = nil
            refreshArt()
            audio = nil
            MPNowPlayingInfoCenter.default().nowPlayingInfo = nil
            try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
        }
    }
}

@main struct WaveApp: App {
    @StateObject private var player = Player()
    var body: some Scene {
        WindowGroup { LibraryView(player: player).preferredColorScheme(.dark) }
    }
}

struct LibraryView: View {
    @ObservedObject var player: Player
    @State private var catalog = Catalog()
    @State private var rows: [Song] = []
    @State private var list = -1
    @State private var query = ""
    @State private var guide = false
    @State private var expanded = false
    @State private var themes = false
    @StateObject private var wallpaper = Wallpaper()
    @Environment(\.scenePhase) private var phase
    @State private var favorites = Favorites()
    @State private var picker = false
    @State private var busy = true
    @State private var failed = false
    private let pink = Color(red: 1, green: 0.50, blue: 0.67)
    private var indexURL: URL { Player.folder.appendingPathComponent("library.json") }

    private func show(_ value: Int) {
        list = value
        query = ""
        if catalog.lists.indices.contains(value) {
            let index = Catalog.Index(catalog.music)
            rows = catalog.lists[value].songs.map(index.resolve)
        } else {
            var seen = Set<String>()
            rows = catalog.music.filter { song in
                guard let file = song.file, seen.insert(file).inserted else { return false }
                return value != -2 || favorites.files.contains(file)
            }
        }
    }

    private func receive(_ urls: [URL]) {
        busy = true
        let dest = indexURL, original = catalog
        DispatchQueue.global(qos: .userInitiated).async {
            var updated = original
            var skipped = 0
            for url in urls {
                do { try updated.add(url, folder: Player.folder) }
                catch { skipped += 1 }
            }
            do {
                try JSONEncoder().encode(updated).write(to: dest, options: .atomic)
                let value = updated, count = skipped
                DispatchQueue.main.async {
                    catalog = value
                    player.refreshArt()
                    show(value.lists.count > original.lists.count ? value.lists.count-1 : list)
                    busy = false
                    if count > 0 { player.error = "Пропущено файлов · \(count). Проверь формат карты и аудио." }
                }
            } catch {
                DispatchQueue.main.async { player.error = "Ошибка сохранения библиотеки"; busy = false }
            }
        }
    }

    @ViewBuilder private func heart(_ song: Song?, compact: Bool = false) -> some View {
        if let file = song?.file {
            let liked = favorites.files.contains(file)
            Button {
                favorites.toggle(file)
                if list == -2 {
                    let filter = query
                    show(-2)
                    query = filter
                }
            } label: {
                Image(systemName: liked ? "heart.fill" : "heart")
                    .foregroundStyle(liked ? pink : Color.secondary)
                    .frame(width: compact ? 35 : 44, height: 44).contentShape(Rectangle())
            }.buttonStyle(.borderless)
            .accessibilityLabel(liked ? "Убрать из избранного" : "В избранное")
        }
    }

    private var capsule: some View {
        HStack(spacing: 0) {
            Button { expanded = true } label: {
                VStack(alignment: .leading, spacing: 1) {
                    Text(player.current?.title ?? "").font(.system(size: 13, weight: .semibold))
                    Text(player.current?.artist ?? "").font(.system(size: 11)).foregroundStyle(.secondary)
                }.lineLimit(1).frame(maxWidth: .infinity, minHeight: 44, alignment: .leading).contentShape(Rectangle())
            }.accessibilityHint("Открыть плеер")
            Button { player.skip(-1) } label: {
                Image(systemName: "backward.end.fill").frame(width: 35, height: 44).contentShape(Rectangle())
            }
            Button { player.playing ? player.pause() : player.resume() } label: {
                Image(systemName: player.playing ? "pause.fill" : "play.fill")
                    .foregroundStyle(.black).frame(width: 32, height: 32).background(pink, in: Circle())
                    .frame(width: 38, height: 44).contentShape(Rectangle())
            }
            Button { player.skip(1) } label: {
                Image(systemName: "forward.end.fill").frame(width: 35, height: 44).contentShape(Rectangle())
            }
            heart(player.current, compact: true).font(.system(size: 16))
        }.buttonStyle(.plain).font(.system(size: 13, weight: .semibold))
            .padding(.leading, 17).padding(.trailing, 7)
            .frame(maxWidth: 252, minHeight: 48)
            .background(Color(red: 0.14, green: 0.13, blue: 0.17).opacity(0.96), in: Capsule())
            .overlay(Capsule().stroke(.white.opacity(0.12), lineWidth: 0.7).allowsHitTesting(false))
            .shadow(color: .black.opacity(0.2), radius: 8, y: 3)
    }

    private var sidebar: some View {
        VStack(spacing: 8) {
            HStack {
                Label("osu!wave", systemImage: "opticaldisc").font(.title2.bold())
                Spacer()
                Button("＋ Импорт") { picker = true }.buttonStyle(.borderedProminent)
                    .foregroundStyle(.black).disabled(busy || failed)
            }
            HStack {
                Button { guide = true } label: {
                    Label("Гайд", systemImage: "questionmark.circle")
                }.font(.subheadline)
                Spacer()
                Button { themes = true } label: { Label("Обои", systemImage: "photo") }.font(.subheadline)
            }
        }
    }
    private var library: some View {
        let visible = query.isEmpty ? rows : rows.filter { ($0.artist + " " + $0.title).localizedCaseInsensitiveContains(query) }
        return VStack(spacing: 10) {
            Menu {
                Button("Вся музыка") { show(-1) }
                Button("Избранное") { show(-2) }
                ForEach(catalog.lists.indices, id: \.self) { i in
                    Button(catalog.lists[i].name) { show(i) }
                }
            } label: {
                Label(list == -2 ? "Избранное" : list < 0 ? "Вся музыка" : catalog.lists[list].name, systemImage: "chevron.down")
                    .font(.headline).frame(maxWidth: .infinity, alignment: .leading)
            }
            TextField("Название или артист", text: $query).textFieldStyle(.roundedBorder)
            if busy { ProgressView() }
            if visible.isEmpty {
                Spacer()
                Text(!rows.isEmpty ? "Нет совпадений" : list == -2 ? "Нажми ♡ рядом с треком или в капсуле" : "Нажми «＋ Импорт» и выбери карту .osz в «Файлах»")
                    .multilineTextAlignment(.center).foregroundStyle(.secondary)
                Spacer()
            } else {
                List(visible.indices, id: \.self) { i in
                    let song = visible[i]
                    HStack {
                        Button {
                            if song.file != nil { player.start(visible, at: i) }
                            else if !busy && !failed { picker = true }
                        } label: {
                            VStack(alignment: .leading, spacing: 4) {
                                Text(song.title).font(.headline).foregroundStyle(.white)
                                Text((song.file == nil ? "Нет карты · " : "") + song.artist)
                                    .font(.subheadline).foregroundStyle(.secondary)
                            }.lineLimit(1).frame(maxWidth: .infinity, alignment: .leading).contentShape(Rectangle())
                        }.buttonStyle(.plain)
                        heart(song)
                    }.listRowBackground(Color.clear).listRowInsets(EdgeInsets(top: 7, leading: 4, bottom: 7, trailing: 0))
                }.listStyle(.plain).scrollContentBackground(.hidden)
            }
        }
    }

    @ViewBuilder private func mini(_ edge: CGFloat) -> some View {
        if UIDevice.current.userInterfaceIdiom == .pad {
            capsule
        } else if let song = player.current {
            Button { expanded = true } label: {
                VStack(spacing: 2) {
                    Text(song.title).font(.headline)
                    Text(song.artist).font(.subheadline).foregroundStyle(.secondary)
                }.lineLimit(1).frame(maxWidth: edge).contentShape(Rectangle())
            }.buttonStyle(.plain)
        }
    }

    private func sleeve(_ size: CGFloat) -> some View {
        Button { expanded = true } label: {
            Sleeve(image: player.artwork, edge: size)
        }.buttonStyle(.plain).accessibilityLabel("Открыть плеер")
    }

    var body: some View {
        GeometryReader { geo in
            let wide = geo.size.width >= 700
            ZStack {
                wallpaper.backdrop(geo.size).ignoresSafeArea()
                if wide {
                    HStack(alignment: .top, spacing: 26) {
                        ScrollView {
                            VStack(spacing: 22) {
                                sidebar
                                if player.current != nil {
                                    sleeve(198)
                                    mini(304)
                                }
                            }
                        }.frame(width: 310)
                        library
                    }.padding()
                } else {
                    VStack(spacing: 12) {
                        sidebar
                        if player.current != nil {
                            if geo.size.height > 520 { sleeve(min(148, geo.size.height * 0.18)) }
                            mini(geo.size.width - 44)
                        }
                        library
                    }.padding(.horizontal, 18).padding(.vertical, 8)
                }
            }
        }.tint(pink)
        .fullScreenCover(isPresented: $themes) { WallpaperEditor(model: wallpaper).tint(pink) }
        .fullScreenCover(isPresented: $expanded) {
            NowPlaying(player: player) { heart(player.current) }.tint(pink)
        }
        .onChange(of: phase) { value in
            if value == .active { wallpaper.load(); player.refreshArt() }
            if value == .background { wallpaper.image = nil; player.artwork = nil }
        }
        .onAppear {
            wallpaper.load()
            guard busy, catalog.music.isEmpty else { return }
            do {
                try FileManager.default.createDirectory(at: Player.folder, withIntermediateDirectories: true)
                if FileManager.default.fileExists(atPath: indexURL.path) {
                    catalog = try JSONDecoder().decode(Catalog.self, from: Data(contentsOf: indexURL))
                }
                show(-1)
                #if DEBUG && targetEnvironment(simulator)
                if ProcessInfo.processInfo.arguments.contains("--preview-play"), !rows.isEmpty, player.current == nil {
                    player.start(rows, at: 0)
                    expanded = ProcessInfo.processInfo.arguments.contains("--preview-expanded")
                }
                #endif
            } catch {
                failed = true
                player.error = "Ошибка чтения библиотеки. Импорт приостановлен для сохранности данных."
            }
            busy = false
        }
        .sheet(isPresented: $guide) { Guide().tint(pink) }
        .fileImporter(isPresented: $picker, allowedContentTypes: [.data], allowsMultipleSelection: true) { result in
            do { receive(try result.get()) }
            catch { player.error = "Нет доступа к выбранному файлу" }
        }
        .alert(player.error, isPresented: Binding(get: { !player.error.isEmpty }, set: { if !$0 { player.error = "" } })) {
            Button("OK") { player.error = "" }
        }
    }
}
