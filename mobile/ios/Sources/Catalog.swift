import Foundation
import CryptoKit
import ZIPFoundation
import UIKit
import ImageIO

struct Favorites {
    private let store: UserDefaults
    private(set) var files: Set<String>

    init(store: UserDefaults = .standard) {
        self.store = store
        files = Set(store.stringArray(forKey: "favoriteFiles") ?? [])
    }

    mutating func toggle(_ file: String) {
        if !files.insert(file).inserted { files.remove(file) }
        store.set(Array(files), forKey: "favoriteFiles")
    }
}

struct Song: Codable, Hashable {
    var title: String
    var artist: String
    var setId: Int?
    var mapId: Int?
    var file: String?
}
struct Playlist: Codable {
    var name: String
    var songs: [Song]
}

struct Catalog: Codable {
    var music: [Song] = []
    var lists: [Playlist] = []

    enum Problem: Error { case invalid, oversized, unsupported }

    struct Index {
        private var entries: [String: String] = [:]
        private static func label(_ song: Song) -> String {
            (song.artist + "\n" + song.title).lowercased()
        }
        init(_ songs: [Song]) {
            for song in songs {
                guard let file = song.file else { continue }
                var keys = [Self.label(song)]
                if let set = song.setId {
                    keys.append("set/\(set)")
                    if let id = song.mapId { keys.append("\(set)/\(id)") }
                }
                for key in keys {
                    if let previous = entries[key], previous != file { entries[key] = "" }
                    else { entries[key] = file }
                }
            }
        }
        func resolve(_ song: Song) -> Song {
            guard song.file == nil else { return song }
            var result = song
            var key = Self.label(song)
            if let set = song.setId {
                key = song.mapId.map { "\(set)/\($0)" } ?? "set/\(set)"
            }
            if let file = entries[key], !file.isEmpty { result.file = file }
            return result
        }
    }

    private struct Share: Decodable {
        let format: String
        let version: Int
        let name: String
        let songs: [Row]
        struct Row: Decodable {
            let artist, title: String
            let artistUnicode, titleUnicode: String?
            let setId, mapId: Int?
        }
    }

    static func playlist(_ data: Data) throws -> Playlist {
        guard data.count <= 4 << 20 else { throw Problem.oversized }
        let p = try JSONDecoder().decode(Share.self, from: data)
        guard p.format == "osu!wave-playlist", p.version == 1, (1...5000).contains(p.songs.count),
              (1...54).contains(p.name.count) else { throw Problem.invalid }
        let rows = try p.songs.map { row -> Song in
            let title = row.titleUnicode ?? row.title
            let artist = row.artistUnicode ?? row.artist
            guard (1...300).contains(title.count), (1...300).contains(artist.count),
                  (row.setId ?? 1) > 0, (row.mapId ?? 1) > 0,
                  row.mapId == nil || row.setId != nil else { throw Problem.invalid }
            return Song(title: title, artist: artist, setId: row.setId, mapId: row.mapId)
        }
        return Playlist(name: p.name, songs: rows)
    }

    private static func safe(_ path: String) -> String? {
        let p = path.replacingOccurrences(of: "\\", with: "/").lowercased()
        guard !p.hasPrefix("/"), !p.contains(":"), !p.split(separator: "/").contains(".."),
              !p.isEmpty, p.utf8.count <= 512 else { return nil }
        return p
    }

    static func maps(_ url: URL, folder: URL) throws -> [Song] {
        let zip = try Archive(url: url, accessMode: .read)
        var entries = [String: Entry]()
        var remaining = 384 << 20
        for (i, entry) in zip.enumerated() {
            guard i < 4096, entry.uncompressedSize <= UInt64(remaining) else { throw Problem.oversized }
            remaining -= Int(entry.uncompressedSize)
            guard entry.type == .file, let key = safe(entry.path) else { continue }
            guard entries[key] == nil else { throw Problem.invalid }
            entries[key] = entry
        }
        func read(_ entry: Entry, limit: Int, consume: (Data) throws -> Void) throws {
            var bytes = 0
            let crc = try zip.extract(entry) { chunk in
                bytes += chunk.count
                guard bytes <= limit else { throw Problem.oversized }
                try consume(chunk)
            }
            guard crc == entry.checksum, bytes > 0, UInt64(bytes) == entry.uncompressedSize else { throw Problem.invalid }
        }
        var files = [String: String]()
        var attempted = Set<String>()
        var artBudget = 64 << 20
        var rows = [Song]()
        for (key, entry) in entries where key.hasSuffix(".osu") {
            var data = Data()
            try read(entry, limit: 8 << 20) { data.append($0) }
            var fields = [String: String]()
            var active = false, events = false
            var background: String?
            String(decoding: data, as: UTF8.self).enumerateLines { line, stop in
                let s = line.trimmingCharacters(in: .whitespaces)
                if s == "[HitObjects]" { stop = true }
                if s.hasPrefix("[") {
                    active = s == "[General]" || s == "[Metadata]"
                    events = s == "[Events]"
                }
                if events, background == nil, s.count <= 1024 {
                    let parts = s.split(separator: "\"", maxSplits: 2)
                    if parts.count > 1, ["0,0,", "background,0,"].contains(parts[0].lowercased().replacingOccurrences(of: " ", with: "")) {
                        background = safe(String(parts[1]))
                    }
                }
                guard active, s.count <= 1024, let colon = s.firstIndex(of: ":") else { return }
                let name = String(s[..<colon])
                if ["Title","TitleUnicode","Artist","ArtistUnicode","BeatmapID","BeatmapSetID","AudioFilename"].contains(name) {
                    fields[name] = s[s.index(after: colon)...].trimmingCharacters(in: .whitespaces)
                }
            }
            guard let name = safe(fields["AudioFilename"] ?? "") else { continue }
            let path = (key.lastIndex(of: "/").map { String(key[...$0]) } ?? "") + name
            let ext = (name as NSString).pathExtension
            guard ["mp3","wav","m4a","aac","flac","aiff"].contains(ext), let audio = entries[path] else { continue }
            if files[path] == nil {
                let tmp = folder.appendingPathComponent(UUID().uuidString)
                defer { try? FileManager.default.removeItem(at: tmp) }
                try Data().write(to: tmp)
                let handle = try FileHandle(forWritingTo: tmp)
                defer { try? handle.close() }
                var hash = SHA256()
                try read(audio, limit: 128 << 20) { chunk in
                    hash.update(data: chunk)
                    try handle.write(contentsOf: chunk)
                }
                let file = hash.finalize().map { String(format: "%02x", $0) }.joined() + "." + ext
                let dest = folder.appendingPathComponent(file)
                if !FileManager.default.fileExists(atPath: dest.path) { try FileManager.default.moveItem(at: tmp, to: dest) }
                files[path] = file
            }
            if let name = background, let file = files[path],
               let image = entries[(key.lastIndex(of: "/").map { String(key[...$0]) } ?? "") + name],
               image.uncompressedSize <= UInt64(min(artBudget, 12 << 20)), attempted.insert(file).inserted {
                artBudget -= Int(image.uncompressedSize)
                // A missing or malformed background must never reject a playable track.
                let dest = folder.appendingPathComponent(file + ".jpg")
                if !FileManager.default.fileExists(atPath: dest.path) {
                    try? autoreleasepool {
                        var bytes = Data()
                        try read(image, limit: 12 << 20) { bytes.append($0) }
                        try Art.thumbnail(bytes, edge: 800)?.write(to: dest, options: .atomic)
                    }
                }
            }
            func label(_ name: String) -> String {
                if let unicode = fields[name+"Unicode"], !unicode.isEmpty { return unicode }
                return fields[name] ?? "?"
            }
            func id(_ name: String) -> Int? {
                guard let value = Int(fields[name] ?? ""), value > 0 else { return nil }
                return value
            }
            rows.append(Song(title: label("Title"), artist: label("Artist"), setId: id("BeatmapSetID"),
                             mapId: id("BeatmapID"), file: files[path]))
        }
        guard !rows.isEmpty else { throw Problem.unsupported }
        return rows
    }

    mutating func add(_ url: URL, folder: URL) throws {
        var known = Set(music)
        try add(url, folder: folder, known: &known)
    }

    mutating func add(_ url: URL, folder: URL, known: inout Set<Song>) throws {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? Int.max
        guard size <= 256 << 20 else { throw Problem.oversized }
        switch url.pathExtension.lowercased() {
        case "osuwave":
            guard size <= 4 << 20 else { throw Problem.oversized }
            lists.append(try Self.playlist(Data(contentsOf: url)))
        case "osz","zip":
            let incoming = try Self.maps(url, folder: folder)
            for row in incoming where known.insert(row).inserted { music.append(row) }
        default: throw Problem.unsupported
        }
    }
}
