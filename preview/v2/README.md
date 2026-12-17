# osu!wave v2.0 RC7

[English](#en) · [Русский](#ru) · [日本語](#ja)

<a id="en"></a>

## What’s new in v2.0

osu!wave is a free, independent community player for music in your local osu! beatmaps. It is unaffiliated with the osu! team or ppy.

- Windows v2.0 on GitHub. Download osu-wave.exe or open the ZIP for osu!wave V2.0.exe. Quit the old player from the tray before replacing it.
- Listen Together keeps two players in sync over the internet. Each person plays their own local copy. Share playlists without audio.
- Seek in full screen, follow karaoke lyrics, adjust the seven-band EQ and mix beatmap hitsounds separately from music.
- Customize the record label, mini player, Windows capsule and cursor. Connect Last.fm to save your listening history.

![OWC 2026 · absolute by nuphory, followed by the Finals and Grand Finals tiebreakers](../../docs/release-v2.0-en.png)

### How do I start the Windows build?

Exit the previous version from the tray, save a backup and run the test EXE. Both versions use the same profile. No sign-in is needed to play local songs.

### Where are my beatmaps?

Open Folders → Add folder. For osu!stable select Songs. For osu!lazer select the folder containing client.realm and files. Wait for the scan to finish. Your own maps supply the music.

### How do I change the pitch of just one song?

Select a local song and open the speed menu. Turn on Use a custom pitch for this track before adjusting Pitch shift. Each step is one semitone. Turn it off to use the default again. The line below shows the setting for the next track.

### How do I check my headphones?

Connect them in your system settings. Open the headphones menu next to the volume slider. If available, select the device and choose Test sound. After sleep or a detected disconnection, check the output and press Play to continue.

### How do I recover my playlists?

Open Settings → General → Transfer data. Use Export to save a .wavebackup first. If Pre-v2.0 backup is available, check its date and missing tracks. Choose Merge libraries to keep your current settings. Apply reloads the player paused. Previous backup opens the copy saved before your last import.

### How do I show the current track in Discord?

Open the Discord desktop app. In the player, open Settings → General → Connections and enable Show current track in Discord. Play a local song and check the connection status under the switch. Turn it off to stop sharing.

### How do I connect Last.fm?

In Settings → General → Last.fm, select Link and approve access in your browser. Return to the player and confirm sign-in. Now playing and scrobbling have separate switches.

### How can I listen with a friend?

Sign in to osu!, open Listen Together in your profile, create a room and send the invitation privately. Compare codes before approving. Click Listening Room above the record to return. Your friend sees manually queued maps and can get missing ones on osu!. Audio stays on each device.

### What happens during an instrumental break?

Karaoke clears the highlight until the next vocal cue. If a phrase has no end time, the player estimates it from nearby lines. For an exact break, use an LRC with an empty timestamped line.

### Desktop tests

[Screenshots from Linux, macOS, Android and iOS](screens/README.md#en)

| Platform | What we tested |
|---|---|
| [Windows x64 · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | Portable EXE, first launch, offline playback, profile upgrade, mini player and taskbar capsule. Check Bluetooth and multiple displays on hardware. |
| [Ubuntu 22.04 x64 · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | App packaging and UI tests in a virtual display. AppImage installation and Wayland still need testing. |
| [macOS 15 · Intel + Apple Silicon · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | Playback, library, settings and DMG packaging passed on both Mac architectures. Installation of a signed and notarized build still needs testing. |

<a id="ru"></a>

## Что нового в v2.0

osu!wave — независимый бесплатный плеер для сообщества osu!. Он собирает музыку из ваших карт в одну локальную библиотеку. Проект не связан с командой osu! или ppy.

- Windows v2.0 на GitHub. Скачай osu-wave.exe или распакуй osu!wave V2.0.exe из ZIP. Перед заменой закрой старый плеер через трей.
- Listen Together синхронизирует два плеера через интернет. Каждый слушает свою копию трека. Плейлистами можно делиться без аудио.
- Перематывай в полном экране, подпевай в караоке, настраивай семиполосный эквалайзер и меняй громкость хитсаундов отдельно от музыки.
- Настраивай пластинку, мини-плеер, капсулу Windows и курсор. Подключи Last.fm, чтобы сохранять историю прослушиваний.

![OWC 2026 · nuphory — absolute и два тайбрейкера в очереди](../../docs/release-v2.0-ru.png)

### Как запустить сборку для Windows?

Заверши старую версию через значок в трее. Сохрани резервную копию и запусти EXE из тестовой сборки. Обе версии используют один профиль. Для воспроизведения локальных треков вход не нужен.

### Где мои карты?

Открой «Папки → Добавить папку». Для osu!stable выбери Songs. Для osu!lazer укажи папку, где лежат client.realm и каталог files. Дождись окончания сканирования. Музыка берётся из твоих карт.

### Как изменить тон только одной песни?

Выбери локальную песню и открой меню скорости. Сначала включи «Свой тон для этого трека», затем настрой «Сдвиг тона». Один шаг равен полутону. Сними галочку, чтобы вернуть общий тон. Под ползунком видно, какой тон получит следующая песня.

### Как проверить наушники?

Подключи их в системе. Нажми на значок наушников рядом с громкостью. Если доступен выбор, укажи устройство и нажми «Проверить звук». После сна или обнаружения отключения плеер останется на паузе. Проверь выход и нажми кнопку воспроизведения.

### Как вернуть плейлисты?

Открой «Настройки → Общие → Перенос данных». Сначала сохрани файл .wavebackup через «Экспорт». Если доступна «Копия до v2.0», проверь дату и число недостающих треков. Выбери «Объединить библиотеки», чтобы сохранить текущие настройки. После нажатия «Применить» плеер откроется на паузе. «Предыдущая копия» открывает данные до последнего импорта.

### Как показать трек в Discord?

Запусти настольный Discord. В плеере открой «Настройки → Общие → Подключения» и включи «Показывать трек в Discord». Включи песню из своей библиотеки и проверь статус под переключателем. Чтобы убрать трек из статуса, выключи эту опцию.

### Как подключить Last.fm?

Открой «Настройки → Общие → Last.fm», нажми «Подключить» и разреши доступ в браузере. Вернись в приложение и подтверди вход. Текущий трек и сохранение прослушиваний включаются отдельно.

### Как слушать с другом?

Войди через osu!, открой в профиле Listen Together, создай комнату и передай приглашение лично другу. Сверьте код перед подтверждением. Чтобы вернуться, нажми Listening Room над пластинкой. Друг видит добавленные вручную треки и может открыть недостающие карты на osu!. Музыка остаётся на ваших устройствах.

### Что происходит с текстом во время проигрыша?

Караоке убирает подсветку до следующей метки вокала. Если время окончания фразы неизвестно, плеер оценивает его по соседним строкам. Для точной паузы можно открыть LRC с пустой строкой с таймкодом.

### Проверки на ПК

[Скриншоты Linux, macOS, Android и iOS](screens/README.md#ru)

| Платформа | Что проверили |
|---|---|
| [Windows x64 · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | Проверили запуск portable EXE, музыку без сети, обновление профиля, мини-плеер и капсулу на панели задач. Остались Bluetooth и несколько мониторов на реальном ПК. |
| [Ubuntu 22.04 x64 · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | Собрали приложение и проверили интерфейс на виртуальном экране. Осталось проверить установку AppImage и работу на Wayland. |
| [macOS 15 · Intel + Apple Silicon · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | На обеих архитектурах проверили воспроизведение, библиотеку и настройки, собрали DMG. Установку подписанной сборки после нотарификации ещё предстоит проверить. |

<a id="ja"></a>

## v2.0 の新機能

osu!wave は端末内の譜面の音楽をまとめて聴ける、コミュニティ向けの無料プレイヤーです。osu! チームや ppy とは独立した非公式プロジェクトです。

- Windows 版 v2.0 は GitHub から osu-wave.exe をダウンロードするか、ZIP 内の osu!wave V2.0.exe を使ってください。置き換える前にトレイから古いプレイヤーを終了してください。
- Listen Together で二人の再生をインターネット経由で同期できます。各自の音源を使い、音声を含めずにプレイリストを共有できます。
- 全画面でのシーク、カラオケ、7バンドのイコライザーに対応しました。ヒットサウンドと音楽の音量を別々に調整できます。
- レコードのラベル、ミニプレイヤー、Windows のカプセルやカーソルを変更できます。Last.fm で再生履歴を保存できます。

![OWC 2026 · nuphory の absolute と決勝・グランドファイナルのタイブレイカー](../../docs/release-v2.0-ja.png)

### Windows 版の起動方法は？

トレイから旧バージョンを終了し、バックアップを保存してテスト用 EXE を起動します。両方のバージョンで同じ設定を使います。ローカル再生にログインは不要です。

### 譜面が見つからない場合は？

「フォルダー → フォルダーを追加」を開きます。osu!stable は Songs、osu!lazer は client.realm と files が入っているフォルダーを選び、スキャンの完了を待ちます。手元の譜面の音源を使用します。

### 1 曲だけキーを変えるには？

ローカルの曲を選び、速度メニューを開きます。先に「この曲だけキーを変更」をオンにしてから、「キー変更」で半音ずつ調整します。オフにすると共通の設定に戻ります。次の曲の設定はスライダーの下に表示されます。

### ヘッドホンの音を確認するには？

OS の設定で接続し、音量の横にあるヘッドホンのアイコンを押します。出力先を選べる場合は、機器を選んで「テスト音を再生」を押します。スリープから復帰したときや接続の切断を検出したときは、出力先を確認してから再生ボタンを押してください。

### プレイリストを復元するには？

「設定 → 一般 → データ移行」を開き、先に「書き出す」で .wavebackup を保存します。「v2.0 移行前のバックアップ」があれば、日付と見つからない曲数を確認します。「ライブラリを統合」で現在の設定を維持できます。「適用」を押すと一時停止した状態で再読み込みします。「前回のバックアップ」から直前の読み込み前のデータを確認できます。

### Discord に再生中の曲を表示するには？

デスクトップ版 Discord を起動します。プレイヤーの「設定 → 一般 → 連携」で「Discord に再生中の曲を表示」をオンにします。手元の曲を再生し、スイッチの下で接続状況を確認します。共有をやめるにはオフにします。

### Last.fm に連携するには？

「設定 → 一般 → Last.fm」で連携を選び、ブラウザーで許可します。プレイヤーに戻ってログインを確認してください。再生中の曲の表示と履歴の送信は別々に設定できます。

### 友達と聴くには？

osu! にログインし、プロフィールの Listen Together でルームを作り、招待を個別に送ります。承認前にコードを照合してください。レコードの上の Listening Room から戻れます。手動で追加した曲がフレンドにも表示され、未入手のマップは osu! で開けます。音源は各端末で再生します。

### 間奏中の歌詞は？

カラオケは次の歌い出しまで強調表示を止めます。終了時刻がない場合は前後の行から推定します。時刻付きの空行を含む LRC で間奏の開始を正確に指定できます。

### 動作確認

[Linux、macOS、Android、iOS のスクリーンショット](screens/README.md#ja)

| 環境 | 確認した内容 |
|---|---|
| [Windows x64 · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | ポータブル版 EXE の初回起動、オフライン再生、プロフィールの移行、ミニプレイヤー、タスクバーのカプセルを確認しました。Bluetooth と複数画面は実機での確認が必要です。 |
| [Ubuntu 22.04 x64 · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | アプリをビルドし、仮想ディスプレイで画面操作を確認しました。AppImage のインストールと Wayland での動作は未確認です。 |
| [macOS 15 · Intel + Apple Silicon · v2.0 RC7](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) | 両方の Mac で再生、ライブラリ、設定を確認し、DMG を作成しました。署名・公証済みアプリのインストールは未確認です。 |
