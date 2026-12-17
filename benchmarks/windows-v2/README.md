# Windows playback measurements

17 December 2026 · Windows 11 Pro · Core i7-10700F, 16 logical processors · 32 GB RAM · GeForce RTX 4060 Ti.

One PC, one track, Laur — Sound Chimera. The installed [beatmap set](https://osu.ppy.sh/beatmapsets/813569) had matching files available in stable and lazer. The operator selected the track in the games and RC1. The exact difficulty, position, volume, window visibility and other applications were not independently controlled. Discord screen sharing was reported during RC1. The games had been closed before measuring the player.

| Client | Mean CPU across all logical processors | Private committed memory (MiB) |
| --- | ---: | ---: |
| osu!stable, file version 1.3.3.8 | 0.254% | 433.3 |
| osu!lazer, product version 2026.1215.0 | 0.632% | 862.2 |
| osu!wave 2.0 RC1, capsule on | 2.320% | 491.1 |
| osu!wave 2.0 RC1, after closing the capsule | 0.436% | 468.3 |
| osu!wave 2.0 RC2, isolated tray test with capsule | 0.219% | 663.0 |
| osu!wave 2.0 RC6, isolated tray test with capsule | 0.256% | 661.6 |

**How to read this.** RC6 used about the same CPU as stable. Its private memory was 200.6 MiB below lazer and 228.3 MiB above stable. These observations cover playback on one PC. They do not predict gameplay performance, GPU load or battery life.

RC2 ran the [packaged application code](https://github.com/tohrumeow/osu-wave/commit/565ecfa5da9dff02e614269309b5cf181d0bbdf8) under the project Electron 45.7.0 test runner with a fresh profile and a new scan of the same local library. System output was muted for that player, the main window was hidden, and the capsule was visible in a corner because the taskbar was covered. The test confirmed the playback clock advanced from 7 to 79 seconds. The private memory medians were 811, 663 and 662 MiB. This run used different settings and a different launch path from the interactive runs. It cannot isolate the effect of the capsule optimization.

[RC6](https://github.com/tohrumeow/osu-wave/commit/6110f9b385a07c787051c9466bcf107256cf7fcf) ran under the same test runner with a fresh profile, a hidden main window, muted output and a visible capsule. Playback advanced from 7 to 78 seconds. The nine processes used 829.0, 661.6 and 659.1 MiB of private memory in the three windows (medians). The game measurements above are from the earlier sessions on the same PC.

## Samples and method

[360 one-second samples](samples.csv) · [18 measurement windows](rounds.csv) · [PowerShell sampler](../../scripts/measure-player.ps1)

Each session has an eight-second warmup followed by three consecutive windows of 20 samples. For each window, CPU is the change in total process CPU time divided by measured wall time and by the logical processor count, multiplied by 100. The table averages the three window means. Memory is the median of the three median sums of PrivateMemorySize64 for the process tree. Private committed memory can include paged-out memory. Summed working sets can count shared pages more than once. Both counters are included in the CSV. The sampler excludes its own process. CPU milliseconds in the samples are increments, elapsed milliseconds are cumulative within a window. Rounded sample values can differ slightly from the window calculations.

Start the chosen client and play the song first. Repeat for each client separately using PowerShell 7.

```powershell
./scripts/measure-player.ps1 -Client stable -Warmup 8 -Seconds 20 -Repeat 3
./scripts/measure-player.ps1 -Client lazer -Warmup 8 -Seconds 20 -Repeat 3
./scripts/measure-player.ps1 -Client wave -Warmup 8 -Seconds 20 -Repeat 3
```

For the isolated RC2 and RC6 runs, build the Windows package first and scan the local library in osu!wave so that the test can read the list of library roots. The [runner](bench.cjs) requires set 813569. It can temporarily display the capsule over a covered taskbar. Keep the pointer outside the capsule.

```powershell
node_modules/.bin/electron.cmd benchmarks/windows-v2/bench.cjs --local --show-capsule
```

## Separate checks

- The isolated [capsule test](../../tests/capsule-performance.cjs) measured 1.768% with continuous animation and 0.017% with idle bars using Electron process metrics. Two ten-second periods per condition in ABBA order. No music, library or main window. The bars now animate on hover or keyboard focus.
- [Library run](library.json) used `npm run test:ui -- --packed --bench-scan --soak` on 8,499 records grouped into 7,617 tracks. This hidden renderer test used the default track, 60 samples per mode and Electron metrics. Its process set differs from the full application. It is excluded from the comparison table.
