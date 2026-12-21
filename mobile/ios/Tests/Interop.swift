// Command-line fixture. The app never includes this test, fake users or endpoint.
import Foundation

@main struct Interop {
    static func main() {
        let host = CommandLine.arguments[1] == "host"
        let endpoint = URL(string:CommandLine.arguments[2])!
        precondition(endpoint.host == "127.0.0.1" ||
            (CommandLine.arguments.contains("--live-room") && endpoint.absoluteString == "wss://connect.osuwave.app/api/room"))
        let me = RoomMember(id:11,username:"Phone Test")
        let room = RoomWire(host:host,invitation:CommandLine.arguments[3],profile:me,endpoint:endpoint)!
        var playing = false, started = false, second = false, done = false
        let sha = String(repeating:"a",count:64)
        let track = RoomTrack(setId:2,mapId:0,title:"空",artist:"Wave")
        room.snapshot = { RoomFrame(song:track,hash:sha,duration:50,time:playing ? 10 : 4,playing:playing) }
        room.changed = {
            switch room.phase {
            case .request:
                precondition(host && room.digits.count == 6 && room.other?.id == 12)
                room.accept()
            case .pending:
                precondition(!host && room.other?.id == 12 && !room.skip(1))
            case .live:
                print("live")
                fflush(stdout)
                if host { room.permit = true }
            case .ended:
                precondition(done)
                exit(0)
            case .failed, .expired: exit(2)
            default: break
            }
        }
        var picked = false
        room.selectTrack = { ref in
            precondition(host && !picked && ref.setId == 3 && ref.mapId == 4)
            picked = true
            print("picked")
            fflush(stdout)
            return true
        }
        room.step = { delta in
            precondition(host && picked && !done && delta == 1)
            playing = true
            room.permit = false
            room.pulse()
            done = true
        }
        room.follow = { f,_,allowed in
            guard let f else { return }
            precondition(!host && f.song == track && f.hash == sha)
            if !started {
                precondition(!allowed && !room.skip(1) && !room.pick(track) && f.time == 4 && !f.playing)
                started = true
                print("received")
                fflush(stdout)
            } else if allowed && !second {
                precondition(room.pick(RoomTrack(setId:3,mapId:4,title:"",artist:"")))
                DispatchQueue.main.asyncAfter(deadline:.now()+0.85) { precondition(room.skip(-1)) }
                second = true
            } else if second && !allowed {
                precondition(!room.skip(-1) && f.playing && f.time >= 10)
                done = true
                print("finished")
                fflush(stdout)
            }
        }
        room.start()
        DispatchQueue.main.asyncAfter(deadline:.now()+32) { print(room.phase); exit(3) }
        RunLoop.main.run()
    }
}
