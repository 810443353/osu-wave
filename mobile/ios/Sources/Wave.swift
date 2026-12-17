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
    weak var room: ListeningRoom?
    @Published private(set) var following = false
    @Published private(set) var canSkip = true
    private var saved: Song?
    private var deck: GuestDeck?
    var elapsed: Double { following ? (deck?.elapsed ?? 0) : (audio?.currentTime ?? 0) }
    var length: Double { following ? (deck?.length ?? 0) : (audio?.duration ?? 0) }

    func allowSkip(_ value: Bool) {
        canSkip = value
        let commands = MPRemoteCommandCenter.shared()
        commands.nextTrackCommand.isEnabled = value
        commands.previousTrackCommand.isEnabled = value
    }
    func beginFollowing() {
        guard !following else { return }
        pause()
        saved = current
        following = true
        allowSkip(false)
        clearGuest()
    }
    func clearGuest() {
        guard following, deck != nil || current != nil else { return }
        deck = nil
        current = nil
        playing = false
        refreshArt()
        publish()
    }
    func endFollowing() {
        guard following else { return }
        clearGuest()
        following = false
        allowSkip(true)
        current = saved
        saved = nil
        refreshArt()
        publish()
        try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
    }
    func sync(_ song: Song, _ frame: RoomFrame, position: Double, held: Bool) throws {
        guard following, let file = song.file else { return }
        let changed = current?.file != file || deck == nil
        if changed {
            clearGuest()
            deck = try GuestDeck(Self.folder.appendingPathComponent(file), duration: frame.duration)
            current = song
            refreshArt()
        }
        guard let deck else { return }
        if held && !changed && !playing { return }
        if try deck.sync(frame, position: held ? deck.elapsed : position, held: held) || changed {
            playing = deck.playing
            publish()
        }
    }
    func seek(_ seconds: Double) {
        guard !following else { return }
        audio?.currentTime = min(length, max(0, seconds))
        publish()
    }

    func refreshArt() {
        let token = UUID()
        artID = token
        systemArt = nil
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
        guard !following else { room?.open = true; return }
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
        } catch { self.error = L("Не удалось открыть аудио", "Could not open audio"); publish() }
    }
    func skip(_ by: Int) {
        if following { _ = room?.wire?.skip(by); return }
        guard !queue.isEmpty else { return }
        index = (index + by + queue.count) % queue.count
        load()
    }
    func pause() {
        if following { room?.setHeld(true); return }
        audio?.pause()
        playing = false
        publish()
    }
    func resume() {
        if following { room?.setHeld(false); return }
        guard let audio else { return }
        do {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback)
            try session.setActive(true)
            playing = audio.play()
            if !playing { error = L("Не удалось запустить трек", "Could not play this track") }
            publish()
        } catch { self.error = L("Аудиовыход недоступен", "Audio output unavailable") }
    }
    private func publish() {
        room?.wire?.pulse()
        guard let song = current else { MPNowPlayingInfoCenter.default().nowPlayingInfo = nil; return }
        var info: [String: Any] = [
            MPMediaItemPropertyTitle: song.title, MPMediaItemPropertyArtist: song.artist,
            MPMediaItemPropertyPlaybackDuration: length,
            MPNowPlayingInfoPropertyElapsedPlaybackTime: elapsed,
            MPNowPlayingInfoPropertyPlaybackRate: playing ? (deck?.rate ?? 1.0) : 0.0
        ]
        if let systemArt { info[MPMediaItemPropertyArtwork] = systemArt }
        MPNowPlayingInfoCenter.default().nowPlayingInfo = info
    }
    func audioPlayerDidFinishPlaying(_ player: AVAudioPlayer, successfully flag: Bool) {
        guard !following, player === audio else { return }
        if flag && index + 1 < queue.count { skip(1) }
        else {
            playing = false
            current = nil
            systemArt = nil
            refreshArt()
            audio = nil
            publish()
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
    @StateObject private var room = ListeningRoom()
    @AppStorage("waveLanguage") private var language = WaveLanguage.initial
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
            var known = Set(original.music)
            for url in urls {
                do { try updated.add(url, folder: Player.folder, known: &known) }
                catch { skipped += 1 }
            }
            do {
                try JSONEncoder().encode(updated).write(to: dest, options: .atomic)
                let value = updated, count = skipped, index = RoomLibrary(updated.music)
                DispatchQueue.main.async {
                    catalog = value
                    room.library = index
                    player.refreshArt()
                    show(value.lists.count > original.lists.count ? value.lists.count-1 : list)
                    busy = false
                    if count > 0 { player.error = L("Пропущено файлов · \(count). Проверь формат карты и аудио.", "Files skipped · \(count). Check the beatmap and audio formats.") }
                }
            } catch {
                DispatchQueue.main.async { player.error = L("Ошибка сохранения библиотеки", "Could not save your library"); busy = false }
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
            .accessibilityLabel(liked ? L("Убрать из избранного", "Remove from favorites") : L("В избранное", "Add to favorites"))
        }
    }

    private var capsule: some View {
        HStack(spacing: 0) {
            Button { expanded = true } label: {
                VStack(spacing: 1) {
                    Text(player.current?.title ?? "").font(.system(size: 13, weight: .semibold))
                    Text(player.current?.artist ?? "").font(.system(size: 11)).foregroundStyle(.secondary)
                }.lineLimit(1).frame(width: 44, height: 44).padding(.leading, 12).contentShape(Rectangle())
            }.accessibilityHint(L("Открыть плеер", "Open player"))
            Button { player.skip(-1) } label: {
                Image(systemName: "backward.end.fill").frame(width: 35, height: 44).contentShape(Rectangle())
            }.disabled(!player.canSkip)
            Button { player.playing ? player.pause() : player.resume() } label: {
                Image(systemName: player.playing ? "pause.fill" : "play.fill")
                    .foregroundStyle(.black).frame(width: 32, height: 32).background(pink, in: Circle())
                    .frame(width: 38, height: 44).contentShape(Rectangle())
            }
            Button { player.skip(1) } label: {
                Image(systemName: "forward.end.fill").frame(width: 35, height: 44).contentShape(Rectangle())
            }.disabled(!player.canSkip)
            heart(player.current, compact: true).font(.system(size: 16))
                .frame(width: 44).padding(.trailing, 12)
        }.buttonStyle(.plain).font(.system(size: 13, weight: .semibold))
            .frame(minHeight: 48)
            .background(Color(red: 0.14, green: 0.13, blue: 0.17).opacity(0.96), in: Capsule())
            .overlay(Capsule().stroke(.white.opacity(0.12), lineWidth: 0.7).allowsHitTesting(false))
            .shadow(color: .black.opacity(0.2), radius: 8, y: 3)
    }

    private var sidebar: some View {
        VStack(spacing: 8) {
            HStack {
                Label("osu!wave", systemImage: "opticaldisc").font(.title2.bold())
                Spacer()
                Button(L("＋ Импорт", "＋ Import")) { picker = true }.buttonStyle(.borderedProminent)
                    .foregroundStyle(.black).disabled(busy || failed)
            }
            HStack {
                Button { guide = true } label: {
                    Label(L("Гайд", "Guide"), systemImage: "questionmark.circle")
                }.font(.subheadline)
                Spacer()
                if room.wire == nil {
                    Button(L("Комната", "Room")) { room.open = true }
                    Spacer()
                }
                Button { themes = true } label: { Label(L("Обои", "Wallpaper"), systemImage: "photo") }.font(.subheadline)
                Spacer()
                Button(language == "ru" ? "EN" : "РУ") { language = language == "ru" ? "en" : "ru" }
                    .font(.subheadline.bold()).accessibilityLabel(L("Switch to English", "Переключить на русский"))
            }.font(.subheadline).lineLimit(1).minimumScaleFactor(0.8)
            if let wire = room.wire {
                Button { room.open = true } label: {
                    HStack(spacing: 8) {
                        Circle().fill(room.phase == .live ? pink : Color.secondary).frame(width: 7, height: 7)
                        Text("Listening Room").bold()
                        if room.phase == .request { Text(L("Впустить?", "Admit?")) }
                        else if room.missing { Text(L("Нет карты", "Missing map")) }
                        else if let other = wire.other { Text(verbatim: other.username).foregroundStyle(.secondary) }
                        Spacer()
                        Image(systemName: "chevron.right").font(.caption)
                    }.font(.subheadline).lineLimit(1).padding(.horizontal, 12).frame(height: 40)
                        .background(.black.opacity(0.42), in: RoundedRectangle(cornerRadius: 12))
                }
            }
        }
    }
    private var library: some View {
        let visible = query.isEmpty ? rows : rows.filter { ($0.artist + " " + $0.title).localizedCaseInsensitiveContains(query) }
        return VStack(spacing: 10) {
            Menu {
                Button(L("Вся музыка", "All music")) { show(-1) }
                Button(L("Избранное", "Favorites")) { show(-2) }
                ForEach(catalog.lists.indices, id: \.self) { i in
                    Button(catalog.lists[i].name) { show(i) }
                }
            } label: {
                Label(list == -2 ? L("Избранное", "Favorites") : list < 0 ? L("Вся музыка", "All music") : catalog.lists[list].name, systemImage: "chevron.down")
                    .font(.headline).frame(maxWidth: .infinity, alignment: .leading)
            }
            TextField(L("Название или артист", "Song or artist"), text: $query).textFieldStyle(.roundedBorder)
            if busy { ProgressView() }
            if visible.isEmpty {
                Spacer()
                Text(!rows.isEmpty ? L("Нет совпадений", "No results") : list == -2 ? L("Нажми ♡ рядом с треком или в плеере", "Tap ♡ next to a track or in the player") : L("Нажми «＋ Импорт» и выбери карту .osz в «Файлах»", "Tap ＋ Import and choose an .osz beatmap in Files"))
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
                                Text((song.file == nil ? L("Нет карты · ", "Missing map · ") : "") + song.artist)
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
        }.buttonStyle(.plain).accessibilityLabel(L("Открыть плеер", "Open player"))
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
        .environment(\.locale, Locale(identifier: language))
        .sheet(isPresented: $room.open) { RoomView(room: room, player: player).tint(pink) }
        .onOpenURL { url in Task { await room.callback(url) } }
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
            room.player = player
            player.room = room
            guard busy, catalog.music.isEmpty else { return }
            let url = indexURL
            DispatchQueue.global(qos: .userInitiated).async {
                do {
                    try FileManager.default.createDirectory(at: Player.folder, withIntermediateDirectories: true)
                    let data = FileManager.default.fileExists(atPath: url.path)
                        ? try JSONDecoder().decode(Catalog.self, from: Data(contentsOf: url)) : Catalog()
                    let index = RoomLibrary(data.music)
                    DispatchQueue.main.async {
                        catalog = data
                        room.library = index
                        show(-1)
                        busy = false
                        #if DEBUG && targetEnvironment(simulator)
                        let args = ProcessInfo.processInfo.arguments
                        if args.contains("--preview-play"), !rows.isEmpty, player.current == nil {
                            player.start(rows, at: 0)
                            expanded = args.contains("--preview-expanded")
                            room.open = args.contains("--preview-room")
                        }
                        #endif
                    }
                } catch {
                    DispatchQueue.main.async {
                        failed = true
                        player.error = L("Ошибка чтения библиотеки. Импорт приостановлен для сохранности данных.", "Could not read the library. Imports are paused to protect your data.")
                        busy = false
                    }
                }
            }
        }
        .sheet(isPresented: $guide) { Guide().tint(pink) }
        .fileImporter(isPresented: $picker, allowedContentTypes: [.data], allowsMultipleSelection: true) { result in
            do { receive(try result.get()) }
            catch { player.error = L("Нет доступа к выбранному файлу", "Could not access the selected file") }
        }
        .alert(player.error, isPresented: Binding(get: { !player.error.isEmpty }, set: { if !$0 { player.error = "" } })) {
            Button("OK") { player.error = "" }
        }
    }
}
