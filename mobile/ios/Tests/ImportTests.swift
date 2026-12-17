import XCTest
import ZIPFoundation
import AVFoundation
import UIKit
@testable import Wave

final class ImportTests: XCTestCase {
    func testFavoritesFollowAudio() throws {
        let suite = UUID().uuidString
        let prefs = try XCTUnwrap(UserDefaults(suiteName: suite))
        defer { prefs.removePersistentDomain(forName: suite) }
        var saved = Favorites(store: prefs)
        saved.toggle("one.wav")
        var restored = Favorites(store: prefs)
        XCTAssertEqual(restored.files, ["one.wav"])
        restored.toggle("two.wav")
        restored.toggle("one.wav")
        XCTAssertEqual(Favorites(store: prefs).files, ["two.wav"])
    }

    func testMissingAndAmbiguous() throws {
        let data = Data(#"{"format":"osu!wave-playlist","version":1,"name":"Mix","songs":[{"title":"空","artist":"xi","setId":15,"mapId":3,"file":"not-local"}]}"#.utf8)
        let mix = try Catalog.playlist(data)
        let row = try XCTUnwrap(mix.songs.first)
        XCTAssertNil(row.file)
        XCTAssertNil(Catalog.Index([]).resolve(row).file)
        var one = row
        one.file = "one"
        var two = row
        two.file = "two"
        two.mapId = 4
        let index = Catalog.Index([one,two])
        XCTAssertEqual(index.resolve(row).file, "one")
        var vague = row
        vague.mapId = nil
        XCTAssertNil(index.resolve(vague).file)
        XCTAssertThrowsError(try Catalog.playlist(Data("{}".utf8)))
    }

    func testMapAndAudio() throws {
        let root = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: root) }
        let url = root.appendingPathComponent("Mix.osz")
        let chart = Data("[General]\r\nAudioFilename: test.wav\r\n[Metadata]\r\nTitle: Snow\r\nArtist: Wave\r\nBeatmapSetID: 73\r\nBeatmapID: 74\r\n[Events]\r\n0,0,\"Art.png\",0,0".utf8)
        let art = UIGraphicsImageRenderer(size: CGSize(width: 50, height: 30)).pngData { context in
            context.cgContext.setFillColor(UIColor.systemPink.cgColor)
            context.fill(CGRect(x: 0, y: 0, width: 50, height: 30))
        }
        var wav = Data([82,73,70,70,164,62,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,
                        64,31,0,0,128,62,0,0,2,0,16,0,100,97,116,97,128,62,0,0])
        wav.append(Data(count: 16000))
        do {
            let zip = try Archive(url: url, accessMode: .create)
            for (name, data) in [("map.osu",chart),("TEST.wav",wav),("art.png",art)] {
                try zip.addEntry(with: name, type: .file, uncompressedSize: Int64(data.count)) { start, length in
                    data.subdata(in: Int(start)..<(Int(start)+length))
                }
            }
        }
        var library = Catalog()
        try library.add(url, folder: root)
        try library.add(url, folder: root)
        XCTAssertEqual(library.music.count,1)
        XCTAssertEqual(library.music.first?.mapId,74)
        let file = try XCTUnwrap(library.music.first?.file)
        XCTAssertNotNil(UIImage(contentsOfFile: root.appendingPathComponent(file + ".jpg").path))
        let player = try AVAudioPlayer(contentsOf: root.appendingPathComponent(file))
        XCTAssertEqual(player.duration,1,accuracy: 0.02)
        XCTAssertTrue(player.prepareToPlay())
    }
}
