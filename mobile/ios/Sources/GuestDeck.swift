import AVFoundation

// The regular player stays paused with its queue intact. Only an accepted
// listener with an exact local recording needs this streaming decoder.
final class GuestDeck {
    private let file: AVAudioFile
    private let engine = AVAudioEngine()
    private let node = AVAudioPlayerNode()
    private let pitch = AVAudioUnitTimePitch()
    private var start = 0.0
    private(set) var rate = 1.0
    private var sampleRate: Double { file.processingFormat.sampleRate }
    var length: Double { Double(file.length) / sampleRate }
    var playing: Bool { engine.isRunning && node.isPlaying }
    var elapsed: Double {
        guard playing, let time = node.lastRenderTime, let offset = node.playerTime(forNodeTime: time),
              offset.sampleRate > 0 else { return start }
        return min(length, start + max(0, Double(offset.sampleTime) / offset.sampleRate))
    }

    init(_ url: URL, duration: Double) throws {
        file = try AVAudioFile(forReading: url)
        let format = file.processingFormat
        guard (1...2).contains(format.channelCount), format.sampleRate > 0,
              file.length > 0, file.length <= Int64(UInt32.max),
              abs(Double(file.length) / format.sampleRate - duration) <= 0.25 else { throw Catalog.Problem.invalid }
        engine.attach(node)
        engine.attach(pitch)
        engine.connect(node, to: pitch, format: format)
        engine.connect(pitch, to: engine.mainMixerNode, format: format)
    }
    deinit { engine.stop() }

    // Only reschedule after an actual seek, a play/pause change or drift.
    func sync(_ frame: RoomFrame, position: Double, held: Bool) throws -> Bool {
        let target = min(length, max(0, position))
        let play = frame.playing && !held && target < length
        let cents = Float(max(-2400, min(2400, Double(frame.tone) * 100 + (frame.preserve ? 0 : 1200 * log2(frame.rate)))))
        let modified = rate != frame.rate || pitch.pitch != cents
        if modified {
            rate = frame.rate
            pitch.rate = Float(rate)
            pitch.pitch = cents
        }
        let bypass = rate == 1 && cents == 0
        if pitch.bypass != bypass { pitch.bypass = bypass }
        let drift = abs(target - elapsed)
        guard play != playing || drift > (play ? 0.23 : 0.015) || (!play && node.isPlaying) else { return modified }
        node.stop()
        start = target
        if !play {
            engine.pause()
            return true
        }
        if !engine.isRunning {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback)
            try session.setActive(true)
            try engine.start()
        }
        let first = min(file.length-1, AVAudioFramePosition(target * sampleRate))
        node.scheduleSegment(file, startingFrame: first, frameCount: AVAudioFrameCount(file.length-first), at: nil, completionHandler: nil)
        node.play()
        return true
    }
}
