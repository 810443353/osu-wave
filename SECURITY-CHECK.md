# osu!wave · Windows file checks
**17 December 2026** · [Русский](SECURITY-CHECK.ru.md) · [Project](README.md)

**Three engines flagged the public v1.02 file on VirusTotal.** The source comparison and a separate ClamAV scan did not confirm a Trojan. The detections remain unresolved. These checks cannot certify either file as safe.

## Windows v2.0 RC3

Local test build from 17 December. **osu-wave-v2-rc3.exe** is unsigned. SHA-256 `32109a9ae9075cf9b82962a975e1dd8828f6c44cc5e29070be8bdac0312f5f25`.

ClamAV 1.5.5 with database 28214 reported zero detections in 1,604 files including the EXE, unpacked build, source, tests and a local Android test kit. Packaging verified 124 source files. No file was uploaded to VirusTotal. A single scan cannot guarantee safety. [The separate GitHub builds](https://github.com/tohrumeow/osu-wave/actions/runs/50020470966) have their own checksums.

## v2.0 RC2 and Android Preview 37

Local test packages from 17 December. Rebuilding can produce different hashes.

| File | SHA-256 |
| --- | --- |
| osu-wave-v2-rc2.exe | `0e5c2450a33c007c391754325f7d146ff13f45111af948b2d239da5750909025` |
| osu-wave-android-v2-37.apk | `bfb8846853c34c55985e0a48d36ad12bb7998e33fec5a28f5cebfaa32eac0280` |

ClamAV 1.5.5 with database 28214 reported zero detections in two scans. The first covered 1,598 files including the EXE, unpacked build, source and tests. The second covered nine files including the APK and Android code. The Windows executable is unsigned. The APK uses a local test signing key. Neither package was uploaded to VirusTotal. A single scanner cannot guarantee safety.

The [GitHub Actions package check](https://github.com/tohrumeow/osu-wave/actions/runs/50009687850/job/154160332749) covered separate Windows x64, Linux x64, macOS Intel and Apple Silicon builds. Each package passed checksum verification and comparison of 122 source files. ClamAV 1.5.5 with database 28210 reported zero detections across 6,249 files. The hashes in that job apply to the GitHub builds.

## [osu!wave v1.03 · build 2](https://github.com/tohrumeow/osu-wave/releases/tag/v1.03-r2)

Unsigned Windows x64 preview. The file `osu-wave.exe` is 165,147,136 bytes.

SHA-256 · `02af66448c6bb6207044a9877f3268f55c6b6bf2e7c027ff0b0196c311b430fc`

GitHub Actions verified the uploaded EXE against this hash. [ClamAV 1.5.5 reported zero infections across 1,253 files](https://github.com/tohrumeow/osu-wave/actions/runs/49774423380/job/153342215928). The scan included the launcher, extracted payload and source tree. All 59 files in `resources/app/src` matched the [v1.03-r2 source](https://github.com/tohrumeow/osu-wave/tree/v1.03-r2/src) after allowing for line endings. This report has no VirusTotal result for this build. A single scanner cannot guarantee safety.

## Earlier builds

| Windows x64 | VirusTotal at the time of review | ClamAV scan in GitHub Actions |
| --- | --- | --- |
| [v1.02 · osu-wave.exe](https://github.com/tohrumeow/osu-wave/releases/tag/v1.02) | [3 of 67 engines flagged this hash](https://www.virustotal.com/gui/file/23f32c74b0bfad3f5c2b0b227522c6a3c7e1cd7ec660ee89608b35316a792292/detection) | [0 infected files out of 1,251 scanned](https://github.com/tohrumeow/osu-wave/actions/runs/49766917839/job/153315581460) |
| [v1.03 · archived build](https://github.com/tohrumeow/osu-wave/tree/v1.03) | [No existing report found for this hash](https://www.virustotal.com/gui/file/538107535b9afc71508f0239bd1fc50e3ba18e233dcae1042bee402913c83006/detection) | [0 infected files out of 1,251 scanned](https://github.com/tohrumeow/osu-wave/actions/runs/49768087349/job/153321785731) |

The v1.02 results were **Arctic Wolf** `Unsafe`, **Rising** `Trojan.Kryptik@AI.84 (RDML:LeImTJsV55KnmLJulb73+g)` and **Trapmine** `Malicious.high.ml.score`. No conclusion about a false positive has been confirmed. VirusTotal results can change. Only hashes were looked up. No executable was submitted to VirusTotal during this review.

## Which files were checked?

| Version | Size in bytes | SHA-256 |
| --- | ---: | --- |
| v1.02 | 165,146,624 | `23f32c74b0bfad3f5c2b0b227522c6a3c7e1cd7ec660ee89608b35316a792292` |
| v1.03 (archived) | 165,147,136 | `538107535b9afc71508f0239bd1fc50e3ba18e233dcae1042bee402913c83006` |

Both Windows launchers are unsigned. Compare a downloaded file without opening it in PowerShell.

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath '.\osu-wave.exe'
```

A matching hash identifies the exact file. If a security product warns you or the hash is different, stop and investigate. Do not disable protection or add exclusions.

## What was checked

- Both jobs verified the release asset against its SHA-256 before scanning the EXE, the separately extracted payload and a checkout of the public source. The scanner container had no network access and a read-only mount. Both used ClamAV 1.5.5, database 28210 dated 13 December 2026. [v1.02 job definition](https://github.com/tohrumeow/osu-wave/blob/18daec4/.github/workflows/check-published.yml) · [v1.03 job definition](https://github.com/tohrumeow/osu-wave/blob/f6988eb/.github/workflows/check-candidate.yml).
- Each payload contained 1,132 files. All 59 files in each packaged `resources/app/src` matched the [v1.02 source](https://github.com/tohrumeow/osu-wave/tree/v1.02/src) or [v1.03 source](https://github.com/tohrumeow/osu-wave/tree/v1.03/src) after allowing for line endings. The packaged Electron executable was byte-identical across the two versions.
- Recompiling the v1.02 C# launcher with the archived payload and icon, and the taskbar helper from source, produced files of the same sizes as the originals. Each comparison found 19 differing bytes in two small regions. This was not a byte-for-byte reproduction.
- The [launcher](https://github.com/tohrumeow/osu-wave/blob/v1.02/scripts/Launcher.cs) unpacks the player locally and starts the bundled executable. The [login window](https://github.com/tohrumeow/osu-wave/blob/v1.02/src/site-login.cjs) uses a separate osu! website session. The [update checker](https://github.com/tohrumeow/osu-wave/blob/v1.02/src/updates.cjs) reads GitHub release information. Inspection of these paths did not identify a malicious payload.
- The project dependency audit reported zero known advisories. This does not detect arbitrary malicious code. No successful local Microsoft Defender scan was available. No independent audit of every third-party binary or full runtime analysis was performed.

If you have a different detection, share the version, SHA-256, engine name and report URL. Keep personal files, usernames, local paths and sign-in data private.
