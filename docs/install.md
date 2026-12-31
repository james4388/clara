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
   git clone https://github.com/james4388/clara.git && open clara/ios/Clara.xcodeproj
   ```
   If it asks for a password, use **Code > Download ZIP** on the repository's page instead, then open
   `ios/Clara.xcodeproj`.
2. In Xcode, open **Settings > Accounts** and add your Apple Account. A free one is enough.
3. Click **Clara** at the top of the file list, open **Signing & Capabilities**, and choose your name under **Team**. If it
   says the bundle identifier is taken, add a few letters to it. To keep both for later updates, paste
   `cd clara && bash tools/mac-update.sh` in Terminal once.
4. Connect the iPad with a cable, unlock it and tap **Trust**. Choose it in the device menu at the top of Xcode.
5. On the iPad, turn on **Settings > Privacy & Security > Developer Mode**. It restarts. The switch appears after the iPad has
   been connected to Xcode.
6. Press the **Run** triangle. If the iPad says the developer is not trusted, open **Settings > General > VPN & Device
   Management** on the iPad, tap your name, tap **Trust**, and press Run again.

A free Apple Account signs the app for **7 days**. After that it stops opening until you press Run again; songs and progress
stay, because reinstalling over the top keeps them. The paid developer program makes that a year and adds TestFlight, which
installs without a cable.

**To update later:** connect the iPad, paste this in Terminal with the folder you cloned into, then press **Run** in Xcode.
```
git -C ~/projects/clara pull
```
Songs and progress on the iPad stay. Do not delete Clara from the iPad first, because that does remove them.

If the pull stops with a message about `project.pbxproj`, nothing was changed. Your **Team** is written in that file, and a newer
one wants its place. Close Xcode and paste this once. It moves your Team to a file of your own, and then brings the update in:
```
cd ~/projects/clara && git fetch && git show origin/main:tools/mac-update.sh | bash
```

### Without a Mac

This needs iPadOS 18 or later. No Apple developer account and no computer.

1. Install **Swift Playground** from the App Store on the iPad. Do this first, so the iPad knows what to do with the file.
2. Save `Clara.swiftpm.zip` to the **Files** app and tap it once. A second item named `Clara` appears beside it.
3. Tap that one. It opens in Swift Playground. If it opens as a folder instead, go back, hold your finger on it, and
   look for Swift Playground under **Open With** or **Share**.
4. Tap **Run App**, the triangle above the code. The first time takes a while. Clara then fills the screen.
5. Say yes when it asks for Bluetooth, the microphone or the camera, each at first use.

To leave Clara, tap the red Swift button at the top right, then **Stop**. To play again, open Swift Playground, tap Clara and tap
**Run App**.

If it says the build failed, send a picture of the message.

For a newer version, delete the old `Clara` in Files first, then unpack the new zip. Whether songs and progress carry over is not
known yet, so save any song you edited to Files before you do.

## Android phone or tablet

Needs Android 12 or later.

1. Save `Clara.apk` to the phone and tap it.
2. If the phone says it may not install from this source, tap **Settings**, allow it, and go back.
3. Tap **Install**. If Play Protect asks, choose to install anyway: it warns about every app from outside the Play Store.

A newer `Clara.apk` installs over the old one, and songs and progress stay. It fits phones and tablets with a 64-bit ARM
processor, which is nearly all of them since 2017.

The app asks for the internet permission for one thing: fetching the sheet reader, once, if you say yes. See below.

## Opening MIDI files from other apps

- **iPad, installed with Xcode:** tap a `.mid` file in Files. If a preview or another app opens instead, use **Share** and pick
  Clara. Share works from Mail and other apps too. Clara run inside Swift Playground is not an app of its own to the iPad, so it is
  not in that list: use **Open MIDI or MusicXML** in Clara there.
- **Android:** tap the file and choose Clara, or share it to Clara.

The last line of the song list says which Clara is installed. On the iPad it also says whether it opens MIDI files from other apps.

One file opens ready to play. Several go into **Your songs**. A file that is there already opens the song you have, with its name
and progress. If you are in the middle of editing, recording or scanning, that stays on the screen and the song waits in the list.

## Scanning sheet music

Tap **Scan sheet music** in the song list, on iPad or Android. The page in Safari cannot do this.

- **Photo:** lay the page flat in good light, take the photo from right above, and fill the picture with the page. Clara marks
  the staves it found. Lines in red are too blurry, so take that photo again.
- **First time:** Clara asks before it fetches the sheet reader, a one-time download of 89 MB from its author's website. It
  takes about 105 MB of space and can be removed in the settings. After that no internet is needed, and photos stay on the device.
- **Check it:** the editor opens with your photo above the notes. **Bars to check** jumps to the bars whose lengths do not add
  up. Tap a note to see it on the photo. A wrong pitch can also sit in a bar that adds up, so play it through once.
- **What it reads:** printed piano music. Not handwriting. Fingerings, pedal marks, tempo and loudness are not read.

A page takes a while. On iPad it is slower than on Android, because there the reader runs inside the page.

## Easier versions of a hard song

Open the song and tap its **Level**, beside the name (on a phone it is below, and on a phone lying down behind the dots). Clara makes up to three easier versions, which takes a
second for most songs and up to half a minute for very long ones. Tap one, and it opens at the place you were.

- **They stay with their song**, on its card in the list. Hands, fingers, practice, Perform, the coach and the pencil work on them as on any song. The song itself never changes.
- **"Level 3 at 65% speed"** means that easy at that speed. It opens there, and you can raise it.
- **Fewer than three**, or none, means that the others would no longer sound like the song.
- **Make them again** starts over from the song. A version you changed yourself stays.

How they are made and what they do badly: [easier.md](easier.md).

## Connecting the piano

- **Bluetooth:** switch on Bluetooth MIDI on the piano. Do not pair it in the device's own settings. In Clara tap **Connect
  piano > Connect** and pick it from the list. A piano's Bluetooth *audio* is a separate thing and carries no notes.
- **Cable:** a USB cable from the piano's "USB to Host" port to the iPad or phone. It shows up by itself.
- **Songs on your piano:** once it is connected by Bluetooth or cable, Clara can play songs on the piano itself instead of the
  iPad or phone. Tap the piano's name at the top and choose **Your piano** next to **Songs play on**.
- **Recording:** **Record yourself** in the song list keeps your notes and all three pedals. The microphone cannot hear a pedal, so
  there Clara suggests one when you listen back.
- **Recording a piece:** open it, choose **Perform** and tap **Record**. Each take is kept by itself, at the end or when
  you start over, stop or leave. All takes of a piece are together, on its card in the song list and behind the button with their number in the piece.
  Forgot to tap it? **Keep this take** is on the results. **Ask the coach** compares a take with its piece.
  A recording from **Record yourself** joins the takes once the coach knows its piece.
- **Microphone:** for any piano. Tap **Start listening** and put the device on the music stand, close to the piano. It hears chords
  and fast parts, and mostly ignores people talking. Very full chords, and talking as loud as the piano, still cost notes: use Bluetooth or a cable there.
