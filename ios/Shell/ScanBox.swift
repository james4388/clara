import CryptoKit
import Foundation

/// Keeps the sheet reader's files for scanning. They are fetched once, from their author's releases, after the
/// player says yes, and checked against their known fingerprints. The page runs them itself.
/// Leave this file out, with the lines marked `scan` in WebScreen.swift, for an app without scanning.
final class ScanBox: NSObject, URLSessionDownloadDelegate {
    /// Answers for the page. Called on the main thread.
    var send: ([String: Any]) -> Void = { _ in }

    private struct Item { let name: String; let url: URL; let bytes: Int64; let sum: String }
    private static let names = ["seg", "enc", "dec"]
    private static let source = "https://github.com/liebharc/homr/releases/download/"
    private var session: URLSession?
    private var items: [Item] = []
    private var before: Int64 = 0
    private var told: Int64 = 0

    private var folder: URL {
        let base = FileManager.default.urls(for: .applicationSupportDirectory, in: .userDomainMask)[0]
        return base.appendingPathComponent("scan", isDirectory: true)
    }
    private func place(_ name: String) -> URL { folder.appendingPathComponent(name + ".zip") }
    private var complete: Bool { Self.names.allSatisfy { FileManager.default.fileExists(atPath: place($0).path) } }

    /// The file behind an address like /scan/seg.zip.
    func file(_ path: String) -> URL? {
        if path == "/scan/ort.wasm.gz" { return Bundle.main.url(forResource: "ort.wasm", withExtension: "gz") ?? packaged }
        for name in Self.names where path == "/scan/\(name).zip" { return place(name) }
        return nil
    }
    private var packaged: URL? {
        #if SWIFT_PACKAGE
        return Bundle.module.url(forResource: "ort.wasm", withExtension: "gz")
        #else
        return nil
        #endif
    }

    /// Returns whether the message was for this part.
    func take(_ cmd: String, _ m: [String: Any]) -> Bool {
        switch cmd {
        case "scan.state": send(["type": "scan", "ready": complete])
        case "scan.get": fetch(m["files"] as? [[String: Any]] ?? [])
        case "scan.stop": stop()
        case "scan.drop":
            stop()
            try? FileManager.default.removeItem(at: folder)
        default: return false
        }
        return true
    }

    private func stop() {
        session?.invalidateAndCancel()
        session = nil
        items = []
    }

    private func fetch(_ files: [[String: Any]]) {
        stop()
        do {
            try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
            var keep = folder
            var values = URLResourceValues()
            values.isExcludedFromBackup = true
            try keep.setResourceValues(values)
        } catch { fail(); return }
        before = 0
        for f in files {
            guard let name = f["name"] as? String, Self.names.contains(name), let text = f["url"] as? String, text.hasPrefix(Self.source),
                  let url = URL(string: text), let bytes = (f["bytes"] as? NSNumber)?.int64Value, let sum = f["sha256"] as? String else { fail(); return }
            if FileManager.default.fileExists(atPath: place(name).path) { before += bytes } else { items.append(Item(name: name, url: url, bytes: bytes, sum: sum)) }
        }
        session = URLSession(configuration: .ephemeral, delegate: self, delegateQueue: .main)
        next()
    }

    private func next() {
        told = 0
        send(["type": "scanGet", "got": before])
        guard let item = items.first else {
            session?.finishTasksAndInvalidate()
            session = nil
            send(["type": "scanGet", "done": true])
            return
        }
        session?.downloadTask(with: item.url).resume()
    }

    private func fail(_ why: String = "The download did not work. Check the internet connection and try again.") {
        stop()
        send(["type": "scanGet", "error": why])
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didWriteData written: Int64, totalBytesWritten total: Int64, totalBytesExpectedToWrite expected: Int64) {
        guard session === self.session, total - told > 400_000 else { return }
        told = total
        send(["type": "scanGet", "got": before + total])
    }

    func urlSession(_ session: URLSession, downloadTask: URLSessionDownloadTask, didFinishDownloadingTo location: URL) {
        guard session === self.session, let item = items.first else { return }
        guard (downloadTask.response as? HTTPURLResponse)?.statusCode == 200, let data = try? Data(contentsOf: location, options: .mappedIfSafe) else { fail(); return }
        let sum = SHA256.hash(data: data).map { String(format: "%02x", $0) }.joined()
        guard sum == item.sum else { fail(); return }
        do {
            try? FileManager.default.removeItem(at: place(item.name))
            try FileManager.default.moveItem(at: location, to: place(item.name))
        } catch { fail("There is not enough free space for the sheet reader."); return }
        before += item.bytes
        items.removeFirst()
        next()
    }

    func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
        if error != nil, session === self.session { fail() }
    }
}
