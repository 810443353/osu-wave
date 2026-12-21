import SwiftUI

enum WaveLanguage {
    static let initial = "system"
    static let options = [("en","English"), ("ru","Русский"), ("ja","日本語"), ("zh","简体中文"),
                          ("es","Español"), ("fr","Français"), ("pt","Português (Brasil)"), ("de","Deutsch")]
    static let translations: [String: [String: String]] = {
        guard let url = Bundle.main.url(forResource: "Translations", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let strings = try? JSONDecoder().decode([String: [String: String]].self, from: data) else { return [:] }
        return strings
    }()
    static func resolve(_ selection: String, preferred: String) -> String {
        resolve(selection, preferred: [preferred])
    }
    static func resolve(_ selection: String, preferred: [String]) -> String {
        let tags = selection == initial ? preferred : [selection]
        for tag in tags {
            let code = String(tag.prefix { $0 != "-" && $0 != "_" }).lowercased()
            if options.contains(where: { $0.0 == code }) { return code }
        }
        return "en"
    }
    static var current: String {
        resolve(UserDefaults.standard.string(forKey: "waveLanguage") ?? initial,
                preferred: Locale.preferredLanguages)
    }
    static func label(_ ru: String, _ en: String, language: String) -> String {
        language == "ru" ? ru : translations[language]?[en] ?? en
    }
}
func L(_ ru: String, _ en: String) -> String {
    WaveLanguage.label(ru, en, language: WaveLanguage.current)
}

extension Song {
    var fingerprint: String? {
        guard let file, let dot = file.firstIndex(of: "."), !file.contains("/") else { return nil }
        let hash = String(file[..<dot])
        return RoomCode.hex(hash, 64) ? hash : nil
    }
    var sharedTrack: RoomTrack? {
        guard let setId else { return nil }
        let track = RoomTrack(setId: setId, mapId: mapId ?? 0, title: RoomTrack.label(title), artist: RoomTrack.label(artist))
        return track.valid ? track : nil
    }
}

struct RoomLibrary {
    private var recordings = [String:Song]()
    private let index: Catalog.Index
    let songs: [Song]
    init(_ songs: [Song] = []) {
        self.songs = songs.filter { $0.fingerprint != nil }
        index = Catalog.Index(self.songs)
        for song in self.songs {
            guard let hash = song.fingerprint else { continue }
            if recordings[hash] == nil { recordings[hash] = song }
        }
    }
    func match(_ hash: String) -> Song? { recordings[hash] }
    func resolve(_ track: RoomTrack) -> Song? {
        guard track.valid else { return nil }
        var ref = Song(title: track.title, artist: track.artist, setId: track.setId,
                       mapId: track.mapId == 0 ? nil : track.mapId)
        if let file = index.resolve(ref).file { return recordings[String(file.prefix(64))] }
        ref.mapId = nil
        guard let file = index.resolve(ref).file else { return nil }
        return recordings[String(file.prefix(64))]
    }
    func containsSet(_ id: Int) -> Bool { file(id) != nil }
    func file(_ id: Int) -> String? { index.resolve(Song(title: "",artist: "",setId: id)).file }
}

final class ListeningRoom: ObservableObject {
    @Published var open = false
    @Published private(set) var profile = RoomLogin.profile()
    #if DEBUG && targetEnvironment(simulator)
    func previewProfile() { profile = RoomMember(id: 12345, username: "Aster") }
    #endif
    @Published private(set) var busy = false
    @Published private(set) var message = ""
    @Published private(set) var wire: RoomWire?
    @Published private(set) var phase: RoomWire.Phase?
    @Published private(set) var permit = false
    @Published var shareList = false
    @Published private(set) var held = false
    @Published private(set) var track: RoomTrack?
    @Published private(set) var page: RoomPage?
    @Published private(set) var missing = false
    @Published private(set) var needed: RestoreTrack?
    @Published var automatic = UserDefaults.standard.object(forKey: "roomAuto") as? Bool ?? true {
        didSet { UserDefaults.standard.set(automatic,forKey: "roomAuto") }
    }
    @Published var fetching: String?
    private(set) var code = ""
    weak var player: Player?
    var library = RoomLibrary() {
        didSet { unavailable = nil; if missing { applyFrame() } }
    }
    private var unavailable: String?
    private var last: RoomFrame?
    private var received = 0.0
    private var now: Double { ProcessInfo.processInfo.systemUptime }

    @MainActor func login(_ browser: OpenURLAction) async {
        guard !busy, profile == nil else { return }
        busy = true
        message = ""
        defer { busy = false }
        do {
            let url = try await RoomLogin.begin()
            browser(url) { [weak self] accepted in
                if !accepted { self?.message = L("Не удалось открыть браузер.", "Could not open your browser.") }
            }
        } catch { message = L("Не удалось начать вход. Проверь соединение.", "Could not start sign-in. Check your connection.") }
    }
    @MainActor func callback(_ url: URL) async {
        guard profile == nil, !busy, url.scheme == "osuwave" else { return }
        busy = true
        defer { busy = false }
        do {
            guard let member = try await RoomLogin.finish(url) else { return }
            profile = member
            message = ""
        } catch { message = L("Вход не завершён. Попробуй ещё раз.", "Sign-in failed or expired. Try again.") }
        open = true
    }
    func logout() {
        guard wire == nil, !busy else { return }
        RoomLogin.forget()
        profile = nil
        message = ""
    }
    func start(invite: String? = nil) {
        guard wire == nil, let profile else { return }
        let invitation = invite ?? RoomCode.generate()
        guard let client = RoomWire(host: invite == nil, invitation: invitation, profile: profile) else {
            message = L("Проверь код. Подходят только комнаты через реле.", "Check the code. Only relay rooms are supported.")
            return
        }
        code = invitation
        message = ""
        client.changed = { [weak self] in self?.changed() }
        client.snapshot = { [weak self] in self?.snapshot() }
        client.step = { [weak self] in self?.player?.skip($0) }
        client.selectTrack = { [weak self] track in
            guard let self, let player = self.player, let song = self.library.resolve(track) else { return false }
            if let offset = player.queue.firstIndex(where: { $0.file == song.file }) {
                player.chooseQueued(offset)
            } else {
                player.start(player.queue + [song], at: player.queue.count)
            }
            return player.current?.file == song.file
        }
        client.declined = { [weak self] in self?.pickError() }
        client.follow = { [weak self] frame, lag, allowed in self?.follow(frame, lag, allowed) }
        wire = client
        phase = .connecting
        client.start()
    }
    private func pickError() {
        player?.error = L("Ведущий не может включить этот трек.", "The host can’t play this track.")
    }
    func pick(_ song: Song) {
        guard let ref = song.sharedTrack else { pickError(); return }
        pick(ref)
    }
    func pick(_ track: RoomTrack) {
        guard wire?.pick(track) == true else {
            if !permit { open = true } else { pickError() }
            return
        }
        setHeld(false)
    }
    private func changed() {
        guard let wire else { return }
        phase = wire.phase
        switch wire.phase {
        case .live:
            if wire.host { wire.permit = permit }
            else { player?.beginFollowing() }
        case .reconnecting:
            if !wire.host { follow(nil, 0, false) }
        case .ended, .expired, .failed, .left:
            switch wire.phase {
            case .ended: message = L("Собеседник вышел.", "Your friend left the room.")
            case .expired: message = L("Код истёк. Создай комнату заново.", "Code expired. Create a new room.")
            case .failed: message = L("Нет соединения. Проверь код и сеть.", "Could not connect. Check the code and network.")
            default: message = ""
            }
            self.wire = nil
            code = ""
            last = nil
            track = nil
            page = nil
            missing = false
            needed = nil
            held = false
            unavailable = nil
            permit = false
            shareList = false
            if !wire.host { player?.endFollowing() }
        default: break
        }
    }
    func setPermit(_ value: Bool) {
        guard let wire, wire.host else { return }
        permit = value
        wire.permit = value
        wire.pulse()
    }
    func setHeld(_ value: Bool) {
        guard player?.following == true, held != value else { return }
        held = value
        applyFrame()
    }
    private func snapshot() -> RoomFrame? {
        guard let player, let song = player.current, let ref = song.sharedTrack, let hash = song.fingerprint else { return nil }
        let length = player.length
        return RoomFrame(song: ref, hash: hash, duration: length, time: min(length, max(0,player.elapsed)), playing: player.playing,
                         rate: player.speed, preserve: player.preserve, upcoming: player.roomPage(wire?.guestPage ?? 0, full: shareList))
    }
    func follow(_ frame: RoomFrame?, _ latency: Double, _ allowed: Bool) {
        guard player?.following == true else { return }
        if permit != allowed { permit = allowed; player?.allowSkip(allowed) }
        if track != frame?.song { track = frame?.song }
        if page != frame?.upcoming { page = frame?.upcoming }
        if last?.hash != frame?.hash { unavailable = nil }
        last = frame
        received = now - latency
        applyFrame()
    }
    private func applyFrame() {
        guard let player, player.following else { return }
        if let frame = last, frame.hash != unavailable, let song = library.match(frame.hash) ?? library.resolve(frame.song) {
            do {
                try player.sync(song, frame, position: frame.position(after: now-received), held: held)
                if missing { missing = false }
                if needed != nil { needed = nil }
                return
            } catch { unavailable = frame.hash }
        }
        player.clearGuest()
        if needed?.hash != last?.hash {
            needed = last.map { frame in
                let ref = frame.song
                return RestoreTrack(title: ref.title, artist: ref.artist, hash: frame.hash, setId: ref.setId,
                                    mapId: ref.mapId == 0 ? nil : ref.mapId)
            }
        }
        if missing != (last != nil) { missing = last != nil }
    }
}
