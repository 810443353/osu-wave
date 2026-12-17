# osu!wave v2.0 · Preview 41

[English](#en) · [Русский](#ru) · [日本語](#ja)

<a id="en"></a>

## What’s new in v2.0

osu!wave is a free, independent community player for music in your local osu! beatmaps. It is unaffiliated with the osu! team or ppy.

- Reorder the queue while listening. The player remembers your place and reopens paused.
- Switch between versions of a song with different BPMs. Share playlists as .osuwave files without sending audio.
- Set speed in steps of 0.01× and adjust pitch by up to 12 semitones in either direction. Loop a section with A–B or blend songs with crossfade.
- Browse Featured Artists, open your listening recap in Wrapped and transfer your library with a backup.

![Playback queue with a demo library](../../docs/release-v2.0-en.png)

### How do I start the Windows preview?

Exit the previous player from the tray first. Open osu-wave-v2-preview.exe. The preview shares your settings with the previous version. Pick a song to start listening offline without an account.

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

### Where is Last.fm?

Only configured builds show Last.fm under General → Connections. Choose Link, grant access in the browser, then select Confirm sign-in. Now playing and scrobbling have separate switches. We tested the connection with a simulated service.

### Desktop tests

| Platform | What we tested |
|---|---|
| [Windows x64 · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | Portable EXE, first launch, offline playback, profile upgrade, mini player and taskbar capsule. Check Bluetooth and multiple displays on hardware. |
| [Ubuntu 22.04 x64 · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | App packaging and UI tests in a virtual display. AppImage installation and Wayland still need testing. |
| [macOS · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | App bundle and UI tests on GitHub Actions. Signed installation and separate Intel and Apple silicon checks are pending. |

<a id="ru"></a>

## Что нового в v2.0

osu!wave — независимый бесплатный плеер для сообщества osu!. Он собирает музыку из ваших карт в одну локальную библиотеку. Проект не связан с командой osu! или ppy.

- Меняй порядок треков прямо во время прослушивания. При следующем запуске плеер откроется на паузе с прежней позиции.
- Версии трека с разным BPM собраны в одной строке. Плейлистом можно поделиться через файл .osuwave без аудио.
- Меняй скорость с шагом 0,01× и тон в пределах октавы вверх или вниз. Повторяй фрагменты с A–B и включай плавные переходы между треками.
- Открывай страницы Featured Artists, смотри свои итоги в Wrapped и переноси библиотеку через резервную копию.

![Очередь воспроизведения на тестовой библиотеке](../../docs/release-v2.0-ru.png)

### Как запустить тестовую версию Windows?

Сначала закрой предыдущую версию через значок в трее. Открой osu-wave-v2-preview.exe. Плеер использует тот же профиль настроек. Нажми на трек, чтобы слушать без интернета и входа в аккаунт.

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

### Где найти Last.fm?

Пункт Last.fm появляется в разделе «Общие → Подключения» только в сборках с настроенной интеграцией. Нажми «Подключить», разреши доступ в браузере и вернись в плеер, чтобы подтвердить вход. Текущий трек и отправка истории включаются отдельно. Подключение пока проверили на тестовом сервисе.

### Проверки на ПК

| Платформа | Что проверили |
|---|---|
| [Windows x64 · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | Проверили запуск portable EXE, музыку без сети, обновление профиля, мини-плеер и капсулу на панели задач. Остались Bluetooth и несколько мониторов на реальном ПК. |
| [Ubuntu 22.04 x64 · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | Собрали приложение и проверили интерфейс на виртуальном экране. Осталось проверить установку AppImage и работу на Wayland. |
| [macOS · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | Проверили сборку приложения и интерфейс в GitHub Actions. Остались установка с подписью и отдельные проверки на Intel и Apple silicon. |

<a id="ja"></a>

## v2.0 の新機能

osu!wave は端末内の譜面の音楽をまとめて聴ける、コミュニティ向けの無料プレイヤーです。osu! チームや ppy とは独立した非公式プロジェクトです。

- 再生中にキューの順番を変更できます。次回の起動時は前回の位置で一時停止します。
- 速度違いの音源を曲の一覧から選べます。.osuwave ファイルで音源を含めずにプレイリストを共有できます。
- 再生速度は 0.01 倍刻み、キーは上下 12 半音の範囲で調整できます。A–B リピートと曲間のクロスフェードも使えます。
- Featured Artists のページや Wrapped の再生記録を確認できます。バックアップからライブラリを移行できます。

![デモ用ライブラリの再生キュー](../../docs/release-v2.0-ja.png)

### Windows でプレビュー版を起動するには？

先にトレイから旧バージョンを終了し、osu-wave-v2-preview.exe を開きます。設定は旧バージョンと共有します。曲を選ぶと、ログインせずにオフラインで再生できます。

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

### Last.fm はどこにありますか？

連携設定済みのビルドのみ「一般 → 連携」に Last.fm が表示されます。「連携」を押し、ブラウザーで許可してから「ログインを確認」を押します。再生中の曲の表示と履歴の送信は個別に選べます。接続テストには模擬サービスを使用しました。

### 動作確認

| 環境 | 確認した内容 |
|---|---|
| [Windows x64 · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | ポータブル版 EXE の初回起動、オフライン再生、プロフィールの移行、ミニプレイヤー、タスクバーのカプセルを確認しました。Bluetooth と複数画面は実機での確認が必要です。 |
| [Ubuntu 22.04 x64 · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | アプリをビルドし、仮想ディスプレイで画面操作を確認しました。AppImage のインストールと Wayland での動作は未確認です。 |
| [macOS · Preview 40](https://github.com/tohrumeow/osu-wave/actions/runs/49950440591) | GitHub Actions でビルドと画面操作を確認しました。署名済みアプリのインストールと Intel、Apple シリコンそれぞれでの検証は今後行います。 |
