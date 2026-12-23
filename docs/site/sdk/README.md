# osu!wave Desktop · Local API v1

Connect an existing desktop widget or run a separate companion process. Keep your UI and replace only the player adapter. osu!wave does not load third-party code into Electron. This API is independent of Connect and rooms.

## Try it locally

1. Use a desktop build with **Settings → General → Connections → Local API**. Enter a module name. Leave playback control off for a display widget.
2. Select **Create and copy key**. The clipboard now contains a secret in the form `port.token`. Keep it out of screenshots, logs and source control. Clipboard history or sync may retain it. Anyone with this key has the selected permissions until revocation or player exit.
3. With Node.js 22+ and the project dependencies installed, run the example from the repository root. In PowerShell use `Get-Clipboard | node sdk/now-playing.cjs`. On Linux with Wayland and wl-clipboard use `wl-paste | node sdk/now-playing.cjs`. The example reads one line from stdin.
4. Switch tracks. The example prints changes without polling. Press Ctrl+C to stop the example. **Revoke key** disconnects that module. Revoking the last key closes the listener. Closing the window to the tray may keep the player running.

## Floating mini-player

Run `.\node_modules\.bin\electron.cmd sdk/widget.cjs` on Windows or `./node_modules/.bin/electron sdk/widget.cjs` on Linux. Create a control key and click **Взять ключ из буфера** in the separate window. Clear your clipboard afterwards. The widget only reads it on request. The key stays in the companion main process. Drag progress or volume and release to commit. A display key can receive all state, but commands will be rejected.

For a **panel capsule** see [kotsy!wi 1.2.1 / Qt with MPRIS fallback](KOTSY.md). Existing visualizers can synchronize to playback while keeping their own audio analysis.

## Adapt your widget

Copy [player.cjs](player.cjs) into a Node project with the `ws` dependency. Pass a key from a private input field. Connect only while your widget is active.

```js
const connect = require('./player.cjs')
function bindWidget(key, widget) {
  const player = connect(key)
  const unsubscribe = player.subscribe(
    state => widget.render(state),
    () => widget.showDisconnected()
  )
  // Only for keys with playback control
  widget.onNext = () => player.command('next').catch(widget.showError)
  widget.onVolume = percent => player.command('volume', Math.round(percent)).catch(widget.showError)
  return unsubscribe
}
```

## Wire protocol

Use the port from the key on IPv4 loopback only. Send `Authorization: Bearer <token>` on every request, including the WebSocket handshake. Do not send an Origin header or follow redirects. Use a native companion process for browser overlays. Never embed keys in a web page.

| Method | Path | Result |
| --- | --- | --- |
| HTTP GET | /v1/state | Current JSON snapshot |
| HTTP GET | /v1/artwork | Current local image, optional If-None-Match |
| WebSocket | /v1/events | Snapshot on connection and on change. Receive only |
| HTTP POST | /v1/command | Control permission required. JSON body, 202 means dispatched |

Example state

```json
{
  "title":"Afterglow","artist":"July","playing":true,"volume":40,
  "trackId":"opaque-example","artworkVersion":"example-cover",
  "durationMs":218000,"positionMs":35000,"sampledAt":1798000000000,
  "canSeek":true,"guest":false,"speed":"dt","rate":1.5,
  "preservesPitch":true,"tone":0,"liked":false
}
```

- Title, artist, trackId, artworkVersion and liked may be null. A null like means there is no local favorite target. Treat trackId as an opaque playback instance. Reselecting a song may replace it.
- Position and duration use the source timeline. Zero duration means unknown. sampledAt is Unix time in milliseconds. Use `player.position(state)` locally between events. While playing, add elapsed milliseconds times rate and clamp to duration. On pause freeze at positionMs. Replace the whole snapshot on each event. During steady playback a clock correction arrives roughly every five seconds. Keys need no polling.
- speed is nm, dt, ht, nc, dc or custom. Use rate for arithmetic. preservesPitch describes rate compensation and tone is the pitch shift in semitones. Guest modes are inferred from the host rate and pitch compensation.
- Volume is a local integer percentage. Muted reports zero. In a room play/pause controls the guest's own listening and catch-up, skips use the existing host permissions, and guests cannot seek. Direct audio without a local match may lack cover and favorite.
- Fetch only on artworkVersion change. Clear the old image immediately. `await player.artwork()` returns null for 404 or {type, bytes, version}. Apply only if version still matches the latest snapshot. With a cached version use `player.artwork(cachedVersion)` for a 304 result {unchanged:true}. HTTP clients send the quoted ETag. JPEG, PNG, GIF or WebP up to 8 MiB. Local indexed artwork and already available phone JPEGs only. No external fetch or client-supplied paths. Missing or invalid image returns 404, a track change during loading returns 409. Use a placeholder.

## Commands

Send application/json. A 202 acknowledges dispatch. Observe actual results via events. Do not retry toggles automatically.

| JSON | Meaning |
| --- | --- |
| `{"action":"play"}` or `{"action":"pause"}` | Explicit, idempotent transport |
| `{"action":"toggle"}` | Toggle playback |
| `{"action":"previous"}` or `{"action":"next"}` | Step in the queue |
| `{"action":"like"}` | Toggle the active favorite |
| `{"action":"volume","value":35}` | Integer 0–100 |
| `{"action":"seek","trackId":"opaque-example","value":12000}` | Absolute integer milliseconds, 0 through durationMs when canSeek |

Capture trackId when the drag begins. On release call `await player.seek(trackId, 12000)`. A stale or disabled seek returns 409. The audio handler checks again after IPC. Wait for a new snapshot before another attempt.

Example wire requests with a **fictional** port and token. Supply the actual token from memory, never as a command-line argument.

```http
GET /v1/state HTTP/1.1
Host: 127.0.0.1:49152
Authorization: Bearer <fictional-token>

POST /v1/command HTTP/1.1
Host: 127.0.0.1:49152
Authorization: Bearer <fictional-token>
Content-Type: application/json
Content-Length: 18

{"action":"pause"}
```

Limits per player are 16 keys, 16 event clients and 64 connections. Per key allow up to 90 HTTP requests and 30 commands per second. Send slider changes on release. Errors include 400 invalid command, 401 invalid credentials, host or origin, 403 read-only, 413 body over 1024 bytes, 415 wrong content type and 429 rate limit. On disconnect stop sending commands. Request a new key after restarting or reloading the player. Keep loopback traffic outside any proxies.

## Tests

Run `node --test tests/local-api.cjs` for live loopback HTTP and WebSocket tests. Run `npm run test:ui -- --local-api` for a muted Electron fixture, the floating widget, a temporary profile and simulated clipboard. Use `npm run test:ui -- --room-local` for two local windows. Add `--packed` and the matching optional `--build-<number>` to test files from a packaged build.
