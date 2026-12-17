# Last.fm preview checks

Preview 49 defaults to browser authorization through the [project service](../gateway/README.md). Each listener grants access independently. The default installation makes no Last.fm requests until the listener connects. Users may switch to a direct connection using personal keys. Pre-existing direct sessions stay direct. The main process still accepts `OSUWAVE_LASTFM_KEY` and `OSUWAVE_LASTFM_SECRET` from its environment. Keep keys out of the repository, client bundle, command history and test logs.

Run `npm test` and `npm run test:ui -- --lastfm-test` to test without credentials. The integration test exercises the real gateway on loopback with an offline Last.fm fixture. The UI test checks both sign-in methods with temporary storage and local replies. Neither test signs in or submits real listening history.

## Live checks before public distribution

On 17 December 2026 both Preview 49 and the new client received real Last.fm request tokens through their respective service addresses. Each constructed the browser authorization link and correctly waited for consent (Last.fm error 14). No account was linked and no scrobble was sent in that check.

1. Use a developer-owned desktop API registration and a consenting test account. Follow [desktop authentication](https://www.last.fm/de/api/desktopauth). Check the public service readiness flag. A configured server still needs a real authorization test.
2. In Settings → General → Last.fm, enter credentials if the setup form appears. Approve access in the browser and switch back to the open Last.fm dialog. Verify that focus triggers one attempt to obtain the session. Also test returning early and using manual confirmation after approval. Both sharing options start disabled. Check each option separately on the test profile. The profile name is shown in settings.
3. Check [scrobbling](https://www.last.fm/ja/api/scrobbling) with an ordinary song, a 30-second clip, repeats, manual seeks, pause, HT and DT. The implementation uses real listening time and the original duration. Previews never count. Verify the rule for altered speed with Last.fm before release.
4. Disconnect the network during playback, check the pending count and retry with connectivity restored. Compare timestamps and check the profile for repeats. On systems with a supported secret store the session and queue persist in an encrypted local file. Without one they last until quit. The queue holds up to 1,000 listens and expires entries after 14 days.
5. Unlink and verify that no new requests are sent. Unlinking deletes pending entries on this computer. Revoke account access separately on Last.fm if desired.
