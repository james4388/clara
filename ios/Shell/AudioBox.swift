import AVFoundation

/// The app's piano sound and the microphone, in one audio engine so they do not fight over the session.
final class AudioBox {
    var onMic: ((_ rate: Double, _ pcm: Data) -> Void)?
    var onMicState: ((_ state: String, _ headphones: Bool, _ error: String) -> Void)?
    var volume: Float = 0.8 { didSet { mixer.set(volume: volume) } }
    var pedal = false { didSet { mixer.set(pedal: pedal) } }

    private let engine = AVAudioEngine()
    private let mixer = VoiceMixer()
    private var node: AVAudioSourceNode?
    private var micOn = false
    private var sink: AVAudioSinkNode?
    private var watchers: [NSObjectProtocol] = []

    init() {
        let center = NotificationCenter.default
        watchers.append(center.addObserver(forName: .AVAudioEngineConfigurationChange, object: engine, queue: .main) { [weak self] _ in self?.restart() })
        watchers.append(center.addObserver(forName: AVAudioSession.interruptionNotification, object: nil, queue: .main) { [weak self] n in
            if (n.userInfo?[AVAudioSessionInterruptionTypeKey] as? UInt) == AVAudioSession.InterruptionType.ended.rawValue { self?.restart() }
        })
        watchers.append(center.addObserver(forName: AVAudioSession.routeChangeNotification, object: nil, queue: .main) { [weak self] _ in
            guard let self, self.micOn else { return }
            self.onMicState?("on", self.headphones, "")
        })
    }

    private var headphones: Bool {
        let kinds: [AVAudioSession.Port] = [.headphones, .bluetoothA2DP, .bluetoothLE]
        return AVAudioSession.sharedInstance().currentRoute.outputs.contains { kinds.contains($0.portType) }
    }

    // MARK: Engine

    private func run() {
        guard !engine.isRunning else { return }
        let session = AVAudioSession.sharedInstance()
        do {
            if micOn {
                // Measurement mode switches off the voice clean-up that would mangle a piano.
                try session.setCategory(.playAndRecord, mode: .measurement, options: [.defaultToSpeaker, .allowBluetoothA2DP, .mixWithOthers])
            } else {
                try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
            }
            try? session.setPreferredIOBufferDuration(0.006)
            try session.setActive(true)
        } catch { if micOn { onMicState?("failed", false, error.localizedDescription) } }

        if node == nil {
            let rate = session.sampleRate > 0 ? session.sampleRate : 48000
            mixer.rate = rate
            let format = AVAudioFormat(standardFormatWithSampleRate: rate, channels: 1)!
            let mix = mixer
            let source = AVAudioSourceNode(format: format) { _, stamp, frames, list -> OSStatus in
                let out = UnsafeMutableAudioBufferListPointer(list)
                guard let data = out[0].mData?.assumingMemoryBound(to: Float.self) else { return noErr }
                mix.render(into: data, frames: Int(frames), host: stamp.pointee.mHostTime)
                return noErr
            }
            engine.attach(source)
            engine.connect(source, to: engine.mainMixerNode, format: format)
            node = source
        }
        if micOn && sink == nil {
            let input = engine.inputNode
            let format = input.outputFormat(forBus: 0)
            guard format.sampleRate > 0, format.channelCount > 0 else { onMicState?("failed", false, "No microphone"); return }
            // A sink hands over sound every few milliseconds. A tap would wait for about a tenth of a second.
            let block = MicBlock(size: 1024) { [weak self] pcm in
                DispatchQueue.main.async { self?.onMic?(format.sampleRate, pcm) }
            }
            let node = AVAudioSinkNode { _, frames, list -> OSStatus in
                let buffers = UnsafeMutableAudioBufferListPointer(UnsafeMutablePointer(mutating: list))
                if let x = buffers[0].mData?.assumingMemoryBound(to: Float.self) { block.take(x, Int(frames)) }
                return noErr
            }
            engine.attach(node)
            engine.connect(input, to: node, format: format)
            sink = node
        }
        engine.prepare()
        do { try engine.start() } catch { if micOn { onMicState?("failed", false, error.localizedDescription) } }
    }

    private func restart() {
        engine.stop()
        if let sink { engine.detach(sink); self.sink = nil }
        if let node { engine.detach(node); self.node = nil }
        run()
    }

    // MARK: Microphone

    func startMic() {
        let answer: (Bool) -> Void = { [weak self] ok in
            DispatchQueue.main.async {
                guard let self else { return }
                guard ok else { self.onMicState?("denied", false, ""); return }
                self.micOn = true
                self.restart()
                if self.engine.isRunning { self.onMicState?("on", self.headphones, "") }
            }
        }
        if #available(iOS 17.0, *) { AVAudioApplication.requestRecordPermission(completionHandler: answer) }
        else { AVAudioSession.sharedInstance().requestRecordPermission(answer) }
    }
    func stopMic() { micOn = false; restart(); onMicState?("off", false, "") }

    // MARK: Piano

    func load(pitch: Int, mp3: Data) {
        run()
        DispatchQueue.global(qos: .userInitiated).async { [mixer] in
            let url = FileManager.default.temporaryDirectory.appendingPathComponent("fb-\(pitch).mp3")
            guard (try? mp3.write(to: url)) != nil, let file = try? AVAudioFile(forReading: url),
                  let buffer = AVAudioPCMBuffer(pcmFormat: file.processingFormat, frameCapacity: AVAudioFrameCount(file.length)),
                  (try? file.read(into: buffer)) != nil, let x = buffer.floatChannelData?[0] else { return }
            mixer.add(pitch: pitch, samples: Array(UnsafeBufferPointer(start: x, count: Int(buffer.frameLength))), rate: file.processingFormat.sampleRate)
            try? FileManager.default.removeItem(at: url)
        }
    }
    func play(pitch: Int, velocity: Float, wait: Double, duration: Double) { run(); mixer.start(pitch: pitch, velocity: velocity, waitMs: wait, durationMs: duration) }
    func release(pitch: Int) { mixer.release(pitch: pitch) }
    func click(accent: Bool, wait: Double) { run(); mixer.click(accent: accent, waitMs: wait) }
    func quiet() { mixer.quiet() }
}

/// Gathers microphone samples into even blocks of 16-bit sound.
private final class MicBlock {
    private var data: [Int16]
    private var count = 0
    private let done: (Data) -> Void
    init(size: Int, done: @escaping (Data) -> Void) { data = [Int16](repeating: 0, count: size); self.done = done }
    func take(_ x: UnsafePointer<Float>, _ n: Int) {
        for i in 0..<n {
            data[count] = Int16(max(-1, min(1, x[i])) * 32767)
            count += 1
            if count == data.count { count = 0; done(data.withUnsafeBufferPointer { Data(buffer: $0) }) }
        }
    }
}
