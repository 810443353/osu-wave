# Last.fm preview checks

Preview 48 shows the Last.fm controls in Settings → General even without developer credentials. The default installation makes no Last.fm requests until you choose to connect. Users can supply personal API credentials locally. The main process also accepts `OSUWAVE_LASTFM_KEY` and `OSUWAVE_LASTFM_SECRET` from its environment. Keep keys out of the repository, client bundle, command history and test logs. Real-account authorization and live submissions are still pending verification.

Run `npm test` and `npm run test:ui -- --lastfm-test` to test without credentials. The UI test uses temporary storage and local replies. It never signs in or submits listening history.

## Live checks before public distribution

1. Use a developer-owned desktop API registration and a consenting test account. Follow [desktop authentication](https://www.last.fm/de/api/desktopauth). Decide how production credentials will be managed before distributing an enabled build.
2. In Settings → General → Last.fm, enter credentials if the setup form appears. Approve access in the browser and switch back to the open Last.fm dialog. Verify that focus triggers one attempt to obtain the session. Also test returning early and using manual confirmation after approval. Both sharing options start disabled. Check each option separately on the test profile. The profile name is shown in settings.
3. Check [scrobbling](https://www.last.fm/ja/api/scrobbling) with an ordinary song, a 30-second clip, repeats, manual seeks, pause, HT and DT. The implementation uses real listening time and the original duration. Previews never count. Verify the rule for altered speed with Last.fm before release.
4. Disconnect the network during playback, check the pending count and retry with connectivity restored. Compare timestamps and check the profile for repeats. On systems with a supported secret store the session and queue persist in an encrypted local file. Without one they last until quit. The queue holds up to 1,000 listens and expires entries after 14 days.
5. Unlink and verify that no new requests are sent. Unlinking deletes pending entries on this computer. Revoke account access separately on Last.fm if desired.
