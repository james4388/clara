import Foundation
import UniformTypeIdentifiers

/// Song files handed over by other apps: tapped in Files, or sent from the share sheet.
/// They are read one after the other, away from the screen, and wait until the page can take them.
/// Everything here but `read` and `tidy` happens on the main thread.
final class FileDoor {
    var send: (([String: Any]) -> Void)?
    private let reading = DispatchQueue(label: "clara.files", qos: .userInitiated)
    private var toCome = 0
    private var ready = false
    private var waiting: [[String: Any]] = []

    /// Whether this install tells the iPad that it opens files at all. The song list shows it, to find trouble with.
    static var isListed: Bool { Bundle.main.object(forInfoDictionaryKey: "CFBundleDocumentTypes") != nil }
    /// What the iPad takes a .mid file for. Another app may have given it a name of its own.
    static var kindOfMid: String { UTType(filenameExtension: "mid")?.identifier ?? "" }

    func take(_ url: URL) {
        guard url.isFileURL else { return }
        toCome += 1
        // A file in iCloud or in another app's folder is lent to Clara, and has to be given back.
        let lent = url.startAccessingSecurityScopedResource()
        reading.async {
            let data = FileDoor.read(url)
            if lent { url.stopAccessingSecurityScopedResource() }
            FileDoor.tidy(url)
            DispatchQueue.main.async { self.came(url.lastPathComponent, data) }
        }
    }

    func pageIsReady() {
        ready = true
        let all = waiting
        waiting = []
        for message in all { send?(message) }
    }

    func pageIsGone() { ready = false }

    private func came(_ name: String, _ data: Data?) {
        toCome -= 1
        var message: [String: Any] = ["type": "open", "name": name, "left": toCome]
        if let data = data { message["data"] = data.base64EncodedString() } // without it the page says that the file could not be opened
        if ready { send?(message) } else { waiting.append(message) }
    }

    /// Waits for a file that is still in iCloud. Larger than 30 MB is not a song.
    private static func read(_ url: URL) -> Data? {
        var data: Data?
        NSFileCoordinator().coordinate(readingItemAt: url, options: .withoutChanges, error: nil) { place in
            let size = (try? place.resourceValues(forKeys: [.fileSizeKey]))?.fileSize ?? 0
            if size <= 30 << 20 { data = try? Data(contentsOf: place) }
        }
        return data
    }

    /// Some apps send a copy, which the system puts in Clara's own Inbox folder. The song is kept elsewhere, so the copy goes.
    private static func tidy(_ url: URL) {
        let file = url.resolvingSymlinksInPath()
        let home = URL(fileURLWithPath: NSHomeDirectory(), isDirectory: true).resolvingSymlinksInPath()
        guard file.path.hasPrefix(home.path + "/"), file.deletingLastPathComponent().lastPathComponent.hasSuffix("Inbox") else { return }
        try? FileManager.default.removeItem(at: file)
    }
}
