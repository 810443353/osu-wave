# Android Preview 42 · local playback

17 December 2026 · [Android 15 emulator checks](https://github.com/tohrumeow/osu-wave/actions/runs/50049238234). Each sample covers a single eight-second interval of WAV playback in the app process. The phone test was rerun because an Android Quickstep dialog covered the first emulator. Both tablet layouts also checked that the controls remain below the navigation and cover.

| Screen | Mode | CPU time (ms) | Elapsed (ms) | PSS (KiB) | Playback (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| [720×1600](https://github.com/tohrumeow/osu-wave/actions/runs/50049238234/job/154293267053) | background | 1 | 8001 | 100616 | 8004 |
| 720×1600 | foreground | 152 | 8000 | 97439 | 8004 |
| 720×1600 | overlay | 4 | 8001 | 99719 | 8004 |
| [1600×2560](https://github.com/tohrumeow/osu-wave/actions/runs/50049238234/job/154291084585) | background | 3 | 8000 | 96767 | 8003 |
| 1600×2560 | foreground | 338 | 8001 | 96534 | 8004 |
| 1600×2560 | overlay | 5 | 8000 | 96607 | 7759 |
| [1280×800](https://github.com/tohrumeow/osu-wave/actions/runs/50049238234/job/154291084049) | background | 2 | 8000 | 99839 | 8003 |
| 1280×800 | foreground | 113 | 8000 | 97631 | 8004 |
| 1280×800 | overlay | 6 | 8000 | 99183 | 8003 |

## Android Preview 41 · previous results

17 December 2026 · [Android 15 emulator runs](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041) · [Test code](../../mobile/android/test/Device.java) · [Setup](../../.github/workflows/android-preview.yml)

On each emulator we played a synthetic WAV from an imported test map. The instrumentation waited 1.2 seconds, measured process CPU time over approximately 8 seconds, then sampled proportional set size (PSS). The final column shows how far the player clock advanced. Each row represents a single interval.

| Screen | Mode | CPU time (ms) | Elapsed (ms) | PSS (KiB) | Playback (ms) |
| --- | --- | ---: | ---: | ---: | ---: |
| [720×1600](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481778) | background | 3 | 8000 | 100270 | 8003 |
| [720×1600](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481778) | foreground | 112 | 8000 | 97704 | 8003 |
| [720×1600](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481778) | overlay | 3 | 8000 | 99410 | 8003 |
| [1600×2560](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481028) | background | 4 | 8000 | 96957 | 8003 |
| [1600×2560](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481028) | foreground | 372 | 8001 | 96491 | 8003 |
| [1600×2560](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481028) | overlay | 4 | 8000 | 96663 | 7970 |
| [1280×800](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481555) | background | 3 | 8000 | 99452 | 8003 |
| [1280×800](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481555) | foreground | 105 | 8000 | 97350 | 8004 |
| [1280×800](https://github.com/tohrumeow/osu-wave/actions/runs/50040900041/job/154262481555) | overlay | 3 | 8000 | 98700 | 8004 |

**Foreground** shows the library. **Overlay** shows the compact capsule above the Android home screen. **Background** hides the player and capsule. Each run also checked the position of the pause button in all three capsule sizes, the guest controls and continued guest playback after leaving the app.

These numbers cover the instrumented app process. The emulator, system media processes and separate WebView renderer are outside the measurement. These samples cannot predict real network use, Bluetooth performance, battery life or vendor-specific power management. The guest test used a local simulation of the relay, separate from the CPU measurements.

## Как читать результаты

В Preview 42 за восемь секунд фонового воспроизведения процесс плеера использовал 1–3 мс процессорного времени без капсулы и 4–6 мс с ней. Объём памяти PSS в фоне составил около 94–98 МиБ. В таблице отдельно показаны открытая библиотека, капсула поверх рабочего стола и фон без капсулы. Во всех трёх случаях музыка продолжала играть. В одном замере с капсулой на портретном планшете позиция продвинулась на 7,759 с за 8 с.

Это короткая проверка на эмуляторах с тестовой записью. Она не позволяет сравнить расход батареи с другими плеерами или предсказать поведение конкретного телефона. Для такой проверки нужен долгий сеанс на устройстве с блокировкой экрана и сменой сети.
