[English](INSTALL.md) · **Русский** · [日本語](README.ja.md) · [简体中文](README.zh.md) · [Deutsch](README.de.md) · [Español](README.es.md) · [Français](README.fr.md) · [Português](README.pt.md)

<p align="center"><img src="mobile/android/res/drawable-nodpi/wave_logo.png" width="78" alt="osu!wave"></p>

# osu!wave V2.1 · Музыка из osu! на компьютере и на телефоне

Слушайте треки из **osu!stable** и **osu!lazer** в одной библиотеке. Соберите плейлист, откройте визуализатор или позовите друга в комнату. Для локальной музыки хватит самих карт. Вход и интернет не нужны.

**[Скачать](https://github.com/tohrumeow/osu-wave/releases)**　·　[Установка](#install)　·　[Android](#android)　·　[iPhone & iPad](#ios)　·　[Музыка и Connect](#connect)　·　[Снимки экранов](#screens)　·　[Telegram](https://t.me/osuwave)

Берите плейлисты из osu! с собой на телефон и планшет. Слушайте музыку с ПК через Connect, сохраняйте её для поездок без интернета и выбирайте треки вдвоём в комнате.

<p align="center">
  <a href="guide/screens/phone-room.jpg"><img src="guide/screens/phone-room.jpg" width="21%" alt="Android · Listening Room"></a>
  <a href="guide/screens/tablet-player.jpg"><img src="guide/screens/tablet-player.jpg" width="73%" alt="Android · Tablet"></a>
</p>

<p align="center"><a href="guide/screens/desktop.png">Windows</a>　·　<a href="https://tohrumeow.github.io/osu-wave/ru/support/">♡ Поддержать проект</a></p>

<a id="install"></a>

## Установка

В [Releases](https://github.com/tohrumeow/osu-wave/releases) найдите **V2.1** и раскройте **Assets**. Выберите файл для своего устройства. Архивы **Source code** нужны только для сборки из исходников.

### На компьютере

**Windows x64**　Закройте старый плеер через значок в трее. Запустите `osu-wave.exe`. Если скачали ZIP, сначала распакуйте всю папку и оставьте файлы рядом.

**macOS**　Откройте DMG для своего процессора Apple silicon или Intel и перетащите osu!wave в «Программы».

**Linux x64**　Сохраните AppImage, в свойствах файла разрешите запуск и откройте его.

<a id="android"></a>

### Android 8+

1. Скачайте **APK** на телефон или планшет. Откройте файл в «Загрузках».
2. Если Android запросит разрешение на установку, выдайте его только этому браузеру или файловому менеджеру. Нажмите «Установить», затем отключите разрешение.
3. Ставьте обновление поверх приложения с тем же именем пакета и подписью. Перед сменой сборки сохраните исходные карты.

[Установка по шагам →](mobile/android/README.md#ru)

<a id="ios"></a>

### iPhone & iPad · iOS / iPadOS 16+

Сохраните **неподписанный IPA** в «Файлы». Для установки нужна ваша подпись. Выберите один способ и в дальнейшем используйте тот же аккаунт Apple и идентификатор приложения.

- **[SideStore](https://docs.sidestore.io/docs/installation/install)**　Один раз пройдите настройку с компьютером по официальной инструкции. Для установки и продления подписи подключитесь к Wi-Fi и включите [LocalDevVPN](https://docs.sidestore.io/docs/installation/prerequisites). Сначала обновите подпись самого SideStore. На устройстве откройте **My Apps → +**, выберите IPA в «Файлах» и дождитесь установки.
- **[Sideloadly](https://sideloadly.io/)**　На Windows или Mac установите программу и нужные компоненты по инструкции. Подключите разблокированное устройство по USB, подтвердите доверие к компьютеру, перетащите IPA в окно, выберите устройство, войдите в свой аккаунт Apple и нажмите **Start**.

Если система попросит, подтвердите доверие к профилю в **Настройки → Основные → VPN и управление устройством** и включите **Режим разработчика** в разделе «Конфиденциальность и безопасность». Бесплатную подпись обновляйте до истечения семи дней.

> Перед обновлением откройте **Настройки → Резервная копия** и сохраните `.wavecopy` вне приложения. В копию входит локальная музыка. Установите новую версию поверх старой, не удаляя приложение.

[Подробная установка на iPhone и iPad →](guide/iPhone.ru.md)　·　[Краткая инструкция](mobile/ios/README.md#ru)

<a id="connect"></a>

## Музыка и Connect

### Первая песня

1. **На компьютере** выберите папку osu!stable или osu!lazer и дождитесь появления треков в библиотеке.
2. **На телефоне или планшете** откройте «Импорт» и выберите карту `.osz`. Чтобы перенести целый плейлист с ПК, экспортируйте его на компьютере, скопируйте все части `Phone-*.zip` на устройство и выберите их вместе при импорте.
3. Нажмите на название трека. На телефоне коснитесь мини-плеера внизу, чтобы развернуть обложку. Поверните планшет горизонтально, чтобы видеть плеер и список песен рядом.

**Карты для первой загрузки · OWC 2026**　[absolute](https://osu.ppy.sh/beatmapsets/2665952#osu/6042751) · [The World Stands Frozen](https://osu.ppy.sh/beatmapsets/2662195#osu/6030521) · [A Capriccio in Blue](https://osu.ppy.sh/beatmapsets/2665984#osu/6042963)

### osu!wave Connect

1. Подключите устройства к одной сети Wi-Fi. На компьютере откройте **Connect → Подключить телефон**. В разделе **С ПК** отсканируйте QR-код, сверьте отпечатки и введите на ПК шесть цифр с телефона.
2. Откройте **Библиотека → Все**. Пока ПК доступен, можно слушать треки без скачивания. Перед выходом из дома сохраните музыку и проверьте раздел **Скачанные**. Сам список треков не содержит аудио.
3. Если трек есть в списке, но не играет, проверьте соединение с ПК. Когда ПК недоступен, нажмите на значок загрузки у трека и подтвердите скачивание с зеркала, если карта там есть.

### Вместе с друзьями

1. Войдите в osu! на обоих устройствах и нажмите на значок наушников.
2. Ведущий создаёт комнату и отправляет код другу лично. Слушатель вводит его, а ведущий подтверждает вход.
3. Если хотите выбирать треки по очереди, разрешите слушателю менять песни. Нажмите «К плееру», чтобы вернуться к библиотеке и остаться в комнате.

<p align="center">
  <a href="guide/screens/downloads.jpg"><img src="guide/screens/downloads.jpg" width="23%" alt="Скачанные"></a>
  <a href="guide/screens/room.jpg"><img src="guide/screens/room.jpg" width="23%" alt="Комната"></a>
  <a href="guide/screens/speed.jpg"><img src="guide/screens/speed.jpg" width="23%" alt="Скорость"></a>
  <a href="guide/screens/playlists.png"><img src="guide/screens/playlists.png" width="23%" alt="Плейлисты"></a>
</p>

<p align="center">Скачанные　·　Комната　·　Скорость　·　Плейлисты</p>

<a id="screens"></a>

![osu!wave V2.1 · Windows](guide/screens/desktop.png)

## Снимки экранов

<p align="center">
  <a href="guide/screens/android.jpg"><img src="guide/screens/android.jpg" width="20%" alt="Android · Воспроизведение"></a>
  <a href="guide/screens/iphone.png"><img src="guide/screens/iphone.png" width="20%" alt="iPhone · Библиотека"></a>
  <a href="guide/screens/ipad.png"><img src="guide/screens/ipad.png" width="57%" alt="iPad · Плеер и библиотека"></a>
</p>

[Android](guide/screens/android.jpg)　·　[iPhone](guide/screens/iphone.png)　·　[iPad](guide/screens/ipad.png)　·　[Полный экран на Android-планшете](guide/screens/android-tablet.jpg)

---

Бесплатный неофициальный плеер от [tohrumeow](https://osu.ppy.sh/users/12764986) · [Сообщить об ошибке](https://github.com/tohrumeow/osu-wave/issues) · [osu!](https://osu.ppy.sh/) · [Материалы и авторы](reference/desktop.ru.md)

Если плеер вам нравится, [поставьте звезду на GitHub](https://github.com/tohrumeow/osu-wave). Если что-то пошло не так, укажите устройство, версию и шаги, после которых возникла ошибка.
