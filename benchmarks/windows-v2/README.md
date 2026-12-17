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
| osu!wave 2.0 RC6, repeat with capsule | 0.209% | 651.2 |
| osu!wave 2.0 RC7, isolated tray test with capsule | 0.191% | 651.6 |

**How to read this.** RC7 used 210.6 MiB less committed memory than lazer and 218.3 MiB more than stable. CPU use was below 0.3% for both RC7 and stable. These observations cover playback on one PC. They do not predict gameplay performance, GPU load or battery life.

RC2 ran the [packaged application code](https://github.com/tohrumeow/osu-wave/commit/565ecfa5da9dff02e614269309b5cf181d0bbdf8) under the project Electron 45.7.0 test runner with a fresh profile and a new scan of the same local library. System output was muted for that player, the main window was hidden, and the capsule was visible in a corner because the taskbar was covered. The test confirmed the playback clock advanced from 7 to 79 seconds. The private memory medians were 811, 663 and 662 MiB. This run used different settings and a different launch path from the interactive runs. It cannot isolate the effect of the capsule optimization.

[RC6](https://github.com/tohrumeow/osu-wave/commit/6110f9b385a07c787051c9466bcf107256cf7fcf) ran under the same test runner with a fresh profile, a hidden main window, muted output and a visible capsule. Playback advanced from 7 to 78 seconds. The nine processes used 829.0, 661.6 and 659.1 MiB of private memory in the three windows (medians). The game measurements above are from the earlier sessions on the same PC.

## Samples and method

In the repeat session, the same test played from 7 to 79 seconds. The private memory medians were 651.0, 651.6 and 651.2 MiB. The capsule was placed in a corner. An earlier attempt ended with the capsule hidden and was excluded by the visibility check.

RC7 played from 7 to 79 seconds with 7,617 library tracks. The capsule was placed in a corner. The three committed memory medians were 651.6, 652.5 and 650.1 MiB. Two earlier attempts ended with the taskbar capsule hidden. Both were excluded. The runner now restores its test position on a hide event. No restoration was needed during the recorded CPU run. The differences between these short sessions do not establish a sustained reduction in memory or CPU.

[480 one-second samples](samples.csv) · [24 measurement windows](rounds.csv) · [PowerShell sampler](../../scripts/measure-player.ps1)

Each session has an eight-second warmup followed by three consecutive windows of 20 samples. For each window, CPU is the change in total process CPU time divided by measured wall time and by the logical processor count, multiplied by 100. The table averages the three window means. Memory is the median of the three median sums of PrivateMemorySize64 for the process tree. Private committed memory can include paged-out memory. Summed working sets can count shared pages more than once. Both counters are included in the CSV. The sampler excludes its own process. CPU milliseconds in the samples are increments, elapsed milliseconds are cumulative within a window. Rounded sample values can differ slightly from the window calculations.

Start the chosen client and play the song first. Repeat for each client separately using PowerShell 7.

```powershell
./scripts/measure-player.ps1 -Client stable -Warmup 8 -Seconds 20 -Repeat 3
./scripts/measure-player.ps1 -Client lazer -Warmup 8 -Seconds 20 -Repeat 3
./scripts/measure-player.ps1 -Client wave -Warmup 8 -Seconds 20 -Repeat 3
```

For the isolated runs, build the Windows package first and scan the local library in osu!wave so that the test can read the list of library roots. The [runner](bench.cjs) requires set 813569. It can temporarily display the capsule over a covered taskbar. Keep the pointer outside the capsule.

```powershell
node_modules/.bin/electron.cmd benchmarks/windows-v2/bench.cjs --local --show-capsule
```

## RAM during background playback

[Raw samples](resident.csv) · [Windows sampler](resident.ps1) · [Microsoft counter definitions](https://learn.microsoft.com/windows/win32/memory/memory-performance-information)

These runs measured each process's private working set, the part of physical RAM used exclusively by that process. Shared pages are excluded. The committed memory column in the earlier table includes private allocations that can be outside RAM. The two tables come from separate sessions. The games were only sampled for the first table.

| Build and library | Capsule visible, 9 processes (MiB) | Capsule off, 6 processes (MiB) |
| --- | ---: | ---: |
| RC6, full local library | 262.9 | 233.8 |
| RC6, one local map | 195.5 | 163.3 |
| RC7, full local library | 285.3 | 262.1 |

The player stayed in the tray throughout each run of Sound Chimera. After 95 seconds of additional warmup, the sampler alternated the capsule on, off, off and on. Each phase started after a three-second delay. Each table cell is the median of 16 process-tree totals, taken in two blocks of eight readings. The test excluded the PowerShell sampler and checked the player clock, process tree, mute and capsule at the boundaries of each phase. A covered taskbar can move the test capsule to a separate corner.

The control scanned a temporary copy of a single stable difficulty, audio file and cover. The normal scan included both stable and lazer and produced 7,617 tracks. GPU process memory also changed during the runs. In RC6 with the full library it dropped from 78.5 to 59.0 MiB between the two capsule-on blocks. In RC7 the same counter varied from 130.1 to 60.2 MiB. The test runner restored the capsule three times in the first RC7 block (58, 40 and 28 ms). The difference between sessions cannot be attributed entirely to library size or a code change.

```powershell
node_modules/.bin/electron.cmd benchmarks/windows-v2/bench.cjs --local --show-capsule --resident
node_modules/.bin/electron.cmd benchmarks/windows-v2/bench.cjs --local --show-capsule --resident --single-set
```

[RC7](https://github.com/tohrumeow/osu-wave/commit/35e3df3) defers the waveform read and decode for a track started in the tray until the window opens. Playback and optional volume normalization continue. The UI test counts application fetches for an uncached recording with normalization disabled. It observed zero waveform reads in the tray and one after restoring the window. This check covers extra visual processing only. Playback still reads the local recording.

The additional `--local --waveforms` run used the same Sound Chimera recording with 7,617 library tracks. The test pauses duplicate-recording comparisons in both builds so their separate analysis is excluded. It checks that playback advances while hidden, then enables normalization and checks that a level estimate is available. The numbers count bytes passed to the offline decoder. They do not measure disk reads, network traffic or resident memory.

| Test | RC6 | RC7 |
| --- | ---: | ---: |
| Extra audio bytes decoded for a hidden waveform | 12,355,962 | 0 |
| Total extra bytes after also enabling normalization | 12,355,962 | 12,355,962 |

## Desktop CI playback · RC7

The [RC7 check](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167) uses an 8,500-track fixture, five short playback samples per mode and the memory counter available on each runner. Each system below passed 212 unit tests and separate UI checks for background playback. The Linux, Intel Mac and Apple Silicon capture jobs opened the packaged player with a temporary library and captured the library, expanded player and settings while the playback clock advanced.

| CI runner | Library ready (ms) | Playback CPU (%) | Tray CPU (%) | Playback memory (MiB) | Counter |
| --- | ---: | ---: | ---: | ---: | --- |
| [Windows x64](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167/job/154337876675) | 448 | 0.56 | 0.20 | 200 | Private bytes |
| [Linux x64](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167/job/154337876387) | 300 | 0.50 | 0.25 | 581 | Working set |
| [macOS Intel](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167/job/154337876332) | 2,140 | 4.08 | 1.35 | 407 | Working set |
| [macOS Apple Silicon](https://github.com/tohrumeow/osu-wave/actions/runs/50062845167/job/154349130865) | 2,220 | 1.77 | 0.75 | 521 | Working set |

## Desktop CI playback · RC6

The [synthetic test](../../tests/performance.cjs) loaded 8,500 generated records on each runner. All four passed 212 unit tests and kept the playback clock advancing in the regular, mini, tray and power-saving modes. Each row uses five Electron process samples per mode, 400 ms apart after 1.2 seconds of warmup.

| CI runner | Library ready (ms) | Playback CPU (%) | Tray CPU (%) | Playback memory (MiB) | Counter |
| --- | ---: | ---: | ---: | ---: | --- |
| [Windows x64](https://github.com/tohrumeow/osu-wave/actions/runs/50037524247/job/154260395864) | 617 | 0.92 | 0.37 | 178 | Private bytes |
| [Linux x64](https://github.com/tohrumeow/osu-wave/actions/runs/50037524247/job/154260399048) | 490 | 1.12 | 0.62 | 584 | Working set |
| [macOS Intel](https://github.com/tohrumeow/osu-wave/actions/runs/50037524247/job/154260397770) | 1,495 | 1.71 | 2.26 | 409 | Working set |
| [macOS Apple Silicon](https://github.com/tohrumeow/osu-wave/actions/runs/50037524247/job/154260395321) | 1,116 | 2.09 | 0.88 | 584 | Working set |

These are short regression checks on virtual machines. The machines, memory counters and process sets differ. Working sets can double-count shared pages. Use the same-PC measurements above for the comparison with the games.

## Listening Room traffic

[Loopback measurement](room-traffic.cjs) with the desktop relay clients, one synthetic track and no files transferred. Run `node benchmarks/windows-v2/room-traffic.cjs` after installing the gateway dependencies. The script counts encrypted WebSocket payload bytes sent and received by a guest after approval.

| Queue entries | Time (ms) | Sync frames | Received (bytes) | Sent (bytes) |
| --- | ---: | ---: | ---: | ---: |
| 0 | 60,006 | 59 | 31,588 | 11,304 |
| 4 | 60,004 | 59 | 55,936 | 11,408 |

This excludes sign-in, connection setup, protocol headers, reconnects, cover art and any manual downloads. Titles, queue changes and playback controls can change the total.

## Separate checks

- In a separate RC7 renderer test with 8,498 records grouped into 7,617 tracks, the [cache](rc7-cache.json) was ready in 1.097 s. A [full scan](rc7-scan.json) took 8.729 s. Both runs sampled each mode 60 times. These Electron counters omit some processes included in the Windows comparison above.
- The isolated [capsule test](../../tests/capsule-performance.cjs) measured 1.768% with continuous animation and 0.017% with idle bars using Electron process metrics. Two ten-second periods per condition in ABBA order. No music, library or main window. The bars now animate on hover or keyboard focus.
- [Library run](library.json) used `npm run test:ui -- --packed --bench-scan --soak` on 8,499 records grouped into 7,617 tracks. This hidden renderer test used the default track, 60 samples per mode and Electron metrics. Its process set differs from the full application. It is excluded from the comparison table.
