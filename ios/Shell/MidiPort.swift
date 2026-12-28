import CoreMIDI
import Foundation

/// Every connected piano, by Bluetooth, USB or network. New ones are picked up as they appear.
final class MidiPort {
    var onEvent: ((_ status: UInt8, _ d1: UInt8, _ d2: UInt8, _ agoMs: Double) -> Void)?
    var onSources: (([String]) -> Void)?
    private var client = MIDIClientRef()
    private var input = MIDIPortRef()
    private var output = MIDIPortRef()
    private var joined = Set<MIDIEndpointRef>()
    private var started = false

    func start() {
        guard !started else { rescan(); return }
        started = true
        MIDIClientCreateWithBlock("Clara" as CFString, &client) { [weak self] note in
            guard note.pointee.messageID == .msgSetupChanged else { return }
            DispatchQueue.main.async { self?.rescan() }
        }
        MIDIInputPortCreateWithProtocol(client, "In" as CFString, ._1_0, &input) { [weak self] list, _ in self?.read(list) }
        MIDIOutputPortCreate(client, "Out" as CFString, &output)
        rescan()
    }

    func rescan() {
        var names: [String] = []
        var now = Set<MIDIEndpointRef>()
        for i in 0..<MIDIGetNumberOfSources() {
            let source = MIDIGetSource(i)
            guard source != 0, text(source, kMIDIPropertyDisplayName) != nil else { continue }
            var offline: Int32 = 0
            MIDIObjectGetIntegerProperty(source, kMIDIPropertyOffline, &offline)
            if offline != 0 { continue }
            let name = text(source, kMIDIPropertyDisplayName) ?? "Piano"
            // The system's own network session is always listed and is not a piano.
            if name.hasPrefix("Session ") || name.hasPrefix("Network Session") { continue }
            if !joined.contains(source) { MIDIPortConnectSource(input, source, nil) }
            now.insert(source)
            names.append(name)
        }
        joined = now
        onSources?(names)
    }

    func send(_ bytes: [UInt8]) {
        guard bytes.count >= 2 else { return }
        // Built in steps: one long expression can defeat the compiler's type checker.
        var word: UInt32 = 0x2000_0000
        word |= UInt32(bytes[0]) << 16
        word |= UInt32(bytes[1]) << 8
        if bytes.count > 2 { word |= UInt32(bytes[2]) }
        var list = MIDIEventList()
        withUnsafeMutablePointer(to: &list) { events in
            let packet = MIDIEventListInit(events, ._1_0)
            _ = MIDIEventListAdd(events, MemoryLayout<MIDIEventList>.size, packet, 0, 1, &word)
            for i in 0..<MIDIGetNumberOfDestinations() { MIDISendEventList(output, MIDIGetDestination(i), events) }
        }
    }

    private func read(_ list: UnsafePointer<MIDIEventList>) {
        let now = mach_absolute_time()
        for packet in list.unsafeSequence() {
            let stamp = packet.pointee.timeStamp
            let ago = stamp == 0 || stamp > now ? 0 : Self.ms(now - stamp)
            let count = Int(packet.pointee.wordCount)
            let words = UnsafeRawPointer(packet).advanced(by: MemoryLayout<MIDIEventPacket>.offset(of: \.words)!).assumingMemoryBound(to: UInt32.self)
            var i = 0
            for k in 0..<count {
                if i > 0 { i -= 1; continue }
                let word = words[k]
                let kind = word >> 28
                // Skip the tail of longer messages.
                if kind == 0x3 || kind == 0x4 { i = 1; continue }
                if kind == 0x5 { i = 3; continue }
                guard kind == 0x2 else { continue }
                let status = UInt8((word >> 16) & 0xff), d1 = UInt8((word >> 8) & 0x7f), d2 = UInt8(word & 0x7f)
                DispatchQueue.main.async { self.onEvent?(status, d1, d2, ago) }
            }
        }
    }

    private static let base: mach_timebase_info_data_t = { var t = mach_timebase_info_data_t(); mach_timebase_info(&t); return t }()
    private static func ms(_ ticks: UInt64) -> Double { Double(ticks) * Double(base.numer) / Double(base.denom) / 1_000_000 }

    private func text(_ object: MIDIObjectRef, _ key: CFString) -> String? {
        var value: Unmanaged<CFString>?
        guard MIDIObjectGetStringProperty(object, key, &value) == noErr, let value else { return nil }
        return value.takeRetainedValue() as String
    }
}
