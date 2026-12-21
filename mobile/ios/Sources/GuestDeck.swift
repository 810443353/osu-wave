import AVFoundation

// The regular queue and the room listener own separate instances. Both run
// the same pitch and EQ chain, but only the local queue advances on completion.
final class GuestDeck {
    private let file: AVAudioFile
    private let engine = AVAudioEngine()
    private let node = AVAudioPlayerNode()
    private let pitch = AVAudioUnitTimePitch()
    private let eq = AVAudioUnitEQ(numberOfBands: PlaybackMix.bands.count)
    private var generation = 0
    var onFinish: (() -> Void)?
    func configure(_ mix: PlaybackMix, volume: Float) {
        mix.configure(eq, sampleRate: sampleRate)
        node.volume = volume
    }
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

    init(_ url: URL, duration: Double? = nil) throws {
        file = try AVAudioFile(forReading: url)
        let format = file.processingFormat
        guard (1...2).contains(format.channelCount), format.sampleRate > 0,
              file.length > 0, file.length <= Int64(UInt32.max),
              duration.map({ abs(Double(file.length) / format.sampleRate - $0) <= 0.25 }) ?? true else { throw Catalog.Problem.invalid }
        engine.attach(node)
        engine.attach(pitch)
        engine.connect(node, to: pitch, format: format)
        engine.attach(eq)
        engine.connect(pitch, to: eq, format: format)
        engine.connect(eq, to: engine.mainMixerNode, format: format)
    }
    deinit { engine.stop() }

    @discardableResult
    func setRate(_ speed: Double, preserve: Bool, tone: Int = 0) -> Bool {
        let cents = Float(max(-2400, min(2400, Double(tone) * 100 + (preserve ? 0 : 1200 * log2(speed)))))
        let modified = rate != speed || pitch.pitch != cents
        if modified {
            rate = speed
            pitch.rate = Float(rate)
            pitch.pitch = cents
        }
        let bypass = rate == 1 && cents == 0
        if pitch.bypass != bypass { pitch.bypass = bypass }
        return modified
    }
    // Only reschedule after an actual seek, a play/pause change or drift.
    func sync(_ frame: RoomFrame, position: Double, held: Bool) throws -> Bool {
        let target = min(length, max(0, position))
        let play = frame.playing && !held && target < length
        let modified = setRate(frame.rate, preserve: frame.preserve, tone: frame.tone)
        let drift = abs(target - elapsed)
        guard play != playing || drift > (play ? 0.23 : 0.015) || (!play && node.isPlaying) else { return modified }
        try move(to: target, play: play)
        return true
    }
    func pause() {
        start = elapsed
        generation += 1
        node.stop()
        engine.pause()
    }
    func move(to position: Double, play: Bool) throws {
        generation += 1
        let epoch = generation
        node.stop()
        start = min(length, max(0, position))
        guard play else { engine.pause(); return }
        if start >= length { start = 0 }
        if !engine.isRunning {
            let session = AVAudioSession.sharedInstance()
            try session.setCategory(.playback)
            try session.setActive(true)
            try engine.start()
        }
        let first = min(file.length-1, AVAudioFramePosition(start * sampleRate))
        node.scheduleSegment(file, startingFrame: first, frameCount: AVAudioFrameCount(file.length-first),
                             at: nil, completionCallbackType: .dataPlayedBack) { [weak self] _ in
            DispatchQueue.main.async {
                guard let self, self.generation == epoch else { return }
                self.onFinish?()
            }
        }
        node.play()
    }
}
