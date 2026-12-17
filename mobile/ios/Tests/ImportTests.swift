import XCTest
import ZIPFoundation
import AVFoundation
import CryptoKit
import UIKit
@testable import Wave

final class ImportTests: XCTestCase {
    func testRoomProtocol() throws {
        let code = try XCTUnwrap(RoomCode.parse("2345-6789-ABCD-EFGH"))
        XCTAssertEqual(code, "ow2-32333435363738394142434445464748")
        XCTAssertEqual(RoomCode.parse("2345 6789 abcd efgh"), code)
        XCTAssertNotNil(RoomCode.parse(RoomCode.generate()))
        XCTAssertNil(RoomCode.parse("P-2345-6789-ABCD-EFGH"))
        XCTAssertNil(RoomCode.parse("AAAA-BBBB-CCCC-DDD0"))
        let host = RoomCipher(code: code, host: true)
        let guest = RoomCipher(code: code, host: false)
        let packet = try host.seal(["a","b",1,"data",["type":"bye"]])
        XCTAssertEqual(try guest.read(packet)[3] as? String, "data")
        XCTAssertThrowsError(try host.read(packet))
        XCTAssertThrowsError(try guest.read("!" + packet.dropFirst()))
        XCTAssertEqual(RoomTrack.label("file:///private/song.mp3"), "")
        XCTAssertEqual(RoomTrack.label("C:\\Users\\Me"), "")
        let song = RoomTrack(setId: 7, mapId: 3, title: "雪", artist: "Wave")
        var frame = RoomFrame(song: song, hash: String(repeating: "a", count: 64), duration: 40, time: 4, playing: true, rate: 1.5)
        XCTAssertTrue(frame.valid)
        XCTAssertEqual(frame.position(after: 0.2), 4.3, accuracy: 0.001)
        XCTAssertEqual(frame.position(after: 90), 40)
        frame.playing = false
        XCTAssertEqual(frame.position(after: 2), 4)
        frame.upcoming = RoomPage(start: 4, total: 5, items: [song])
        XCTAssertTrue(frame.valid)
        frame.upcoming = RoomPage(start: Int.max, total: 1, items: [song])
        XCTAssertFalse(frame.valid)
    }

    func testLoginBoundToInitiatingDevice() throws {
        let check = RoomLogin.challenge("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk")
        XCTAssertEqual(check, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM")
        let pending = RoomLogin.Pending(state: "expected", verifier: "local", expires: Date().addingTimeInterval(60))
        let url = URL(string: "osuwave://oauth/callback?state=expected&code=ok")!
        XCTAssertEqual(try RoomLogin.callback(url, pending: pending), "ok")
        for value in ["osuwave://oauth/callback?state=wrong&code=test", "osuwave://other/callback?state=expected&code=test",
                      "osuwave://oauth/callback?state=expected&state=expected&code=test"] {
            XCTAssertNil(try RoomLogin.callback(URL(string: value)!, pending: pending))
        }
        XCTAssertThrowsError(try RoomLogin.callback(url, pending: .init(state: "expected", verifier: "x", expires: .distantPast)))
        XCTAssertThrowsError(try RoomLogin.callback(URL(string: url.absoluteString + "&code=second")!, pending: pending))
    }

    func testRoomLibraryPerformance() {
        let songs = (1...10000).map { Song(title: "Nightcore Jump Practice", artist: "Various Artists",
                                          setId: $0, file: String(format: "%064x.wav", $0)) }
        let hash = songs.last!.fingerprint!
        let start = ProcessInfo.processInfo.systemUptime
        let index = RoomLibrary(songs)
        let built = ProcessInfo.processInfo.systemUptime
        XCTAssertNil(index.match(String(repeating:"0",count:64)))
        var hits = 0
        for _ in 0..<10000 { if index.match(hash)?.setId == 10000 { hits += 1 } }
        XCTAssertEqual(hits, 10000)
        let end = ProcessInfo.processInfo.systemUptime
        print("ROOM_INDEX_MS \(Int((built-start)*1000)) LOOKUP_10K_MS \(Int((end-built)*1000))")
    }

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

    @MainActor func testGuestPlaybackAndReturnToQueue() throws {
        let player = Player()
        let room = ListeningRoom()
        player.room = room
        room.player = player
        // A unique silent WAV in the simulator's test container only.
        var wav = silentWav()
        wav.replaceSubrange(44..<60, with: RoomCode.nonce().utf8.prefix(16))
        let hash = RoomCode.encode(SHA256.hash(data: wav))
        let file = hash + ".wav"
        let url = Player.folder.appendingPathComponent(file)
        try FileManager.default.createDirectory(at: Player.folder, withIntermediateDirectories: true)
        try wav.write(to: url, options: .withoutOverwriting)
        defer { try? FileManager.default.removeItem(at: url) }
        let song = Song(title: "Snow", artist: "Wave", setId: 7, file: file)
        let ref = try XCTUnwrap(song.sharedTrack)
        let local = Song(title: "My queue", artist: "Wave", setId: 8, file: file)
        room.library = RoomLibrary([song])
        player.start([local, song], at: 0)
        player.pause()
        player.seek(0.2)
        player.beginFollowing()
        defer { player.endFollowing() }
        XCTAssertFalse(player.canSkip)
        var frame = RoomFrame(song: ref, hash: String(repeating:"0",count:64), duration: 1, time: 0.4, playing: true)
        room.follow(frame, 0, false)
        XCTAssertTrue(room.missing)
        XCTAssertNil(player.current)
        frame.hash = hash
        frame.playing = false
        room.follow(frame, 0, true)
        XCTAssertFalse(room.missing)
        XCTAssertEqual(player.current, song)
        XCTAssertTrue(player.canSkip)
        player.seek(0.75)
        XCTAssertEqual(player.elapsed, 0.4, accuracy: 0.02)
        frame.playing = true
        room.follow(frame, 0, false)
        XCTAssertTrue(player.playing)
        XCTAssertFalse(player.canSkip)
        player.pause()
        XCTAssertTrue(room.held)
        XCTAssertFalse(player.playing)
        room.follow(nil, 0, false)
        XCTAssertNil(player.current)
        player.endFollowing()
        XCTAssertEqual(player.current, local)
        XCTAssertFalse(player.playing)
        XCTAssertEqual(player.elapsed, 0.2, accuracy: 0.05)
        XCTAssertTrue(player.canSkip)
    }

    private func silentWav() -> Data {
        var wav = Data([82,73,70,70,164,62,0,0,87,65,86,69,102,109,116,32,16,0,0,0,1,0,1,0,
                        64,31,0,0,128,62,0,0,2,0,16,0,100,97,116,97,128,62,0,0])
        wav.append(Data(count: 16000))
        return wav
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
        let wav = silentWav()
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
        let audioURL = root.appendingPathComponent(file)
        XCTAssertNotNil(Art.cover(for: audioURL))
        try FileManager.default.removeItem(at: audioURL.appendingPathExtension("jpg"))
        XCTAssertNil(Art.cover(for: audioURL))
        // Even decodable image bytes at the audio path must never be shown.
        let decoy = root.appendingPathComponent("decoy.wav")
        try art.write(to: decoy)
        XCTAssertNil(Art.cover(for: decoy))
        let player = try AVAudioPlayer(contentsOf: root.appendingPathComponent(file))
        XCTAssertEqual(player.duration,1,accuracy: 0.02)
        XCTAssertTrue(player.prepareToPlay())
        let recording = try XCTUnwrap(library.music.first)
        let hash = try XCTUnwrap(recording.fingerprint)
        XCTAssertEqual(RoomLibrary(library.music).match(hash), recording)
        let deck = try GuestDeck(root.appendingPathComponent(file), duration: 1)
        var frame = RoomFrame(song: try XCTUnwrap(recording.sharedTrack), hash: hash, duration: 1, time: 0.1, playing: false)
        XCTAssertTrue(try deck.sync(frame, position: 0.1, held: false))
        XCTAssertFalse(try deck.sync(frame, position: 0.1, held: false))
        XCTAssertFalse(deck.playing)
        frame.playing = true
        XCTAssertTrue(try deck.sync(frame, position: 0.2, held: false))
        XCTAssertTrue(deck.playing)
        XCTAssertTrue(try deck.sync(frame, position: 0.6, held: true))
        XCTAssertFalse(deck.playing)
        XCTAssertEqual(deck.elapsed, 0.6, accuracy: 0.01)
        frame.rate = 1.5
        frame.tone = 2
        XCTAssertTrue(try deck.sync(frame, position: 0.3, held: false))
        XCTAssertEqual(deck.rate, 1.5)
        XCTAssertThrowsError(try GuestDeck(root.appendingPathComponent(file), duration: 10))
    }
}
