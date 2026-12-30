import SwiftUI

@main
struct ClaraApp: App {
    var body: some Scene {
        WindowGroup { ClaraScreen() }
    }
}

struct ClaraScreen: View {
    @State private var files = FileDoor()

    var body: some View {
        WebScreen(files: files)
            .ignoresSafeArea()
            .persistentSystemOverlays(.hidden)
            .statusBarHidden(true)
            .onOpenURL { url in files.take(url) }
            // The window that is open takes the file, rather than a new one.
            .handlesExternalEvents(preferring: ["*"], allowing: ["*"])
    }
}
