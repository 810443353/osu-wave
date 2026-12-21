import SwiftUI

struct MobileUpdate {
    let version: String
    let build: Int
    let page: URL

    private struct Release: Decodable {
        struct Asset: Decodable { let name: String; let state: String }
        let tag_name: String
        let draft: Bool
        let assets: [Asset]
    }

    static func latest(_ data: Data, after current: Int) throws -> MobileUpdate? {
        var best: MobileUpdate?
        let prefix = "osu-wave-ios-v"
        for release in try JSONDecoder().decode([Release].self, from: data) where !release.draft {
            let tag = release.tag_name
            guard tag.range(of: #"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}\z"#, options: .regularExpression) != nil,
                  let page = URL(string: "https://github.com/tohrumeow/osu-wave/releases/tag/" + tag) else { continue }
            for asset in release.assets where asset.state == "uploaded" {
                let name = asset.name
                guard name.hasPrefix(prefix), name.hasSuffix(".ipa") else { continue }
                let suffix = name.hasSuffix("-unsigned.ipa") ? "-unsigned.ipa" : ".ipa"
                let value = name.dropFirst(prefix.count).dropLast(suffix.count)
                guard let separator = value.lastIndex(of: "-"),
                      let build = Int(value[value.index(after: separator)...]),
                      build > (best?.build ?? current) else { continue }
                let version = String(value[..<separator])
                guard version.range(of: #"^[0-9]+(?:\.[0-9]+){0,2}(?:-preview[0-9]+)?\z"#, options: .regularExpression) != nil else { continue }
                best = MobileUpdate(version: version, build: build, page: page)
            }
        }
        return best
    }

    static func check(after current: Int) async throws -> MobileUpdate? {
        let endpoint = URL(string: "https://api.github.com/repos/tohrumeow/osu-wave/releases?per_page=20")!
        var request = URLRequest(url: endpoint, timeoutInterval: 10)
        request.setValue("osu-wave-ios", forHTTPHeaderField: "User-Agent")
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let (data, response) = try await session.data(for: request)
        guard (response as? HTTPURLResponse)?.statusCode == 200, data.count <= 4 << 20 else { return nil }
        return try latest(data, after: current)
    }
}

struct UpdateBanner: View {
    @Environment(\.scenePhase) private var phase
    @AppStorage("hiddenBuild") private var hidden = 0
    @State private var update: MobileUpdate?
    @State private var nextCheck = Date.distantPast

    var body: some View {
        VStack(spacing: 0) {
            if let item = update, item.build > hidden {
                HStack(spacing: 10) {
                    Link(destination: item.page) {
                        HStack(spacing: 10) {
                            Image(systemName: "sparkles").font(.title3)
                            VStack(alignment: .leading, spacing: 2) {
                                Text(L("Новая версия", "Update available")).font(.subheadline.bold()).foregroundStyle(.white)
                                Text("v\(item.version) · \(item.build)").font(.caption).foregroundStyle(.white.opacity(0.7))
                            }
                            Spacer(minLength: 0)
                            Image(systemName: "arrow.up.right").font(.subheadline.bold())
                        }
                    }
                    Button { hidden = item.build } label: {
                        Image(systemName: "xmark").font(.subheadline).frame(width: 44, height: 44)
                    }.accessibilityLabel(L("Скрыть это обновление", "Dismiss this update"))
                }
                .padding(.leading, 14).padding(.vertical, 4)
                .background(Color(red: 0.21, green: 0.14, blue: 0.20), in: RoundedRectangle(cornerRadius: 16))
            }
        }
        .task(id: phase) {
            #if DEBUG && targetEnvironment(simulator)
            if ProcessInfo.processInfo.arguments.contains("--preview-update") {
                update = MobileUpdate(version: "2.1", build: 76, page: URL(string: "https://github.com/tohrumeow/osu-wave/releases")!)
                return
            }
            #endif
            guard phase == .active, Date() >= nextCheck,
                  let raw = Bundle.main.object(forInfoDictionaryKey: "CFBundleVersion") as? String,
                  let installed = Int(raw) else { return }
            do {
                let result = try await MobileUpdate.check(after: max(installed, hidden))
                guard !Task.isCancelled else { return }
                update = result
                nextCheck = Date().addingTimeInterval(21600)
            } catch {
                if !Task.isCancelled { nextCheck = Date().addingTimeInterval(900) }
            }
        }
    }
}
