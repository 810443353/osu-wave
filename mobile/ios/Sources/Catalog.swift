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

    mutating func mergeBackup(_ favorites: Set<String>, catalog: Catalog) {
        files.formUnion(favorites)
        store.set(Array(files), forKey: "favoriteFiles")
        // Restoring an old desktop playlist must not re-like tracks the user unliked.
        var applied = Set(store.stringArray(forKey: "desktopApplied") ?? [])
        applied.formUnion(catalog.matchedDesktopLikes())
        store.set(Array(applied), forKey: "desktopApplied")
    }

    mutating func mergeDesktop(_ matches: Set<String>) {
        guard !matches.isEmpty else { return }
        let applied = Set(store.stringArray(forKey: "desktopApplied") ?? [])
        let incoming = matches.subtracting(applied)
        guard !incoming.isEmpty else { return }
        files.formUnion(incoming)
        store.set(Array(files), forKey: "favoriteFiles")
        store.set(Array(applied.union(incoming)), forKey: "desktopApplied")
    }
}

struct Song: Codable, Hashable {
    var title: String
    var artist: String
    var setId: Int?
    var mapId: Int?
    var file: String?
    var version: String? = nil
    var bpm: Int? = nil
    var modes: Int? = nil
}
struct Playlist: Codable, Equatable {
    var name: String
    var songs: [Song]
    var desktopLikes: Bool? = nil
}

struct Catalog: Codable {
    var music: [Song] = []
    var lists: [Playlist] = []

    enum Problem: Error { case invalid, oversized, unsupported, lowSpace }

    struct Index {
        private var entries: [String: String] = [:]
        private static func label(_ song: Song) -> String {
            (song.artist + "\n" + song.title).lowercased()
        }
        init(_ songs: [Song]) {
            add(songs)
        }
        mutating func add(_ songs: [Song]) {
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

    private struct Backup: Decodable {
        struct ListEntry: Decodable {
            let name: String
            let songs: [Share.Row]
        }
        let format: String
        let version: Int
        let lists: [ListEntry]
        let favorites: [Share.Row]
    }

    static func desktopBackup(_ data: Data, library: Bool = false) throws -> [Playlist] {
        guard data.count <= 24 << 20 else { throw Problem.oversized }
        let backup = try JSONDecoder().decode(Backup.self, from: data)
        guard backup.format == (library ? "osu!wave-library" : "osu-wave-data"), backup.version == 1 else { throw Problem.unsupported }
        let count = backup.lists.reduce(backup.favorites.count) { $0 + $1.songs.count }
        guard backup.lists.count <= 3000, (1...50000).contains(count) else { throw Problem.invalid }
        var result = [Playlist]()
        for list in backup.lists where !list.songs.isEmpty {
            let name = list.name.trimmingCharacters(in: .whitespacesAndNewlines)
            guard (1...90).contains(name.utf16.count) else { throw Problem.invalid }
            result.append(Playlist(name: name, songs: try references(list.songs, backup: true)))
        }
        if !backup.favorites.isEmpty {
            result.append(Playlist(name: "♥ · PC", songs: try references(backup.favorites, backup: true), desktopLikes: true))
        }
        return result
    }

    func matchedDesktopLikes() -> Set<String> {
        let sources = lists.filter { $0.desktopLikes == true }
        guard !sources.isEmpty else { return [] }
        let index = Index(music)
        var result = Set<String>()
        for list in sources {
            for song in list.songs {
                if let file = index.resolve(song).file { result.insert(file) }
            }
        }
        return result
    }

    static func playlist(_ data: Data) throws -> Playlist {
        guard data.count <= 4 << 20 else { throw Problem.oversized }
        let p = try JSONDecoder().decode(Share.self, from: data)
        guard p.format == "osu!wave-playlist", p.version == 1, (1...5000).contains(p.songs.count),
              (1...54).contains(p.name.count) else { throw Problem.invalid }
        return Playlist(name: p.name, songs: try references(p.songs, backup: false))
    }

    private static func references(_ songs: [Share.Row], backup: Bool) throws -> [Song] {
        try songs.map { row -> Song in
            var title = (row.titleUnicode ?? row.title).trimmingCharacters(in: .whitespacesAndNewlines)
            var artist = (row.artistUnicode ?? row.artist).trimmingCharacters(in: .whitespacesAndNewlines)
            if backup, let set = row.setId {
                if title.isEmpty { title = "osu! #\(set)" }
                if artist.isEmpty { artist = "—" }
            }
            guard (1...300).contains(title.count), (1...300).contains(artist.count),
                  (1...2147483647).contains(row.setId ?? 1), (1...2147483647).contains(row.mapId ?? 1),
                  row.mapId == nil || row.setId != nil else { throw Problem.invalid }
            return Song(title: title, artist: artist, setId: row.setId, mapId: row.mapId)
        }
    }

    private static func safe(_ path: String) -> String? {
        let p = path.replacingOccurrences(of: "\\", with: "/").lowercased()
        guard !p.hasPrefix("/"), !p.contains(":"), !p.split(separator: "/").contains(".."),
              !p.isEmpty, p.utf8.count <= 512 else { return nil }
        return p
    }

    final class ImportReport {
        var existing: Index?
        var playlists: [Playlist] = []
        var progress: ((Int, Int) -> Void)?
        var estimate: ((Int) -> Void)?
        var lowSpace = false
        var available: (URL) -> Int? = { folder in
            try? folder.resourceValues(forKeys: [.volumeAvailableCapacityKey]).volumeAvailableCapacity
        }

        func canWrite(_ size: UInt64, in folder: URL) -> Bool {
            if let bytes = available(folder), bytes < Int(size) + (8 << 20) { lowSpace = true }
            return !lowSpace
        }
        var skipped = 0
        var restore: RestoreTrack?
        var remaining = 384 << 20
    }

    static func cleanParts(in folder: URL) {
        let manager = FileManager.default
        guard let names = try? manager.contentsOfDirectory(atPath: folder.path) else { return }
        for name in names where name.hasPrefix("wave-") && name.hasSuffix(".part") {
            guard UUID(uuidString: String(name.dropFirst(5).dropLast(5))) != nil else { continue }
            try? manager.removeItem(at: folder.appendingPathComponent(name))
        }
    }

    private static func part(in folder: URL) -> URL {
        folder.appendingPathComponent("wave-" + UUID().uuidString + ".part")
    }

    static func maps(_ url: URL, folder: URL, report: ImportReport = ImportReport(), bundle: Bool = true) throws -> [Song] {
        let zip = try Archive(url: url, accessMode: .read)
        var entries = [String: Entry]()
        var alreadyLocal = false
        var remaining = report.remaining, nestedBytes = 0, audioBytes = 0, largestMap = 0
        var nested = [Entry]()
        var catalogEntry: Entry?
        var playlistEntries = [Entry]()
        var playlistBytes = 0
        let acceptsLists = bundle && url.pathExtension.lowercased() == "zip"
        for (i, entry) in zip.enumerated() {
            guard i < 4096, entry.uncompressedSize <= UInt64(remaining) else { throw Problem.oversized }
            remaining -= Int(entry.uncompressedSize)
            guard entry.type == .file, let key = safe(entry.path) else { continue }
            if key.hasPrefix("__macosx/") || key.hasPrefix("._") || key.contains("/._") { continue }
            guard entries[key] == nil else { throw Problem.invalid }
            entries[key] = entry
            if acceptsLists && key == "catalog.waveindex" {
                if entry.uncompressedSize <= 24 << 20 { catalogEntry = entry }
                else { report.skipped += 1 }
            }
            if acceptsLists && key.hasSuffix(".osuwave") {
                guard playlistEntries.count < 64, playlistBytes + Int(entry.uncompressedSize) <= 4 << 20 else {
                    report.skipped += 1
                    continue
                }
                playlistEntries.append(entry)
                playlistBytes += Int(entry.uncompressedSize)
            }
            if bundle && key.hasSuffix(".osz") {
                nestedBytes += Int(entry.uncompressedSize)
                guard nested.count < 64, nestedBytes <= 256 << 20 else { throw Problem.oversized }
                nested.append(entry)
                largestMap = max(largestMap, Int(entry.uncompressedSize))
            }
            if ["mp3","wav","m4a","aac","flac","aiff"].contains((key as NSString).pathExtension) {
                audioBytes += Int(entry.uncompressedSize)
            }
        }
        // Charge nested maps by expanded size instead of counting their container twice.
        report.remaining = remaining + nestedBytes
        let catalogBytes = Int(catalogEntry?.uncompressedSize ?? 0)
        if bundle { report.estimate?(audioBytes + nestedBytes + largestMap + catalogBytes + playlistBytes + (8 << 20)) }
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
        var rejected = Set<String>()
        var attempted = Set<String>()
        var artBudget = 64 << 20
        var rows = [Song]()
        for (key, entry) in entries where key.hasSuffix(".osu") {
            var data = Data()
            try read(entry, limit: 8 << 20) { data.append($0) }
            var fields = [String: String]()
            var active = false, events = false, timing = false
            var bpm: Int?
            var background: String?
            String(decoding: data, as: UTF8.self).enumerateLines { line, stop in
                let s = line.trimmingCharacters(in: .whitespaces)
                if s == "[HitObjects]" { stop = true }
                if s.hasPrefix("[") {
                    active = s == "[General]" || s == "[Metadata]"
                    events = s == "[Events]"
                    timing = s == "[TimingPoints]"
                }
                if timing, bpm == nil, s.count <= 256 {
                    let values = s.split(separator: ",")
                    if values.count >= 2, let beat = Double(values[1]), beat >= 6, beat <= 60000 {
                        bpm = Int((60000/beat).rounded())
                    }
                }
                if events, background == nil, s.count <= 1024 {
                    let parts = s.split(separator: "\"", maxSplits: 2)
                    if parts.count > 1, ["0,0,", "background,0,"].contains(parts[0].lowercased().replacingOccurrences(of: " ", with: "")) {
                        background = safe(String(parts[1]))
                    }
                }
                guard active, s.count <= 1024, let colon = s.firstIndex(of: ":") else { return }
                let name = String(s[..<colon])
                if ["Title","TitleUnicode","Artist","ArtistUnicode","BeatmapID","BeatmapSetID","AudioFilename","WaveCompact","Version","Mode"].contains(name) {
                    fields[name] = s[s.index(after: colon)...].trimmingCharacters(in: .whitespaces)
                }
            }
            if let expected = report.restore {
                guard Int(fields["BeatmapSetID"] ?? "") == expected.setId,
                      expected.mapId == nil || Int(fields["BeatmapID"] ?? "") == expected.mapId else { continue }
                background = nil
            }
            guard let name = safe((fields["AudioFilename"] ?? "").trimmingCharacters(in: CharacterSet(charactersIn: "\""))) else { continue }
            let path = (key.lastIndex(of: "/").map { String(key[...$0]) } ?? "") + name
            let ext = (name as NSString).pathExtension
            guard ["mp3","wav","m4a","aac","flac","aiff"].contains(ext), let audio = entries[path] else { continue }
            if acceptsLists, fields["WaveCompact"] == "1",
               let set = Int(fields["BeatmapSetID"] ?? ""), set > 0,
               let map = Int(fields["BeatmapID"] ?? ""), map > 0,
               let file = report.existing?.resolve(Song(title: "", artist: "", setId: set, mapId: map)).file,
               FileManager.default.fileExists(atPath: folder.appendingPathComponent(file).path) {
                alreadyLocal = true
                continue
            }
            if rejected.contains(path) { continue }
            if files[path] == nil {
                guard report.canWrite(audio.uncompressedSize, in: folder) else { break }
                let tmp = part(in: folder)
                defer { try? FileManager.default.removeItem(at: tmp) }
                try Data().write(to: tmp)
                let handle = try FileHandle(forWritingTo: tmp)
                defer { try? handle.close() }
                var hash = SHA256()
                try read(audio, limit: 128 << 20) { chunk in
                    hash.update(data: chunk)
                    try handle.write(contentsOf: chunk)
                }
                let digest = hash.finalize().map { String(format: "%02x", $0) }.joined()
                if let expected = report.restore, digest != expected.hash {
                    if expected.mapId != nil { throw Problem.invalid }
                    rejected.insert(path)
                    continue
                }
                let file = digest + "." + ext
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
            let mode = Int(fields["Mode"] ?? (fields["WaveCompact"] == "1" ? "-1" : "0")) ?? -1
            rows.append(Song(title: label("Title"), artist: label("Artist"), setId: id("BeatmapSetID"),
                             mapId: id("BeatmapID"), file: files[path], version: fields["Version"], bpm: bpm, modes: (0...3).contains(mode) ? (1 << mode) : nil))
            if report.restore != nil { break }
        }
        for (index, item) in nested.enumerated() {
            guard report.canWrite(item.uncompressedSize, in: folder) else { break }
            report.progress?(index + 1, nested.count)
            do {
                let tmp = part(in: folder)
                defer { try? FileManager.default.removeItem(at: tmp) }
                try Data().write(to: tmp)
                do {
                    let handle = try FileHandle(forWritingTo: tmp)
                    defer { try? handle.close() }
                    try read(item, limit: 256 << 20) { try handle.write(contentsOf: $0) }
                }
                rows.append(contentsOf: try maps(tmp, folder: folder, report: report, bundle: false))
            } catch CocoaError.fileWriteOutOfSpace {
                report.lowSpace = true
                break
            } catch { report.skipped += 1 }
        }
        if !report.lowSpace {
            if let catalogEntry {
                do {
                    var data = Data()
                    try read(catalogEntry, limit: catalogBytes) { data.append($0) }
                    report.playlists.append(contentsOf: try desktopBackup(data, library: true))
                } catch { report.skipped += 1 }
            }
            for entry in playlistEntries {
                do {
                    var data = Data()
                    try read(entry, limit: Int(entry.uncompressedSize)) { data.append($0) }
                    report.playlists.append(try playlist(data))
                } catch { report.skipped += 1 }
            }
        }
        guard !rows.isEmpty || alreadyLocal || report.lowSpace || (acceptsLists && !report.playlists.isEmpty) else { throw Problem.unsupported }
        return rows
    }

    static func archives(in root: URL, report: ImportReport) throws -> [URL] {
        let keys: Set<URLResourceKey> = [.isRegularFileKey, .isSymbolicLinkKey, .isDirectoryKey, .fileSizeKey, .contentModificationDateKey]
        guard let walker = FileManager.default.enumerator(at: root, includingPropertiesForKeys: Array(keys),
            options: [.skipsHiddenFiles, .skipsPackageDescendants], errorHandler: { _, _ in
                report.skipped += 1
                return true
            }) else { throw Problem.invalid }
        var result = [URL]()
        var visited = 0
        for case let file as URL in walker {
            visited += 1
            guard visited <= 50000 else { report.skipped += 1; break }
            guard let info = try? file.resourceValues(forKeys: keys) else {
                report.skipped += 1
                continue
            }
            if info.isDirectory == true && walker.level > 8 {
                walker.skipDescendants()
                report.skipped += 1
                continue
            }
            guard info.isRegularFile == true, info.isSymbolicLink != true,
                  ["osz", "zip", "osuwave"].contains(file.pathExtension.lowercased()) else { continue }
            result.append(file)
        }
        return result.sorted { $0.path < $1.path }
    }

    struct FolderImport: Codable {
        var bookmark: Data
        var completed = [String: String]()

        static func file(_ folder: URL) -> URL {
            folder.appendingPathComponent("folder-import.json")
        }

        static func load(_ folder: URL) throws -> FolderImport? {
            let url = file(folder)
            guard FileManager.default.fileExists(atPath: url.path) else { return nil }
            return try JSONDecoder().decode(Self.self, from: Data(contentsOf: url))
        }

        func resolve() throws -> URL {
            var stale = false
            return try URL(resolvingBookmarkData: bookmark, options: [],
                           relativeTo: nil, bookmarkDataIsStale: &stale)
        }

        static func pending(_ folder: URL) throws -> URL? {
            do {
                guard let state = try load(folder) else { return nil }
                let url = try state.resolve()
                let scoped = url.startAccessingSecurityScopedResource()
                defer { if scoped { url.stopAccessingSecurityScopedResource() } }
                guard try url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory == true else { throw Problem.invalid }
                return url
            } catch {
                try? FileManager.default.removeItem(at: file(folder))
                throw error
            }
        }

        func save(_ folder: URL) throws {
            try JSONEncoder().encode(self).write(to: Self.file(folder), options: .atomic)
        }

        static func stamp(_ url: URL) -> String? {
            guard let info = try? url.resourceValues(forKeys: [.fileSizeKey, .contentModificationDateKey]),
                  let size = info.fileSize, size > 0, let date = info.contentModificationDate else { return nil }
            return String(size) + "/" + String(date.timeIntervalSince1970)
        }

        static func estimate(_ inputs: [URL], root: URL, saved: FolderImport?) -> Int? {
            var total = 0, largest = 0
            for input in inputs {
                let relative = String(input.path.dropFirst(root.path.count))
                if let stamp = saved?.completed[relative], stamp == Self.stamp(input) { continue }
                guard let size = try? input.resourceValues(forKeys: [.fileSizeKey]).fileSize,
                      size > 0, size <= 256 << 20 else { return nil }
                total += size
                if input.pathExtension.lowercased() == "zip" { largest = max(largest, size) }
            }
            return total > 0 ? total + largest + (8 << 20) : nil
        }
    }

    mutating func importBatch(_ urls: [URL], folder: URL, destination: URL,
                              progress: @escaping (String) -> Void) throws -> Int {
        var known = Set(music)
        var skipped = 0, processed = 0
        var existing: Index?
        for (index, url) in urls.enumerated() {
            let scoped = url.startAccessingSecurityScopedResource()
            defer { if scoped { url.stopAccessingSecurityScopedResource() } }
            let position = "\(index + 1)/\(urls.count)"
            progress(position)
            let inputs: [URL]
            var session: FolderImport?
            var folderBytes: Int?
            if (try? url.resourceValues(forKeys: [.isDirectoryKey]).isDirectory) == true {
                if let bookmark = try? url.bookmarkData(options: [.minimalBookmark], includingResourceValuesForKeys: nil, relativeTo: nil) {
                    var state = FolderImport(bookmark: bookmark)
                    if let previous = try? FolderImport.load(folder),
                       (try? previous.resolve().resolvingSymlinksInPath().path) == url.resolvingSymlinksInPath().path {
                        state.completed = previous.completed
                    }
                    try state.save(folder)
                    session = state
                }
                let scan = ImportReport()
                inputs = (try? Self.archives(in: url, report: scan)) ?? []
                skipped += max(scan.skipped, inputs.isEmpty ? 1 : 0)
                if scan.skipped == 0 {
                    folderBytes = FolderImport.estimate(inputs, root: url, saved: session)
                    if let folderBytes { progress(position + " · ≈\((folderBytes + 1048575) / 1048576) MiB") }
                }
            } else { inputs = [url] }
            for (offset, input) in inputs.enumerated() {
                let stamp = session == nil ? nil : FolderImport.stamp(input)
                let relative = String(input.path.dropFirst(url.path.count))
                if let stamp, session?.completed[relative] == stamp { continue }
                let label = inputs.count == 1 ? position : "\(position) · \(offset + 1)/\(inputs.count)"
                let report = ImportReport()
                if input.pathExtension.lowercased() == "zip" {
                    if existing == nil { existing = Index(music) }
                    report.existing = existing
                }
                progress(label)
                var estimate = ""
                report.estimate = { bytes in
                    estimate = " · ≈\(((folderBytes ?? bytes) + 1048575) / 1048576) MiB"
                    progress(label + estimate)
                }
                report.progress = { progress("\(label) · \($0)/\($1)" + estimate) }
                let before = music.count
                do {
                    try add(input, folder: folder, known: &known, report: report)
                    report.existing = nil
                    if existing != nil && music.count > before {
                        existing?.add(Array(music[before...]))
                    }
                    skipped += report.skipped
                    if let stamp, report.skipped == 0 && !report.lowSpace {
                        session?.completed[relative] = stamp
                    }
                } catch CocoaError.fileWriteOutOfSpace {
                    report.lowSpace = true
                } catch { skipped += max(1, report.skipped) }
                if report.lowSpace {
                    try JSONEncoder().encode(self).write(to: destination, options: .atomic)
                    try session?.save(folder)
                    throw Problem.lowSpace
                }
                processed += 1
                if processed % 50 == 0 {
                    try JSONEncoder().encode(self).write(to: destination, options: .atomic)
                    try session?.save(folder)
                }
            }
            if session != nil {
                try JSONEncoder().encode(self).write(to: destination, options: .atomic)
                try? FileManager.default.removeItem(at: FolderImport.file(folder))
            }
        }
        try JSONEncoder().encode(self).write(to: destination, options: .atomic)
        return skipped
    }

    mutating func add(_ url: URL, folder: URL) throws {
        var known = Set(music)
        try add(url, folder: folder, known: &known)
    }

    mutating func add(_ url: URL, folder: URL, known: inout Set<Song>, report: ImportReport = ImportReport()) throws {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let size = try url.resourceValues(forKeys: [.fileSizeKey]).fileSize ?? Int.max
        guard size <= 256 << 20 else { throw Problem.oversized }
        switch url.pathExtension.lowercased() {
        case "wavebackup", "osuwave":
            guard size <= 24 << 20 else { throw Problem.oversized }
            let data = try Data(contentsOf: url)
            let shared = url.pathExtension.lowercased() == "osuwave"
            if shared, let single = try? Self.playlist(data) {
                if !lists.contains(single) { lists.append(single) }
            } else {
                let incoming = try Self.desktopBackup(data, library: shared)
                for list in incoming where !lists.contains(list) { lists.append(list) }
            }
        case "osz","zip":
            let incoming = try Self.maps(url, folder: folder, report: report)
            for row in incoming where known.insert(row).inserted { music.append(row) }
            for list in report.playlists where !lists.contains(list) { lists.append(list) }
        default: throw Problem.unsupported
        }
    }
}
