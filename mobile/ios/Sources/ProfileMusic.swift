import SwiftUI
import AVFoundation

struct ProfileMap: Identifiable, Decodable {
    let id: Int
    let artist, title: String

    static func parse(_ data: Data, played: Bool) throws -> ([ProfileMap], Int) {
        guard data.count <= 4 << 20,
              let rows = try JSONSerialization.jsonObject(with: data) as? [[String:Any]] else {
            throw URLError(.cannotParseResponse)
        }
        var seen = Set<Int>()
        var result = [ProfileMap]()
        for row in rows {
            guard let item = played ? row["beatmapset"] as? [String:Any] : row,
                  let id = item["id"] as? Int, id > 0, id <= Int(Int32.max),
                  let title = item["title"] as? String, !title.isEmpty,
                  seen.insert(id).inserted else { continue }
            result.append(ProfileMap(id: id, artist: item["artist"] as? String ?? "", title: title))
        }
        return (result, rows.count)
    }
}

struct ProfileMusic: View {
    static let site = URL(string: "https://osu.ppy.sh/beatmapsets")!
    let user: Int
    let player: Player
    @State private var played = false
    @State private var tracks = [ProfileMap]()
    @State private var more = false
    @State private var page = 0
    @State private var loading = false
    @State private var failed = false
    @State private var sample: AVAudioPlayer?
    @State private var playback: Task<Void, Never>?
    @State private var sampleError = false
    @State private var selected: Int?

    private func stop() {
        playback?.cancel()
        playback = nil
        sample?.stop()
        sample = nil
        selected = nil
    }
    private func listen(_ track: ProfileMap) {
        let wasPlaying = selected == track.id
        stop()
        guard !wasPlaying else { return }
        player.pause()
        selected = track.id
        sampleError = false
        playback = Task { @MainActor in
            do {
                let bytes = try await Self.clip(track.id)
                try Task.checkCancellation()
                let audio = try AVAudioPlayer(data: bytes)
                try AVAudioSession.sharedInstance().setCategory(.playback)
                try AVAudioSession.sharedInstance().setActive(true)
                sample = audio
                guard audio.play() else { throw URLError(.cannotDecodeContentData) }
                while audio.isPlaying { try await Task.sleep(nanoseconds: 300_000_000) }
            } catch {
                if !Task.isCancelled { sampleError = true }
            }
            if !Task.isCancelled { stop() }
        }
    }
    private static func clip(_ id: Int) async throws -> Data {
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let url = URL(string: "https://b.ppy.sh/preview/\(id).mp3")!
        let (bytes, response) = try await session.data(for: URLRequest(url: url, timeoutInterval: 15))
        guard response.url?.host == "b.ppy.sh", (response as? HTTPURLResponse)?.statusCode == 200,
              !bytes.isEmpty, bytes.count <= 4 << 20 else { throw URLError(.badServerResponse) }
        guard bytes.starts(with: "OggS".utf8) else { return bytes }
        return try await Task.detached(priority: .userInitiated) { () throws -> Data in
            var length = 0
            return try bytes.withUnsafeBytes { (buffer: UnsafeRawBufferPointer) -> Data in
                guard let wav = wave_preview(buffer.bindMemory(to: UInt8.self).baseAddress, bytes.count, &length) else {
                    throw URLError(.cannotDecodeContentData)
                }
                return Data(bytesNoCopy: wav, count: length, deallocator: .free)
            }
        }.value
    }
    @MainActor private func load() async {
        let offset = page*50
        if offset == 0 { tracks.removeAll() }
        loading = true
        failed = false
        more = false
        let type = played ? "most_played" : "favourite"
        let url = URL(string: "https://osu.ppy.sh/users/\(user)/beatmapsets/\(type)?limit=50&offset=\(offset)")!
        var request = URLRequest(url: url, timeoutInterval: 15)
        request.setValue("application/json", forHTTPHeaderField: "Accept")
        request.setValue("osu!wave/2.1 (https://github.com/tohrumeow/osu-wave)", forHTTPHeaderField: "User-Agent")
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        do {
            let (data, response) = try await session.data(for: request)
            guard response.url?.host == "osu.ppy.sh", (response as? HTTPURLResponse)?.statusCode == 200 else {
                throw URLError(.badServerResponse)
            }
            let (items, count) = try ProfileMap.parse(data, played: played)
            try Task.checkCancellation()
            let known = Set(tracks.map(\.id))
            tracks.append(contentsOf: items.filter { !known.contains($0.id) })
            more = count == 50 && page < 19
        } catch {
            if Task.isCancelled { return }
            failed = true
        }
        loading = false
    }
    var body: some View {
        List {
            Picker(PCText.profile, selection: Binding(get: { played }, set: {
                stop()
                page = 0
                played = $0
            })) {
                Text(L("Избранное", "Favorites")).tag(false)
                Text(PCText.played).tag(true)
            }.pickerStyle(.segmented)
            Text(PCText.how).font(.footnote).foregroundStyle(.secondary)
            ForEach(tracks) { track in
                HStack {
                    Button { listen(track) } label: {
                        Label {
                            VStack(alignment: .leading) {
                                Text(track.title).foregroundStyle(.primary)
                                Text(track.artist).font(.caption).foregroundStyle(.secondary)
                            }
                        } icon: { Image(systemName: selected == track.id ? "stop.fill" : "play.fill") }
                    }.accessibilityHint(PCText.sample)
                    Spacer()
                    Link(destination: Self.site.appendingPathComponent(String(track.id))) {
                        Image(systemName: "arrow.down.circle").font(.title2)
                    }.accessibilityLabel(PCText.getmap)
                }.buttonStyle(.borderless)
            }
            if loading { ProgressView() }
            else if failed { Text(PCText.failed) }
            else if tracks.isEmpty { Text(L("Нет совпадений", "No results")) }
            if more { Button(PCText.more) { page += 1 } }
            Link(PCText.discover, destination: Self.site)
        }
        .navigationTitle(PCText.profile)
        .task(id: (played ? 100 : 0) + page) { await load() }
        .alert(PCText.failed, isPresented: $sampleError) {
            Button("OK", role: .cancel) {}
        }
        .onDisappear { stop() }
    }
}
