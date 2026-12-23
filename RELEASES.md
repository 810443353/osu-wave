# Publishing osu!wave updates

## Reviewing v2.0 before publication

The [desktop preview guide](preview/v2/README.md) includes the three languages, screenshots and links to the builds tested. Edit [notes.md](preview/v2/notes.md) and [guide.json](preview/v2/guide.json), then run `npm run preview:site`. This writes the guide and three local pages in `dist/preview-v2`. Open `en.html`, `ru.html` or `ja.html` directly. The live feed and updater use published releases only.

To refresh artwork after a desktop build, run `npm run test:ui -- --packed --release-screens`. Check the three images in `dist/release-screens` before copying them into `docs`. The capture uses an offline test library. Run `node --test tests/site.cjs` to check the screenshot names and compare the player's summary with the localized page. Keep the final version number, platform claims and download links under review until release.

## In-app updates (local implementation)

Clients distributed before this change need a one-time manual upgrade. Keep GitHub Releases as the distribution channel. For stable releases use a new numeric version tag, and upload the following final binaries before making the release public.

- Windows x64 uses the portable `osu-wave.exe` wrapper. Linux x64 uses `osu-wave-linux-x64.AppImage`. Both require a writable installation directory. Other Linux package formats remain managed by their package manager.
- Android uses `osu-wave-android-v<versionName>-<versionCode>.apk`. Increase the manifest version code above the highest distributed build and use the same signing certificate. The user must approve the system installation. A failed or cancelled installation keeps the old APK. To fix a regression after successful installation, ship a corrected APK with a higher version code.
- Confirm GitHub reports the correct byte size and SHA-256 digest for every binary. Attach the matching 64-byte Ed25519 signatures described below. An unsigned desktop release is unavailable to the in-app installer.
- Keep the launcher handoff in future builds. The updater waits up to two minutes for the new UI to acknowledge startup. If startup fails, it restores the prior executable. This does not roll back user data or library migrations. Test a real upgrade and a failed launch in disposable profiles before releasing.

## Prepare signed Windows and Linux updates

1. Choose a new stable package version. Never reuse a published tag. Review the release commit and run Desktop preview checks for that exact commit in tohrumeow/osu-wave. Wait for the scan to pass. CI does not hold a signing key.
2. On the original Windows release account, use a clean checkout of that commit and an authenticated GitHub CLI. Within the three-day artifact retention window run `npm run release:desktop -- RUN_ID` with the numeric Actions run ID. This downloads both candidates, checks their SHA-256 files and signs them locally. Nothing is published. Use only a trusted checkout and reviewed builds.
3. Attach all four files from `dist/release-vX.Y[.Z]/` to the same matching release tag. Keep the names `osu-wave.exe`, `osu-wave.exe.sig`, `osu-wave-linux-x64.AppImage`, `osu-wave-linux-x64.AppImage.sig`. Do not modify the binaries after signing. The Windows ZIP is a separate manual download.
4. Test upgrades from a trusted signed-update client on both systems before rollout. The client verifies the signature over the exact tag, filename, length and SHA-256 before downloading the executable, then verifies its actual bytes. This check is internal to osu!wave and does not provide Windows Authenticode or authenticate the first manual download.

Local stable Windows candidates also produce a detached signature automatically if the release key exists. A local candidate alone does not replace the two-platform release check. Preview builds and ordinary CI builds must never be treated as signed releases.

The public key in `src/update-key.pem` ships in the player. The private key is protected with Windows DPAPI for the signing account in `%LOCALAPPDATA%\osu-wave\update-signing\desktop.dpapi`. Never upload it. Protect the account and keep a recoverable encrypted backup of the Windows profile and system before releasing. Copying that file alone to a new PC is insufficient. The initialization script is only for first setup. Do not regenerate the key. To rotate it, distribute a client with the new public key signed by the old key first. Losing the old key requires a trusted manual upgrade.

## Publication

For the v2.0 launch, use [the localized notes](preview/v2/notes.md) and attach the verified Windows file as `osu-wave.exe` before making `v2.0` the latest stable release. The v1.02 client checks GitHub after 12 seconds and every six hours when automatic checks are enabled. Its update button opens [the latest release](https://github.com/tohrumeow/osu-wave/releases/latest). Users replace the portable file themselves. Verify that link and the asset digest after publication. A draft, a prerelease or a missing Windows asset will keep the update out of the player.

Each stable GitHub release has a version, localized notes and a screenshot on the [Updates page](https://tohrumeow.github.io/osu-wave/updates/).

1. Use a public tag like `v1.03` for the next small update or `v2.0` for a major release. Give the release a short feature title after the version.
2. Capture the updated player in a clean profile. Include a relevant screenshot without private information in every release. Commit it as `docs/release-v1.03.png` before publishing, using the actual tag. Localized screenshots can use `-en.png`, `-ru.png` and `-ja.png` after the tag. Alternatively, drag an image into the GitHub release description and keep the Markdown image link that GitHub generates.
3. Use the headings below for the player and website. Describe the changes in each language, one item per line. Keep setup and download instructions under Download. Upload the portable Windows build as `osu-wave.exe`.

```md
## What's new
- …

## Что нового
- …

## 更新内容
- …

## Download
```

4. Publish the release. GitHub Actions rebuilds the history from public releases and the current main branch. Check the [site workflow](https://github.com/tohrumeow/osu-wave/actions/workflows/site.yml), the three localized pages and the screenshot at full size. Drafts are excluded. The v1.03 preview is explicitly labelled and links to the Windows file checks. Missing translations fall back to the available notes. A missing screenshot leaves the entry text-only.
5. To refresh after an automated release that suppresses GitHub events or changes to older tags, run **Publish osu!wave site** manually on main. The deployment reads the GitHub API at build time. For a local preview, run `node scripts/site.cjs` and `node --test tests/site.cjs`. The offline snapshot in `scripts/releases.json` can be refreshed from the public releases list. Use `RELEASES_FILE` to preview a different JSON response.

The [root homepage](https://github.com/tohrumeow/tohrumeow.github.io) reads the published version and update title from the same site. When changing its layout or icons, refresh that repository's snapshot with its sync script. Keep the Google verification file in `docs/`.
