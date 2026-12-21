import Foundation
import Security
import CryptoKit
import AVFoundation

struct PCInvite {
    let host, origin, fingerprint, ticket: String
    init?(_ raw: String, remote: String = "") {
        guard remote.isEmpty || remote.range(of: #"^[a-z0-9.-]{1,253}\z"#, options: .regularExpression) != nil else { return nil }
        guard raw.range(of: #"^osuwave://connect/[0-9.]{7,15}/[0-9]{4,5}/[a-f0-9]{64}/[a-f0-9]{48}\z"#, options: .regularExpression) != nil else { return nil }
        let parts = raw.split(separator: "/")
        let ip = parts[2].split(separator: ".", omittingEmptySubsequences: false)
        guard ip.count == 4, ip.allSatisfy({ part in UInt8(part).map { String($0) } == String(part) }),
              let a = Int(ip[0]), let b = Int(ip[1]),
              a == 10 || (a == 172 && (16...31).contains(b)) || (a == 192 && b == 168) || (a == 100 && (64...127).contains(b)),
              let port = UInt16(parts[3]), port >= 1024 else { return nil }
        host = String(parts[2])
        origin = "https://\(remote.isEmpty ? host : remote):\(port)"
        fingerprint = String(parts[4])
        ticket = String(parts[5])
    }
}

private final class PinnedPC: NSObject, URLSessionTaskDelegate, @unchecked Sendable {
    let fingerprint: String
    init(_ pin: String) { fingerprint = pin }
    func urlSession(_ session: URLSession, didReceive challenge: URLAuthenticationChallenge,
                    completionHandler: @escaping (URLSession.AuthChallengeDisposition, URLCredential?) -> Void) {
        guard challenge.protectionSpace.authenticationMethod == NSURLAuthenticationMethodServerTrust,
              let trust = challenge.protectionSpace.serverTrust,
              let cert = (SecTrustCopyCertificateChain(trust) as? [SecCertificate])?.first,
              SHA256.hash(data: SecCertificateCopyData(cert) as Data).map({ String(format: "%02x", $0) }).joined() == fingerprint
        else { completionHandler(.cancelAuthenticationChallenge, nil); return }
        completionHandler(.useCredential, URLCredential(trust: trust))
    }
    func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                    newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
        completionHandler(nil)
    }
}

struct PCSong: Decodable, Identifiable {
    let id: Int
    var bytes, length: Int
    let title, artist: String
    let setId, mapId: Int?
    var modes: Int? = nil
    var reference: Song { Song(title: title, artist: artist, setId: setId, mapId: mapId) }
}
struct PCList: Decodable {
    struct Group: Decodable { let name: String; let ids: [Int] }
    let songs: [PCSong]
    let groups: [Group]
    let inbox: Bool?
    let rate: Int
    let version: Int?
    var valid: Bool {
        (songs.isEmpty ? (version ?? 0) > 0 && groups.isEmpty : songs.count <= 50000) && groups.count <= 3001 &&
        Set(songs.map(\.id)).count == songs.count &&
        songs.allSatisfy { (1...999999).contains($0.id) && (1...(144 << 20)).contains($0.bytes) && (0...(128 << 20)).contains($0.length) }
    }
}

final class PCTransport {
    let invite: PCInvite
    private let session: URLSession
    private var token: String
    private let direct: DirectPC?
    init(_ invite: PCInvite, direct: DirectPC? = nil) {
        self.direct = direct
        self.invite = invite
        token = invite.ticket
        let config = URLSessionConfiguration.ephemeral
        config.urlCache = nil
        config.httpCookieStorage = nil
        config.urlCredentialStorage = nil
        session = URLSession(configuration: config, delegate: PinnedPC(invite.fingerprint), delegateQueue: nil)
    }
    func close() {
        session.invalidateAndCancel()
        if let direct { Task { @MainActor in direct.close() } }
    }
    deinit { close() }
    func pair(_ code: String?) async throws -> PCList {
        let data = try await read(code.map { "/pair/"+$0 } ?? "/resume", limit: 48)
        guard let value = String(data: data, encoding: .utf8), value.range(of: #"^[a-f0-9]{48}$"#, options: .regularExpression) != nil else { throw URLError(.badServerResponse) }
        token = value
        return try await catalog()
    }
    func catalog() async throws -> PCList {
        let bytes = try await read("/list", limit: 32 << 20)
        let list = try JSONDecoder().decode(PCList.self, from: bytes)
        guard list.valid else { throw URLError(.cannotParseResponse) }
        return list
    }
    func prepare(_ item: PCSong) async throws -> PCSong {
        guard item.length == 0 else { return item }
        struct Info: Decodable { let length, bytes: Int }
        let data = try await read("/prepare/"+String(item.id), limit: 512)
        let info = try JSONDecoder().decode(Info.self, from: data)
        guard (1...(144 << 20)).contains(info.bytes), (1...(128 << 20)).contains(info.length) else { throw URLError(.badServerResponse) }
        var result = item
        result.bytes = info.bytes
        result.length = info.length
        return result
    }
    private func request(_ route: String) throws -> URLRequest {
        guard let url = URL(string: invite.origin + route) else { throw URLError(.badURL) }
        var req = URLRequest(url: url, timeoutInterval: route == "/resume" ? 3 : route.hasPrefix("/prepare/") ? 185 : (route.hasPrefix("/pair/") ? 65 : (route.hasPrefix("/control/") ? 2 : 12)))
        req.setValue("Bearer "+token, forHTTPHeaderField: "Authorization")
        req.setValue("identity", forHTTPHeaderField: "Accept-Encoding")
        return req
    }
    func read(_ route: String, limit: Int) async throws -> Data {
        if let direct { return try await direct.read(route, token: token, limit: limit) }
        let (data, response) = try await session.data(for: request(route))
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count <= limit else { throw URLError(.badServerResponse) }
        return data
    }
    static var staging: URL { FileManager.default.temporaryDirectory.appendingPathComponent("WaveConnect", isDirectory: true) }
    // Only completed downloads are moved into staging. Recover them after an interrupted import.
    static func pending() -> [URL] {
        let files = (try? FileManager.default.contentsOfDirectory(at: staging, includingPropertiesForKeys: [.isRegularFileKey, .isSymbolicLinkKey])) ?? []
        for url in files where url.pathExtension == "part" && UUID(uuidString: url.deletingPathExtension().lastPathComponent) != nil {
            try? FileManager.default.removeItem(at: url)
        }
        return files.filter { url in
            guard ["zip","osuwave"].contains(url.pathExtension),
                  UUID(uuidString: url.deletingPathExtension().lastPathComponent) != nil,
                  let info = try? url.resourceValues(forKeys: [.isRegularFileKey, .isSymbolicLinkKey])
            else { return false }
            return info.isRegularFile == true && info.isSymbolicLink != true
        }
    }
    // Commit a complete block at a time. Retry the current offset, never append a partial response.
    func blocks(bytes: Int, route: String) async throws -> URL {
        try FileManager.default.createDirectory(at: Self.staging, withIntermediateDirectories: true)
        let temp = Self.staging.appendingPathComponent(UUID().uuidString + ".part")
        let dest = temp.deletingPathExtension().appendingPathExtension("zip")
        try Data().write(to: temp)
        defer { try? FileManager.default.removeItem(at: temp) }
        let handle = try FileHandle(forWritingTo: temp)
        defer { try? handle.close() }
        var offset = 0, attempt = 0
        while offset < bytes {
            try Task.checkCancellation()
            let size = min(1048576,bytes - offset)
            let data: Data
            do {
                data = try await read(route + "/" + String(offset), limit: size)
                guard data.count == size else { throw URLError(.badServerResponse) }
            } catch {
                attempt += 1
                if attempt > 3 { throw error }
                try await Task.sleep(nanoseconds: UInt64(attempt) * 600_000_000)
                continue
            }
            try handle.write(contentsOf: data)
            offset += size
            attempt = 0
        }
        try handle.close()
        try FileManager.default.moveItem(at: temp, to: dest)
        return dest
    }
    func save(_ item: PCSong?, chunked: Bool = false) async throws -> URL {
        let directory = Self.staging
        try FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
        if chunked || direct != nil, let item { return try await blocks(bytes: item.bytes, route: "/zip/" + String(item.id)) }
        if direct != nil {
            let bytes = try await read("/catalog", limit: 24 << 20)
            let url = directory.appendingPathComponent(UUID().uuidString).appendingPathExtension("osuwave")
            try bytes.write(to: url, options: .atomic)
            return url
        }
        let route = item.map { "/zip/\($0.id)" } ?? "/catalog"
        let (tmp, response) = try await session.download(for: request(route))
        defer { try? FileManager.default.removeItem(at: tmp) }
        guard (response as? HTTPURLResponse)?.statusCode == 200,
              let size = try tmp.resourceValues(forKeys: [.fileSizeKey]).fileSize,
              item.map({ $0.bytes == size }) ?? (size <= 24 << 20) else { throw URLError(.badServerResponse) }
        let target = directory.appendingPathComponent(UUID().uuidString).appendingPathExtension(item == nil ? "osuwave" : "zip")
        try FileManager.default.moveItem(at: tmp, to: target)
        return target
    }
}

// AVPlayer asks for arbitrary ranges when seeking. Each response is at most 256 KiB.
final class PCAudio: NSObject, AVAssetResourceLoaderDelegate {
    let song: PCSong
    let link: PCTransport
    private var requests = [ObjectIdentifier: Task<Void, Never>]()
    init(_ song: PCSong, _ link: PCTransport) { self.song = song; self.link = link }
    func asset() -> AVURLAsset {
        let asset = AVURLAsset(url: URL(string: "waveaudio://pc/\(song.id).m4a")!)
        asset.resourceLoader.setDelegate(self, queue: .main)
        return asset
    }
    func resourceLoader(_ loader: AVAssetResourceLoader, shouldWaitForLoadingOfRequestedResource request: AVAssetResourceLoadingRequest) -> Bool {
        if let info = request.contentInformationRequest {
            info.contentType = "com.apple.m4a-audio"
            info.contentLength = Int64(song.length)
            info.isByteRangeAccessSupported = true
        }
        guard let data = request.dataRequest else { request.finishLoading(); return true }
        let key = ObjectIdentifier(request)
        requests[key] = Task { @MainActor [weak self, song, link] in
            defer { self?.requests[key] = nil }
            var offset = Int(data.currentOffset)
            let end = data.requestsAllDataToEndOfResource ? song.length : min(song.length, Int(data.requestedOffset) + data.requestedLength)
            do {
                while offset < end {
                    try Task.checkCancellation()
                    let block = try await link.read("/audio/\(song.id)/\(offset)", limit: 262144)
                    guard !block.isEmpty else { throw URLError(.badServerResponse) }
                    try Task.checkCancellation()
                    let count = min(block.count, end-offset)
                    data.respond(with: block.prefix(count))
                    offset += count
                }
                if !request.isCancelled { request.finishLoading() }
            } catch { if !request.isCancelled { request.finishLoading(with: error) } }
        }
        return true
    }
    func resourceLoader(_ loader: AVAssetResourceLoader, didCancel request: AVAssetResourceLoadingRequest) {
        requests.removeValue(forKey: ObjectIdentifier(request))?.cancel()
    }
    deinit { for work in requests.values { work.cancel() } }
}
