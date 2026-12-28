import Foundation
import os

/// A small sampler: plays recorded piano notes at other pitches, with exact start times.
/// Called from the audio thread, so it only takes a short lock and never allocates while rendering.
final class VoiceMixer {
    private final class Sample {
        let pitch: Int, data: [Float], rate: Double
        init(pitch: Int, data: [Float], rate: Double) { self.pitch = pitch; self.data = data; self.rate = rate }
    }
    private struct Voice {
        var sample: Sample?
        var pitch = -1
        var at = 0.0            // read position
        var step = 1.0
        var gain: Float = 0
        var low: Float = 0      // one-pole tone filter
        var tone: Float = 1
        var delay = 0           // frames until it starts
        var left = Int.max      // frames until release
        var fade: Float = 1
        var falling = false
        var click = false
        var phase = 0.0
    }

    var rate = 48000.0
    private var samples: [Sample] = []
    private var voices = [Voice](repeating: Voice(), count: 64)
    private let lock = OSAllocatedUnfairLock()
    private var volume: Float = 0.8
    private var pedal = false

    private func locked(_ body: () -> Void) { lock.lock(); body(); lock.unlock() }

    func set(volume v: Float) { locked { volume = v } }
    func set(pedal down: Bool) { locked { pedal = down } }
    func add(pitch: Int, samples data: [Float], rate: Double) { let s = Sample(pitch: pitch, data: data, rate: rate); locked { samples.append(s) } }

    func start(pitch: Int, velocity: Float, waitMs: Double, durationMs: Double) {
        locked {
            guard let s = samples.min(by: { abs($0.pitch - pitch) < abs($1.pitch - pitch) }) else { return }
            var v = Voice()
            v.sample = s
            v.pitch = pitch
            let shift: Double = pow(2.0, Double(pitch - s.pitch) / 12)
            v.step = shift * s.rate / rate
            v.gain = pow(max(0.05, velocity), 1.5) * 1.1
            let bright: Float = 0.88 * velocity * velocity, high: Float = Float(pitch) / 400
            v.tone = min(1, 0.12 + bright + high)
            v.delay = Int(waitMs / 1000 * rate)
            v.left = durationMs > 0 ? v.delay + Int(durationMs / 1000 * rate) : Int.max
            place(v)
        }
    }
    func click(accent: Bool, waitMs: Double) {
        locked {
            var v = Voice()
            v.click = true
            v.step = 2 * .pi * (accent ? 1760 : 1175) / rate
            v.gain = accent ? 0.45 : 0.28
            v.delay = Int(waitMs / 1000 * rate)
            v.left = v.delay + Int(0.004 * rate)
            place(v)
        }
    }
    private func place(_ v: Voice) {
        if let i = voices.firstIndex(where: { $0.sample == nil && !$0.click }) { voices[i] = v; return }
        // All busy: take the one that has played longest.
        if let i = voices.indices.max(by: { voices[$0].at < voices[$1].at }) { voices[i] = v }
    }
    func release(pitch: Int) { locked { for i in voices.indices where voices[i].pitch == pitch && voices[i].left == Int.max { voices[i].left = 0 } } }
    func quiet() { locked { for i in voices.indices { if voices[i].delay > 0 { voices[i] = Voice() } else { voices[i].left = 0; voices[i].falling = true } } } }

    func render(into out: UnsafeMutablePointer<Float>, frames: Int, host: UInt64) {
        for i in 0..<frames { out[i] = 0 }
        lock.lock()
        let drop = Float(exp(-1 / (0.09 * rate))), snap = Float(exp(-1 / (0.012 * rate)))
        for n in voices.indices {
            if voices[n].sample == nil && !voices[n].click { continue }
            var v = voices[n]
            if v.click {
                for i in 0..<frames {
                    if v.delay > 0 { v.delay -= 1; v.left -= 1; continue }
                    if v.left <= 0 { v.fade *= snap } else { v.left -= 1 }
                    out[i] += Float(sin(v.phase)) * v.gain * v.fade
                    v.phase += v.step
                }
                voices[n] = v.fade < 0.001 ? Voice() : v
                continue
            }
            let s = v.sample!
            let count = s.data.count
            var over = false
            s.data.withUnsafeBufferPointer { x in
                for i in 0..<frames {
                    if v.delay > 0 { v.delay -= 1; if v.left != Int.max { v.left -= 1 }; continue }
                    if v.left <= 0 { if v.falling || !pedal { v.falling = true; v.fade *= drop } } else if v.left != Int.max { v.left -= 1 }
                    let j = Int(v.at)
                    if j + 1 >= count || v.fade < 0.0006 { over = true; break }
                    let f = Float(v.at - Double(j))
                    let y = x[j] + (x[j + 1] - x[j]) * f
                    v.low += (y - v.low) * v.tone
                    out[i] += v.low * v.gain * v.fade
                    v.at += v.step
                }
            }
            voices[n] = over ? Voice() : v
        }
        let level = volume
        lock.unlock()
        // Soft limit, so thick chords do not crackle.
        for i in 0..<frames { let y = out[i] * level; out[i] = y / (1 + abs(y) * 0.45) }
    }
}
