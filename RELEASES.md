# Publishing osu!wave updates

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
