import XCTest
import ZIPFoundation
import AVFoundation
import CryptoKit
import UIKit
@testable import Wave

final class ImportTests: XCTestCase {
    @MainActor func testStreamMixerWithoutVisualizer() async throws {
        // Feed the same AVPlayerItem / tap as Connect, with no view or network.
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".wav")
        // Keep the 1 kHz probe running beyond the measurement window, even
        // when AVPlayer decodes ahead. Use a standard music sample rate.
        let rate = 44100, frames = 4 * rate
        var wav = Data(silentWav().prefix(44))
        wav.append(Data(count: 2 * frames))
        for (offset, value) in [(4, 36 + 2 * frames), (24, rate), (28, 2 * rate), (40, 2 * frames)] {
            for byte in 0..<4 { wav[offset + byte] = UInt8(truncatingIfNeeded: value >> (8 * byte)) }
        }
        for i in 0..<frames {
            let sample = Int16(4096 * sin(Double(i) * 2000 * Double.pi / Double(rate)))
            wav[44 + 2*i] = UInt8(truncatingIfNeeded: sample)
            wav[45 + 2*i] = UInt8(truncatingIfNeeded: sample >> 8)
        }
        try wav.write(to: url)
        defer { try? FileManager.default.removeItem(at: url) }
        let output = try await PCStreamOutput(asset: AVURLAsset(url: url))
        let meter = try XCTUnwrap(output.meter)
        let item = try XCTUnwrap(output.player.currentItem)
        XCTAssertNotNil(item.audioMix?.inputParameters.first?.audioTapProcessor)
        let local = Player()
        let oldMix = UserDefaults.standard.data(forKey: "playbackEQ")
        defer {
            output.player.pause()
            UserDefaults.standard.set(oldMix, forKey: "playbackEQ")
        }
        local.streamOutput = output
        output.remoteVolume = 0.25
        local.gain = 0.2
        XCTAssertEqual(output.player.volume, 0.05, accuracy: 0.001)
        local.mix = PlaybackMix()
        func readPeak() async throws -> Float {
            output.player.play()
            for _ in 0..<100 {
                if output.player.currentTime().seconds > 0.8 { break }
                try await Task.sleep(nanoseconds: 50_000_000)
            }
            output.player.pause()
            XCTAssertGreaterThan(output.player.currentTime().seconds, 0.7)
            XCTAssertGreaterThan(meter.sampleRate, 0)
            return meter.samples.withUnsafeBytes { $0.bindMemory(to: Float.self).map { abs($0) }.max() ?? 0 }
        }
        let peak = try await readPeak()
        XCTAssertGreaterThan(peak, 0)
        local.mix.set(3, -9)
        XCTAssertTrue(output.player.currentItem === item)
        let sought = await output.player.seek(to: .zero, toleranceBefore: .zero, toleranceAfter: .zero)
        XCTAssertTrue(sought)
        let cut = try await readPeak()
        XCTAssertGreaterThan(cut, peak * 0.2)
        XCTAssertLessThan(cut, peak * 0.6)
        local.restoreCommands()
        local.gain = 1
        XCTAssertEqual(output.player.volume, 0.05, accuracy: 0.001)
    }

    @MainActor func testPlaybackModesAndMixer() throws {
        let player = Player()
        player.apply(.night)
        XCTAssertEqual(player.speed, 1.5)
        XCTAssertFalse(player.preserve)
        XCTAssertEqual(player.mod, .night)
        player.apply(.double)
        XCTAssertTrue(player.preserve)
        player.setRate(1.05, preserve: true)
        XCTAssertNil(player.mod)
        XCTAssertEqual(player.speed, 1.05)
        player.apply(.day)
        XCTAssertEqual(player.speed, 0.75)
        XCTAssertFalse(player.preserve)
        player.beginFollowing()
        player.apply(.night)
        XCTAssertEqual(player.mod, .day)
        player.endFollowing()
        let eq = AVAudioUnitEQ(numberOfBands: PlaybackMix.bands.count)
        var mix = PlaybackMix()
        mix.preset = 1
        mix.configure(eq)
        XCTAssertFalse(eq.bypass)
        XCTAssertEqual(eq.bands[0].gain, 5)
        XCTAssertEqual(eq.globalGain, -5)
        mix.set(2, 25)
        XCTAssertEqual(mix.preset, 5)
        XCTAssertEqual(mix.levels, [5,4,9,0,0,0,0])
        mix.preset = 0
        mix.configure(eq)
        XCTAssertTrue(eq.bypass)
        XCTAssertEqual(eq.globalGain, 0)
    }
    func testLibraryBackupMergeAndPrivacy() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        let target = root.appendingPathComponent("restore")
        try fm.createDirectory(at: target, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }
        let audio = Data("a test recording".utf8)
        let file = SHA256.hash(data: audio).map { String(format: "%02x", $0) }.joined() + ".wav"
        let song = Song(title: "Blue", artist: "Wave", file: file)
        let missing = Song(title: "Remote", artist: "Wave")
        let list = Playlist(name: "Night", songs: [song, missing, song], desktopLikes: true)
        let other = Playlist(name: "Local", songs: [missing])
        let old = Catalog(music: [song], lists: [list])
        let art = PlaylistCover.url(list).lastPathComponent
        for name in [file, file + ".jpg", art, "private.session", "folder.json"] {
            try audio.write(to: root.appendingPathComponent(name))
        }
        let url = root.appendingPathComponent("test.wavecopy")
        try LibraryBackup.create(from: old, folder: root, likes: [file, "unknown"], plays: [file:7, "unknown":4], at: url)
        let zip = try Archive(url: url, accessMode: .read)
        XCTAssertEqual(Set(zip.map(\.path)), ["library.json", file, file + ".jpg", art])
        let r = try LibraryBackup.restore(url, into: Catalog(lists:[other]), folder:target)
        XCTAssertEqual(r.catalog.lists, [other,list])
        XCTAssertEqual(r.catalog.music, [song])
        XCTAssertEqual(r.likes, [file])
        XCTAssertEqual(r.plays, [file:7])
        for name in [file,file+".jpg",art] { XCTAssertEqual(try Data(contentsOf:target.appendingPathComponent(name)),audio) }
        let newer = Data("new cover".utf8)
        try newer.write(to: target.appendingPathComponent(art))
        let repeated = try LibraryBackup.restore(url,into:r.catalog,folder:target)
        XCTAssertEqual(repeated.catalog.lists,r.catalog.lists)
        XCTAssertEqual(repeated.catalog.music,r.catalog.music)
        XCTAssertEqual(try Data(contentsOf:target.appendingPathComponent(art)),newer)
        let reopened = try JSONDecoder().decode(Catalog.self,from:Data(contentsOf:target.appendingPathComponent("library.json")))
        XCTAssertEqual(reopened.lists,[other,list])
        let suite = UUID().uuidString
        let defaults = try XCTUnwrap(UserDefaults(suiteName:suite))
        defer { defaults.removePersistentDomain(forName:suite) }
        var favorites = Favorites(store:defaults)
        favorites.toggle("local")
        favorites.mergeBackup(r.likes, catalog: reopened)
        XCTAssertEqual(Favorites(store:defaults).files, ["local",file])
    }

    func testBadLibraryBackupLeavesLocalFilesAlone() throws {
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at:root,withIntermediateDirectories:true)
        defer { try? fm.removeItem(at:root) }
        let current = root.appendingPathComponent("library.json")
        let before = Data("unchanged".utf8)
        try before.write(to:current)
        let name = String(repeating:"0",count:64) + ".mp3"
        for (i,key) in [name,"../library.json",name].enumerated() {
            let item = Song(title:"Test",artist:"Wave",file:key)
            let data = try JSONEncoder().encode(LibraryBackup(format:"osu-wave-local",version:1,
                catalog:Catalog(music:[item]),likes:[],plays:[:],covers:[]))
            let url = root.appendingPathComponent("\(i).wavecopy")
            do {
                let zip = try Archive(url:url,accessMode:.create)
                try zip.addEntry(with:"library.json",type:.file,uncompressedSize:Int64(data.count)) { _,_ in data }
                if i != 2 {
                    try zip.addEntry(with:key,type:.file,uncompressedSize:Int64(3)) { _,_ in Data([1,2,3]) }
                }
            }
            XCTAssertThrowsError(try LibraryBackup.restore(url,into: Catalog(),folder:root))
            XCTAssertEqual(try Data(contentsOf:current),before)
            XCTAssertFalse(fm.fileExists(atPath:root.appendingPathComponent(name).path))
            XCTAssertFalse(try fm.contentsOfDirectory(atPath:root.path).contains { $0.hasSuffix(".part") })
        }
    }

    @MainActor func testSharedDesignFiles() throws {
        for name in ["pc_stage", "pc_mobile", "pc_record", "pc_paper", "pc_gloss",
                     "classic_paper", "vinyl_paper", "classic_hero", "vinyl_hero", "player_dots",
                     "wave_logo", "record_base", "jacket_gloss", "glyph_gear", "glyph_play", "glyph_pause",
                     "glyph_repeat", "glyph_shuffle", "glyph_next", "glyph_library", "glyph_palette"] {
            let resource = name + ".png"
            let image = try XCTUnwrap(UIImage(named: resource, in: .main, compatibleWith: nil), resource)
            XCTAssertGreaterThan(image.size.width, 0)
        }
        XCTAssertNotNil(Bundle.main.url(forResource: "manrope", withExtension: "ttf"))
    }

    func testLibraryTabs() {
        let first = RestoreTrack(title: "Blue", artist: "A", hash: String(repeating: "a", count: 64),
                                 setId: 1, mapId: nil, popular: true)
        let second = RestoreTrack(title: "Sky", artist: "B", hash: String(repeating: "b", count: 64),
                                  setId: 2, mapId: nil)
        let library = [first, second]
        XCTAssertEqual(RestoreFilter.all.rows(library, query: "").map(\.id), [first.id, second.id])
        XCTAssertEqual(RestoreFilter.frequent.rows(library, query: "").map(\.id), [first.id])
        XCTAssertEqual(RestoreFilter.all.rows(library, query: " SKY ").map(\.id), [second.id])
        XCTAssertTrue(RestoreFilter.frequent.rows(library, query: "Sky").isEmpty)
        XCTAssertTrue(RestoreFilter.frequent.rows([second], query: "").isEmpty)
    }

    func testMirrorOrder() async throws {
        var batch = MirrorRestore.Batch()
        var attempts = [MirrorRestore.Source]()
        for _ in 0..<2 {
            _ = try await batch.choose { source in
                attempts.append(source)
                if source == .hinai { throw URLError(.timedOut) }
                return URL(fileURLWithPath: "/verified")
            }
        }
        XCTAssertEqual(attempts, [.hinai, .mino, .mino])
        do {
            _ = try await batch.choose { source in
                attempts.append(source)
                throw MirrorRestore.Failure.pause
            }
            XCTFail("Expected stop")
        } catch MirrorRestore.Failure.pause {}
        XCTAssertEqual(attempts.count, 4)
    }
    func testCloudLibraryEdits() throws {
        func song(_ n: Int) -> RestoreTrack {
            RestoreTrack(title:"Track",artist:"Wave",hash:String(repeating:"a",count:64),setId:n,mapId:nil)
        }
        let old = RoomLogin.Snapshot(owner:"user",revision:"before",songs:[song(1),song(2),song(3)])
        let update = RoomLogin.Change(revision:"after",base:"before",total:3,runs:[3,1,0,1,1,1],songs:[song(4)])
        XCTAssertEqual(try update.apply(to:old).map(\.setId),[3,4,1])
        XCTAssertThrowsError(try update.apply(to:nil))
        let empty = RoomLogin.Change(revision:"next",base:"before",total:0,runs:[],songs:[])
        XCTAssertTrue(try empty.apply(to:old).isEmpty)
        for bad in [[1],[Int.max,1],[0,1],[-1,1],[1,4],[1,0]] {
            let broken = RoomLogin.Change(revision:"next",base:"before",total:1,runs:bad,songs:[])
            XCTAssertThrowsError(try broken.apply(to:old))
        }
    }
    func testProfileSetsAndDifficulties() throws {
        let liked = Data(#"[{"id":42,"artist":"Artist","title":"A"},{"id":-5,"title":"B"}]"#.utf8)
        XCTAssertEqual(try ProfileMap.parse(liked, played: false).0.map(\.id), [42])
        let played = Data(#"[{"beatmapset":{"id":12,"title":"Map"}},{"beatmapset":{"id":12,"title":"Map"}},{"beatmapset":null}]"#.utf8)
        XCTAssertEqual(try ProfileMap.parse(played, played: true).0.map(\.id), [12])
        XCTAssertTrue(try ProfileMap.parse(played, played: false).0.isEmpty)
    }
    func testRestoreOnlyMatchingAudio() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let source = dir.appendingPathComponent("source.osz")
        let chart = Data("[General]\nAudioFilename: test.mp3\n[Metadata]\nBeatmapSetID:42\nBeatmapID:11\nTitle:Test".utf8)
        let data = Data("abc".utf8)
        let hash = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        do {
            let zip = try Archive(url: source, accessMode: .create)
            for (file, bytes) in [("map.osu",chart),("test.mp3",data),("extra.mp3",data),("extra.osuwave",data)] {
                try zip.addEntry(with: file, type: .file, uncompressedSize: Int64(bytes.count)) { start, length in
                    bytes.subdata(in: Int(start)..<(Int(start)+length))
                }
            }
        }
        func track(_ set: Int, _ map: Int, _ digest: String) -> RestoreTrack {
            RestoreTrack(title:"Test", artist:"Wave", hash:digest, setId:set, mapId:map)
        }
        XCTAssertThrowsError(try MirrorRestore.verifiedArchive(source,track(43,11,hash)))
        XCTAssertThrowsError(try MirrorRestore.verifiedArchive(source,track(42,10,hash)))
        XCTAssertThrowsError(try MirrorRestore.verifiedArchive(source,track(42,11,String(repeating:"0",count:64))))
        let result = try MirrorRestore.verifiedArchive(source,track(42,11,hash))
        defer { try? FileManager.default.removeItem(at: result) }
        let zip = try Archive(url: result, accessMode: .read)
        XCTAssertEqual(Set(zip.map(\.path)),Set(["map.osu","audio.mp3"]))
    }

    func testLiveMirrorImport() async throws {
        guard ProcessInfo.processInfo.environment["WAVE_LIVE_MIRROR"] == "1" else {
            throw XCTSkip("Set WAVE_LIVE_MIRROR=1 to download test map 320118")
        }
        let song = RestoreTrack(title: "No title", artist: "Reol",
            hash: "803069ccb748986cca6a00296dcb0eeabcdad1e9e37a39d4968d93bd294f9b30",
            setId: 320118, mapId: 713689)
        let fm = FileManager.default
        let root = fm.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try fm.createDirectory(at: root, withIntermediateDirectories: true)
        defer { try? fm.removeItem(at: root) }
        let session = URLSession(configuration: .ephemeral)
        defer { session.finishTasksAndInvalidate() }
        let (source, response) = try await session.download(for: MirrorRestore.request(for: song))
        defer { try? fm.removeItem(at: source) }
        XCTAssertEqual((response as? HTTPURLResponse)?.statusCode, 200)
        let verified = try MirrorRestore.verifiedArchive(source, song)
        defer { try? fm.removeItem(at: verified) }
        var library = Catalog()
        let index = root.appendingPathComponent("library.json")
        let skipped = try library.importBatch([verified], folder: root, destination: index) { _ in }
        XCTAssertEqual(skipped, 0)
        let saved = try JSONDecoder().decode(Catalog.self, from: Data(contentsOf: index))
        XCTAssertEqual(saved.music.count, 1)
        XCTAssertEqual(saved.music.first?.file, song.hash + ".mp3")
        let player = try AVAudioPlayer(contentsOf: root.appendingPathComponent(song.hash + ".mp3"))
        XCTAssertGreaterThan(player.duration, 30)
    }

    func testPrivateConnectInvitations() {
        let suffix = "/54000/" + String(repeating: "a", count: 64) + "/" + String(repeating: "b", count: 48)
        let invite = "osuwave://connect/192.168.1.9" + suffix
        XCTAssertEqual(PCInvite(invite)?.origin, "https://192.168.1.9:54000")
        for host in ["127.0.0.1", "localhost", "10.0.0.256", "8.8.8.8", "192.168.1.09", "100.128.1.1", "169.254.169.254"] {
            XCTAssertNil(PCInvite("osuwave://connect/" + host + suffix))
        }
        XCTAssertEqual(PCInvite(invite, remote: "audio.example.org")?.origin, "https://audio.example.org:54000")
        for remote in ["user@host", "host/path", "example.org:443", "server#frag", "server?x"] {
            XCTAssertNil(PCInvite(invite, remote: remote))
        }
        XCTAssertNil(PCInvite(invite + "?redirect"))
        XCTAssertNil(PCInvite(invite.replacingOccurrences(of: "54000", with: "0001")))
    }

    func testConnectCatalogBeforeEncoding() throws {
        let json = #"{"songs":[{"id":1,"title":"Sky","artist":"Wave","length":0,"bytes":7000}],"groups":[{"name":"Sky","ids":[1]}],"version":2,"rate":96}"#
        let list = try JSONDecoder().decode(PCList.self, from: Data(json.utf8))
        XCTAssertTrue(list.valid)
        XCTAssertEqual(list.version, 2)
        XCTAssertEqual(list.songs.first?.length, 0)
        let bad = json.replacingOccurrences(of: "7000", with: "-1")
        XCTAssertFalse(try JSONDecoder().decode(PCList.self, from: Data(bad.utf8)).valid)
    }

    func testDesktopTransfer() throws {
        let payload = """
        {"version":1,"format":"osu-wave-data","settings":{"language":"xx"},
        "lists":[{"name":"Mix","songs":[{"title":"Sky","artist":"Wave","setId":9,"mapId":3,"file":"not-local"}]}],
        "favorites":[{"title":"","artist":"","setId":9,"mapId":3}]}
        """
        var catalog = Catalog()
        catalog.lists = try Catalog.desktopBackup(Data(payload.utf8))
        XCTAssertEqual(catalog.lists.count, 2)
        XCTAssertNil(catalog.lists[0].songs.first?.file)
        XCTAssertTrue(catalog.matchedDesktopLikes().isEmpty)
        let portable = Data(payload.replacingOccurrences(of:"osu-wave-data", with:"osu!wave-library").utf8)
        XCTAssertEqual(try Catalog.desktopBackup(portable, library: true), catalog.lists)
        XCTAssertThrowsError(try Catalog.desktopBackup(portable))
        catalog.music = [Song(title:"Sky",artist:"Wave",setId:9,mapId:3,file:"one.wav")]
        let suite = UUID().uuidString
        let store = try XCTUnwrap(UserDefaults(suiteName:suite))
        defer { store.removePersistentDomain(forName:suite) }
        var favorites = Favorites(store:store)
        favorites.toggle("local.wav")
        favorites.mergeDesktop(catalog.matchedDesktopLikes())
        XCTAssertEqual(favorites.files, ["one.wav","local.wav"])
        favorites.toggle("one.wav")
        favorites.mergeDesktop(catalog.matchedDesktopLikes())
        XCTAssertEqual(Favorites(store:store).files, ["local.wav"])
    }

    func testPlayerLanguages() {
        XCTAssertEqual(WaveLanguage.resolve("system", preferred: "zh-Hans-CN"), "zh")
        XCTAssertEqual(WaveLanguage.resolve("system", preferred: "pt_BR"), "pt")
        XCTAssertEqual(WaveLanguage.resolve("system", preferred: "uk-UA"), "en")
        XCTAssertEqual(WaveLanguage.resolve("system", preferred: ["uk-UA","ru-RU","en"]), "ru")
        XCTAssertEqual(WaveLanguage.resolve("de", preferred: ["ru-RU","en"]), "de")
        XCTAssertEqual(WaveLanguage.resolve("de", preferred: "ru-RU"), "de")
        let expected = ["Language","Язык","言語","语言","Idioma","Langue","Idioma","Sprache"]
        XCTAssertEqual(WaveLanguage.options.map { WaveLanguage.label("Язык", "Language", language: $0.0) }, expected)
    }

    func testUpdateSelection() throws {
        let feed = Data("""
        [
          {"tag_name":"v2.727","draft":false,"assets":[{"name":"osu-wave-android-v2.727-99.apk","state":"uploaded"}]},
          {"tag_name":"v2.1","draft":false,"assets":[{"name":"osu-wave-ios-v2.1-49-unsigned.ipa","state":"uploaded"}]},
          {"tag_name":"v2.2","draft":true,"assets":[{"name":"osu-wave-ios-v2.2-52.ipa","state":"uploaded"}]},
          {"tag_name":"../bad","draft":false,"assets":[{"name":"osu-wave-ios-v2.2-53.ipa","state":"uploaded"}]}
        ]
        """.utf8)
        XCTAssertEqual(try MobileUpdate.latest(feed, after: 48)?.build, 49)
        XCTAssertNil(try MobileUpdate.latest(feed, after: 49))
    }

    func testOpeningFilesDuringStartupAndImport() {
        var queue = ImportQueue()
        let map = URL(fileURLWithPath: "/tmp/example.osz")
        let playlist = URL(fileURLWithPath: "/tmp/example.osuwave")
        queue.enqueue([map, URL(string: "osuwave://oauth/callback")!])
        XCTAssertTrue(queue.take(whenReady: false).isEmpty)
        queue.enqueue([map, playlist])
        XCTAssertEqual(queue.take(whenReady: true), [map, playlist])
        XCTAssertTrue(queue.take(whenReady: true).isEmpty)
        queue.enqueue([map])
        XCTAssertEqual(queue.take(whenReady: true), [map])
    }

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

    func testRoomTrackIDsDoNotResolveAmbiguousRecordings() throws {
        let a = Song(title: "A", artist: "Wave", setId: 7, mapId: 10, file: String(repeating:"a",count:64)+".wav")
        let b = Song(title: "B", artist: "Wave", setId: 7, mapId: 11, file: String(repeating:"b",count:64)+".wav")
        let index = RoomLibrary([a,b])
        XCTAssertEqual(index.resolve(try XCTUnwrap(b.sharedTrack)), b)
        XCTAssertNil(index.resolve(RoomTrack(setId:7,mapId:0,title:"A",artist:"Wave")))
        XCTAssertNil(index.resolve(RoomTrack(setId:7,mapId:99,title:"A",artist:"Wave")))
        XCTAssertNil(index.resolve(RoomTrack(setId:8,mapId:10,title:"A",artist:"Wave")))
        XCTAssertEqual(RoomLibrary([a]).resolve(RoomTrack(setId:7,mapId:0,title:"",artist:"")),a)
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
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString + ".osuwave")
        defer { try? FileManager.default.removeItem(at: url) }
        try data.write(to: url)
        var catalog = Catalog()
        try catalog.add(url, folder: url.deletingLastPathComponent())
        try catalog.add(url, folder: url.deletingLastPathComponent())
        XCTAssertEqual(catalog.lists, [mix])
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
        room.library = RoomLibrary()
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
        XCTAssertEqual(room.needed?.hash, frame.hash)
        // Import a re-encoded recording while the live frame is still current.
        room.library = RoomLibrary([song])
        XCTAssertFalse(room.missing)
        XCTAssertNil(room.needed)
        XCTAssertEqual(player.current,song)
        XCTAssertTrue(player.playing)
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
        let packed = try Data(contentsOf: url)
        let full = Catalog.ImportReport()
        var estimate = 0
        full.estimate = { estimate = $0 }
        full.available = { _ in (8 << 20) + wav.count - 1 }
        XCTAssertTrue(try Catalog.maps(url, folder: root, report: full).isEmpty)
        XCTAssertTrue(full.lowSpace)
        XCTAssertEqual(estimate, (8 << 20) + wav.count)
        XCTAssertEqual(full.skipped, 0)
        let stale = root.appendingPathComponent("wave-" + UUID().uuidString + ".part")
        let unrelated = root.appendingPathComponent("wave-unrelated.part")
        try Data().write(to: stale)
        try Data().write(to: unrelated)
        Catalog.cleanParts(in: root)
        XCTAssertFalse(FileManager.default.fileExists(atPath: stale.path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: unrelated.path))
        XCTAssertTrue(FileManager.default.fileExists(atPath: url.path))
        let bundle = root.appendingPathComponent("Maps.zip")
        do {
            let zip = try Archive(url: bundle, accessMode: .create)
            for (name, data) in [("broken.osz", Data("broken".utf8)), ("folder/one.OSZ", packed), ("copy.osz", packed)] {
                try zip.addEntry(with: name, type: .file, uncompressedSize: Int64(data.count)) { start, length in
                    data.subdata(in: Int(start)..<(Int(start)+length))
                }
            }
        }
        var library = Catalog()
        var known = Set<Song>()
        let report = Catalog.ImportReport()
        try library.add(bundle, folder: root, known: &known, report: report)
        XCTAssertEqual(report.skipped, 1)
        XCTAssertEqual(library.music.count, 1)
        try library.add(url, folder: root)
        try library.add(url, folder: root)
        XCTAssertEqual(library.music.count,1)
        let compact = root.appendingPathComponent("compact.zip")
        do {
            let zip = try Archive(url: compact, accessMode: .create)
            let metadata = Data("[General]\nAudioFilename: audio.m4a\nWaveCompact:1\n[Metadata]\nBeatmapSetID:73\nBeatmapID:74".utf8)
            let index = Data(#"{"format":"osu!wave-library","version":1,"lists":[{"name":"Sky","songs":[{"title":"Test","artist":"DJ","setId":73,"mapId":74}]}],"favorites":[]}"#.utf8)
            for (name, data) in [("catalog.waveindex",index),("01/map.osu",metadata),("01/audio.m4a",Data([1,2,3]))] {
                try zip.addEntry(with: name, type: .file, uncompressedSize: Int64(data.count)) { start, length in
                    data.subdata(in: Int(start)..<(Int(start)+length))
                }
            }
        }
        let existing = Catalog.ImportReport()
        existing.existing = Catalog.Index(library.music)
        XCTAssertTrue(try Catalog.maps(compact, folder: root, report: existing).isEmpty)
        XCTAssertEqual(existing.skipped, 0)
        XCTAssertEqual(existing.playlists.first?.name, "Sky")
        try FileManager.default.removeItem(at: compact)
        let nested = root.appendingPathComponent("Songs/Artist")
        try FileManager.default.createDirectory(at: nested, withIntermediateDirectories: true)
        try packed.write(to: nested.appendingPathComponent("duplicate.OSZ"))
        try packed.write(to: nested.appendingPathComponent("ignore.bin"))
        try packed.write(to: nested.appendingPathComponent(".hidden.osz"))
        let destination = root.appendingPathComponent("library.json")
        var steps = [String]()
        var fromFolder = Catalog()
        let skipped = try fromFolder.importBatch([root], folder: root, destination: destination) { steps.append($0) }
        XCTAssertEqual(skipped, 1)
        XCTAssertTrue(steps.contains { $0.hasPrefix("1/1 · 1/3 · 3/3 · ≈") })
        XCTAssertTrue(steps.last?.hasPrefix("1/1 · 3/3 · ≈") == true)
        var restored = try JSONDecoder().decode(Catalog.self, from: Data(contentsOf: destination))
        XCTAssertEqual(restored.music, library.music)
        let bookmark = try root.bookmarkData(options: [.minimalBookmark], includingResourceValuesForKeys: nil, relativeTo: nil)
        var resume = Catalog.FolderImport(bookmark: bookmark)
        resume.completed["/Mix.osz"] = try XCTUnwrap(Catalog.FolderImport.stamp(url))
        resume.completed["/Maps.zip"] = "outdated"
        let zipSize = try Data(contentsOf: bundle).count
        XCTAssertEqual(Catalog.FolderImport.estimate([url,bundle], root: root, saved: resume),
                       (8 << 20) + zipSize * 2)
        try resume.save(root)
        XCTAssertNotNil(try Catalog.FolderImport.pending(root))
        var resumedSteps = [String]()
        _ = try restored.importBatch([root], folder: root, destination: destination) { resumedSteps.append($0) }
        XCTAssertFalse(resumedSteps.contains { $0.hasPrefix("1/1 · 2/3") })
        XCTAssertTrue(resumedSteps.contains { $0.hasPrefix("1/1 · 1/3") })
        XCTAssertNil(try Catalog.FolderImport.load(root))
        let playlistData = Data(#"{"format":"osu!wave-playlist","version":1,"name":"Night","songs":[{"title":"Missing","artist":"Wave","setId":101},{"title":"Snow","artist":"Wave","setId":73,"mapId":74}]}"#.utf8)
        try playlistData.write(to: nested.appendingPathComponent("Night.osuwave"))
        let transfer = root.appendingPathComponent("Transfer.zip")
        do {
            let zip = try Archive(url: transfer, accessMode: .create)
            for (name, data) in [("broken.osuwave",Data("{}".utf8)), ("Lists/Night.OSUWAVE",playlistData), ("Maps/mix.osz",packed)] {
                try zip.addEntry(with: name, type: .file, uncompressedSize: Int64(data.count)) { start, length in
                    data.subdata(in: Int(start)..<(Int(start)+length))
                }
            }
        }
        var combined = Catalog()
        let combinedSkipped = try combined.importBatch([transfer], folder: root, destination: destination) { _ in }
        XCTAssertEqual(combinedSkipped, 1)
        XCTAssertEqual(combined.lists.count, 1)
        let links = try XCTUnwrap(combined.lists.first).songs.map(Catalog.Index(combined.music).resolve)
        XCTAssertEqual(links.count, 2)
        XCTAssertNil(links.first?.file)
        XCTAssertEqual(links.last?.file, library.music.first?.file)
        try FileManager.default.removeItem(at: transfer)
        _ = try restored.importBatch([root], folder: root, destination: destination) { _ in }
        XCTAssertEqual(restored.music, library.music)
        XCTAssertEqual(restored.lists, combined.lists)
        _ = try restored.importBatch([root], folder: root, destination: destination) { _ in }
        XCTAssertEqual(restored.lists, combined.lists)
        let checkpoint = root.appendingPathComponent("checkpoint.json")
        var partial = Catalog()
        var savedBeforeLastFile = false
        let many = Array(repeating: url, count: 51)
        _ = try partial.importBatch(many, folder: root, destination: checkpoint) { step in
            if step == "51/51", let data = try? Data(contentsOf: checkpoint) {
                savedBeforeLastFile = (try? JSONDecoder().decode(Catalog.self, from: data))?.music == library.music
            }
        }
        XCTAssertTrue(savedBeforeLastFile)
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
