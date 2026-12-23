![osu!wave · Music from your osu! beatmaps · Created by tohrumeow](docs/banner.svg)

**[v2.21 for Windows and Android](https://github.com/tohrumeow/osu-wave/releases/tag/v2.21)** · Shared playback speeds, a capsule designer and offline room tracks on Android.

**English** · [Русский](README.ru.md)　 |　 **[Windows file checks](SECURITY-CHECK.md)** · [Website](https://tohrumeow.github.io/osu-wave/) · [All releases](https://github.com/tohrumeow/osu-wave/releases) · [By tohrumeow](https://osu.ppy.sh/users/12764986) · [Telegram](https://t.me/osuwave)

# osu!wave — a free player for music from osu! beatmaps

**[Download osu!wave v2.21](https://github.com/tohrumeow/osu-wave/releases)** · [Illustrated patch notes](https://tohrumeow.github.io/osu-wave/updates/#v2.21) · [All platforms](INSTALL.md#screens) · [Setup guide](INSTALL.md#install)

**osu!wave is a free, independent project built for the osu! community** by [tohrumeow](https://osu.ppy.sh/users/12764986). It is unofficial and has no affiliation with the osu! team or ppy.

**Questions, bug reports or ideas for the player?** Reach me directly on [Telegram](https://t.me/tohru1221), by email at [tihonpyzenkov@gmail.com](mailto:tihonpyzenkov@gmail.com) or on [X (Twitter)](https://x.com/tohrumeow).

**[Official osu! website](https://osu.ppy.sh/) · [Download the game](https://osu.ppy.sh/home/download) · [Find beatmaps](https://osu.ppy.sh/beatmapsets)**

[Dean Herbert (peppy)](https://osu.ppy.sh/wiki/en/People/peppy) created osu!. [The osu! developers](https://github.com/ppy/osu) and community contributors continue to develop the game. In the desktop player, open **Profile → Official osu! website** or use the link in Help.

If you have hundreds of beatmaps, finding one song among all those folders and difficulties can be hard. osu!wave brings the music from your **osu!stable** and **osu!lazer** beatmaps into one local library. Search by song or artist, make playlists and listen offline without running the game or signing in.

### Why use a separate music player?

Queue songs from stable and lazer together, close both games and use the mini player or the Windows taskbar capsule. In v2.0, invite a friend to **Listen Together**. When you replay a section, your friend hears it too. You each control your own EQ and hitsounds. Connect **Last.fm** to save your listening history.

**v2.21** · [Windows x64](https://github.com/tohrumeow/osu-wave/releases/download/v2.21/osu-wave.exe) ([ZIP](https://github.com/tohrumeow/osu-wave/releases/download/v2.21/osu-wave-windows-x64.zip)) · [Android phones and tablets](https://github.com/tohrumeow/osu-wave/releases/download/v2.21/osu-wave-android-v2.21.apk)

**Builds from v2.1** · [Linux x64](https://github.com/tohrumeow/osu-wave/releases/download/v2.21/osu-wave-linux-x64.AppImage) · [macOS Apple silicon](https://github.com/tohrumeow/osu-wave/releases/download/v2.21/osu-wave-macos-arm64.dmg) · [macOS Intel](https://github.com/tohrumeow/osu-wave/releases/download/v2.21/osu-wave-macos-x64.dmg) · [iPhone / iPad](https://github.com/tohrumeow/osu-wave/releases/download/v2.21/osu-wave-ios-v2.1.93-93-unsigned.ipa) ([sign the IPA](mobile/ios/README.md#english))

If Android doesn’t offer the update, download the APK and install it over the app signed with the same key.

The Windows build is unsigned, the macOS images are not notarized and the Android APK uses a test certificate. [SHA-256 digests for all downloads](https://github.com/tohrumeow/osu-wave/releases/tag/v2.21#sha256)

![OWC 2026 queue with absolute and both tiebreakers](docs/release-v2.0-en.png)

Windows RC7 playing [nuphory — absolute](https://osu.ppy.sh/beatmapsets/2665952#osu/6042751), the HD3 pick from the OWC 2026 Grand Finals. Both tiebreakers are next in the queue. These tracks come from a local osu!lazer library.

### Desktop widgets and local API

Put the current track on your stream, build a taskbar capsule or connect an existing app to osu!wave. **Local API v1** is available in development builds of osu!wave Desktop for Windows and Linux. Widgets communicate directly with the player on the same computer.

![Developers demo showing the current track, playback status, favorite and volume alongside the widget controls](guide/screens/developers-en.png)

**Developers** shows how pressing a button changes the data a widget receives. The website uses sample data. In your app, subscribe over WebSocket for track changes, fetch the cover and follow playback position, duration, mods and speed. A separate control permission lets a widget pause, skip, seek, adjust volume and manage favorites.

![Extensions preview showing the Vinyl widget, layout switcher and ZIP download button](guide/screens/extensions-en.png)

**Try the Extensions examples** · [Vinyl](sdk/widgets/osuwave-vinyl.zip?raw=true) · [Wave](sdk/widgets/osuwave-wave.zip?raw=true) · [Mini player](sdk/widgets/osuwave-mini.zip?raw=true)

**Vinyl** spins the artwork while the track plays. **Wave** shows progress in a compact capsule. **Mini player** puts the cover, playback controls and seek bar together. These examples require a desktop build with **Settings → General → Connections → Local API**. The screenshots show a preview of the website.

Each ZIP includes source code and launch scripts for Node.js 22.12+. [Run a widget](sdk/widgets/readme.md#english) · [Local API and SDK](sdk/README.md) · [Submit an extension for review](extensions/README.md)

### Playback resource use

One Windows 11 PC with a Core i7-10700F, playing Laur — Sound Chimera. Each measurement covered the process tree for three consecutive 20-second windows.

| Client | Mean CPU | Private committed memory (MiB) |
| --- | ---: | ---: |
| osu!stable | 0.254% | 433.3 |
| osu!lazer | 0.632% | 862.2 |
| osu!wave v2.0 RC6 in the tray with the capsule | 0.256% | 661.6 |
| osu!wave v2.0 RC6, repeat under the same test conditions | 0.209% | 651.2 |
| osu!wave v2.0 RC7 in the tray with the capsule | 0.191% | 651.6 |

On this PC RC7 used 210.6 MiB less committed memory than lazer and 218.3 MiB more than stable. The games ran interactively. The player ran in a muted test profile with the capsule visible. Window visibility and other applications differed. Private committed memory may include paged-out memory.

A [separate RAM test](benchmarks/windows-v2/#ram-during-background-playback) measured a median private working set of **285 MiB with the capsule and 262 MiB without it** in RC7 with 7,617 tracks. This excludes shared memory. The GPU process varied between samples. These measurements do not show a consistent memory improvement over RC6. Tracks started in the tray now skip the extra waveform decode until the player window opens.

[Raw samples, previous build and method](benchmarks/windows-v2/) · [File checks](SECURITY-CHECK.md) · [v2.0 setup guide](preview/v2/README.md#en)

[Android 15 emulator measurements](benchmarks/android-v2/) include foreground playback, the floating capsule and background playback.

**[v1.03](https://github.com/tohrumeow/osu-wave/releases/tag/v1.03-r2) is a pre-release.** Three VirusTotal engines flagged v1.02. [Read the findings and compare hashes](SECURITY-CHECK.md).

## Where the music comes from and who owns it

An osu! beatmap describes actions timed to music. Downloading a map usually puts the recording and its background on your computer. In **Folders**, choose the osu!stable `Songs` directory or the osu!lazer folder containing `client.realm` and `files`. The player reads the titles and artists, finds the audio files and remembers their locations. Difficulties that share audio play once. Removing the map in osu! may make that song unavailable.

- **Full tracks** play from beatmap files on your device. The download includes no music collection. You can listen without uploading your files to a server.
- **Covers and previews** may load from osu! servers. A preview is a short excerpt. Full playback requires a beatmap with audio. The artist shelf uses local artwork first and can load a matching beatmap cover from osu! when needed.
- **Shared playlists in v2.0** use a small `.osuwave` file. It contains the playlist name, track order, artists, titles and available beatmap IDs. It contains no audio or local paths. The recipient’s player looks for matches in their own library.
- **Music, beatmaps, artwork, videos and storyboards** belong to their creators and other rights holders. The [MIT license](LICENSE) covers the osu!wave code. It gives you no permission to publish, sell or redistribute other people’s work. Use material you have the right or permission to use and follow the [osu! terms of service](https://osu.ppy.sh/legal/en/Terms).

**When the player connects.** Your library and playlists stay on your device. Online catalogs, profiles and media use osu! services. The player also checks GitHub for updates by default. You can turn off automatic checks. Sharing your status with Discord or listening history with Last.fm is opt-in where available.

If a credit is wrong or you have a concern about your work, [open an issue](https://github.com/tohrumeow/osu-wave/issues) with the title and a link to the source. Issues are public, so please keep private documents and audio files out of the report.

## Windows build

[Try the beatmap previews](https://tohrumeow.github.io/osu-wave/) · [Updates and screenshots](https://tohrumeow.github.io/osu-wave/updates/) · [Set up Discord Rich Presence](#discord-rich-presence)

[Earlier Windows library](docs/library.png) · [Linux and macOS in RC7](preview/v2/screens/README.md#en)

Click **osu!wave** to return to all tracks. The paper plane next to the name opens [@osuwave on Telegram](https://t.me/osuwave) in your browser only when clicked.

## First launch

1. Download **osu!wave V2.1.exe** from the Windows row on the release page. The file is saved as **osu-wave.exe**. Quit the old player from the tray before replacing it, then double-click the new EXE.
2. Wait for the library to load. If your maps are missing, click **Folders** in the top left and select the folder below. Open new **.osz** beatmap files in the game.
3. Search by song, artist or mapper. Click a row to play, press **Space** to pause and click the waveform to seek.
4. Open **Settings** next to **Themes** (the sliders icon in older builds). Choose English, Русский or 日本語. Changes are saved automatically.

| Game | Folder to select | Typical location |
| --- | --- | --- |
| osu!stable | Songs or the game folder | `%LOCALAPPDATA%\osu!\Songs` |
| osu!lazer | Folder containing both client.realm and files | `%APPDATA%\osu` |

New imports appear automatically. Use the refresh arrow if a map is missing. To update the player, exit the previous version from the system tray and replace the EXE.

## osu! collections

Open **Collections** beside **Library** and search for a collection by its in-game name. Open it to search its tracks, click a song or use **Play** to listen to the whole collection. Use the plus icon on a song to add it to a personal playlist.

Collections are read locally from osu!stable and osu!lazer. Several difficulties can share a song, so the number of playable tracks may be smaller than the beatmap count. Missing maps are skipped. Edit collections in osu! and use **Refresh** if a saved change hasn't appeared yet.

## Mini player

Click **Mini player** or press **Ctrl + Alt + M**. Drag the top edge to move it. When a map includes a supported storyboard, click the artwork or the icon on the right to switch between the cover and the scene.

| Hover to control playback | Move away to see the title and artist |
| --- | --- |
| ![Mini player with controls](docs/controls.png) | ![Mini player with a bottom-center caption](docs/idle.png) |

Click the **speaker** next to the speed button to adjust volume. Click again or press **Esc** to close the slider. You can also scroll over the speaker. Volume is shared with the main player and taskbar capsule.

![Volume slider in the mini player](docs/volume-mini.png)

### Customize the overlay

Open **Settings → Mini player**. The preview shows the caption over the current cover.

- **Auto-hide controls** fades the buttons after your pointer leaves. Choose 0–10 seconds in steps of 0.1 seconds, or turn it off to keep the controls visible.
- **Title and artist** appear at the bottom center by default. Choose one of six positions and adjust opacity from 0% to 100%.
- **For an unobstructed storyboard**, select Storyboard, leave auto-hide on and switch off Title and artist. Hover to bring the controls back.

| Settings | Storyboard only |
| --- | --- |
| ![Mini player preferences](docs/settings.png) | ![Scene with no text or buttons](docs/clean.png) |

### Mini player themes

Open **Themes → Default → Apply** for plain artwork. Choose **Create theme** to set your own background, colours and edge icons. Pick each side separately or click its image button to import a PNG, JPG or WebP up to 8 MB. Choose **None** to clear a side. Size and opacity apply to both icons.

Enter a name and click **Save** to keep a theme or **Apply** to use it immediately. Changing the name saves a copy. Icons are stored locally with the theme. Keep custom background files in their original location.

![Theme editor with separate left and right icons](docs/themes.png)

## Taskbar capsule

On Windows, open **Themes → Capsule** to set the color, size and position on the taskbar.

[<img src="preview/v2/screens/en-capsule.jpg" width="580" alt="Taskbar capsule settings">](preview/v2/screens/en-capsule.jpg)

Click **Capsule** or press **Ctrl + Alt + B**. Click the artwork to return to the library or the moving bars to open the mini player. Click the speaker to show or hide the volume slider. The mouse wheel also adjusts volume.

| Playback | Volume |
| --- | --- |
| ![Playback capsule](docs/capsule.png) | ![Volume slider](docs/volume.png) |

The capsule sits to the left of the system tray on the primary Windows taskbar. It hides when the taskbar is covered, hidden or too crowded. Right-click the tray icon to keep only the capsule on screen.

## Music and maps

- **Playlists** lets you create a list and add songs with **+**. Use the heart on a track to add it to Favorites.
- **Cover / Storyboard** appears for maps with local visual events and matching files. Click the scene to enlarge it, then press Esc to return. Some gameplay effects and video codecs are unsupported. Click the large cover and choose **Save original** to copy the full-resolution image.
- **OWC** groups tournament pools by year, round and mod. Local maps play in full. Other songs may have a short preview. In the desktop player, open the map page, download the .osz file and import it in osu!. The player picks up installed maps from the game folders. The folder button still opens previous downloads. On mobile, you can import .osz files directly. The .osuwave format carries playlists without audio.
- **HT** slows playback to 0.75×. **DT** plays at 1.5×. **NC** adds a pitch change and optional drums at 1.5×. The tournament mod filter only selects maps.

![OWC year selection and the storyboard for absolute by nuphory](docs/owc.png)

| Finals · [The World Stands Frozen](https://osu.ppy.sh/beatmapsets/2662195#osu/6030521) | Grand Finals · [A Capriccio in Blue](https://osu.ppy.sh/beatmapsets/2665984#osu/6042963) |
| :---: | :---: |
| ![UNDEAD CORPORATION — The World Stands Frozen](preview/v2/screens/en-finals.png) | ![BilliumMoto & Silentroom — A Capriccio in Blue](preview/v2/screens/en-grand-finals.png) |

## Shortcuts

In **Settings → Shortcuts**, click the binding next to **Next** and press **Page Up**. No modifier is required. Click the same button again to cancel recording or **×** to clear a shortcut. Delete, Backspace and Esc can be assigned.

With **Use global shortcuts** on, Windows can still reserve a key. **Local only** shortcuts work in the player. Single letters, digits and editing keys stay local by default. **Use typing keys globally** allows them to take over those keys in other apps. Avoid enabling it for keys you use to type. Standalone modifiers and keys without a Windows accelerator work locally when the keyboard sends them to the player.

| Default | Action |
| --- | --- |
| Ctrl + Alt + Space | Play or pause |
| Ctrl + Alt + ← / → | Previous or next song |
| Ctrl + Alt + 1 / 2 / 3 / 4 | HT / 1× / DT / NC |
| Ctrl + Alt + M / B / L | Mini player / capsule / library |

## Profile and privacy

**Profile → My profile** shows your listening time, weekly activity and most played songs. **Find a player** lets you browse public favorites and most played maps without linking an account.

**Sign in with osu!** opens osu.ppy.sh in your default browser. After you allow the identify permission, the browser returns to the player. The osu!wave service exchanges a temporary code for your ID and username and requests token revocation. Enter your password only on osu.ppy.sh. The player stores an encrypted profile on this PC. Signing out of the player leaves your browser session alone. You can also register a personal OAuth client to connect directly to osu!.

**Privacy and connections** lists network destinations. Public searches, artwork and previews contact osu! services. The player has no built-in analytics. If enabled, Listen Together and shared Last.fm authorization use the [osu!wave service](https://connect.osuwave.app/) on Vercel. Preview 49 uses the same service at `osu-wave-connect.vercel.app`. The player reads stable files or a temporary copy of the lazer database. Local settings use the original `beatloop` data folder so updates keep your preferences.

## Seeking, lyrics and sound

In the full-screen player, click the bottom bar or drag the slider. The time preview follows the pointer. Release to seek. With the slider focused, ← and → skip five seconds, or one second with Shift. Seeking outside an A–B loop clears it.

Open lyrics in the full-screen player. **Find lyrics** runs once. **Search automatically** is off by default and looks up missing lyrics only while the panel is open. [LRCLIB](https://lrclib.net/docs) receives the song title and artist. If no exact timed match turns up, the player may try one more search using the original spelling or the title without its TV suffix. It checks the edition and recording length locally. If no exact match is available, you can opt into a second search by artist and title on [Lyrics.ovh](https://github.com/NTag/lyrics.ovh#api). This may return a different edition without timing. Audio, paths and pasted text stay on your device. Results stay in memory temporarily. Lyrics belong to their rights holders.

Paste lyrics or load a UTF-8 TXT or LRC file up to 128 KB. Personal lyrics and timing marks are saved locally for that recording. **Lines** follows the song, **Karaoke** highlights words, **Focus** shows one line, and **Full text** allows manual scrolling. The ≈ symbol indicates estimated timing. With plain text, **Lines** estimates timing from the length of the lines and the song.

For Japanese lyrics and TV edits, **Karaoke** starts each line on its timestamp. Enhanced LRC word timestamps take priority. With line timestamps only, the highlight fills progressively and ≈ indicates estimated word timing. You can scroll untimed lyrics manually. For TV edits, the player asks you to select the Lyrics.ovh result because it may belong to the full song.

During playback, controls and offset buttons fade after 2.35 seconds without input. Move the pointer or scroll to bring them back. They stay visible while editing or marking lyrics.

Karaoke clears the highlight during instrumental breaks. A timestamp with no text, such as `[01:13.71]`, starts a break. For unusually long gaps with only line starts, the player estimates the end of the phrase from nearby lines. Held notes can end up highlighted for too short a time.

To add timestamps, choose **Time the lines** and click lines as they start. Click again to remove a timestamp.

If the words appear early in Karaoke, use **+** to delay them by 0.1 seconds per step. If they drift over time, mark two or more lines. The player adjusts word timing between them and saves those corrections locally for that version.

The regular slider and **Music** dial control the same volume. Hitsounds are independent and may be louder after upgrading. Select a local map, enable **Beatmap hitsounds** and choose **Difficulty and skin** in the mixer. Set music to 0% to hear just the hits of that difficulty. The speaker button mutes both.

Open **Settings → Audio → Equalizer** to adjust seven bands from 60 Hz to 12 kHz. Try **Bass boost** for a stronger low end. In Listen Together, changing your EQ leaves your friend’s mix alone.

[<img src="preview/v2/screens/en-equalizer.png" width="640" alt="The seven-band equalizer with Bass boost selected">](preview/v2/screens/en-equalizer.png)

| Karaoke with sample lyrics | Music and hitsound mixer |
| :---: | :---: |
| ![Highlighting part of a timed line](preview/v2/screens/en-karaoke.jpg) | ![Separate music and hitsound dials](preview/v2/screens/en-mixer.jpg) |

## Titles, cursor and appearance

Select **By language** under track titles, choose the source languages and a translation target. Optional [MyMemory](https://mymemory.translated.net/doc/spec.php) translation sends only the current local song title and language pair when a translation is missing. It starts disabled and pauses during power saving. Personal edits take priority. You can correct the result from the track menu.

Click the exposed edge of the record, then its center to change the label. Choose a color, an osu! design or a local PNG, JPG or WebP of up to 8 MB. **Apply** saves a square copy on this device. Click the edge again to slide the record back.

Open **Settings → General → osu!wave cursor** for skins, trails and sizing up to 2× (128 pixels). Choose **Use in player only** to keep the change inside osu!wave. For the Windows arrow and link pointer, click **Use in Windows** and then **Keep until quit** within 15 seconds. The cursor stays active when you minimize to the tray. Click **Restore** or quit osu!wave completely to return to your previous pointers.

The trail switch controls both the player and the desktop. Power saver pauses trails. Apps with their own cursors may look different. Your saved Windows scheme is unchanged. If the recovery process itself is killed, reapply the pointer scheme in Mouse Properties.

On Windows, open **Themes → Capsule** or **Settings → Capsule** to change the theme and position. **General → Interface animations** overrides the system motion preference. Power saver temporarily pauses transitions.

| Record label | Windows cursor |
| :---: | :---: |
| ![Label artwork and color](preview/v2/screens/en-vinyl.jpg) | ![Choose a player or system cursor](preview/v2/screens/en-cursor.jpg) |

## Last.fm

Open **Settings → General → Last.fm → Link**. The project provides the API registration. Leave **Use personal API keys** off to sign in with your own account in the browser. Enter your password only on Last.fm and switch back to the open player dialog. You can also confirm manually.

Shared sign-in sends authorization and any listening updates you enable through the osu!wave service on Vercel. It signs requests for Last.fm and returns a sealed session to your device. The service processes these requests without maintaining a listening history. Network services see your IP. For direct access, enable **Use personal API keys** and supply your own credentials. When available, OS-protected storage encrypts the session and queue on your device. Otherwise they last until quit. Disconnecting removes local Last.fm data and pending entries.

Both sharing options start disabled. **Now playing** sends the artist, title and duration. **Scrobbling** also sends the start time. Songs over 30 seconds qualify after half their duration or four minutes, whichever comes first. Pauses, skipped time and online previews do not count. [Last.fm rules](https://www.last.fm/ja/api/scrobbling) · [Test status](tests/LASTFM.md).

[<img src="preview/v2/screens/en-lastfm.jpg" width="580" alt="Link Last.fm in your browser">](preview/v2/screens/en-lastfm.jpg)

## Phones and tablets

### Your library and player, side by side

On a wide Android tablet, you can browse your library on the right while the player stays open on the left. Search for the next track, check a playlist or switch to **From PC** without covering the playback controls. A mini-player takes over when the main player is hidden.

<p align="center">
<img src="docs/site/v221/tablet-player.png" width="100%" alt="Desktop theme on Android. A Camellia track on the left and six library filters on the right.">
<br><em>Desktop theme on Android. A Camellia track on the left and six library filters on the right.</em>
</p>

### Finding music with osu!wave Connect

After pairing your phone or tablet, open **On PC** to browse the library in the same order as on your computer. You can also play songs from the paired phone on Windows.

Use **Downloaded** for songs you’ve saved and **Cache** for temporary copies. If you want to keep a cached song, open its menu and choose **Save from cache**.

### From the phone library to Now playing

Like, pause or skip a track from the mini-player at the bottom of the library. Tap the cover to open **Now playing**. The difficulty, star rating and BPM sit above the waveform, with **Mixer**, **Mods**, **Lyrics** and **Queue** below the controls.

In **Playlists**, use the cover mosaics to spot a collection, tap **+ New playlist** to start one or use the import button in the top right.

<p align="center">
<img src="docs/site/v221/phone-library.png" width="31%" alt="Library and mini-player">
<img src="docs/site/v221/phone-player.png" width="31%" alt="“absolute” by nuphory">
<img src="docs/site/v221/phone-playlists.png" width="31%" alt="Playlist covers">
<br><em>Library and mini-player　·　“absolute” by nuphory　·　Playlist covers</em>
</p>

<details>
<summary><strong>Android settings, appearance and capsule designer</strong></summary>

### From a still waveform to a live visualizer

The main tablet player keeps the shape of the waveform still as the playhead moves. For animation, open full screen and switch from **Cover** to **Visualizer**. You can still skip songs or drag the timeline at the bottom to replay a section.

<p align="center">
<img src="docs/site/v221/tablet-visualizer.png" width="100%" alt="Full-screen visualizer with “I Am The One” by Kneel Before The Death.">
<br><em>Full-screen visualizer with “I Am The One” by Kneel Before The Death.</em>
</p>

### Where to find your settings

Open **Settings** to search for a control. On tablets, **Player** groups sound, appearance, the capsule and storage on the left. Connect, Last.fm and app updates are on the right. **Support** sits beside **Room** in the top bar. On phones, look under **Settings → Application** to support the creator.

<p align="center">
<img src="docs/site/v221/tablet-preferences.png" width="100%" alt="Tablet settings with search and the installed version under Updates.">
<br><em>Tablet settings with search and the installed version under Updates.</em>
</p>

### Choose how your cover looks

Under **Appearance**, compare **Desktop**, **Classic** and **Vinyl**. Use **Square** for a record sleeve or **Original** to keep wide artwork intact. You can fetch backgrounds from the paired PC or choose your own wallpaper.

<p align="center">
<img src="docs/site/v221/tablet-themes.png" width="100%" alt="Desktop selected with a square cover and automatic PC backgrounds.">
<br><em>Desktop selected with a square cover and automatic PC backgrounds.</em>
</p>

### Build your own capsule

Open **Settings → Capsule** to customize the Windows taskbar player. Pick a pill, rounded rectangle or square corners. Choose a background, then decide whether to show the cover on its own, add a vinyl record or hide the artwork.

For a compact layout, keep just the song title and progress. For a live view, show the artist on a second line and switch the wave to **Visualizer**. You can also use a static wave or turn it off.

On Android, the preview stays above the controls on a phone and to the left on a wide tablet. Set what happens **On tap**, then choose whether the capsule appears inside the player, over other apps or both.

<p align="center">
<img src="docs/site/v221/tablet-capsule.png" width="73%" alt="Tablet · Faded artwork with the text and wave hidden">
<img src="docs/site/v221/phone-capsule.png" width="21%" alt="Phone · Cover preset">
<br><em>Tablet · Faded artwork with the text and wave hidden　·　Phone · Cover preset</em>
</p>

</details>

[Android APK](mobile/android/README.md#english) supports phones and tablets. Choose **Import → first option → Downloads** and select the .osz or your ZIP containing .osz files directly. The floating capsule is optional. Desktop playback uses the game library.

[osu!wave for iPhone and iPad](mobile/ios/README.md#english) supports iOS and iPadOS 16 or later. Tap **EN** or **РУ** next to Wallpaper to switch between English and Russian. Listening Room uses the same relay as Android and desktop. Sign in with osu! in your browser and choose **Create room** or **Join room**. Both devices need the same audio file. Missing recordings link to the beatmap on osu!. iPhone uses system playback controls. The IPA requires personal signing before installation.

| Android · Listening Room | iPhone · Library |
| :---: | :---: |
| [<img src="guide/screens/phone-room.jpg" width="228" alt="Android room controls">](guide/screens/phone-room.jpg) | [<img src="guide/screens/iphone.png" width="228" alt="iPhone library and record">](guide/screens/iphone.png) |

Captured with sample beatmaps on an Android emulator and an iPhone simulator. [Android tablet](guide/screens/tablet-player.jpg) · [iPad](guide/screens/ipad.png)

## Listen Together in v2.21

Sign in with osu!, open **Room** and create an invitation. Share the code privately with a friend. Check their profile before you accept the connection.

### Listen Together

You and a friend can now change playback speed without leaving the room. Open **Mods** on Android and pick **Double Time**, **Nightcore**, **Half Time** or **Daycore**. For a smaller change, drag the speed slider and choose whether to keep the original pitch.

Want to hear just one song in Nightcore? Turn off **Apply to all tracks in this room**. Leave it on to keep the same setting as the queue advances. On Windows, the host can enable **Allow track and speed changes** so the guest can choose songs and adjust the speed too.

The room shows the cover, title, artist and playback position. Start a playlist to share its running order, or add individual songs to the queue.

<p align="center">
<img src="docs/site/v221/tablet-room.png" width="100%" alt="Listening together on a tablet. Open Mods below the current song or choose the next track from the host’s queue.">
<br><em>Listening together on a tablet. Open Mods below the current song or choose the next track from the host’s queue.</em>
</p>

### Keep a song after the room closes

On Android, enable **Auto-download missing songs** to look for a matching copy while you listen. When the download finishes, the song appears in **Downloaded** and plays offline. You can leave the room and come back to it later.

Tap the heart to add the track to **Favorites**. You can like a song while it streams. A live stream alone doesn’t save a complete file, so check **Downloaded** before going offline.

<details>
<summary><strong>Listen Together in v2.0</strong></summary>

In v2.0 both participants sign in to osu! for rooms. Local playback still works without an account. Update both apps. The new client recognizes older code formats, but clients without profile exchange cannot connect. The osu!wave relay is the default. Type four groups of four characters, with or without hyphens, in either case. The `P-` prefix indicates direct PeerJS mode.

Two desktop players can sync over the internet. Select a downloaded map with an osu! set ID, then open **Profile → Listen Together → Create room**. Share the ten-minute invitation code privately. Your friend enters it in **Profile → Listen Together**. The two clients exchange osu! usernames and IDs before approval. The relay cannot verify ownership of a profile. Compare the six characters on both screens over another channel before accepting. Both participants can dismiss the room dialog with × or Esc and stay connected. Click **Listening Room** above the record to reopen it. Choose **Leave room** as a guest or **End room** as the host to disconnect.

The host controls track order, playback, seeking, speed and pitch. The host can enable **Allow the listener to change tracks** for the session and revoke it at any time. Previous and Next then change the track for both participants. Crossfade pauses for the session. Each listener keeps their own volume, EQ, audio output and personal queue. The guest can pause locally and catch up later. If a matching file and duration are missing, the guest waits silently for the next available song. **Open beatmap** opens the map page on osu!. The app never sends music to another listener or automatically downloads a map.

The host can use **… → Play next** or **Add to end of queue** in the library. Your friend sees manually queued maps in **Listening Room**. With an empty queue, they simply follow the current track. **Get on osu!** opens the missing map on the official website. Install it in the game and refresh your library. **On disk** means the set was found. The player checks the recording itself when playback starts.

![Listening Room example with a sample host and the upcoming OWC tracks](preview/v2/screens/en-room.jpg)

Joining through Discord is experimental. Enable Discord track sharing on both players, then allow joining from the host’s room while playing. Discord receives the temporary invitation code. Anyone who can see that activity can request access. If the desktop client supports [Join](https://docs.discord.com/developers/topics/rpc#activity-join), the running player asks you to confirm. Otherwise, use the code.

With `ow2-`, the app encrypts messages before sending them to the relay over WebSocket. The relay sees the connection IP and a derived room identifier. Encrypted packets can be cached for up to eight seconds to reach another server instance. Keep the invitation private. With `ow1-`, [PeerJS Cloud](https://peerjs.com/client/faq), Google STUN, your optional TURN server and the other participant may see your IP. After approval, the app shares details of the current map and manually queued maps, a recording checksum and playback controls. Files, local paths, login credentials and automatic library order stay on each device. The player allows 25 seconds to reconnect after losing contact.

</details>

## Discord Rich Presence

Open the Discord desktop app for Windows, then turn on **Settings → General → Connections → Show current track in Discord** in osu!wave. Start a track. When Discord accepts the activity, the switch shows **Activity sent to Discord**. Discord's activity privacy settings decide who can see it.

Sharing is off by default. While playing, osu!wave sends the song title, artist, active speed mod and playback times to the local Discord client. The progress bar follows seeks and speed changes. Pausing, quitting or switching sharing off clears the activity. If Discord opens later, the player reconnects automatically.

For beatmaps with an online set ID, osu!wave sends Discord a public cover URL on `assets.ppy.sh` containing that ID. Discord uses the osu!wave icon when there's no set ID or it rejects the image. No local artwork, music files, paths or osu! profile data are sent to Discord.

All listeners use the same public osu!wave application ID. You don't need a bot, a developer account or a separate sign-in.

## Updates

Open **Settings → Updates** to check manually or turn off automatic checks. By default, osu!wave requests the latest public release from `api.github.com` shortly after launch and every six hours. GitHub sees your IP address. Your profile, music library and file paths stay on your PC. The check works without an account and never installs software.

In v2.0 an automatic check can also show one silent desktop notification per new stable build, even while the player is in the tray. Click it to open the release on GitHub. Your operating system may suppress notifications. To turn them off separately, go to **Settings → Updates → Show desktop notifications for updates**. Power saver pauses automatic checks.

Click **Update available** in the player to read the changes. Choose **Open on GitHub**, download **osu-wave.exe**, quit the old player from the tray and replace the EXE. Your settings and playlists stay in your Windows profile. Builds from before update checks were introduced need this manual download once.

For maintainers, use a fresh tag for each stable release. Minor updates go from `v1.01` to `v1.02` and so on. Reserve `v2.0` for a major change. The internal npm versions are `1.1.0`, `1.2.0` and `2.0.0` respectively. Attach **osu-wave.exe**, and start the description with up to four short bullet points. Optional headings `## What's new`, `## Что нового` and `## 更新内容` enable localized summaries. The portable build also detects a replacement under the same tag by checking the upload time and comparing GitHub's SHA-256 digest locally. Editing release notes alone won't trigger a notification.

## Build from source

On Windows x64, install Node.js 24 and npm. The portable build uses tar.exe and the .NET Framework 4.8 C# compiler. Allow Realm's native module and Electron to install.

```sh
npm ci
npm test
npm start
npm run portable
```

The portable binary is written to `dist/portable/osu!wave V2.1.exe`. Use `npm run pack` for the unpacked app.

## Website

GitHub Pages publishes `docs/` from `main`. After changing the app version or the translations in `scripts/site.cjs`, run `node scripts/site.cjs` and commit the regenerated pages and sitemap. The Windows download button always points to the latest release.

The demo loads public cover art from `assets.ppy.sh` and plays short previews from `b.ppy.sh` on demand. Click a sleeve to visit the original beatmap. The site uses the same Manrope font and cursors as the player.

## Credits

An unofficial project by [tohrumeow](https://osu.ppy.sh/users/12764986). The [MIT license](LICENSE) covers the player code. Music, map visuals and third-party assets belong to their creators. Screenshots feature [nuphory — absolute](https://osu.ppy.sh/beatmapsets/2665952). No songs are bundled.

Tournament data comes from [osu! World Cup](https://osu.ppy.sh/wiki/en/Tournaments/OWC) and [Bespoke music](https://osu.ppy.sh/wiki/en/Community/Bespoke_music) by [osu! wiki contributors](https://github.com/ppy/osu-wiki), licensed under [CC BY-NC 4.0](https://github.com/ppy/osu-wiki/blob/master/LICENCE.md). Tables are converted to JSON, joined by ID and annotated with slots and original songs. [Artwork sources and conversion details](README.ru.md#источники-данных).
