# osu!wave Extensions

One listing per GitHub repository. Publish your app in your own public GitHub Releases. Use Developers → Submit an extension to generate a file. You can also create it manually. Example filename `sample+desk-wave.json` (fictional project).

```json
{
  "name": "Desk Wave",
  "description": "A desktop widget that shows the playing track.",
  "repository": "sample/desk-wave",
  "tag": "v1.0.0",
  "platforms": ["Windows", "Linux"],
  "access": "read"
}
```

1. Fork tohrumeow/osu-wave. On a new branch add the JSON file under extensions/. Optional screenshots go in the same pull request. Use the lowercase owner+repository filename. Keep keys, binaries, installers and personal details out of the submission.
2. Open a pull request against main. Describe your relation to the project, installation steps, tested platforms and why control is needed. Attach screenshots to the discussion if helpful. Use read unless the widget sends commands.
3. Respond to feedback in the same pull request. Each new version needs another review of the tag change. Removing a listing requires deleting its JSON through review.

## Optional screenshots

Select up to three PNG, JPEG or WebP files in Developers. The JSON contains filenames only, for example `"screenshots": ["player.png", "compact.webp"]`. Add those files in the same order as the preview, under `extensions/screens/sample+desk-wave/` for the example above. Use the lowercase JSON filename without its extension for the folder. The first image is the main preview.

Use names such as `player-dark.png` with ASCII letters, numbers, hyphens or underscores. Limit each file to 2 MiB. Share only images you can publish. Remove private details and keys before submitting.

## Maintainer review

Inspect the diff before checking out changes. Accept one JSON listing and its referenced screenshots per request. Inspect the images for unrelated material, personal information and secrets. Confirm the submitter represents the repository, inspect code, license, permissions, release and checksums, and verify installation separately in an isolated environment. Never run contributed installers or scripts in the site build. GitHub tags and assets can change after review. Listing an extension does not certify its safety.

For local review use the trusted checkout. Copy only the proposed JSON to a temporary directory outside extensions and run `node scripts/site-extensions.cjs path/to/owner+repo.json`. This validates the listing without publishing. To preview, use a disposable checkout, put the JSON under extensions and run `node scripts/site.cjs`. Inspect docs/extensions/, docs/ru/extensions/ and docs/ja/extensions/. Keep unapproved files out of main. The generated site reads the merged directory only. Never merge generated pages submitted by a contributor.

CODEOWNERS requests @tohrumeow. Before going live configure a main branch ruleset requiring pull requests and code owner approval, dismiss stale reviews and restrict bypass. Approval alone does not publish. Merge to main triggers the existing Pages workflow. Close a declined request without merging. No credentials or additional services are required for local preview.
