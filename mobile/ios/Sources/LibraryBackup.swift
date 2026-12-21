import Foundation
import CryptoKit
import ZIPFoundation

// A portable snapshot of the local library. Never enumerate Application Support:
// it also contains connection state, account data and folder access bookmarks.
struct LibraryBackup: Codable {
    let format: String
    let version: Int
    var catalog: Catalog
    var likes: Set<String>
    var plays: [String: Int]
    var covers: Set<String>

    private static let manifest = "library.json"
    private static let indexLimit = 64 << 20
    private static let audioLimit = 128 << 20
    private static let imageLimit = 12 << 20
    private static let fm = FileManager.default
    private static let invalid = Catalog.Problem.invalid

    private var tracks: Set<String> { Set(catalog.music.compactMap(\.file)) }
    private var allowedCovers: Set<String> {
        Set(tracks.map { $0 + ".jpg" }).union(catalog.lists.map { PlaylistCover.url($0).lastPathComponent })
    }
    private func check() throws {
        guard format == "osu-wave-local", version == 1, catalog.music.count <= 200_000,
              catalog.lists.count <= 10_000, catalog.lists.reduce(0, { $0 + $1.songs.count }) <= 500_000,
              !catalog.music.isEmpty || !catalog.lists.isEmpty else { throw Self.invalid }
        let audio = tracks
        guard audio.allSatisfy({ $0.range(of: #"^[0-9a-f]{64}\.(mp3|wav|m4a|aac|flac|aiff)\z"#, options: .regularExpression) != nil }),
              catalog.music.allSatisfy({ $0.file != nil }),
              catalog.lists.allSatisfy({ list in list.songs.allSatisfy { $0.file.map(audio.contains) ?? true } }),
              likes.isSubset(of: audio), plays.allSatisfy({ audio.contains($0.key) && (0...Int.max/2).contains($0.value) }),
              covers.isSubset(of: allowedCovers) else { throw Self.invalid }
    }
    private static func checkSpace(_ bytes: Int64, folder: URL) throws {
        if let available = try folder.resourceValues(forKeys: [.volumeAvailableCapacityKey]).volumeAvailableCapacity,
           bytes + (16 << 20) > Int64(available) { throw Catalog.Problem.lowSpace }
    }

    static func create(from catalog: Catalog, folder: URL, likes: Set<String>, plays: [String:Int],
                       at url: URL, progress: (Int, Int) -> Void = { _,_ in }) throws {
        let local = Set(catalog.music.compactMap(\.file))
        var backup = Self(format: "osu-wave-local", version: 1, catalog: catalog,
                          likes: likes.intersection(local), plays: plays.filter { local.contains($0.key) }, covers: [])
        try backup.check()
        backup.covers = backup.allowedCovers.filter { fm.fileExists(atPath: folder.appendingPathComponent($0).path) }
        let data = try JSONEncoder().encode(backup)
        guard data.count <= indexLimit else { throw Catalog.Problem.oversized }
        let files = local.union(backup.covers).sorted()
        var bytes = Int64(data.count)
        for name in files {
            let item = try folder.appendingPathComponent(name).resourceValues(forKeys: [.isRegularFileKey,.isSymbolicLinkKey,.fileSizeKey])
            guard item.isRegularFile == true, item.isSymbolicLink != true, let size = item.fileSize,
                  size > 0, size <= (local.contains(name) ? audioLimit : imageLimit) else { throw invalid }
            bytes += Int64(size) + 512
        }
        try checkSpace(bytes, folder: url.deletingLastPathComponent())
        let zip = try Archive(url: url, accessMode: .create)
        do {
            try zip.addEntry(with: manifest, type: .file, uncompressedSize: Int64(data.count)) { start, length in
                data.subdata(in: Int(start)..<min(data.count,Int(start)+length))
            }
            for (i,name) in files.enumerated() {
                try zip.addEntry(with: name, fileURL: folder.appendingPathComponent(name))
                progress(i+1, files.count)
            }
        } catch {
            try? fm.removeItem(at: url)
            throw error
        }
    }

    private static func read(_ entry: Entry, from zip: Archive, limit: Int, sink: (Data) throws -> Void) throws {
        guard entry.uncompressedSize > 0, entry.uncompressedSize <= UInt64(limit) else { throw invalid }
        var count = 0
        let crc = try zip.extract(entry) { chunk in
            count += chunk.count
            guard count <= limit, UInt64(count) <= entry.uncompressedSize else { throw invalid }
            try sink(chunk)
        }
        guard UInt64(count) == entry.uncompressedSize, crc == entry.checksum else { throw invalid }
    }

    // Only insert missing files. Commit the merged catalog atomically after checking
    // every entry, including audio already present. Never overwrite local artwork.
    static func restore(_ url: URL, into existing: Catalog, folder: URL,
                        progress: (Int, Int) -> Void = { _,_ in }) throws -> Self {
        let scoped = url.startAccessingSecurityScopedResource()
        defer { if scoped { url.stopAccessingSecurityScopedResource() } }
        let zip = try Archive(url: url, accessMode: .read)
        var entries = [String:Entry]()
        for entry in zip {
            guard entry.type == .file, entry.path.utf8.count <= 100, entries.count < 410_001,
                  entries.updateValue(entry, forKey: entry.path) == nil else { throw invalid }
        }
        guard let index = entries.removeValue(forKey: manifest) else { throw invalid }
        var json = Data()
        try read(index, from: zip, limit: indexLimit) { json.append($0) }
        var backup = try JSONDecoder().decode(Self.self, from: json)
        try backup.check()
        let audio = backup.tracks
        guard Set(entries.keys) == audio.union(backup.covers) else { throw invalid }
        var bytes = Int64(json.count)
        for (name, entry) in entries {
            guard entry.uncompressedSize <= UInt64(audio.contains(name) ? audioLimit : imageLimit) else { throw invalid }
            if !fm.fileExists(atPath: folder.appendingPathComponent(name).path) { bytes += Int64(entry.uncompressedSize) }
        }
        try checkSpace(bytes, folder: folder)
        var merged = existing
        var known = Set(existing.music)
        for row in backup.catalog.music where known.insert(row).inserted { merged.music.append(row) }
        for list in backup.catalog.lists where !merged.lists.contains(list) { merged.lists.append(list) }
        var added = [URL]()
        do {
            for (offset, pair) in entries.enumerated() {
                let (name,entry) = pair
                let dest = folder.appendingPathComponent(name)
                let tmp = folder.appendingPathComponent("wave-\(UUID().uuidString).part")
                defer { try? fm.removeItem(at: tmp) }
                let needsFile = !fm.fileExists(atPath: dest.path)
                if needsFile { try Data().write(to: tmp) }
                let handle = needsFile ? try FileHandle(forWritingTo: tmp) : nil
                var digest = SHA256()
                let isAudio = audio.contains(name)
                try read(entry, from: zip, limit: isAudio ? audioLimit : imageLimit) { data in
                    if isAudio { digest.update(data: data) }
                    try handle?.write(contentsOf: data)
                }
                try handle?.close()
                if isAudio {
                    let actual = digest.finalize().map { String(format: "%02x", $0) }.joined()
                    guard name.hasPrefix(actual + ".") else { throw invalid }
                }
                if needsFile {
                    try fm.moveItem(at: tmp, to: dest)
                    added.append(dest)
                }
                progress(offset+1, entries.count)
            }
            try JSONEncoder().encode(merged).write(to: folder.appendingPathComponent(manifest), options: .atomic)
        } catch {
            for item in added { try? fm.removeItem(at: item) }
            throw error
        }
        backup.catalog = merged
        return backup
    }
}
