# osu!wave V2.0 · iPhone & iPad

[**Download IPA**](https://github.com/tohrumeow/osu-wave/releases/download/v2.0/osu-wave-ios-v2-42-unsigned.ipa) · [SHA-256](../../SECURITY-CHECK.md) · [English](#english) · [Русский](#ru) · [日本語](#ja)

## Screenshots

| Library · English | Библиотека · Русский | Player | Listening Room |
|---|---|---|---|
| <img src="../../preview/v2/screens/iPhone-library.png" width="210" alt="iPhone library in English"> | <img src="../../preview/v2/screens/iPhone-russian.png" width="210" alt="Библиотека на русском"> | <img src="../../preview/v2/screens/iPhone-expanded.png" width="210" alt="Full player"> | <img src="../../preview/v2/screens/iPhone-room.png" width="210" alt="Listening Room"> |

*iPhone simulator · sample beatmap · osu!wave v2.0*

## English

osu!wave v2.0 supports iOS and iPadOS 16 or later. The IPA is **unsigned**. Sign it for your device before opening the app. A Mac is optional. The DMG is for Mac computers.

1. On Windows, download the IPA above. Keep the extension. Install [Sideloadly](https://sideloadly.io/) and follow its Windows prerequisites for iTunes and iCloud. This is a third-party tool. Only proceed if you trust it.
2. Connect your unlocked phone by USB, confirm that you trust your computer, then select your device in Sideloadly. Drag the IPA into the app. Use your own Apple Account for signing and select **Start**. Never share passwords or verification codes with project maintainers.
3. If prompted, trust your own developer profile in **Settings → General → VPN & Device Management**. If required, enable [Developer Mode](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device) in **Privacy & Security**, restart and confirm. With a free account, refresh the signature every seven days.
4. Open osu!wave. Tap **EN** next to **Обои** for English, or **РУ** next to **Wallpaper** for Russian. Your choice is saved. Choose **Import** and select an .osz in Files. Start with a map containing MP3 audio. Ogg is skipped. Tap the cover for the full player.

## RU

osu!wave v2.0 работает на iPhone и iPad с iOS или iPadOS 16 и новее. IPA распространяется **без подписи**. Для установки с Windows подпиши файл своим аккаунтом Apple. DMG подходит только для Mac.

1. Скачай IPA по ссылке вверху на ПК. Оставь файл целиком. Установи [Sideloadly](https://sideloadly.io/) и следуй инструкции на его сайте по установке iTunes и iCloud для Windows. Это сторонняя программа. Используй её, только если доверяешь ей.
2. Подключи разблокированный iPhone к ПК по USB. Подтверди доверие к своему компьютеру. Выбери телефон в Sideloadly и перетащи туда IPA. Для подписи используй свой аккаунт Apple и нажми **Start**. Никому не отправляй пароль и коды подтверждения.
3. Если iPhone запросит доверие, выбери свой профиль в **Настройки → Основные → VPN и управление устройством**. Если потребуется [режим разработчика](https://developer.apple.com/documentation/xcode/enabling-developer-mode-on-a-device), включи его в **Конфиденциальность и безопасность**, перезагрузи телефон и подтверди. С бесплатным аккаунтом обновляй подпись раз в семь дней.
4. Открой osu!wave. Рядом с «Обои» нажми **EN** для английского или **РУ** рядом с Wallpaper для русского. Язык сохраняется. Нажми **Импорт** и выбери .osz в «Файлах». Для начала подойдёт карта с MP3. Карты с Ogg пока пропускаются.

## JA

osu!wave v2.0 は iOS・iPadOS 16 以降に対応しています。IPA は未署名です。Windows で上の IPA をダウンロードし、[Sideloadly](https://sideloadly.io/) の公式手順を確認してください。信頼できる場合にのみ、この外部ツールを使用してください。USB で端末を接続し、IPA をドラッグして自分の Apple Account で署名します。必要に応じて端末で開発者モードを有効にしてください。無料アカウントの場合、7 日ごとに署名の更新が必要です。アプリの表示言語は英語とロシア語です。

## Build from source

On a Mac with Xcode and XcodeGen, run `bash build-device.sh` from this folder to create an unsigned device IPA and checksum in `out/ipa`. To install from Xcode, run `mkdir -p out` and `xcodegen generate`, open Wave.xcodeproj, choose Wave and select your development team, unique bundle ID and iPhone.

## Возможности

В «Импорт» выбери в «Файлах» скачанные .osz или экспортированные карты и плейлист .osuwave. Плеер копирует аудио в свою библиотеку. Прямого доступа к базе lazer нет. Доступны записи в поддерживаемых AVAudioPlayer форматах, включая MP3 и WAV. Ogg в эту проверку не входит. На iPhone отдельной капсулы в интерфейсе нет. Плеер передаёт название, обложку и позицию в системный плеер iOS. Управление доступно на экране блокировки и в Пункте управления. На iPad есть компактная капсула внутри приложения.

Под логотипом есть «Гайд» и «Обои». Выбери изображение из «Файлов», перетащи его и выстави масштаб. Нажми обложку с пластинкой для перемотки и управления. Сердечко работает в библиотеке и в развёрнутом плеере, на iPad также в капсуле. Открой «Вся музыка → Избранное». Чтобы восстановить обложку ранее добавленной карты, выбери её .osz ещё раз.

Язык выбирается по настройкам системы. Кнопка EN / РУ меняет язык приложения. Для Listening Room войди в osu! через браузер. Создай комнату через реле или вставь код друга. Сверьте короткий код, затем ведущий подтверждает вход. Гость синхронизируется по хешу локальной записи. Если её нет, открой страницу карты и импортируй её. В комнате видна очередь с ПК. Переключение для гостя разрешает ведущий. «К плееру» сворачивает окно, вернуться можно по плашке Listening Room.

The app supports English and Russian. Tap Room and sign in with osu! in your browser. Create a relay room or use your friend’s code. Compare the short code before the host taps Admit. Each device plays the same local recording. Missing tracks have a link to osu! for manual import. Back to player keeps the room open. Tap the Listening Room banner to return.

Проверки симулятора охватывают архив с WAV и обложкой, повторный импорт, подготовку декодера, избранное, привязку плейлиста, возврат из браузера на тестовых данных и воспроизведение гостя. Снимки показывают тестовые треки. На устройстве нужно проверить вход через osu!, файлы, условия слабой сети, блокировку, наушники и прерывания. При длительной паузе или отсутствии записи iOS может приостановить приложение в фоне.
