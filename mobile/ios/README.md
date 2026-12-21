# osu!wave V2.1 · iPhone & iPad

[English](#english) · [Русский](#ru) · [日本語](#ja) · [简体中文](#zh) · [Deutsch](#de) · [Español](#es) · [Français](#fr) · [Português](#pt)

## Screenshots

<p align="center">
  <a href="../../guide/screens/iphone.png"><img src="../../guide/screens/iphone.png" width="19%" alt="iPhone"></a>
  <a href="../../guide/screens/backup.png"><img src="../../guide/screens/backup.png" width="19%" alt="Backup"></a>
  <a href="../../guide/screens/ipad.png"><img src="../../guide/screens/ipad.png" width="57%" alt="iPad"></a>
</p>

## English

**iOS / iPadOS 16+**　·　[Back to the guide](../../README.md)　·　[Screenshots](#screenshots)

In [Releases](https://github.com/tohrumeow/osu-wave/releases), find **V2.1** and open **Assets**. Choose the file for your device. The **Source code** archives are for building the app yourself.

Save the **unsigned IPA** to Files. It needs your own signature. Choose one method and keep using the same Apple Account and app identifier.

### SideStore

1. [SideStore](https://docs.sidestore.io/docs/installation/install) · Follow the setup guide on a computer once.
2. Use Wi-Fi and enable [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites) to install or refresh.
3. Refresh SideStore itself first.
4. On the device, open **My Apps → +**, select the IPA in Files and wait for installation.

### Sideloadly

1. [Sideloadly](https://sideloadly.io/) · On Windows or Mac, follow the installer prerequisites.
2. Connect the unlocked device by USB, trust the computer, drag in the IPA, select the device, sign in with your Apple Account and press **Start**.

If prompted, trust your profile in **Settings → General → VPN & Device Management** and enable **Developer Mode** in **Privacy & Security**. With free signing, refresh before seven days expire.

### Play your first song

On your computer select the stable or lazer folder. On mobile import an `.osz`, or export a playlist on the computer and import all parts of `Phone-*.zip` together.

Use Import to add a beatmap and tap the song title. On a phone, tap the mini player at the bottom to expand the cover. Turn a tablet sideways to keep the player and library in view together.

### osu!wave Connect

1. Use the same Wi-Fi. On the computer open **Connect → Connect phone**. Scan the QR code in **From PC**, compare the fingerprints, then enter the six digits shown on the phone on the computer.
2. Choose **Library → All** to stream while the PC is available. Save songs before leaving home and check **Downloaded**. A synced list alone contains no audio.
3. If a listed song won’t play, check the PC connection. When the computer is unavailable, tap the download icon and confirm the download if a mirror has the map.

### Listen together

The headphones button opens a room. Share the room code privately. The host can allow the listener to change tracks. Sign in to osu! on both devices. The host creates a room and admits the listener. Back to player opens your library while keeping you in the room.

### Update without losing music

Before updating, save a `.wavecopy` from **Settings → Backup** outside the app. It includes local audio. Install over the previous copy without deleting it. To restore, select Restore from file and open the saved copy. Download the songs you need before creating a backup.

[iPhone · Library](../../guide/screens/iphone.png) · [Playlists](../../guide/screens/playlists.png) · [Backup](../../guide/screens/backup.png)

---

## RU

Для iOS и iPadOS 16 или новее. В [Releases](https://github.com/tohrumeow/osu-wave/releases) найдите **V2.1 → Assets** и сохраните файл с расширением **.ipa**. Распаковывать его не нужно. Если хотите обновлять подпись с телефона, выберите SideStore. Для установки с Windows или macOS можно использовать Sideloadly.

Если на устройстве уже есть osu!wave, сначала откройте «Настройки → Резервная копия». Сохраните файл `.wavecopy` в отдельную личную папку, например в iCloud Drive. В него попадёт локальная музыка. Перед созданием копии скачайте нужные записи с компьютера. Сохраните прежний способ установки, аккаунт Apple и идентификатор приложения. Если система требует удалить старое приложение, остановитесь и проверьте копию.

<p align="center">
  <a href="../../guide/screens/backup.png"><img src="../../guide/screens/backup.png" width="33%" alt="Сохранить копию в «Файлы» или восстановить из файла"></a>
</p>

### Вариант 1 · SideStore

Подходит, если хочется продлевать подпись на телефоне. Для первой настройки понадобятся компьютер, USB-кабель и Wi-Fi. Если SideStore уже настроен, переходите к шагу 4.

1. Прочитайте [требования SideStore](https://docs.sidestore.io/docs/installation/prerequisites). Установите LocalDevVPN на устройство и iloader на компьютер по ссылкам разработчиков.
2. Подключите разблокированный iPhone или iPad к компьютеру. Подтвердите доверие. В iloader войдите в свой аккаунт Apple, выберите устройство и **Install SideStore (Stable)**. Следуйте [официальной инструкции для вашей версии iOS](https://docs.sidestore.io/docs/installation/install).
3. В «Настройки → Основные → VPN и управление устройством» подтвердите доверие к своему профилю. Если система попросит, включите «Настройки → Конфиденциальность и безопасность → Режим разработчика», перезагрузите устройство и подтвердите действие. На телефоне подключите LocalDevVPN, войдите в SideStore с тем же аккаунтом. Откройте **My Apps** и нажмите на счётчик дней у SideStore для первого обновления подписи.
4. Перенесите IPA на устройство, например через личное хранилище iCloud Drive. Подключитесь к Wi-Fi, включите LocalDevVPN и в **SideStore → My Apps → +** выберите файл из «Файлов». Дождитесь появления osu!wave в списке.
5. С бесплатным аккаунтом проверяйте оставшиеся дни и обновляйте обе подписи до окончания семидневного срока. Для продления нужны Wi-Fi и LocalDevVPN. Продление сохраняет текущую версию. Новую версию устанавливайте поверх неё из новой IPA. При сбое смотрите [частые вопросы](https://docs.sidestore.io/docs/faq).

### Вариант 2 · Sideloadly

1. Установите [Sideloadly](https://sideloadly.io/) на Windows или macOS. В Windows проверьте требования к версиям iTunes и iCloud на странице разработчика.
2. Подключите разблокированное устройство по USB, подтвердите доверие и выберите устройство в Sideloadly. Перетащите IPA в окно. Введите свой Apple Account и нажмите **Start**. Пароли, коды и файлы привязки никому не отправляйте.
3. После установки подтвердите доверие к профилю и включите [режим разработчика](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device), если потребуется. Откройте osu!wave. С бесплатной подписью заранее проверяйте продление через Sideloadly на компьютере. Если автоматическое обновление не настроено, повторите установку с тем же аккаунтом до истечения семи дней.

### Первая песня

1. Откройте «Импорт» и выберите карту `.osz` с MP3 в «Файлах».
2. В «Библиотеке» нажмите на название трека. На iPhone коснитесь мини-плеера внизу, чтобы развернуть обложку. Поверните iPad горизонтально для одновременного просмотра плеера и списка.
3. Чтобы слушать с ПК, подключите оба устройства к одной сети Wi-Fi. На компьютере откройте «Connect → Подключить телефон», на устройстве выберите «С ПК» и отсканируйте QR-код. Сверьте отпечатки и введите шесть цифр с телефона на компьютере.
4. Выберите трек в разделе «Библиотека → Все». Для прослушивания без ПК сохраните его на устройстве и проверьте фильтр «Скачанные».

### Как вернуть музыку

Откройте «Настройки → Резервная копия → Восстановить из файла» и выберите сохранённый файл `.wavecopy`. Проверьте разделы «Скачанные», «Любимые» и «Плейлисты».

### Вместе с друзьями

1. Войдите в osu! на обоих устройствах и нажмите на значок наушников.
2. Ведущий создаёт комнату и отправляет код другу лично. Слушатель вводит его, а ведущий подтверждает вход.
3. Если хотите выбирать треки по очереди, разрешите слушателю менять песни. Нажмите «К плееру», чтобы вернуться к библиотеке и остаться в комнате.

[Общее руководство V2.1](../../README.ru.md)

---

## JA

**iOS / iPadOS 16+**　·　[ガイドに戻る](../../README.ja.md)　·　[スクリーンショット](#screenshots)

[Releases](https://github.com/tohrumeow/osu-wave/releases) で **V2.1 → Assets** を開き、端末に合ったファイルを選んでください。**Source code** は自分でビルドする場合に使います。

**未署名の IPA** を「ファイル」に保存し、自分のアカウントで署名します。以下のどちらかを選び、更新時も同じ Apple Account とアプリ ID を使います。

### SideStore

1. [SideStore](https://docs.sidestore.io/docs/installation/install) · 初回のみパソコンを使って公式手順で設定します。
2. インストールと署名更新には Wi-Fi と [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites) が必要です。
3. 先に SideStore 自体の署名を更新します。
4. 端末の **My Apps → ＋** から IPA を選び、インストール完了を待ちます。

### Sideloadly

1. [Sideloadly](https://sideloadly.io/) · Windows または Mac に必要なソフトをインストールします。
2. ロックを解除した端末を USB で接続し、パソコンを信頼します。
3. IPA をドラッグし、端末を選び、自分の Apple Account でログインして **Start** を押します。

必要に応じて「設定 → 一般 → VPN とデバイス管理」で自分のプロファイルを信頼し、「プライバシーとセキュリティ」で「デベロッパモード」を有効にします。無料署名は 7 日以内に更新してください。

### 最初の曲を再生

パソコンでは stable または lazer のフォルダを選びます。スマホでは `.osz` を読み込むか、パソコンから書き出したプレイリストの `Phone-*.zip` を全パートまとめて読み込みます。

「インポート」から譜面を追加し、曲名をタップします。スマホでは下のミニプレイヤーをタップして拡大できます。タブレットは横にすると曲一覧とプレイヤーが並びます。

### osu!wave Connect

1. 同じ Wi-Fi に接続し、パソコンで **Connect → Connect phone** を開きます。スマホの **From PC** で QR コードを読み取り、指紋が一致したらスマホに表示された 6 桁をパソコンに入力します。
2. パソコンに接続中は「ライブラリ → すべて」からストリーミング再生できます。外出前に曲を保存し、ダウンロード済みの一覧で確認してください。リストだけでは音源は保存されません。
3. 曲が再生されない場合は PC との接続を確認します。PC がオフでもミラーに譜面があれば、ダウンロードアイコンから保存できます。

### 一緒に聴く

ヘッドホンのボタンでルームを開き、友達に個別にコードを送ります。ホストは相手に選曲を許可できます。 両方の端末で osu! にログインします。ホストがルームを作り参加を許可します。プレイヤーに戻っても接続は続きます。

### 曲を残して更新

更新前に「設定 → バックアップ」から `.wavecopy` をアプリの外に保存します。端末内の音源も含まれます。旧版を削除せずに上書きしてください。 復元するには「ファイルから復元」でコピーを選びます。必要な曲はバックアップ前にダウンロードしてください。

[iPhone · ライブラリ](../../guide/screens/iphone.png) · [プレイリスト](../../guide/screens/playlists.png) · [バックアップ](../../guide/screens/backup.png)

---

## ZH

**iOS / iPadOS 16+**　·　[返回指南](../../README.zh.md)　·　[界面截图](#screenshots)

在 [Releases](https://github.com/tohrumeow/osu-wave/releases) 中找到 **V2.1**，展开 **Assets** 并选择适合设备的文件。**Source code** 用于自行编译。

将**未签名的 IPA** 保存到“文件”。你需要自行签名。任选以下一种方法，后续更新请保持相同的 Apple 账户和应用标识符。

### SideStore

1. [SideStore](https://docs.sidestore.io/docs/installation/install) · 首次使用电脑按官方指南完成设置。
2. 安装和续签时请连接 Wi-Fi 并开启 [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites)。
3. 先给 SideStore 本身续签。
4. 在设备上打开 **My Apps → +**，从“文件”中选择 IPA，等待安装完成。

### Sideloadly

1. [Sideloadly](https://sideloadly.io/) · 按说明在 Windows 或 Mac 上安装所需组件。
2. 用 USB 连接已解锁的设备并信任电脑，拖入 IPA，选中设备，登录自己的 Apple 账户并点击 **Start**。

如有提示，在“设置 → 通用 → VPN 与设备管理”中信任自己的描述文件，并在“隐私与安全性”里打开“开发者模式”。免费签名请在七天到期前刷新。

### 播放第一首歌

电脑上选择 stable 或 lazer 文件夹。手机上导入 `.osz`，或在电脑上导出歌单，然后一次导入所有 `Phone-*.zip` 分卷。

通过“导入”添加谱面，点按曲名即可播放。点按手机底部的迷你播放器可以放大封面。将平板横放即可同时看到播放器和曲库。

### osu!wave Connect

1. 连接同一 Wi-Fi，在电脑上打开 **Connect → Connect phone**。在手机的 **From PC** 里扫描二维码，核对指纹后，在电脑上输入手机显示的六位数字。
2. 电脑在线时，在“曲库 → 全部”中直接播放。出门前请保存歌曲，并在“已下载”里确认。仅同步列表不会保存音频。
3. 如果列表中的歌曲无法播放，请检查电脑连接。电脑离线时，点按歌曲旁的下载图标，若镜像站有对应谱面即可确认下载。

### 一起听

点击耳机按钮打开房间，私下把房间码发给朋友。房主可以允许听众切歌。 两台设备都要登录 osu!。房主创建房间并确认听众加入。点按“返回播放器”可以在保持连接的同时浏览曲库。

### 更新并保留音乐

更新前，在“设置 → 备份”中将 `.wavecopy` 保存到应用之外。它包含本地音频。请直接覆盖安装，保留旧版数据。 需要恢复时，选择“从文件恢复”并打开备份。备份前请先下载想保留的歌曲。

[iPhone · 曲库](../../guide/screens/iphone.png) · [歌单](../../guide/screens/playlists.png) · [备份](../../guide/screens/backup.png)

---

## DE

**iOS / iPadOS 16+**　·　[Zur Anleitung](../../README.de.md)　·　[Screenshots](#screenshots)

Öffne unter [Releases](https://github.com/tohrumeow/osu-wave/releases) **V2.1 → Assets** und wähle die Datei für dein Gerät. **Source code** brauchst du nur zum Selbstbauen.

Speichere die **unsignierte IPA** in Dateien. Du signierst sie selbst. Wähle einen Weg und verwende bei Updates denselben Apple Account und dieselbe App-ID.

### SideStore

1. [SideStore](https://docs.sidestore.io/docs/installation/install) · Richte SideStore einmal am Computer nach Anleitung ein.
2. Nutze für Installation und Erneuerung WLAN und [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites).
3. Erneuere zuerst SideStore selbst.
4. Öffne auf dem Gerät **My Apps → +**, wähle die IPA aus und warte auf die Installation.

### Sideloadly

1. [Sideloadly](https://sideloadly.io/) · Installiere unter Windows oder macOS die erforderlichen Komponenten.
2. Verbinde das entsperrte Gerät über USB und vertraue dem Computer.
3. Ziehe die IPA ins Fenster, wähle dein Gerät, melde dich mit deinem Apple Account an und drücke **Start**.

Vertraue bei Bedarf deinem Profil unter **Einstellungen → Allgemein → VPN und Geräteverwaltung**. Aktiviere den Entwicklermodus unter Datenschutz & Sicherheit. Erneuere die kostenlose Signatur vor Ablauf von sieben Tagen.

### Dein erster Song

Wähle am Rechner den Ordner von stable oder lazer. Importiere mobil eine `.osz` oder exportiere eine Playlist am PC und importiere alle Teile von `Phone-*.zip` zusammen.

Importiere eine Beatmap und tippe auf den Titel. Auf dem Handy öffnet der Mini-Player unten das Cover. Im Querformat zeigt das Tablet Player und Bibliothek nebeneinander.

### osu!wave Connect

1. Nutze dasselbe WLAN. Öffne am Rechner **Connect → Connect phone** und scanne den QR-Code unter **From PC**. Vergleiche die Fingerabdrücke und gib die sechs Ziffern vom Handy am Rechner ein.
2. Unter **Bibliothek → Alle** kannst du streamen, solange dein PC erreichbar ist. Speichere Songs vor dem Losgehen und prüfe die Downloads. Eine synchronisierte Liste enthält kein Audio.
3. Prüfe bei fehlendem Ton die Verbindung zum PC. Ist der PC offline, tippe auf das Downloadsymbol und bestätige den Download, sofern die Map auf einem Spiegelserver liegt.

### Gemeinsam hören

Das Kopfhörersymbol öffnet den Raum. Teile den Code privat. Der Gastgeber kann dem Zuhörer erlauben, Titel zu wechseln. Melde dich auf beiden Geräten bei osu! an. Der Gastgeber erstellt den Raum und bestätigt den Beitritt. Zurück zum Player lässt die Verbindung bestehen.

### Aktualisieren und Musik behalten

Speichere vor dem Update unter **Einstellungen → Backup** eine `.wavecopy` außerhalb der App. Sie enthält lokale Audiodateien. Installiere das Update ohne Deinstallation. Wähle zum Wiederherstellen die gesicherte Datei aus. Lade wichtige Songs vor dem Backup herunter.

[iPhone · Bibliothek](../../guide/screens/iphone.png) · [Playlists](../../guide/screens/playlists.png) · [Backup](../../guide/screens/backup.png)

---

## ES

**iOS / iPadOS 16+**　·　[Volver a la guía](../../README.es.md)　·　[Capturas](#screenshots)

En [Releases](https://github.com/tohrumeow/osu-wave/releases), abre **V2.1 → Assets** y elige el archivo para tu dispositivo. **Source code** sirve para compilar la aplicación.

Guarda el **IPA sin firmar** en Archivos. Necesita tu firma. Elige un método y conserva la misma cuenta de Apple y el mismo identificador de aplicación.

### SideStore

1. [SideStore](https://docs.sidestore.io/docs/installation/install) · Completa la configuración inicial en un ordenador siguiendo la guía.
2. Usa Wi-Fi y activa [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites) para instalar y renovar.
3. Renueva primero la firma de SideStore.
4. En tu dispositivo, abre **My Apps → +**, selecciona el IPA en Archivos y espera a que se instale.

### Sideloadly

1. [Sideloadly](https://sideloadly.io/) · Instala los componentes necesarios en Windows o Mac.
2. Conecta el dispositivo desbloqueado por USB y confía en el ordenador.
3. Arrastra el IPA a la ventana, selecciona el dispositivo, inicia sesión con tu cuenta de Apple y pulsa **Start**.

Si te lo pide, confía en tu perfil en **Ajustes → General → VPN y gestión de dispositivos** y activa el modo de desarrollador en Privacidad y seguridad. Renueva la firma gratuita antes de que pasen siete días.

### Tu primera canción

En el ordenador, elige la carpeta de stable o lazer. En el móvil, importa un `.osz` o exporta una lista desde el PC e importa juntas todas las partes `Phone-*.zip`.

Importa un mapa y toca el título. En el móvil, toca el minirreproductor inferior para ampliar la portada. Gira la tableta para ver el reproductor y la biblioteca a la vez.

### osu!wave Connect

1. Con ambos dispositivos en la misma red Wi-Fi, abre **Connect → Connect phone** en el PC. Escanea el QR desde **From PC**, compara las huellas e introduce en el PC los seis dígitos del móvil.
2. En **Biblioteca → Todo** puedes escuchar música mientras el PC esté disponible. Antes de salir, guarda los temas y comprueba las descargas. La lista sincronizada por sí sola no incluye audio.
3. Si una canción no se reproduce, revisa la conexión al PC. Con el PC apagado, toca el icono de descarga y confirma si el mapa está disponible en un servidor espejo.

### Escuchar juntos

El icono de auriculares abre la sala. Envía el código en privado. El anfitrión puede permitir que el oyente cambie de canción. Inicia sesión en osu! en ambos dispositivos. El anfitrión crea la sala y confirma el acceso. Volver al reproductor mantiene la conexión.

### Actualizar sin perder música

Antes de actualizar, guarda una copia `.wavecopy` fuera de la aplicación desde **Ajustes → Copia de seguridad**. Incluye la música local. Instala la nueva versión sin borrar la anterior. Para restaurar, abre el archivo de la copia de seguridad. Descarga los temas que quieras guardar antes de hacer la copia.

[iPhone · Biblioteca](../../guide/screens/iphone.png) · [Listas](../../guide/screens/playlists.png) · [Copia de seguridad](../../guide/screens/backup.png)

---

## FR

**iOS / iPadOS 16+**　·　[Retour au guide](../../README.fr.md)　·　[Captures d’écran](#screenshots)

Dans [Releases](https://github.com/tohrumeow/osu-wave/releases), ouvrez **V2.1 → Assets** et choisissez le fichier pour votre appareil. **Source code** sert à compiler l’application.

Enregistrez l’**IPA non signé** dans Fichiers. Vous devez le signer vous-même. Choisissez une méthode et conservez le même compte Apple et le même identifiant d’application.

### SideStore

1. [SideStore](https://docs.sidestore.io/docs/installation/install) · Suivez le guide de configuration initiale sur ordinateur.
2. Pour installer ou renouveler, utilisez le Wi-Fi et activez [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites).
3. Renouvelez d’abord la signature de SideStore.
4. Sur votre appareil, ouvrez **My Apps → +**, sélectionnez l’IPA dans Fichiers et attendez la fin de l’installation.

### Sideloadly

1. [Sideloadly](https://sideloadly.io/) · Installez les composants requis sur Windows ou Mac.
2. Branchez l’appareil déverrouillé en USB et faites confiance à l’ordinateur.
3. Glissez l’IPA dans la fenêtre, sélectionnez l’appareil, connectez votre compte Apple et cliquez sur **Start**.

Si nécessaire, approuvez votre profil dans **Réglages → Général → VPN et gestion de l’appareil** et activez le mode développeur dans Confidentialité et sécurité. Renouvelez la signature gratuite avant la fin des sept jours.

### Écouter le premier morceau

Sur ordinateur, choisissez le dossier de stable ou lazer. Sur mobile, importez un fichier `.osz` ou exportez une playlist sur PC et importez ensemble toutes les parties `Phone-*.zip`.

Importez une map, puis touchez son titre. Sur téléphone, touchez le mini-lecteur pour agrandir la pochette. Sur tablette, passez en paysage pour voir le lecteur à côté de la bibliothèque.

### osu!wave Connect

1. Sur le même Wi-Fi, ouvrez **Connect → Connect phone** sur PC. Scannez le QR dans **From PC**, comparez les empreintes et saisissez sur le PC les six chiffres du téléphone.
2. Dans **Bibliothèque → Tous**, écoutez les titres tant que le PC est accessible. Avant de partir, enregistrez vos morceaux et vérifiez les téléchargements. La liste seule ne contient aucun fichier audio.
3. Si un morceau ne démarre pas, vérifiez la connexion au PC. Si le PC est hors ligne, touchez l’icône de téléchargement et confirmez si la map est disponible sur un site miroir.

### Écouter ensemble

Le casque ouvre le salon. Partagez son code en privé. L’hôte peut autoriser l’autre personne à changer de morceau. Connectez-vous à osu! sur les deux appareils. L’hôte crée le salon et accepte la demande. Le retour au lecteur conserve la connexion.

### Mettre à jour et garder sa musique

Avant la mise à jour, enregistrez une copie `.wavecopy` hors de l’app depuis **Réglages → Sauvegarde**. Elle contient les morceaux locaux. Installez la nouvelle version sans supprimer l’ancienne. Pour restaurer, choisissez la sauvegarde dans Fichiers. Téléchargez les titres à conserver avant la sauvegarde.

[iPhone · Bibliothèque](../../guide/screens/iphone.png) · [Playlists](../../guide/screens/playlists.png) · [Sauvegarde](../../guide/screens/backup.png)

---

## PT

**iOS / iPadOS 16+**　·　[Voltar ao guia](../../README.pt.md)　·　[Capturas de tela](#screenshots)

Em [Releases](https://github.com/tohrumeow/osu-wave/releases), abra **V2.1 → Assets** e escolha o arquivo para o seu dispositivo. **Source code** serve para compilar o app.

Salve o **IPA sem assinatura** em Arquivos. Você precisa assiná-lo. Escolha um método e mantenha a mesma Conta Apple e o mesmo identificador do app.

### SideStore

1. [SideStore](https://docs.sidestore.io/docs/installation/install) · Siga o guia de configuração inicial no computador.
2. Use Wi-Fi e ative o [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites) para instalar e renovar.
3. Renove primeiro o próprio SideStore.
4. No aparelho, abra **My Apps → +**, selecione o IPA em Arquivos e aguarde a instalação.

### Sideloadly

1. [Sideloadly](https://sideloadly.io/) · Instale os componentes necessários no Windows ou Mac.
2. Conecte o aparelho desbloqueado via USB e confie no computador.
3. Arraste o IPA para a janela, selecione o aparelho, entre com sua Conta Apple e clique em **Start**.

Se solicitado, confie no seu perfil em **Ajustes → Geral → VPN e Gerenciamento de Dispositivo** e ative o Modo de Desenvolvedor em Privacidade e Segurança. Renove a assinatura gratuita antes de completar sete dias.

### Sua primeira música

No computador, selecione a pasta do stable ou lazer. No celular, importe um `.osz` ou exporte uma playlist no PC e importe todas as partes `Phone-*.zip` juntas.

Importe um mapa e toque no título. No celular, toque no miniplayer embaixo para ampliar a capa. Gire o tablet para ver o player ao lado da biblioteca.

### osu!wave Connect

1. Na mesma rede Wi-Fi, abra **Connect → Connect phone** no PC. Leia o QR em **From PC**, confira as impressões digitais e digite no PC os seis números exibidos no celular.
2. Em **Biblioteca → Todas**, ouça enquanto o PC estiver acessível. Antes de sair, salve as músicas e confira os downloads. A lista sincronizada sozinha não contém áudio.
3. Se a faixa não tocar, confira a conexão ao PC. Quando ele estiver desligado, toque no ícone de download e confirme se o mapa estiver disponível em um espelho.

### Ouvir juntos

O botão de fones abre a sala. Envie o código em particular. O anfitrião pode permitir que o ouvinte troque a música. Entre no osu! nos dois aparelhos. O anfitrião cria a sala e aceita o ouvinte. Voltar ao player mantém a conexão.

### Atualizar sem perder músicas

Antes de atualizar, salve uma cópia `.wavecopy` fora do app em **Ajustes → Backup**. Ela inclui a música local. Instale a nova versão sem remover a anterior. Para restaurar, selecione o arquivo do backup. Baixe as músicas importantes antes de fazer a cópia.

[iPhone · Biblioteca](../../guide/screens/iphone.png) · [Playlists](../../guide/screens/playlists.png) · [Backup](../../guide/screens/backup.png)

---

[English](#english) · [Русский](#ru) · [日本語](#ja) · [简体中文](#zh) · [Deutsch](#de) · [Español](#es) · [Français](#fr) · [Português](#pt)
