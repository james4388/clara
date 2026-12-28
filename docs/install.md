# Installing Clara

## iPad

Three ways, from quickest to most complete.

| | Needs | Microphone | Bluetooth or cable piano | Icon on the Home Screen |
|---|---|---|---|---|
| Page in Safari | nothing | yes | no | no |
| Swift Playground on the iPad | iPadOS 18 or later, a free app | yes | yes | no, it opens inside Swift Playground |
| Xcode on a Mac | a Mac, a cable for the first time | yes | yes | yes |

### With a Mac

Once: install **Xcode** from the App Store on the Mac. It is large, so start it early. The newest Xcode needs the newest macOS;
if the Mac is on an older one, update it first or get an older Xcode from Apple's developer downloads page (a free sign-in).

1. Get the code and open it. Paste this in Terminal:
   ```
   git clone https://github.com/james4388/fallboard.git clara && open clara/ios/Clara.xcodeproj
   ```
   If it asks for a password, use **Code > Download ZIP** on the repository's page instead, then open
   `ios/Clara.xcodeproj`.
2. In Xcode, open **Settings > Accounts** and add your Apple Account. A free one is enough.
3. Click **Clara** at the top of the file list, open **Signing & Capabilities**, and choose your name under **Team**. If it
   says the bundle identifier is taken, add a few letters to it.
4. Connect the iPad with a cable, unlock it and tap **Trust**. Choose it in the device menu at the top of Xcode.
5. On the iPad, turn on **Settings > Privacy & Security > Developer Mode**. It restarts. The switch appears after the iPad has
   been connected to Xcode.
6. Press the **Run** triangle. If the iPad says the developer is not trusted, open **Settings > General > VPN & Device
   Management** on the iPad, tap your name, tap **Trust**, and press Run again.

A free Apple Account signs the app for **7 days**. After that it stops opening until you press Run again; songs and progress
stay, because reinstalling over the top keeps them. The paid developer program makes that a year and adds TestFlight, which
installs without a cable.

### Without a Mac

1. Install **Swift Playground** from the App Store on the iPad.
2. Save `Clara.swiftpm.zip` to the Files app and tap it once to unpack it.
3. Tap `Clara.swiftpm`, then the play button.

## Android phone or tablet

Needs Android 12 or later.

1. Save `Clara.apk` to the phone and tap it.
2. If the phone says it may not install from this source, tap **Settings**, allow it, and go back.
3. Tap **Install**. If Play Protect asks, choose to install anyway: it warns about every app from outside the Play Store.

A newer `Clara.apk` installs over the old one, and songs and progress stay. The app has no internet permission.

## Connecting the piano

- **Bluetooth:** switch on Bluetooth MIDI on the piano. Do not pair it in the device's own settings. In Clara tap **Connect
  piano > Connect** and pick it from the list. A piano's Bluetooth *audio* is a separate thing and carries no notes.
- **Cable:** a USB cable from the piano's "USB to Host" port to the iPad or phone. It shows up by itself.
- **Microphone:** for any piano. Tap **Start listening**. Put the device on the music stand and practise with **Wait for me**.
