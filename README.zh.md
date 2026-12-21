[English](README.md) · [Русский](README.ru.md) · [日本語](README.ja.md) · **简体中文** · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Português](README.pt.md)

<p align="center"><img src="mobile/android/res/drawable-nodpi/wave_logo.png" width="78" alt="osu!wave"></p>

# osu!wave V2.1 · 从电脑到手机，随时听 osu! 里的歌

在同一个曲库里播放 **osu!stable** 和 **osu!lazer** 的歌曲。你可以创建歌单，也可以进房间和朋友一起听。本地歌曲无需登录即可离线播放。

**[下载](https://github.com/tohrumeow/osu-wave/releases)**　·　[安装指南](#install)　·　[Android](#android)　·　[iPhone & iPad](#ios)　·　[添加歌曲与 Connect](#connect)　·　[界面截图](#screens)　·　[Telegram](https://t.me/osuwave)

把 osu! 歌单带到手机和平板上。通过 Connect 播放电脑上的音乐，保存歌曲供离线收听，或在房间里和朋友一起选歌。

<p align="center">
  <a href="guide/screens/phone-room.jpg"><img src="guide/screens/phone-room.jpg" width="21%" alt="Android · Listening Room"></a>
  <a href="guide/screens/tablet-player.jpg"><img src="guide/screens/tablet-player.jpg" width="73%" alt="Android · Tablet"></a>
</p>

<p align="center"><a href="guide/screens/desktop.png">Windows</a>　·　<a href="https://tohrumeow.github.io/osu-wave/support/">♡ 支持项目</a></p>

<a id="install"></a>

## 安装指南

在 [Releases](https://github.com/tohrumeow/osu-wave/releases) 中找到 **V2.1**，展开 **Assets** 并选择适合设备的文件。**Source code** 用于自行编译。

### 桌面版

**Windows x64**　从系统托盘退出旧版，运行 `osu-wave.exe`。如果下载的是 ZIP，请先完整解压，保留文件夹中的所有文件。

**macOS**　打开适用于 Apple 芯片或 Intel 的 DMG，把 osu!wave 拖入“应用程序”。

**Linux x64**　下载 AppImage，在文件属性中允许执行，然后打开。

<a id="android"></a>

### Android 8+

1. 在手机或平板上下载 **APK**，从“下载”文件夹打开。
2. 如果系统询问，只允许当前使用的浏览器或文件管理器安装应用。点击“安装”，完成后关闭这项权限。
3. 使用包名和签名相同的新版本覆盖安装。切换版本前请保留原始谱面。

[详细步骤 →](mobile/android/README.md#zh)

<a id="ios"></a>

### iPhone & iPad · iOS / iPadOS 16+

将**未签名的 IPA** 保存到“文件”。你需要自行签名。任选以下一种方法，后续更新请保持相同的 Apple 账户和应用标识符。

- **[SideStore](https://docs.sidestore.io/docs/installation/install)**　首次使用电脑按官方指南完成设置。安装和续签时请连接 Wi-Fi 并开启 [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites)。先给 SideStore 本身续签。 在设备上打开 **My Apps → +**，从“文件”中选择 IPA，等待安装完成。
- **[Sideloadly](https://sideloadly.io/)**　按说明在 Windows 或 Mac 上安装所需组件。用 USB 连接已解锁的设备并信任电脑，拖入 IPA，选中设备，登录自己的 Apple 账户并点击 **Start**。

如有提示，在“设置 → 通用 → VPN 与设备管理”中信任自己的描述文件，并在“隐私与安全性”里打开“开发者模式”。免费签名请在七天到期前刷新。

> 更新前，在“设置 → 备份”中将 `.wavecopy` 保存到应用之外。它包含本地音频。请直接覆盖安装，保留旧版数据。

[详细步骤 →](mobile/ios/README.md#zh)

<a id="connect"></a>

## 添加歌曲与 Connect

### 播放第一首歌

电脑上选择 stable 或 lazer 文件夹。手机上导入 `.osz`，或在电脑上导出歌单，然后一次导入所有 `Phone-*.zip` 分卷。

通过“导入”添加谱面，点按曲名即可播放。点按手机底部的迷你播放器可以放大封面。将平板横放即可同时看到播放器和曲库。

**试试这些谱面 · OWC 2026**　[absolute](https://osu.ppy.sh/beatmapsets/2665952#osu/6042751) · [The World Stands Frozen](https://osu.ppy.sh/beatmapsets/2662195#osu/6030521) · [A Capriccio in Blue](https://osu.ppy.sh/beatmapsets/2665984#osu/6042963)

### osu!wave Connect

1. 连接同一 Wi-Fi，在电脑上打开 **Connect → Connect phone**。在手机的 **From PC** 里扫描二维码，核对指纹后，在电脑上输入手机显示的六位数字。
2. 电脑在线时，在“曲库 → 全部”中直接播放。出门前请保存歌曲，并在“已下载”里确认。仅同步列表不会保存音频。
3. 如果列表中的歌曲无法播放，请检查电脑连接。电脑离线时，点按歌曲旁的下载图标，若镜像站有对应谱面即可确认下载。

### 一起听

点击耳机按钮打开房间，私下把房间码发给朋友。房主可以允许听众切歌。 两台设备都要登录 osu!。房主创建房间并确认听众加入。点按“返回播放器”可以在保持连接的同时浏览曲库。

<p align="center">
  <a href="guide/screens/downloads.jpg"><img src="guide/screens/downloads.jpg" width="23%" alt="已下载"></a>
  <a href="guide/screens/room.jpg"><img src="guide/screens/room.jpg" width="23%" alt="房间"></a>
  <a href="guide/screens/speed.jpg"><img src="guide/screens/speed.jpg" width="23%" alt="速度"></a>
  <a href="guide/screens/playlists.png"><img src="guide/screens/playlists.png" width="23%" alt="歌单"></a>
</p>

<p align="center">已下载　·　房间　·　速度　·　歌单</p>

<a id="screens"></a>

![osu!wave V2.1 · Windows](guide/screens/desktop.png)

## 界面截图

<p align="center">
  <a href="guide/screens/android.jpg"><img src="guide/screens/android.jpg" width="20%" alt="Android · 正在播放"></a>
  <a href="guide/screens/iphone.png"><img src="guide/screens/iphone.png" width="20%" alt="iPhone · 曲库"></a>
  <a href="guide/screens/ipad.png"><img src="guide/screens/ipad.png" width="57%" alt="iPad · 播放器和曲库"></a>
</p>

[Android](guide/screens/android.jpg)　·　[iPhone](guide/screens/iphone.png)　·　[iPad](guide/screens/ipad.png)　·　[Android 平板全屏模式](guide/screens/android-tablet.jpg)

---

免费非官方播放器，作者 [tohrumeow](https://osu.ppy.sh/users/12764986) · [反馈问题](https://github.com/tohrumeow/osu-wave/issues) · [osu!](https://osu.ppy.sh/) · [来源与致谢](reference/desktop.md)

如果喜欢这个项目，欢迎在 GitHub 上点亮星标。反馈问题时请附上设备型号、版本和复现步骤。
