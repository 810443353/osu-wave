# osu!wave Extensions

> Preview of the submission process. The catalog and the Developers form are still under development. The automatic review and publishing steps below describe the planned setup.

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

1. Fork tohrumeow/osu-wave. On a new branch add just the JSON file under extensions/. Use the lowercase owner+repository filename. Keep keys, binaries, installers and personal details out of the submission.
2. Open a pull request against main. Describe your relation to the project, installation steps, tested platforms and why control is needed. Attach screenshots to the discussion if helpful. Use read unless the widget sends commands.
3. Respond to feedback in the same pull request. Each new version needs another review of the tag change. Removing a listing requires deleting its JSON through review.

## Maintainer review

Inspect the diff before checking out changes. Accept one JSON listing per request, no other files. Confirm the submitter represents the repository, inspect code, license, permissions, release and checksums, and verify installation separately in an isolated environment. Never run contributed installers or scripts in the site build. GitHub tags and assets can change after review. Listing an extension does not certify its safety.

For local review use the trusted checkout. Copy only the proposed JSON to a temporary directory outside extensions and run `node scripts/site-extensions.cjs path/to/owner+repo.json`. This validates the listing without publishing. To preview, use a disposable checkout, put the JSON under extensions and run `node scripts/site.cjs`. Inspect docs/extensions/, docs/ru/extensions/ and docs/ja/extensions/. Keep unapproved files out of main. The generated site reads the merged directory only. Never merge generated pages submitted by a contributor.

CODEOWNERS requests @tohrumeow. Before going live configure a main branch ruleset requiring pull requests and code owner approval, dismiss stale reviews and restrict bypass. Approval alone does not publish. Merge to main triggers the existing Pages workflow. Close a declined request without merging. No credentials or additional services are required for local preview.
