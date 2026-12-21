# osu!wave connections

This directory is a separate Node.js project. The Windows, Linux and macOS packages include the clients only. Deploy this directory alone with its lockfile. The [desktop source](../src/room-relay.js) and Content Security Policy point to the fixed service origin. Update both and the [Last.fm client](../src/lastfm.cjs) if you operate a different origin.

## Listen Together

The public service is [connect.osuwave.app](https://connect.osuwave.app/). Keep `osu-wave-connect.vercel.app` on the same production project for Preview 49. Both hosts must serve the API and WebSocket upgrade directly. Do not redirect them to the website.

The default `ow2-` invitation opens a [WebSocket](https://vercel.com/docs/functions/websockets) at `/api/room` for each participant. Each side derives a room identifier and separate send and receive keys from the invitation. The client encrypts commands with AES-GCM. Keep the invitation private. Anyone who obtains it could derive the same keys. Both participants should compare their verification code before approval.

The server sees the connection IP, room identifier, direction, traffic sizes and timing. It accepts a single host and guest per process for a given room. Different function instances share recent encrypted packets through [Vercel Runtime Cache](https://vercel.com/docs/runtime-cache) with an eight-second TTL. Keep the function in one region. Cache eviction, deployment changes or connection timeouts can interrupt a session. The client reconnects after socket loss. Test a long session across two networks before public release.

No audio, covers, playlists or credentials belong on this channel. There is no application database. The hosting provider can keep infrastructure logs. Monitor function, network and cache usage in the project dashboard. Limit connection upgrades at the hosting edge before expanding access. Per-process limits are only a second safeguard.

For older clients, the host may choose an `ow1-` room through PeerJS instead. Its former [free TURN service was discontinued](https://github.com/orgs/peers/discussions/1172). Optional private TURN credentials stay local to the individual client and the selected TURN service.

## Last.fm

The Last.fm credentials are separate from the osu! registration below.

Register one desktop application with [Last.fm](https://www.last.fm/api/account/create). For osu!wave, use `https://osuwave.app/` as the homepage and `https://connect.osuwave.app/` as the callback page. The desktop client finishes authentication with its request token. The page itself does not exchange tokens.

Store the API key as `OSUWAVE_LASTFM_KEY` and shared secret as `OSUWAVE_LASTFM_SECRET` in the hosting project's production environment and redeploy. Use the Secret type. Avoid committing credentials or including them in screenshots. Rotating either value invalidates sealed sessions.

`GET /api/wave` reports the service version and whether both settings have the expected format. No Last.fm request occurs during this check. A successful check alone cannot confirm authorization.

`POST /api/wave` allows only the two desktop authentication methods, now playing and scrobbling. The service signs fixed requests to Last.fm. It processes the selected metadata and returns a sealed session for the player to store. The password stays in the Last.fm browser page. Avoid recording request bodies, authorization URLs or upstream responses. See [account verification](../tests/LASTFM.md).

## Connect library sync

See [private catalog storage, rollout and load tests](CATALOG.md) for database setup and recovery. The deployed library handler requires the catalog migration before the first request.

## Local checks

### Browser sign-in for osu!

Register the exact callback `https://connect.osuwave.app/api/osu` in the osu! account settings. Store OSUWAVE_OSU_CLIENT_ID and OSUWAVE_OSU_CLIENT_SECRET only in this project's production environment. The browser uses the official authorization page with the identify scope. The service signs a five-minute state bound to the platform and device challenge. It returns to a fixed desktop loopback, the app link, or the GitHub Pages [Supporter page](SUPPORT.md) for a support-only login. It exchanges the authorization code, reads the authenticated ID and username and requests token revocation. Never log the callback query, codes, authorization headers or verifier.

From the repository root, install the separate server dependencies with `npm ci --prefix gateway` and run `node --test gateway/check.cjs`. The latter test uses two loopback WebSocket listeners and an in-memory cache to exercise two separate instances. The root `npm test` includes the shared-login client and HTTP gateway with synthetic responses.

With a packaged build, `npm run test:ui -- --packed --room-online --relay-only` uses the real relay and two temporary profiles. Omit `--relay-only` for PeerJS. The separate `--custom-turn` fixture requires `npm install --prefix dist/relay-fixture --ignore-scripts --no-save node-turn@0.0.6`. This temporary test server listens on loopback only. Keep this old fixture out of production packages.
