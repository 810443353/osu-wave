import CryptoKit
import Foundation

// The gateway's "android" value selects its shared osuwave:// mobile callback.
// OAuth credentials and osu! tokens never enter the app.
enum RoomLogin {
    static let api = "https://connect.osuwave.app/api/osu"
    static let route = "android"
    private static let key = "roomMember"
    private static var pendingURL: URL {
        FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0].appendingPathComponent("pending-osu-login")
    }
    private final class NoRedirect: NSObject, URLSessionTaskDelegate {
        func urlSession(_ session: URLSession, task: URLSessionTask,
                        willPerformHTTPRedirection response: HTTPURLResponse, newRequest request: URLRequest,
                        completionHandler: @escaping (URLRequest?) -> Void) {
            completionHandler(nil)
        }
    }
    struct Pending: Codable {
        let state, verifier: String
        let expires: Date
    }
    struct Start: Decodable { let id, state: String }
    static func profile() -> RoomMember? {
        guard let data = UserDefaults.standard.data(forKey: key),
              let user = try? JSONDecoder().decode(RoomMember.self,from:data), user.valid else { return nil }
        return user
    }
    private static let cloudURL = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0].appendingPathComponent("preview-library.session")
    private struct Access: Codable { let id: Int; let library: String }
    static func cloud() -> String? {
        guard let data = try? Data(contentsOf: cloudURL), let value = try? JSONDecoder().decode(Access.self, from: data),
              value.id == profile()?.id, value.library.hasPrefix("android.") else { return nil }
        return value.library
    }
    static func forget() {
        try? FileManager.default.removeItem(at: listURL)
        try? FileManager.default.removeItem(at: cloudURL)
        if let pc = PairedPC.read(), pc.owner != 0 { PairedPC.forget() }
        try? FileManager.default.removeItem(at:pendingURL)
        UserDefaults.standard.removeObject(forKey:key)
    }
    private static let listURL = FileManager.default.urls(for: .cachesDirectory, in: .userDomainMask)[0]
        .appendingPathComponent("account-library-v1.json")
    struct Snapshot: Codable {
        let owner, revision: String
        let songs: [RestoreTrack]
    }
    struct Change: Decodable {
        let revision, base: String?
        let total: Int?
        let runs: [Int]?
        let songs: [RestoreTrack]

        func apply(to old: Snapshot?) throws -> [RestoreTrack] {
            guard songs.count <= 50000, songs.allSatisfy({ $0.valid }) else { throw Failure.invalid }
            guard let base else {
                guard runs == nil && total == nil else { throw Failure.invalid }
                return songs
            }
            guard let old, old.revision == base, let total, (0...50000).contains(total),
                  let runs, runs.count <= 100000, runs.count.isMultiple(of: 2) else { throw Failure.invalid }
            var result = [RestoreTrack]()
            result.reserveCapacity(total)
            var next = 0
            for i in stride(from: 0, to: runs.count, by: 2) {
                let pos = runs[i], count = runs[i+1]
                guard pos >= 0, count > 0, count <= total - result.count else { throw Failure.invalid }
                let source = pos == 0 ? songs : old.songs
                let start = pos == 0 ? next : pos - 1
                guard start <= source.count - count else { throw Failure.invalid }
                result.append(contentsOf: source[start..<(start + count)])
                if pos == 0 { next += count }
            }
            guard next == songs.count, result.count == total else { throw Failure.invalid }
            return result
        }
    }
    private static func cached(_ owner: String) -> Snapshot? {
        guard let data = try? Data(contentsOf: listURL), data.count <= 40 << 20,
              let value = try? JSONDecoder().decode(Snapshot.self, from: data),
              value.owner == owner, UUID(uuidString: value.revision) != nil,
              value.songs.count <= 50000, value.songs.allSatisfy({ $0.valid }) else { return nil }
        return value
    }
    static func songs() async throws -> RestoreList {
        guard let token = cloud() else { throw Failure.invalid }
        let owner = challenge(token)
        var old = cached(owner)
        let session = URLSession(configuration: .ephemeral, delegate: NoRedirect(), delegateQueue: nil)
        defer { session.finishTasksAndInvalidate() }
        for _ in 0..<2 {
            try Task.checkCancellation()
            var request = URLRequest(url: URL(string:"https://connect.osuwave.app/api/library")!,timeoutInterval: 30)
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
            request.setValue("1", forHTTPHeaderField: "X-Wave-Sync")
            if let old { request.setValue(old.revision, forHTTPHeaderField: "X-Wave-Revision") }
            let (body,response) = try await session.data(for: request)
            guard cloud() == token, let http = response as? HTTPURLResponse else { throw Failure.invalid }
            if http.statusCode == 204, let old { return RestoreList(ticket: "cloud:" + token,songs: old.songs) }
            if http.statusCode == 429 { throw Failure.limited }
            if http.statusCode == 404 || http.statusCode == 401 { try? FileManager.default.removeItem(at: listURL) }
            guard http.statusCode == 200, body.count <= 40 << 20 else { throw Failure.invalid }
            let change: Change
            let rows: [RestoreTrack]
            do {
                change = try JSONDecoder().decode(Change.self, from: body)
                rows = try change.apply(to: old)
            } catch {
                if old == nil { throw error }
                old = nil
                continue
            }
            try Task.checkCancellation()
            guard cloud() == token else { throw Failure.invalid }
            if let revision = change.revision, UUID(uuidString: revision) != nil {
                let snapshot = Snapshot(owner: owner, revision: revision, songs: rows)
                if let data = try? JSONEncoder().encode(snapshot), data.count <= 40 << 20 {
                    try? data.write(to: listURL, options: [.atomic, .completeFileProtection])
                }
            } else { try? FileManager.default.removeItem(at: listURL) }
            return RestoreList(ticket: "cloud:" + token,songs: rows)
        }
        throw Failure.invalid
    }
    static func base(_ bytes: Data) -> String {
        bytes.base64EncodedString().replacingOccurrences(of:"+",with:"-")
            .replacingOccurrences(of:"/",with:"_").replacingOccurrences(of:"=",with:"")
    }
    static func challenge(_ verifier: String) -> String {
        base(Data(SHA256.hash(data:Data(verifier.utf8))))
    }
    private static func post<T:Decodable>(_ params: [String:String]) async throws -> T {
        let session = URLSession(configuration:.ephemeral, delegate:NoRedirect(), delegateQueue:nil)
        defer { session.finishTasksAndInvalidate() }
        var request = URLRequest(url:URL(string:api)!,timeoutInterval:18)
        request.httpMethod = "POST"
        request.setValue("application/json",forHTTPHeaderField:"Content-Type")
        request.httpBody = try JSONEncoder().encode(params)
        let (data,response) = try await session.data(for:request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count <= 4096 else { throw Failure.invalid }
        return try JSONDecoder().decode(T.self,from:data)
    }
    enum Failure: Error { case invalid, limited }
    static func begin() async throws -> URL {
        let verifier = base(Data((0..<32).map { _ in UInt8.random(in:0...255) }))
        let proof = challenge(verifier)
        let start: Start = try await post(["action":"begin","platform":route,"challenge":proof])
        let parts = start.state.components(separatedBy:".")
        guard start.id.range(of:#"^[1-9][0-9]{0,9}$"#,options:.regularExpression) != nil,
              start.state.count <= 200, parts.count == 5, parts[0] == route, parts[3] == proof else { throw Failure.invalid }
        var components = URLComponents(string:"https://osu.ppy.sh/oauth/authorize")!
        components.queryItems = ["client_id":start.id,"redirect_uri":api,"state":start.state,"scope":"identify",
                                 "response_type":"code","code_challenge_method":"S256","code_challenge":proof]
            .map { URLQueryItem(name:$0.key,value:$0.value) }
        guard let url = components.url else { throw Failure.invalid }
        let pending = Pending(state:start.state,verifier:verifier,expires:Date().addingTimeInterval(300))
        try JSONEncoder().encode(pending).write(to:pendingURL,options:[.atomic,.completeFileProtection])
        return url
    }
    static func callback(_ url: URL, pending: Pending) throws -> String? {
        guard url.absoluteString.utf8.count <= 12000, url.scheme == "osuwave", url.host == "oauth", url.port == nil,
              url.user == nil, url.password == nil, url.fragment == nil, url.path == "/callback",
              let items = URLComponents(url:url,resolvingAgainstBaseURL:false)?.queryItems,
              items.filter({ $0.name == "state" }).map(\.value) == [pending.state] else { return nil }
        let codes = items.filter { $0.name == "code" }
        guard pending.expires > Date(), !items.contains(where: { $0.name == "error" }),
              codes.count == 1, let code = codes.first?.value, (1...8192).contains(code.utf8.count) else { throw Failure.invalid }
        return code
    }
    @MainActor static func finish(_ url: URL) async throws -> RoomMember? {
        guard let data = try? Data(contentsOf:pendingURL),
              let pending = try? JSONDecoder().decode(Pending.self,from:data) else { return nil }
        let code: String
        do {
            guard let value = try callback(url,pending:pending) else { return nil }
            code = value
        } catch { forget(); throw error }
        try FileManager.default.removeItem(at:pendingURL)
        struct Result: Decodable { let id: Int; let username: String; let library: String? }
        let result: Result = try await post(["action":"finish","library":"preview19","state":pending.state,"code":code,"verifier":pending.verifier])
        let member = RoomMember(id: result.id, username: result.username)
        guard member.valid else { throw Failure.invalid }
        try? FileManager.default.removeItem(at: cloudURL)
        if let token = result.library {
            try FileManager.default.createDirectory(at: cloudURL.deletingLastPathComponent(), withIntermediateDirectories: true)
            try JSONEncoder().encode(Access(id: member.id, library: token)).write(to: cloudURL, options: [.atomic,.completeFileProtection])
            var file = cloudURL
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try file.setResourceValues(values)
        }
        UserDefaults.standard.set(try JSONEncoder().encode(member),forKey:key)
        return member
    }
}
