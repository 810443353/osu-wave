# osu!wave · Windows file checks
**17 December 2026** · [Русский](SECURITY-CHECK.ru.md) · [Project](README.md)

**Three engines flagged the public v1.02 file on VirusTotal.** The source comparison and a separate ClamAV scan did not confirm a Trojan. The detections remain unresolved. These checks cannot certify either file as safe.

## [osu!wave v2.0](https://github.com/tohrumeow/osu-wave/releases/tag/v2.0) · SHA-256

| Platform | File | SHA-256 |
|---|---|---|
| Windows x64 | `osu-wave.exe` | `5d5f96bce179940a16795c99bffa63eca1d26b602774ca77122dc5f314e1d6b3` |
| Android | `osu-wave-android-v2-43.apk` | `17a79fbcf35adaa68714d81ab2ff2636a5cd5a5c75de867534bc2ffc738444ce` |
| iPhone & iPad · iOS 16+ | `osu-wave-ios-v2-42-unsigned.ipa` | `04a8ebcf13aee1dd2b4ca91e7099adf2be8eeb69fca9e5a48a18141b4c02bba5` |
| Linux x64 | `osu-wave-linux-x64.AppImage` | `10ce4d776c7d291d22b3ddb89679e7b6cff25403e9aabd7c3bd2b6ccb2509a52` |
| macOS · Apple silicon | `osu-wave-macos-arm64.dmg` | `ab14efdbf3c2cf94ce88f2c094c203b81b43683a7e79753f7dc2c94d706babd9` |
| macOS · Intel | `osu-wave-macos-x64.dmg` | `0092518b1d506595af108e93855b4db22924d6a49430cd372035aa167792b5b0` |

On 18 December we added AppStream metadata for the [catalog screenshot](https://raw.githubusercontent.com/tohrumeow/osu-wave/v2.0/docs/release-v2.0-en.png) to the Linux AppImage. The [Linux check](https://github.com/tohrumeow/osu-wave/actions/runs/50230174698) verified that every original file, permission and symlink stayed the same. The 17 December Linux download has SHA-256 `132e587e18f4cbeae4bdb206f6ba6ef59a1c42104724fca13a6cda0c4613a27b`. If you already have that copy, you can keep using it.

## Mobile builds for v2.0

**Android**. Builds 42 and 43 have the same application ID and signing certificate. APK v2 and v3 signatures verified for both builds. Only the manifest and signature files changed inside the APK. ClamAV 1.5.5 checked 35 files including APK 43, its contents, source and tests with zero detections. [Android 15 emulator checks](https://github.com/tohrumeow/osu-wave/actions/runs/50118355718).

**iPhone and iPad**. The arm64 IPA is unsigned. The SHA-256 of the public download matched the original build. ClamAV 1.5.5 checked 28 files with zero detections. [Build and tests](https://github.com/tohrumeow/osu-wave/actions/runs/50113147718) ran on macOS with the iOS simulator. The checksum applies before personal signing.

## Windows v2.0 · Launch at login fix · 17 December 2026

The Windows download now includes the [Launch at login fix](https://github.com/tohrumeow/osu-wave/commit/9bb4721d69809926bc870d0bccad32713141b2d5). If you downloaded the first v2.0 build, quit the player from the tray and replace the old EXE in the same folder. All 123 packaged application source files matched this commit. ClamAV 1.5.5 with database 28214 scanned 1,579 files including the unsigned EXE, unpacked build, sources and tests with zero detections. The earlier hashes below refer to previous builds.

## Pre-release recheck · 17 December 2026

The [RC7 workflow](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) produced Windows x64, Linux x64 and macOS candidates for Intel and Apple Silicon. Their SHA-256 files matched the downloaded packages. A separate local ClamAV 1.5.5 scan with database 28214 covered the Windows, Linux and Intel Mac packages, extracted Windows files and test files. There were zero detections in 1,443 files. The [combined check](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167/job/154354437728) matched all 123 application files in each of the four packages against the source tree. ClamAV 1.5.5 with database 28210 reported zero detections in 6,256 files.

The unsigned local `osu!wave V2.0.exe` has SHA-256 `94be3294875e15b9cdc2fe2f91e9ebb698aa1a36a8a422c5ddd88441b4edb473`. The builder compared all 123 packaged sources with the local source files. ClamAV 1.5.5 with database 28214 reported zero detections among 1,620 files, including the EXE, unpacked Windows build, player sources and tests. The GitHub Actions build has a separate hash.

The [iOS check](https://github.com/tohrumeow/osu-wave/actions/runs/50056635409/job/154328079389) scanned 84 files in the iPhone simulator build, sources and tests. ClamAV 1.5.5 with database 28210 reported zero detections. See the unsigned device IPA results above.

The local Android APK (build 42) `osu-wave-android-v2-42.apk` has SHA-256 `8d93815a7255c4604799ff567c575787e23ae908a37671f807ecdd95dce490a8`. Android signing verification passed for v2 and v3. The test certificate matches Preview 41. The [emulator run](https://github.com/tohrumeow/osu-wave/actions/runs/50049238234) builds its own instrumentation APK.

ClamAV 1.5.5 with database 28214 reported zero detections in two local runs. The first scanned 1,642 files including RC6, its extracted contents, Android 41, mobile sources and tests. The second scanned 41 files including Android 42, its sources and the map import fixture. The [desktop scan](https://github.com/tohrumeow/osu-wave/actions/runs/50037524247/job/154265140298) covered 6,256 files including Windows, Linux and both Mac builds with zero detections. All four downloaded desktop packages matched their recorded SHA-256 hashes. Repeat the checks on the final signed packages.

## Windows v2.0 RC6 and Android Preview 41

Local test builds from 17 December 2026. The Windows EXE is unsigned. The APK uses the same local test certificate as Android Previews 37, 38 and 40. Rebuilding the packages can change their hashes.

| Local file | SHA-256 |
| --- | --- |
| `osu-wave-v2-rc6.exe` | `fed073c935d60afe3e2e2fa4cf3ca6fcf6e30a39feef12fb29fbabe64b7fe29e` |
| `osu-wave-android-v2-41.apk` | `41892b182cd996494c5f12f596ed154bc5ae24687b002708c11cb8fb2d215f4d` |

ClamAV 1.5.5 with database 28214 reported zero detections in two scans. The first covered 1,603 files including the EXE, extracted app, sources and tests. The second covered 37 files including the APK, mobile sources and room transport. All 123 packaged Windows source files matched [the tested commit](https://github.com/tohrumeow/osu-wave/commit/6110f9b385a07c787051c9466bcf107256cf7fcf) after normalizing text line endings. Neither file was submitted to VirusTotal. A scan cannot guarantee safety.

[GitHub desktop builds](https://github.com/tohrumeow/osu-wave/actions/runs/50037524247) have independent checksums. The [Android emulator tests](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041) use a separate test APK. Install updates from the same signing source to keep local data.

In the [independent desktop scan](https://github.com/tohrumeow/osu-wave/actions/runs/50037524247/job/154265140298), ClamAV 1.5.5 with database 28210 reported zero detections among 6,256 files. The check covered the four packages below, their extracted contents and project sources. The Windows build on GitHub and the local RC6 were packaged separately from the same commit.

| GitHub Actions file | SHA-256 |
| --- | --- |
| `osu-wave-linux-x64.AppImage` | `211e02e08e4b420135ab55a36176591d81e8dbe131ffe49ab6d544f8ece33dd1` |
| `osu-wave-macos-arm64.dmg` | `20a8d29baf35c22db6a547a0636485e8344d97160905f95974fae1f34cb071d8` |
| `osu-wave-macos-x64.dmg` | `a416204ec45182df31b2b4b61d39b900b599699bb204825656a040aed6176a78` |
| `osu-wave.exe` | `bea1a19eca9fabd0462b6fc2b36033df3e9fbac90e902b763305f17cc642f3b4` |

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
