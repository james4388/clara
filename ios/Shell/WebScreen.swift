import CoreAudioKit
import SwiftUI
import UIKit
import WebKit

/// Shows the app's page and carries messages between it and the device.
/// The page is served from a private address, so its saved songs and progress stay put between launches.
struct WebScreen: UIViewControllerRepresentable {
    let files: FileDoor

    func makeUIViewController(context: Context) -> WebController {
        let controller = WebController()
        controller.files = files
        return controller
    }
    func updateUIViewController(_ controller: WebController, context: Context) {}
}

final class WebController: UIViewController, WKScriptMessageHandler, WKURLSchemeHandler, WKUIDelegate, WKNavigationDelegate {
    var files: FileDoor?
    private var web: WKWebView!
    private let midi = MidiPort()
    private let audio = AudioBox()
    private let scan = ScanBox() // scan

    override func viewDidLoad() {
        super.viewDidLoad()
        let config = WKWebViewConfiguration()
        config.setURLSchemeHandler(self, forURLScheme: "clara")
        config.userContentController.add(self, name: "clara")
        config.allowsInlineMediaPlayback = true
        config.mediaTypesRequiringUserActionForPlayback = []
        web = WKWebView(frame: view.bounds, configuration: config)
        web.autoresizingMask = [.flexibleWidth, .flexibleHeight]
        web.scrollView.isScrollEnabled = false
        web.scrollView.contentInsetAdjustmentBehavior = .never
        web.uiDelegate = self
        web.navigationDelegate = self
        web.isOpaque = false
        web.backgroundColor = .black
        web.isInspectable = true
        view.addSubview(web)
        web.load(URLRequest(url: URL(string: "clara://app/index.html")!))

        files?.send = { [weak self] message in self?.send(message) }
        scan.send = { [weak self] message in self?.send(message) } // scan
        midi.onEvent = { [weak self] status, d1, d2, ago in
            self?.send(["type": "midi", "d": [Int(status), Int(d1), Int(d2)], "ago": ago])
        }
        midi.onSources = { [weak self] names, outs in self?.send(["type": "devices", "inputs": names, "outs": outs]) }
        audio.onMic = { [weak self] rate, pcm in self?.send(["type": "mic", "rate": rate, "pcm": pcm.base64EncodedString()]) }
        audio.onMicState = { [weak self] state, headphones, error in
            self?.send(["type": "micState", "state": state, "headphones": headphones, "error": error])
        }
    }

    // MARK: Page to device

    func userContentController(_ controller: WKUserContentController, didReceive message: WKScriptMessage) {
        guard let m = message.body as? [String: Any], let cmd = m["cmd"] as? String else { return }
        func num(_ key: String) -> Double { (m[key] as? NSNumber)?.doubleValue ?? 0 }
        func flag(_ key: String) -> Bool { (m[key] as? NSNumber)?.boolValue ?? false }
        switch cmd {
        case "hello":
            send(["type": "hello", "version": "0.1", "device": UIDevice.current.systemVersion, "files": FileDoor.isListed, "mid": FileDoor.kindOfMid])
            midi.start()
            files?.pageIsReady()
        case "bluetooth": showBluetooth()
        case "midi.out": midi.send((m["bytes"] as? [NSNumber] ?? []).map { $0.uint8Value })
        case "mic.start": audio.startMic()
        case "mic.stop": audio.stopMic()
        case "sound.load":
            if let s = m["data"] as? String, let data = Data(base64Encoded: s) { audio.load(pitch: Int(num("pitch")), mp3: data) }
        case "sound.on": audio.play(pitch: Int(num("pitch")), velocity: Float(num("vel")), wait: num("wait"), duration: num("dur"))
        case "sound.off": audio.release(pitch: Int(num("pitch")))
        case "sound.click": audio.click(accent: flag("accent"), wait: num("wait"))
        case "sound.quiet": audio.quiet()
        case "sound.volume": audio.volume = Float(num("v"))
        case "sound.pedal": audio.pedal = flag("down")
        case "share":
            if let name = m["name"] as? String, let s = m["data"] as? String, let data = Data(base64Encoded: s) { share(name: name, data: data) }
        case "awake": UIApplication.shared.isIdleTimerDisabled = flag("on")
        case "look": web.backgroundColor = flag("dark") ? UIColor(red: 0.11, green: 0.09, blue: 0.13, alpha: 1) : UIColor(red: 0.98, green: 0.97, blue: 0.95, alpha: 1)
        default: _ = scan.take(cmd, m) // scan
        }
    }

    // MARK: Device to page. Every caller is on the main thread.

    private func send(_ message: [String: Any]) {
        guard let data = try? JSONSerialization.data(withJSONObject: message), let json = String(data: data, encoding: .utf8) else { return }
        web.evaluateJavaScript("window.claraNative && claraNative(\(json))", completionHandler: nil)
    }

    private func showBluetooth() {
        let nav = UINavigationController(rootViewController: CABTMIDICentralViewController())
        nav.modalPresentationStyle = .formSheet
        nav.topViewController?.navigationItem.rightBarButtonItem = UIBarButtonItem(systemItem: .done, primaryAction: UIAction { [weak self, weak nav] _ in
            nav?.dismiss(animated: true)
            self?.midi.rescan()
        })
        present(nav, animated: true)
    }

    private func share(name: String, data: Data) {
        let url = FileManager.default.temporaryDirectory.appendingPathComponent(name)
        guard (try? data.write(to: url)) != nil else { return }
        let sheet = UIActivityViewController(activityItems: [url], applicationActivities: nil)
        sheet.popoverPresentationController?.sourceView = view
        sheet.popoverPresentationController?.sourceRect = CGRect(x: view.bounds.midX, y: view.bounds.midY, width: 1, height: 1)
        present(sheet, animated: true)
    }

    // MARK: Serving the page

    func webView(_ webView: WKWebView, start task: WKURLSchemeTask) {
        var file = Bundle.shipped("clara", "html"), kind = "text/html; charset=utf-8"
        if let path = task.request.url?.path, path.hasPrefix("/scan/") { file = scan.file(path); kind = "application/octet-stream" } // scan
        guard let url = file, let data = try? Data(contentsOf: url, options: .mappedIfSafe) else {
            task.didFailWithError(URLError(.fileDoesNotExist)); return
        }
        let head = HTTPURLResponse(url: task.request.url!, statusCode: 200, httpVersion: "HTTP/1.1",
                                   headerFields: ["Content-Type": kind, "Content-Length": String(data.count)])!
        task.didReceive(head)
        task.didReceive(data)
        task.didFinish()
    }
    func webView(_ webView: WKWebView, stop task: WKURLSchemeTask) {}

    /// A link in the credits opens in Safari.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = action.request.url, url.scheme == "https" { UIApplication.shared.open(url) }
        return nil
    }

    /// The system may take the page's memory back. Starting over beats a blank screen.
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        midi.send([0xb0, 64, 0, 0xb0, 123, 0]) // nothing is left to end the notes
        files?.pageIsGone()
        web.load(URLRequest(url: URL(string: "clara://app/index.html")!))
    }
}

extension Bundle {
    /// A file that came with the app. Swift Playground may keep them in a bundle inside the app's own.
    static func shipped(_ name: String, _ kind: String) -> URL? {
        if let url = main.url(forResource: name, withExtension: kind) { return url }
        for inner in main.urls(forResourcesWithExtension: "bundle", subdirectory: nil) ?? [] {
            if let url = Bundle(url: inner)?.url(forResource: name, withExtension: kind) { return url }
        }
        return nil
    }
}
