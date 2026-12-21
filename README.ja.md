[English](README.md) · [Русский](README.ru.md) · **日本語** · [简体中文](README.zh.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Português](README.pt.md)

<p align="center"><img src="mobile/android/res/drawable-nodpi/wave_logo.png" width="78" alt="osu!wave"></p>

# osu!wave V2.1 · いつもの osu! の曲を、パソコンでもスマホでも

**osu!stable** と **osu!lazer** の曲をひとつのライブラリで管理できます。プレイリストを作ったり、友達とルームで同じ曲を聴いたりできます。端末内の曲はログインせずにオフラインで再生できます。

**[ダウンロード](https://github.com/tohrumeow/osu-wave/releases)**　·　[インストール](#install)　·　[Android](#android)　·　[iPhone & iPad](#ios)　·　[曲の追加と Connect](#connect)　·　[スクリーンショット](#screens)　·　[Telegram](https://t.me/osuwave)

PC の osu! プレイリストをスマホやタブレットでも楽しめます。Connect で再生し、オフライン用に保存したり、ルームで友達と曲を選んだりできます。

<p align="center">
  <a href="guide/screens/phone-room.jpg"><img src="guide/screens/phone-room.jpg" width="21%" alt="Android · Listening Room"></a>
  <a href="guide/screens/tablet-player.jpg"><img src="guide/screens/tablet-player.jpg" width="73%" alt="Android · Tablet"></a>
</p>

<p align="center"><a href="guide/screens/desktop.png">Windows</a>　·　<a href="https://tohrumeow.github.io/osu-wave/ja/support/">♡ プロジェクトを応援</a></p>

<a id="install"></a>

## インストール

[Releases](https://github.com/tohrumeow/osu-wave/releases) で **V2.1 → Assets** を開き、端末に合ったファイルを選んでください。**Source code** は自分でビルドする場合に使います。

### パソコン

**Windows x64**　タスクトレイから旧版を終了し、`osu-wave.exe` を起動します。ZIP 版は先にすべて展開し、フォルダ内のファイルは一緒に保管してください。

**macOS**　Apple シリコンか Intel に合った DMG を開き、osu!wave を「アプリケーション」にドラッグします。

**Linux x64**　AppImage を保存し、ファイルのプロパティで実行を許可して開きます。

<a id="android"></a>

### Android 8+

1. スマホまたはタブレットで **APK** を保存し、「ダウンロード」から開きます。
2. 許可を求められたら、使っているブラウザまたはファイル管理アプリだけにインストールを許可します。「インストール」をタップし、完了後に許可を解除します。
3. 同じパッケージ名と署名の新版を上書きします。別のビルドに切り替える前に元の譜面を保存してください。

[手順を見る →](mobile/android/README.md#ja)

<a id="ios"></a>

### iPhone & iPad · iOS / iPadOS 16+

**未署名の IPA** を「ファイル」に保存し、自分のアカウントで署名します。以下のどちらかを選び、更新時も同じ Apple Account とアプリ ID を使います。

- **[SideStore](https://docs.sidestore.io/docs/installation/install)**　初回のみパソコンを使って公式手順で設定します。インストールと署名更新には Wi-Fi と [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites) が必要です。先に SideStore 自体の署名を更新します。 端末の **My Apps → ＋** から IPA を選び、インストール完了を待ちます。
- **[Sideloadly](https://sideloadly.io/)**　Windows または Mac に必要なソフトをインストールします。ロックを解除した端末を USB で接続し、パソコンを信頼します。IPA をドラッグし、端末を選び、自分の Apple Account でログインして **Start** を押します。

必要に応じて「設定 → 一般 → VPN とデバイス管理」で自分のプロファイルを信頼し、「プライバシーとセキュリティ」で「デベロッパモード」を有効にします。無料署名は 7 日以内に更新してください。

> 更新前に「設定 → バックアップ」から `.wavecopy` をアプリの外に保存します。端末内の音源も含まれます。旧版を削除せずに上書きしてください。

[手順を見る →](mobile/ios/README.md#ja)

<a id="connect"></a>

## 曲の追加と Connect

### 最初の曲を再生

パソコンでは stable または lazer のフォルダを選びます。スマホでは `.osz` を読み込むか、パソコンから書き出したプレイリストの `Phone-*.zip` を全パートまとめて読み込みます。

「インポート」から譜面を追加し、曲名をタップします。スマホでは下のミニプレイヤーをタップして拡大できます。タブレットは横にすると曲一覧とプレイヤーが並びます。

**譜面の例 · OWC 2026**　[absolute](https://osu.ppy.sh/beatmapsets/2665952#osu/6042751) · [The World Stands Frozen](https://osu.ppy.sh/beatmapsets/2662195#osu/6030521) · [A Capriccio in Blue](https://osu.ppy.sh/beatmapsets/2665984#osu/6042963)

### osu!wave Connect

1. 同じ Wi-Fi に接続し、パソコンで **Connect → Connect phone** を開きます。スマホの **From PC** で QR コードを読み取り、指紋が一致したらスマホに表示された 6 桁をパソコンに入力します。
2. パソコンに接続中は「ライブラリ → すべて」からストリーミング再生できます。外出前に曲を保存し、ダウンロード済みの一覧で確認してください。リストだけでは音源は保存されません。
3. 曲が再生されない場合は PC との接続を確認します。PC がオフでもミラーに譜面があれば、ダウンロードアイコンから保存できます。

### 一緒に聴く

ヘッドホンのボタンでルームを開き、友達に個別にコードを送ります。ホストは相手に選曲を許可できます。 両方の端末で osu! にログインします。ホストがルームを作り参加を許可します。プレイヤーに戻っても接続は続きます。

<p align="center">
  <a href="guide/screens/downloads.jpg"><img src="guide/screens/downloads.jpg" width="23%" alt="ダウンロード済み"></a>
  <a href="guide/screens/room.jpg"><img src="guide/screens/room.jpg" width="23%" alt="ルーム"></a>
  <a href="guide/screens/speed.jpg"><img src="guide/screens/speed.jpg" width="23%" alt="速度"></a>
  <a href="guide/screens/playlists.png"><img src="guide/screens/playlists.png" width="23%" alt="プレイリスト"></a>
</p>

<p align="center">ダウンロード済み　·　ルーム　·　速度　·　プレイリスト</p>

<a id="screens"></a>

![osu!wave V2.1 · Windows](guide/screens/desktop.png)

## スクリーンショット

<p align="center">
  <a href="guide/screens/android.jpg"><img src="guide/screens/android.jpg" width="20%" alt="Android · 再生中"></a>
  <a href="guide/screens/iphone.png"><img src="guide/screens/iphone.png" width="20%" alt="iPhone · ライブラリ"></a>
  <a href="guide/screens/ipad.png"><img src="guide/screens/ipad.png" width="57%" alt="iPad · プレイヤーとライブラリ"></a>
</p>

[Android](guide/screens/android.jpg)　·　[iPhone](guide/screens/iphone.png)　·　[iPad](guide/screens/ipad.png)　·　[Android タブレットの全画面表示](guide/screens/android-tablet.jpg)

---

無料の非公式プレイヤー　作者 [tohrumeow](https://osu.ppy.sh/users/12764986) · [不具合を報告](https://github.com/tohrumeow/osu-wave/issues) · [osu!](https://osu.ppy.sh/) · [出典とクレジット](reference/desktop.md)

気に入ったら GitHub でスターを付けてください。不具合の報告には機種、バージョン、再現手順を添えてください。
