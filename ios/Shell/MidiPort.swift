import CoreMIDI
import Foundation

/// Every connected piano, by Bluetooth, USB or network. New ones are picked up as they appear.
final class MidiPort {
    var onEvent: ((_ status: UInt8, _ d1: UInt8, _ d2: UInt8, _ agoMs: Double) -> Void)?
    /// The pianos heard from, and how many of them can be played by the app.
    var onSources: ((_ names: [String], _ outs: Int) -> Void)?
    private var client = MIDIClientRef()
    private var input = MIDIPortRef()
    private var output = MIDIPortRef()
    private var joined = Set<MIDIEndpointRef>()
    private var targets: [MIDIEndpointRef] = []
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
        var pianos = Set<MIDIDeviceRef>()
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
            if let piano = owner(of: source) { pianos.insert(piano) }
            names.append(name)
        }
        joined = now
        // Play only on the pianos heard from, and on one way in of each. Other apps can offer an instrument too, and a
        // piano with two ways in would strike every note twice.
        targets = []
        for i in 0..<MIDIGetNumberOfDestinations() {
            let target = MIDIGetDestination(i)
            guard target != 0, let piano = owner(of: target), pianos.contains(piano) else { continue }
            pianos.remove(piano)
            targets.append(target)
        }
        if targets.isEmpty {
            // Ways in and out that are not listed under one device: go by the name.
            for i in 0..<MIDIGetNumberOfDestinations() {
                let target = MIDIGetDestination(i)
                guard target != 0, let name = text(target, kMIDIPropertyDisplayName), names.contains(name) else { continue }
                targets.append(target)
                break
            }
        }
        onSources?(names, targets.count)
    }

    private func owner(of endpoint: MIDIEndpointRef) -> MIDIDeviceRef? {
        var entity = MIDIEntityRef()
        guard MIDIEndpointGetEntity(endpoint, &entity) == noErr else { return nil }
        var device = MIDIDeviceRef()
        guard MIDIEntityGetDevice(entity, &device) == noErr else { return nil }
        return device
    }

    /// One or more messages for the pianos, each a status and its one or two values.
    func send(_ bytes: [UInt8]) {
        var words: [UInt32] = []
        var i = 0
        while i < bytes.count {
            let status = bytes[i]
            let kind = status & 0xf0
            let length = kind == 0xc0 || kind == 0xd0 ? 2 : 3
            guard status >= 0x80, status < 0xf0, i + length <= bytes.count else { break }
            // Built in steps: one long expression can defeat the compiler's type checker.
            var word: UInt32 = 0x2000_0000
            word |= UInt32(status) << 16
            word |= UInt32(bytes[i + 1]) << 8
            if length == 3 { word |= UInt32(bytes[i + 2]) }
            words.append(word)
            i += length
        }
        // A packet holds 64 words. The page sends at most 30 at a time.
        guard !words.isEmpty, words.count <= 64 else { return }
        var list = MIDIEventList()
        withUnsafeMutablePointer(to: &list) { events in
            let packet = MIDIEventListInit(events, ._1_0)
            _ = MIDIEventListAdd(events, MemoryLayout<MIDIEventList>.size, packet, 0, words.count, words)
            for target in targets { MIDISendEventList(output, target, events) }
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
