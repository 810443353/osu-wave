[English](README.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · [简体中文](README.zh.md) · [Deutsch](README.de.md) · [Español](README.es.md) · **Français** · [Português](README.pt.md)

<p align="center"><img src="mobile/android/res/drawable-nodpi/wave_logo.png" width="78" alt="osu!wave"></p>

# osu!wave V2.1 · La musique de vos maps osu! sur ordinateur et sur mobile

Retrouvez les titres de **osu!stable** et **osu!lazer** dans la même bibliothèque. Créez des playlists ou rejoignez un ami dans un salon d’écoute. Les morceaux locaux fonctionnent hors ligne, sans compte.

**[Télécharger](https://github.com/tohrumeow/osu-wave/releases)**　·　[Installation](#install)　·　[Android](#android)　·　[iPhone & iPad](#ios)　·　[Musique et Connect](#connect)　·　[Captures d’écran](#screens)　·　[Telegram](https://t.me/osuwave)

Emportez vos playlists osu! sur téléphone ou tablette. Écoutez vos titres depuis le PC avec Connect, enregistrez-les pour les trajets hors ligne et choisissez la musique à deux dans un salon.

<p align="center">
  <a href="guide/screens/phone-room.jpg"><img src="guide/screens/phone-room.jpg" width="21%" alt="Android · Listening Room"></a>
  <a href="guide/screens/tablet-player.jpg"><img src="guide/screens/tablet-player.jpg" width="73%" alt="Android · Tablet"></a>
</p>

<p align="center"><a href="guide/screens/desktop.png">Windows</a>　·　<a href="https://tohrumeow.github.io/osu-wave/support/">♡ Soutenir le projet</a></p>

<a id="install"></a>

## Installation

Dans [Releases](https://github.com/tohrumeow/osu-wave/releases), ouvrez **V2.1 → Assets** et choisissez le fichier pour votre appareil. **Source code** sert à compiler l’application.

### Ordinateur

**Windows x64**　Quittez le lecteur via la zone de notification. Lancez `osu-wave.exe`. Pour un ZIP, extrayez d’abord tout le dossier et conservez les fichiers ensemble.

**macOS**　Ouvrez le DMG pour puce Apple ou Intel, puis faites glisser osu!wave dans Applications.

**Linux x64**　Enregistrez l’AppImage, autorisez son exécution dans les propriétés du fichier, puis ouvrez-le.

<a id="android"></a>

### Android 8+

1. Téléchargez l’**APK** sur votre téléphone ou tablette et ouvrez-le dans Téléchargements.
2. Si Android le demande, autorisez uniquement ce navigateur ou gestionnaire de fichiers à installer des applications. Touchez **Installer**, puis retirez cette autorisation.
3. Installez la mise à jour par-dessus la version portant le même nom de paquet et la même signature. Conservez les maps originales avant de changer de version.

[Guide détaillé →](mobile/android/README.md#fr)

<a id="ios"></a>

### iPhone & iPad · iOS / iPadOS 16+

Enregistrez l’**IPA non signé** dans Fichiers. Vous devez le signer vous-même. Choisissez une méthode et conservez le même compte Apple et le même identifiant d’application.

- **[SideStore](https://docs.sidestore.io/docs/installation/install)**　Suivez le guide de configuration initiale sur ordinateur. Pour installer ou renouveler, utilisez le Wi-Fi et activez [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites). Renouvelez d’abord la signature de SideStore. Sur votre appareil, ouvrez **My Apps → +**, sélectionnez l’IPA dans Fichiers et attendez la fin de l’installation.
- **[Sideloadly](https://sideloadly.io/)**　Installez les composants requis sur Windows ou Mac. Branchez l’appareil déverrouillé en USB et faites confiance à l’ordinateur. Glissez l’IPA dans la fenêtre, sélectionnez l’appareil, connectez votre compte Apple et cliquez sur **Start**.

Si nécessaire, approuvez votre profil dans **Réglages → Général → VPN et gestion de l’appareil** et activez le mode développeur dans Confidentialité et sécurité. Renouvelez la signature gratuite avant la fin des sept jours.

> Avant la mise à jour, enregistrez une copie `.wavecopy` hors de l’app depuis **Réglages → Sauvegarde**. Elle contient les morceaux locaux. Installez la nouvelle version sans supprimer l’ancienne.

[Guide détaillé →](mobile/ios/README.md#fr)

<a id="connect"></a>

## Musique et Connect

### Écouter le premier morceau

Sur ordinateur, choisissez le dossier de stable ou lazer. Sur mobile, importez un fichier `.osz` ou exportez une playlist sur PC et importez ensemble toutes les parties `Phone-*.zip`.

Importez une map, puis touchez son titre. Sur téléphone, touchez le mini-lecteur pour agrandir la pochette. Sur tablette, passez en paysage pour voir le lecteur à côté de la bibliothèque.

**Maps à essayer · OWC 2026**　[absolute](https://osu.ppy.sh/beatmapsets/2665952#osu/6042751) · [The World Stands Frozen](https://osu.ppy.sh/beatmapsets/2662195#osu/6030521) · [A Capriccio in Blue](https://osu.ppy.sh/beatmapsets/2665984#osu/6042963)

### osu!wave Connect

1. Sur le même Wi-Fi, ouvrez **Connect → Connect phone** sur PC. Scannez le QR dans **From PC**, comparez les empreintes et saisissez sur le PC les six chiffres du téléphone.
2. Dans **Bibliothèque → Tous**, écoutez les titres tant que le PC est accessible. Avant de partir, enregistrez vos morceaux et vérifiez les téléchargements. La liste seule ne contient aucun fichier audio.
3. Si un morceau ne démarre pas, vérifiez la connexion au PC. Si le PC est hors ligne, touchez l’icône de téléchargement et confirmez si la map est disponible sur un site miroir.

### Écouter ensemble

Le casque ouvre le salon. Partagez son code en privé. L’hôte peut autoriser l’autre personne à changer de morceau. Connectez-vous à osu! sur les deux appareils. L’hôte crée le salon et accepte la demande. Le retour au lecteur conserve la connexion.

<p align="center">
  <a href="guide/screens/downloads.jpg"><img src="guide/screens/downloads.jpg" width="23%" alt="Téléchargements"></a>
  <a href="guide/screens/room.jpg"><img src="guide/screens/room.jpg" width="23%" alt="Salon"></a>
  <a href="guide/screens/speed.jpg"><img src="guide/screens/speed.jpg" width="23%" alt="Vitesse"></a>
  <a href="guide/screens/playlists.png"><img src="guide/screens/playlists.png" width="23%" alt="Playlists"></a>
</p>

<p align="center">Téléchargements　·　Salon　·　Vitesse　·　Playlists</p>

<a id="screens"></a>

![osu!wave V2.1 · Windows](guide/screens/desktop.png)

## Captures d’écran

<p align="center">
  <a href="guide/screens/android.jpg"><img src="guide/screens/android.jpg" width="20%" alt="Android · Lecture"></a>
  <a href="guide/screens/iphone.png"><img src="guide/screens/iphone.png" width="20%" alt="iPhone · Bibliothèque"></a>
  <a href="guide/screens/ipad.png"><img src="guide/screens/ipad.png" width="57%" alt="iPad · Lecteur et bibliothèque"></a>
</p>

[Android](guide/screens/android.jpg)　·　[iPhone](guide/screens/iphone.png)　·　[iPad](guide/screens/ipad.png)　·　[Plein écran sur tablette Android](guide/screens/android-tablet.jpg)

---

Lecteur gratuit et non officiel créé par [tohrumeow](https://osu.ppy.sh/users/12764986) · [Signaler un problème](https://github.com/tohrumeow/osu-wave/issues) · [osu!](https://osu.ppy.sh/) · [Sources et crédits](reference/desktop.md)

Si le lecteur vous plaît, laissez une étoile sur GitHub. Pour signaler un problème, précisez votre appareil, la version et les étapes pour le reproduire.
