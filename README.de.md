[English](README.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [简体中文](README.zh.md) · **Deutsch** · [Español](README.es.md) · [Français](README.fr.md) · [Português](README.pt.md)

<p align="center"><img src="mobile/android/res/drawable-nodpi/wave_logo.png" width="78" alt="osu!wave"></p>

# osu!wave V2.1 · Deine osu!-Musik auf dem Rechner und unterwegs

Höre Songs aus **osu!stable** und **osu!lazer** in einer Bibliothek. Erstelle Playlists oder höre zusammen mit Freunden in einem Raum. Lokale Musik läuft offline ohne Anmeldung.

**[Downloads](https://github.com/tohrumeow/osu-wave/releases)**　·　[Installation](#install)　·　[Android](#android)　·　[iPhone & iPad](#ios)　·　[Musik und Connect](#connect)　·　[Screenshots](#screens)　·　[Telegram](https://t.me/osuwave)

Nimm deine osu!-Playlists auf dem Smartphone oder Tablet mit. Streame vom PC über Connect, speichere Musik für unterwegs und wähle im Raum gemeinsam mit Freunden Titel aus.

<p align="center">
  <a href="guide/screens/phone-room.jpg"><img src="guide/screens/phone-room.jpg" width="21%" alt="Android · Listening Room"></a>
  <a href="guide/screens/tablet-player.jpg"><img src="guide/screens/tablet-player.jpg" width="73%" alt="Android · Tablet"></a>
</p>

<p align="center"><a href="guide/screens/desktop.png">Windows</a>　·　<a href="https://tohrumeow.github.io/osu-wave/support/">♡ Projekt unterstützen</a></p>

<a id="install"></a>

## Installation

Öffne unter [Releases](https://github.com/tohrumeow/osu-wave/releases) **V2.1 → Assets** und wähle die Datei für dein Gerät. **Source code** brauchst du nur zum Selbstbauen.

### Desktop

**Windows x64**　Beende die alte Version im Infobereich. Starte `osu-wave.exe`. Entpacke bei einem ZIP zuerst den ganzen Ordner und lass die Dateien zusammen.

**macOS**　Öffne das DMG für Apple Silicon oder Intel und ziehe osu!wave in den Ordner Programme.

**Linux x64**　Speichere das AppImage, erlaube die Ausführung in den Dateieigenschaften und öffne es.

<a id="android"></a>

### Android 8+

1. Lade die **APK** auf dein Handy oder Tablet und öffne sie im Ordner Downloads.
2. Erlaube die Installation bei Nachfrage nur für diesen Browser oder Dateimanager. Tippe auf **Installieren** und entziehe die Berechtigung danach wieder.
3. Installiere Updates mit identischem Paketnamen und identischer Signatur über die vorhandene App. Sichere die Originaldateien vor einem Wechsel.

[Schritt für Schritt →](mobile/android/README.md#de)

<a id="ios"></a>

### iPhone & iPad · iOS / iPadOS 16+

Speichere die **unsignierte IPA** in Dateien. Du signierst sie selbst. Wähle einen Weg und verwende bei Updates denselben Apple Account und dieselbe App-ID.

- **[SideStore](https://docs.sidestore.io/docs/installation/install)**　Richte SideStore einmal am Computer nach Anleitung ein. Nutze für Installation und Erneuerung WLAN und [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites). Erneuere zuerst SideStore selbst. Öffne auf dem Gerät **My Apps → +**, wähle die IPA aus und warte auf die Installation.
- **[Sideloadly](https://sideloadly.io/)**　Installiere unter Windows oder macOS die erforderlichen Komponenten. Verbinde das entsperrte Gerät über USB und vertraue dem Computer. Ziehe die IPA ins Fenster, wähle dein Gerät, melde dich mit deinem Apple Account an und drücke **Start**.

Vertraue bei Bedarf deinem Profil unter **Einstellungen → Allgemein → VPN und Geräteverwaltung**. Aktiviere den Entwicklermodus unter Datenschutz & Sicherheit. Erneuere die kostenlose Signatur vor Ablauf von sieben Tagen.

> Speichere vor dem Update unter **Einstellungen → Backup** eine `.wavecopy` außerhalb der App. Sie enthält lokale Audiodateien. Installiere das Update ohne Deinstallation.

[Schritt für Schritt →](mobile/ios/README.md#de)

<a id="connect"></a>

## Musik und Connect

### Dein erster Song

Wähle am Rechner den Ordner von stable oder lazer. Importiere mobil eine `.osz` oder exportiere eine Playlist am PC und importiere alle Teile von `Phone-*.zip` zusammen.

Importiere eine Beatmap und tippe auf den Titel. Auf dem Handy öffnet der Mini-Player unten das Cover. Im Querformat zeigt das Tablet Player und Bibliothek nebeneinander.

**Beatmaps zum Ausprobieren · OWC 2026**　[absolute](https://osu.ppy.sh/beatmapsets/2665952#osu/6042751) · [The World Stands Frozen](https://osu.ppy.sh/beatmapsets/2662195#osu/6030521) · [A Capriccio in Blue](https://osu.ppy.sh/beatmapsets/2665984#osu/6042963)

### osu!wave Connect

1. Nutze dasselbe WLAN. Öffne am Rechner **Connect → Connect phone** und scanne den QR-Code unter **From PC**. Vergleiche die Fingerabdrücke und gib die sechs Ziffern vom Handy am Rechner ein.
2. Unter **Bibliothek → Alle** kannst du streamen, solange dein PC erreichbar ist. Speichere Songs vor dem Losgehen und prüfe die Downloads. Eine synchronisierte Liste enthält kein Audio.
3. Prüfe bei fehlendem Ton die Verbindung zum PC. Ist der PC offline, tippe auf das Downloadsymbol und bestätige den Download, sofern die Map auf einem Spiegelserver liegt.

### Gemeinsam hören

Das Kopfhörersymbol öffnet den Raum. Teile den Code privat. Der Gastgeber kann dem Zuhörer erlauben, Titel zu wechseln. Melde dich auf beiden Geräten bei osu! an. Der Gastgeber erstellt den Raum und bestätigt den Beitritt. Zurück zum Player lässt die Verbindung bestehen.

<p align="center">
  <a href="guide/screens/downloads.jpg"><img src="guide/screens/downloads.jpg" width="23%" alt="Downloads"></a>
  <a href="guide/screens/room.jpg"><img src="guide/screens/room.jpg" width="23%" alt="Raum"></a>
  <a href="guide/screens/speed.jpg"><img src="guide/screens/speed.jpg" width="23%" alt="Tempo"></a>
  <a href="guide/screens/playlists.png"><img src="guide/screens/playlists.png" width="23%" alt="Playlists"></a>
</p>

<p align="center">Downloads　·　Raum　·　Tempo　·　Playlists</p>

<a id="screens"></a>

![osu!wave V2.1 · Windows](guide/screens/desktop.png)

## Screenshots

<p align="center">
  <a href="guide/screens/android.jpg"><img src="guide/screens/android.jpg" width="20%" alt="Android · Wiedergabe"></a>
  <a href="guide/screens/iphone.png"><img src="guide/screens/iphone.png" width="20%" alt="iPhone · Bibliothek"></a>
  <a href="guide/screens/ipad.png"><img src="guide/screens/ipad.png" width="57%" alt="iPad · Player und Bibliothek"></a>
</p>

[Android](guide/screens/android.jpg)　·　[iPhone](guide/screens/iphone.png)　·　[iPad](guide/screens/ipad.png)　·　[Vollbild auf dem Android-Tablet](guide/screens/android-tablet.jpg)

---

Kostenloser, inoffizieller Player von [tohrumeow](https://osu.ppy.sh/users/12764986) · [Fehler melden](https://github.com/tohrumeow/osu-wave/issues) · [osu!](https://osu.ppy.sh/) · [Quellen und Mitwirkende](reference/desktop.md)

Wenn dir der Player gefällt, gib dem Projekt auf GitHub einen Stern. Nenne bei Fehlern bitte Gerät, Version und die Schritte zum Nachstellen.
