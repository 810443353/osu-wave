import Foundation
import Security
import CryptoKit

struct PairedPC: Codable {
    let host, pin, remote, key: String
    let port, owner: Int
    var allowed: Bool { owner == 0 || RoomLogin.profile()?.id == owner }
    private static var query: [String: Any] {
        [kSecClass as String: kSecClassGenericPassword,
         kSecAttrService as String: "com.tohrumeow.osuwave.preview.connect",
         kSecAttrAccount as String: "paired-pc"]
    }
    static func read() -> PairedPC? {
        var request = query
        request[kSecReturnData as String] = true
        var item: CFTypeRef?
        guard SecItemCopyMatching(request as CFDictionary, &item) == errSecSuccess,
              let data = item as? Data else { return nil }
        return try? JSONDecoder().decode(Self.self, from: data)
    }
    static func forget() { SecItemDelete(query as CFDictionary); RestoreList.clear() }
    static func remember(_ data: Data, from pc: PCInvite) throws {
        struct Binding: Decodable { let key, remote: String; let owner: Int }
        if data == Data("{}".utf8) { return }
        let info = try JSONDecoder().decode(Binding.self, from: data)
        guard let port = URL(string: pc.origin)?.port else { throw URLError(.badURL) }
        let saved = Self(host: pc.host, pin: pc.fingerprint, remote: info.remote, key: info.key, port: port, owner: info.owner)
        guard saved.allowed, saved.invite(false) != nil else { throw URLError(.userAuthenticationRequired) }
        let attributes: [String: Any] = [kSecValueData as String: try JSONEncoder().encode(saved),
            kSecAttrAccessible as String: kSecAttrAccessibleWhenUnlockedThisDeviceOnly]
        let result = SecItemUpdate(query as CFDictionary, attributes as CFDictionary)
        if result == errSecItemNotFound {
            let item = query.merging(attributes) { _, rhs in rhs }
            guard SecItemAdd(item as CFDictionary, nil) == errSecSuccess else { throw URLError(.cannotCreateFile) }
        } else if result != errSecSuccess { throw URLError(.cannotWriteToFile) }
        RestoreList.clear()
    }
    func invite(_ online: Bool) -> PCInvite? {
        guard allowed, !online || !remote.isEmpty else { return nil }
        return PCInvite("osuwave://connect/\(host)/\(port)/\(pin)/\(key)", remote: online ? remote : "")
    }
}

// Bonjour is only a way to locate a candidate. The owner still enters a code on the PC.
final class NearbyPC: NSObject, NetServiceBrowserDelegate, NetServiceDelegate {
    private let browser = NetServiceBrowser()
    private var services = [NetService]()
    private var result: ((String?) -> Void)?
    private var owner = 0
    func start(_ id: Int, result: @escaping (String?) -> Void) {
        owner = id
        self.result = result
        browser.delegate = self
        browser.searchForServices(ofType: "_osuwave._tcp.", inDomain: "local.")
        DispatchQueue.main.asyncAfter(deadline: .now()+12) { [weak self] in self?.finish(nil) }
    }
    func cancel() {
        result = nil
        browser.stop()
        services.forEach { $0.stop() }
        services.removeAll()
    }
    private func finish(_ link: String?) {
        let callback = result
        cancel()
        callback?(link)
    }
    func netServiceBrowser(_ browser: NetServiceBrowser, didFind service: NetService, moreComing: Bool) {
        guard result != nil, services.count < 32 else { return }
        services.append(service)
        service.delegate = self
        service.resolve(withTimeout: 6)
    }
    func netServiceDidResolveAddress(_ sender: NetService) {
        guard let data = sender.txtRecordData(), owner > 0 else { return }
        let fields = NetService.dictionary(fromTXTRecord: data)
        func text(_ key: String) -> String { String(decoding: fields[key] ?? Data(), as: UTF8.self) }
        let pin = text("pin")
        let hash = SHA256.hash(data: Data("\(pin).\(owner)".utf8)).map { String(format: "%02x", $0) }.joined()
        let link = "osuwave://connect/\(text("ip"))/\(sender.port)/\(pin)/\(hash.dropFirst(16))"
        if text("match") == String(hash.prefix(16)), PCInvite(link) != nil { finish(link) }
    }
}
