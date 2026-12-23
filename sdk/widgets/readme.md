# osu!wave Desktop · Local API v1

## Русский

1. Распакуйте архив в отдельную папку. Нужен Node.js 22.12+ с npm. Первый запуск скачивает Electron и ws из интернета. Затем виджет работает локально.
2. Windows — откройте start.cmd. Linux — выполните `sh start.sh` из этой папки в графическом сеансе. Также можно выполнить `npm ci`, затем `npm start`.
3. В сборке osu!wave Desktop с локальным API откройте Настройки → Основные → Подключения → Локальный API. Введите имя виджета, разрешите управление и создайте ключ.
4. Нажмите «Взять ключ из буфера» в отдельном окне виджета. Очистите буфер и историю. Ключ не нужен сайту. Не отправляйте его в GitHub или чат.
5. Переключите трек в плеере. В виджете доступны обложка, пауза, избранное, громкость и перемотка. Полоски Wave обозначают прогресс, а не аудиоспектр.

Для просмотра достаточно ключа без управления. Ключ остаётся в памяти процесса. После закрытия виджета подключитесь снова. После выхода из плеера или отзыва ключа создайте новый. Для каждого виджета используйте отдельный ключ.

## English

Extract to a separate folder. Install Node.js 22.12+ with npm. Open start.cmd on Windows or run `sh start.sh` on a Linux desktop. The first launch needs internet for dependencies and Electron. For manual setup run `npm ci` then `npm start`.

In a compatible osu!wave Desktop build open Settings → General → Connections → Local API. Create a separate control key for each widget. Click the clipboard button in the widget and clear clipboard history. Never give the key to a website. Read-only keys work for display. Reconnect after closing the widget. Keys expire on player exit or revocation. Wave displays playback progress, not an audio spectrum.
