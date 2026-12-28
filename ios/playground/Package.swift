// swift-tools-version: 5.9
// An app playground: opens in Xcode on a Mac and in Swift Playground on an iPad.
import PackageDescription
import AppleProductTypes

let package = Package(
    name: "Clara",
    platforms: [.iOS("16.4")],
    products: [
        .iOSApplication(
            name: "Clara",
            targets: ["AppModule"],
            bundleIdentifier: "com.james4388.clara",
            displayVersion: "0.1",
            bundleVersion: "1",
            appIcon: .asset("AppIcon"),
            accentColor: .presetColor(.red),
            supportedDeviceFamilies: [.pad, .phone],
            supportedInterfaceOrientations: [.landscapeRight, .landscapeLeft, .portrait, .portraitUpsideDown(.when(deviceFamilies: [.pad]))],
            capabilities: [
                .bluetoothAlways(purposeString: "Clara connects to your piano over Bluetooth to see which keys you play."),
                .camera(purposeString: "Clara takes photos of sheet music to turn it into songs. They stay on this iPad."),
                .microphone(purposeString: "Clara listens to your piano to check the notes you play. Sound stays on this iPad."),
                .outgoingNetworkConnections(),
            ]
        )
    ],
    targets: [
        .executableTarget(name: "AppModule", path: ".", resources: [.process("Resources")])
    ]
)
