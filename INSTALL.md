**English** · [Русский](INSTALL.ru.md) · [日本語](README.ja.md) · [简体中文](README.zh.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Português](README.pt.md)

<p align="center"><img src="mobile/android/res/drawable-nodpi/wave_logo.png" width="78" alt="osu!wave"></p>

# osu!wave V2.1 · Your osu! music, from desktop to headphones

Play songs from **osu!stable** and **osu!lazer** together. Find a track, queue a playlist or join a listening room with a friend. Local playback works offline without an account.

**[Releases](https://github.com/tohrumeow/osu-wave/releases)**　·　[Installation](#install)　·　[Android](#android)　·　[iPhone & iPad](#ios)　·　[Music & Connect](#connect)　·　[Screenshots](#screens)　·　[Telegram](https://t.me/osuwave)

Take your osu! playlists from your PC to your phone or tablet. Stream over Connect, save songs for offline listening and choose tracks together in a room.

<p align="center">
  <a href="guide/screens/phone-room.jpg"><img src="guide/screens/phone-room.jpg" width="21%" alt="Android · Listening Room"></a>
  <a href="guide/screens/tablet-player.jpg"><img src="guide/screens/tablet-player.jpg" width="73%" alt="Android · Tablet"></a>
</p>

<p align="center"><a href="guide/screens/desktop.png">Windows</a>　·　<a href="https://tohrumeow.github.io/osu-wave/support/">♡ Support the project</a></p>

<a id="install"></a>

## Installation

In [Releases](https://github.com/tohrumeow/osu-wave/releases), find **V2.1** and open **Assets**. Choose the file for your device. The **Source code** archives are for building the app yourself.

### Desktop

**Windows x64**　Quit the old player from the tray. Launch `osu-wave.exe`. For a ZIP, extract the entire folder first and keep its files together.

**macOS**　Open the DMG for Apple silicon or Intel, then drag osu!wave into Applications.

**Linux x64**　Save the AppImage, allow execution in file properties and open it.

<a id="android"></a>

### Android 8+

1. Download the **APK** to your phone or tablet. Open it from Downloads.
2. If Android asks, allow installs for this browser or file manager only. Tap **Install** and turn the permission off again.
3. Update over the existing app with the same package and signing key. Keep your original map files before changing builds.

[Step-by-step guide →](mobile/android/README.md#english)

<a id="ios"></a>

### iPhone & iPad · iOS / iPadOS 16+

Save the **unsigned IPA** to Files. It needs your own signature. Choose one method and keep using the same Apple Account and app identifier.

- **[SideStore](https://docs.sidestore.io/docs/installation/install)**　Follow the setup guide on a computer once. Use Wi-Fi and enable [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites) to install or refresh. Refresh SideStore itself first. On the device, open **My Apps → +**, select the IPA in Files and wait for installation.
- **[Sideloadly](https://sideloadly.io/)**　On Windows or Mac, follow the installer prerequisites. Connect the unlocked device by USB, trust the computer, drag in the IPA, select the device, sign in with your Apple Account and press **Start**.

If prompted, trust your profile in **Settings → General → VPN & Device Management** and enable **Developer Mode** in **Privacy & Security**. With free signing, refresh before seven days expire.

> Before updating, save a `.wavecopy` from **Settings → Backup** outside the app. It includes local audio. Install over the previous copy without deleting it.

[Step-by-step guide →](mobile/ios/README.md#english)

<a id="connect"></a>

## Music & Connect

### Play your first song

On your computer select the stable or lazer folder. On mobile import an `.osz`, or export a playlist on the computer and import all parts of `Phone-*.zip` together.

Use Import to add a beatmap and tap the song title. On a phone, tap the mini player at the bottom to expand the cover. Turn a tablet sideways to keep the player and library in view together.

**Try a beatmap · OWC 2026**　[absolute](https://osu.ppy.sh/beatmapsets/2665952#osu/6042751) · [The World Stands Frozen](https://osu.ppy.sh/beatmapsets/2662195#osu/6030521) · [A Capriccio in Blue](https://osu.ppy.sh/beatmapsets/2665984#osu/6042963)

### osu!wave Connect

1. Use the same Wi-Fi. On the computer open **Connect → Connect phone**. Scan the QR code in **From PC**, compare the fingerprints, then enter the six digits shown on the phone on the computer.
2. Choose **Library → All** to stream while the PC is available. Save songs before leaving home and check **Downloaded**. A synced list alone contains no audio.
3. If a listed song won’t play, check the PC connection. When the computer is unavailable, tap the download icon and confirm the download if a mirror has the map.

### Listen together

The headphones button opens a room. Share the room code privately. The host can allow the listener to change tracks. Sign in to osu! on both devices. The host creates a room and admits the listener. Back to player opens your library while keeping you in the room.

<p align="center">
  <a href="guide/screens/downloads.jpg"><img src="guide/screens/downloads.jpg" width="23%" alt="Downloaded"></a>
  <a href="guide/screens/room.jpg"><img src="guide/screens/room.jpg" width="23%" alt="Room"></a>
  <a href="guide/screens/speed.jpg"><img src="guide/screens/speed.jpg" width="23%" alt="Speed"></a>
  <a href="guide/screens/playlists.png"><img src="guide/screens/playlists.png" width="23%" alt="Playlists"></a>
</p>

<p align="center">Downloaded　·　Room　·　Speed　·　Playlists</p>

<a id="screens"></a>

![osu!wave V2.1 · Windows](guide/screens/desktop.png)

## Screenshots

<p align="center">
  <a href="guide/screens/android.jpg"><img src="guide/screens/android.jpg" width="20%" alt="Android · Now playing"></a>
  <a href="guide/screens/iphone.png"><img src="guide/screens/iphone.png" width="20%" alt="iPhone · Library"></a>
  <a href="guide/screens/ipad.png"><img src="guide/screens/ipad.png" width="57%" alt="iPad · Player and library"></a>
</p>

[Android](guide/screens/android.jpg)　·　[iPhone](guide/screens/iphone.png)　·　[iPad](guide/screens/ipad.png)　·　[Full screen on an Android tablet](guide/screens/android-tablet.jpg)

---

Unofficial, free player by [tohrumeow](https://osu.ppy.sh/users/12764986) · [Report an issue](https://github.com/tohrumeow/osu-wave/issues) · [osu!](https://osu.ppy.sh/) · [Sources and credits](reference/desktop.md)

Leave a star on GitHub if you like the player. To report a problem, include your device, version and steps to reproduce it.
