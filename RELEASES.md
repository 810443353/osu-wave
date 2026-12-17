# Publishing osu!wave updates

## Reviewing v2.0 before publication

The [desktop preview guide](preview/v2/README.md) includes the three languages, screenshots and links to the builds tested. Edit [notes.md](preview/v2/notes.md) and [guide.json](preview/v2/guide.json), then run `npm run preview:site`. This writes the guide and three local pages in `dist/preview-v2`. Open `en.html`, `ru.html` or `ja.html` directly. The live feed and updater use published releases only.

To refresh artwork after a desktop build, run `npm run test:ui -- --packed --release-screens`. Check the three images in `dist/release-screens` before copying them into `docs`. The capture uses an offline test library. Run `node --test tests/site.cjs` to check the screenshot names and compare the player's summary with the localized page. Keep the final version number, platform claims and download links under review until release.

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
