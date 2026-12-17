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
    static func forget() {
        try? FileManager.default.removeItem(at:pendingURL)
        UserDefaults.standard.removeObject(forKey:key)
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
    enum Failure: Error { case invalid }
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
        let member: RoomMember = try await post(["action":"finish","state":pending.state,"code":code,"verifier":pending.verifier])
        guard member.valid else { throw Failure.invalid }
        UserDefaults.standard.set(try JSONEncoder().encode(member),forKey:key)
        return member
    }
}
