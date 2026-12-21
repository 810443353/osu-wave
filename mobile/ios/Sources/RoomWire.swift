import Foundation
import CryptoKit

// Wire-compatible with src/room.js, room-link.js and room-relay.js.
// Only validated metadata and control messages go on this connection.
struct RoomMember: Codable, Equatable {
    let id: Int
    let username: String
    var valid: Bool {
        (1...2147483647).contains(id) && username.range(of: #"^[a-zA-Z0-9_ \[\]-]{1,32}$"#, options: .regularExpression) != nil
            && username == username.trimmingCharacters(in: .whitespacesAndNewlines) && !username.isEmpty
    }
    // Same property order as JSON.stringify(waveRoom.member(profile)).
    var signed: String { #"{"id":\#(id),"username":"\#(username)"}"# }
}

struct RoomTrack: Codable, Equatable {
    let setId: Int
    let mapId: Int
    let title: String
    let artist: String
    static func label(_ value: String) -> String {
        guard value.range(of: #"[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\\]|(?:\b[a-zA-Z][a-zA-Z0-9+.-]*:\/)|(?:^|\s)(?:~?\/|\.\.\/)\S"#, options: .regularExpression) == nil else { return "" }
        return String(value.trimmingCharacters(in: .whitespacesAndNewlines).prefix(80))
    }
    var valid: Bool {
        (1...2147483647).contains(setId) && (0...2147483647).contains(mapId) &&
        title.utf16.count <= 160 && artist.utf16.count <= 160 &&
        [title,artist].allSatisfy { !$0.unicodeScalars.contains { CharacterSet.controlCharacters.contains($0) || (0x202a...0x202e).contains($0.value) || (0x2066...0x2069).contains($0.value) } }
    }
}

struct RoomPage: Codable, Equatable {
    let start, total: Int
    let items: [RoomTrack]
    var valid: Bool {
        (1...2147483647).contains(total) && start >= 0 && start < total && start % 4 == 0 &&
        items.count == min(4,total-start) && items.allSatisfy(\.valid)
    }
}

struct RoomFrame: Codable {
    var seq = 0
    var song: RoomTrack
    var hash: String
    var duration, time: Double
    var playing: Bool
    var rate = 1.0
    var preserve = true
    var tone = 0
    var upcoming: RoomPage?
    var valid: Bool {
        seq >= 0 && song.valid && RoomCode.hex(hash, 64) && duration > 0 && duration <= 86400 &&
        (0...duration).contains(time) && (0.25...2).contains(rate) && (-12...12).contains(tone) && upcoming?.valid != false
    }
    func position(after seconds: Double) -> Double {
        min(duration, time + (playing ? rate * max(0,seconds) : 0))
    }
}

enum RoomCode {
    static let alphabet = Array("23456789ABCDEFGHJKLMNPQRSTUVWXYZ".utf8)
    static func hex(_ s: String, _ count: Int) -> Bool {
        s.utf8.count == count && s.utf8.allSatisfy { (48...57).contains($0) || (97...102).contains($0) }
    }
    static func encode<S: Sequence>(_ bytes: S) -> String where S.Element == UInt8 {
        bytes.map { String(format: "%02x", $0) }.joined()
    }
    static func parse(_ raw: String) -> String? {
        guard raw.utf8.count <= 64, raw.utf8.allSatisfy({ $0 < 128 }) else { return nil }
        let text = raw.trimmingCharacters(in: .whitespacesAndNewlines)
        let key = text.lowercased()
        if key.hasPrefix("ow2-"), hex(String(key.dropFirst(4)), 32) { return key }
        let bytes = text.uppercased().utf8.filter { ![9,32,45].contains($0) }
        guard bytes.count == 16 && bytes.allSatisfy(alphabet.contains) else { return nil }
        return "ow2-" + encode(bytes)
    }
    static func generate() -> String {
        (0..<4).map { _ in String(decoding: (0..<4).map { _ in alphabet.randomElement()! }, as: UTF8.self) }.joined(separator: "-")
    }
    static func nonce() -> String { UUID().uuidString.lowercased().replacingOccurrences(of: "-", with: "") }
}

struct RoomCipher {
    private let secret, sending, receiving: SymmetricKey
    private static func mac(_ input: String, _ key: SymmetricKey) -> Data {
        Data(HMAC<SHA256>.authenticationCode(for: Data(input.utf8), using: key))
    }
    init(code: String, host: Bool) {
        let key = SymmetricKey(data: Data(code.utf8))
        secret = key
        let prefix = "osu-wave/relay/v1/"
        sending = SymmetricKey(data: Self.mac(prefix + (host ? "h" : "g"), key))
        receiving = SymmetricKey(data: Self.mac(prefix + (host ? "g" : "h"), key))
    }
    func proof(_ text: String) -> String { RoomCode.encode(Self.mac(text,secret)) }
    func seal(_ packet: [Any]) throws -> String {
        let raw = try JSONSerialization.data(withJSONObject: packet)
        guard raw.count <= 6100, let data = try AES.GCM.seal(raw, using: sending).combined else { throw Failure.packet }
        return data.base64EncodedString()
    }
    func read(_ text: String) throws -> [Any] {
        guard text.utf8.count <= 8192, let bytes = Data(base64Encoded: text) else { throw Failure.packet }
        let raw = try AES.GCM.open(AES.GCM.SealedBox(combined: bytes), using: receiving)
        guard let packet = try JSONSerialization.jsonObject(with: raw) as? [Any], packet.count == 5 else { throw Failure.packet }
        return packet
    }
    enum Failure: Error { case packet }
}

final class RoomWire {
    enum Phase: String { case connecting, waiting, request, pending, live, reconnecting, ended, expired, failed, left }
    let host: Bool
    let me: RoomMember
    private let cipher: RoomCipher
    private let visitor = RoomCode.nonce()
    private var local = "", remote = "", challenge = "", candidate = "", approved = ""
    private var incoming = 0, outgoing = 0, sequence = 0, page = 0
    private(set) var phase: Phase = .connecting
    private(set) var other: RoomMember?
    var digits: String { String(candidate.prefix(6)).uppercased() }
    var changed: () -> Void = {}
    private(set) var guestPage = 0
    var snapshot: () -> RoomFrame? = { nil }
    var follow: (RoomFrame?,Double,Bool) -> Void = { _,_,_ in }
    var step: (Int) -> Void = { _ in }
    var selectTrack: ((RoomTrack) -> Bool)?
    var declined: () -> Void = {}
    private var selectable = false
    var permit = false
    private var allowed = false
    private var pingTimes = [Int:Double]()
    private var latency = 0.0, lastSkip = -1.0, lastSync = 0.0, lastPacket = 0.0, deadline = 0.0
    private var latencySamples = [Double]()
    private var previousFrame: RoomFrame?
    private var sentAt = 0.0
    private var confirmShift = false
    private var lastConnect = 0.0, attached = 0.0, expiry = 0.0, lastPush = 0.0
    private var attempts = 0, ready = false, closed = false, everReady = false
    private var timer: Timer?
    private var socket: URLSessionWebSocketTask?
    private let session = URLSession(configuration: .ephemeral)
    private let endpoint: URL
    private var now: Double { ProcessInfo.processInfo.systemUptime }

    init?(host: Bool, invitation: String, profile: RoomMember, endpoint: URL = URL(string:"wss://connect.osuwave.app/api/room")!) {
        guard let code = RoomCode.parse(invitation), profile.valid else { return nil }
        self.host = host
        self.me = profile
        self.endpoint = endpoint
        cipher = RoomCipher(code: code,host: host)
    }
    deinit { timer?.invalidate(); session.invalidateAndCancel() }
    private func state(_ next: Phase) {
        phase = next
        if next != .live { allowed = false; selectable = false }
        changed()
    }
    func start() {
        guard timer == nil, !closed else { return }
        deadline = now + 25
        expiry = now + 600
        timer = Timer.scheduledTimer(withTimeInterval: 1, repeats: true) { [weak self] _ in self?.tick() }
        timer?.tolerance = 0.1
        open()
    }
    private func open() {
        guard !closed, socket == nil else { return }
        lastConnect = now
        var request = URLRequest(url: endpoint)
        request.setValue("null", forHTTPHeaderField: "Origin")
        let task = session.webSocketTask(with: request)
        task.maximumMessageSize = 8192
        socket = task
        task.resume()
        write((host ? "h:" : "g:") + "ow-" + String(cipher.proof("peer-id").prefix(40)))
        read(task)
    }
    private func disconnect(_ task: URLSessionWebSocketTask) {
        guard socket === task, !closed else { return }
        socket = nil
        ready = false
        task.cancel()
        attempts += 1
        if attempts > 5 || task.closeCode.rawValue == 1008 || (!everReady && task.closeCode.rawValue == 4009) {
            finish(.failed)
        }
    }
    private func write(_ value: String) {
        guard let task = socket else { return }
        task.send(.string(value)) { [weak self,weak task] error in
            if error != nil { DispatchQueue.main.async { if let task { self?.disconnect(task) } } }
        }
    }
    private func read(_ task: URLSessionWebSocketTask) {
        task.receive { [weak self,weak task] result in
            DispatchQueue.main.async {
                guard let self, let task, self.socket === task, !self.closed else { return }
                guard case .success(.string(let text)) = result else { return self.disconnect(task) }
                self.lastPacket = self.now
                if text == "ready" && !self.ready {
                    self.ready = true
                    self.everReady = true
                    self.attempts = 0
                    if self.host && self.phase == .connecting { self.state(.waiting) }
                    if !self.host && self.local.isEmpty { self.attach("") }
                } else if self.ready && text != "ok", let packet = try? self.cipher.read(text) {
                    self.receive(packet)
                }
                if self.socket === task && !self.closed { self.read(task) }
            }
        }
    }
    private func send(_ payload: [String:Any] = [:], kind: String = "data") {
        guard ready, !closed, !local.isEmpty, kind == "join" || !remote.isEmpty else { return }
        outgoing += 1
        let packet: [Any] = [local, remote, outgoing, kind, payload]
        if let message = try? cipher.seal(packet) { write(message) }
    }
    private func attach(_ from: String) {
        local = RoomCode.nonce()
        remote = from
        candidate = ""
        incoming = 0
        outgoing = 0
        attached = now
        if host {
            challenge = RoomCode.nonce()
            send(["type":"challenge","value":challenge])
        } else {
            challenge = ""
            send(kind:"join")
        }
    }
    func finish(_ reason: Phase = .left) {
        guard !closed else { return }
        send(["type":"bye"])
        closed = true
        timer?.invalidate()
        timer = nil
        let task = socket
        socket = nil
        let transport = session
        DispatchQueue.main.asyncAfter(deadline: .now()+0.2) { [self] in
            task?.cancel(with: .normalClosure,reason: nil)
            transport.invalidateAndCancel()
            _ = self.closed
        }
        state(reason)
    }
    func reject() {
        guard host, phase == .request else { return }
        lose()
    }
    private func lose() {
        send(kind:"close")
        local = ""
        remote = ""
        candidate = ""
        challenge = ""
        if !approved.isEmpty {
            if phase != .reconnecting { deadline = now+25 }
            state(.reconnecting)
        } else if host {
            other = nil
            state(.waiting)
        } else { finish(.failed) }
    }
    func accept() {
        guard host, phase == .request, !candidate.isEmpty else { return }
        approved = candidate
        send(["type":"accept"])
        live()
    }
    private func live() {
        lastSync = now
        pingTimes.removeAll()
        latency = 0
        latencySamples.removeAll()
        previousFrame = nil
        confirmShift = false
        state(.live)
        if host { pulse() } else { ping() }
    }
    private func ping() {
        if pingTimes.count >= 8 { pingTimes.removeAll() }
        sequence += 1
        pingTimes[sequence] = now
        send(["type":"ping","seq":sequence,"page":page])
    }
    func requestPage(_ index: Int) {
        guard phase == .live, !host, (0...536870911).contains(index) else { return }
        page = index
        ping()
    }
    func pulse(_ seq: Int = 0) {
        guard host, phase == .live else { return }
        lastPush = now
        var data: [String:Any] = ["seq":seq,"song":NSNull()]
        if var frame = snapshot(), frame.valid {
            frame.seq = seq
            if let bytes = try? JSONEncoder().encode(frame),
               let json = try? JSONSerialization.jsonObject(with: bytes) as? [String:Any] { data = json }
        }
        send(["type":"sync","frame":data,"skip":permit,"pick":selectTrack != nil])
    }
    @discardableResult func pick(_ track: RoomTrack) -> Bool {
        guard !host, phase == .live, allowed, selectable, track.valid else { return false }
        send(["type":"pick","setId":track.setId,"mapId":track.mapId])
        return true
    }
    @discardableResult func skip(_ delta: Int) -> Bool {
        guard allowed, !host, phase == .live, delta == -1 || delta == 1 else { return false }
        send(["type":"skip","delta":delta])
        return true
    }
    private func tick() {
        let t = now
        if approved.isEmpty && t > expiry { return finish(.expired) }
        if (phase == .connecting || phase == .reconnecting) && t > deadline { return finish(.failed) }
        if let task = socket {
            if (!ready && t-lastConnect > 9) || (ready && t-lastPacket > 14) { disconnect(task) }
        } else if t-lastConnect >= min(4, Double(attempts)) { open() }
        if phase == .live {
            if t-lastSync > 7.5 { return lose() }
            if !host && ready { ping() }
        } else if phase == .reconnecting && !host && ready && local.isEmpty { attach("") }
        if !local.isEmpty && candidate.isEmpty && t-attached > 15 { return lose() }
        if ready && !host && !local.isEmpty && remote.isEmpty { send(kind:"join") }
        else if ready && t-lastPacket > 4.5 { write("keep") }
    }
    private func receive(_ packet: [Any]) {
        guard let src = packet[0] as? String, RoomCode.hex(src,32), let dst = packet[1] as? String,
              let n = packet[2] as? Int, n > 0, n <= 9007199254740991, let kind = packet[3] as? String else { return }
        if kind == "join", host, dst.isEmpty, local.isEmpty { attach(src); return }
        guard !local.isEmpty, dst == local, n > incoming, remote.isEmpty || src == remote else { return }
        if kind == "close" && !remote.isEmpty { lose(); return }
        guard kind == "data", let msg = packet[4] as? [String:Any], let type = msg["type"] as? String else { return }
        if remote.isEmpty {
            guard !host, type == "challenge" else { return }
            remote = src
        }
        incoming = n
        if type == "bye" {
            if approved.isEmpty && host { lose() } else { finish(.ended) }
            return
        }
        if phase == .live { return control(type,msg) }
        if type == "challenge", !host, challenge.isEmpty, let nonce = msg["value"] as? String, RoomCode.hex(nonce,32) {
            challenge = nonce
            let sig = cipher.proof("guest/\(challenge)/\(visitor)/\(me.signed)")
            send(["type":"hello","visitor":visitor,"signature":sig,"member":["id":me.id,"username":me.username]])
        } else if candidate.isEmpty && !challenge.isEmpty && type == (host ? "hello" : "verified") {
            guard let obj = msg["member"] as? [String:Any], let id = obj["id"] as? Int, let name = obj["username"] as? String,
                  let signature = msg["signature"] as? String else { return lose() }
            let member = RoomMember(id:id,username:name)
            let token = host ? (msg["visitor"] as? String ?? "") : visitor
            let role = host ? "guest" : "host"
            guard member.valid, RoomCode.hex(token,32), approved.isEmpty || (other?.id == id && token == approved),
                  signature == cipher.proof("\(role)/\(challenge)/\(token)/\(member.signed)") else { return lose() }
            candidate = token
            other = member
            if host {
                let sig = cipher.proof("host/\(challenge)/\(token)/\(me.signed)")
                send(["type":"verified","signature":sig,"member":["id":me.id,"username":me.username]])
                state(.request)
                if !approved.isEmpty { accept() }
            } else if approved.isEmpty { state(.pending) }
        } else if type == "accept", !host, candidate == visitor {
            approved = visitor
            live()
        }
    }
    private func control(_ type: String,_ msg: [String:Any]) {
        if host, type == "ping", let seq = msg["seq"] as? Int, seq > 0 {
            lastSync = now
            let requested = msg["page"] as? Int ?? 0
            guestPage = (0...536870911).contains(requested) ? requested : 0
            if now-lastPush >= 0.04 { pulse(seq) }
        } else if host, type == "skip", permit, let delta = msg["delta"] as? Int,
                  delta == 1 || delta == -1, now-lastSkip >= 0.5 {
            lastSkip = now
            step(delta)
        } else if host, type == "pick", permit, let selectTrack {
            guard let set = msg["setId"] as? Int, let map = msg["mapId"] as? Int,
                  now-lastSkip >= 0.5 else { send(["type":"pickFailed"]); return }
            let ref = RoomTrack(setId: set, mapId: map, title: "", artist: "")
            guard ref.valid else { send(["type":"pickFailed"]); return }
            lastSkip = now
            if !selectTrack(ref) { send(["type":"pickFailed"]) }
        } else if !host, type == "pickFailed" {
            declined()
        } else if !host, type == "sync", let data = msg["frame"] as? [String:Any],
                  let seq = data["seq"] as? Int, seq >= 0 {
            if seq > 0 {
                guard let start = pingTimes.removeValue(forKey: seq) else { return }
                let sample = (now-start)/2
                guard sample < 2 else { return }
                latencySamples.append(sample)
                if latencySamples.count > 5 { latencySamples.removeFirst() }
                latency = latencySamples.sorted()[(latencySamples.count-1)/2]
            }
            var frame: RoomFrame?
            if !(data["song"] is NSNull) {
                guard let bytes = try? JSONSerialization.data(withJSONObject: data),
                      let parsed = try? JSONDecoder().decode(RoomFrame.self,from:bytes), parsed.valid else { return }
                frame = parsed
                if frame?.upcoming == nil { page = 0 }
            }
            // Same clock filter as the desktop and Android listeners. An
            // explicit change from the host always takes effect immediately.
            lastSync = now
            let sent = lastSync - latency
            var suspect = false
            if seq > 0, var current = frame, current.playing, let old = previousFrame, old.playing,
               old.hash == current.hash, old.rate == current.rate, lastSync-sentAt < 3.5, !confirmShift {
                let expected = old.time + (sent-sentAt)*current.rate
                let offset = abs(current.time-expected)/current.rate
                if offset > 0.16, offset < 1.25, expected >= 0, expected < current.duration {
                    current.time = expected
                    frame = current
                    suspect = true
                }
            }
            confirmShift = suspect
            previousFrame = frame
            sentAt = sent
            selectable = msg["pick"] as? Bool == true
            allowed = msg["skip"] as? Bool == true
            follow(frame,latency,allowed)
        }
    }
}
