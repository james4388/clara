// swift-tools-version: 5.9
// An app playground: opens in Xcode on a Mac and in Swift Playground on an iPad.
import PackageDescription
import AppleProductTypes

let package = Package(
    name: "Fallboard",
    platforms: [.iOS("16.4")],
    products: [
        .iOSApplication(
            name: "Fallboard",
            targets: ["AppModule"],
            bundleIdentifier: "com.james4388.fallboard",
            displayVersion: "0.1",
            bundleVersion: "1",
            appIcon: .asset("AppIcon"),
            accentColor: .presetColor(.red),
            supportedDeviceFamilies: [.pad, .phone],
            supportedInterfaceOrientations: [.landscapeRight, .landscapeLeft, .portrait, .portraitUpsideDown(.when(deviceFamilies: [.pad]))],
            capabilities: [
                .bluetoothAlways(purposeString: "Fallboard connects to your piano over Bluetooth to see which keys you play."),
                .microphone(purposeString: "Fallboard listens to your piano to check the notes you play. Sound stays on this iPad."),
            ]
        )
    ],
    targets: [
        .executableTarget(name: "AppModule", path: ".", resources: [.process("Resources")])
    ]
)
