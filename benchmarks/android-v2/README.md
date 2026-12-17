# Android Preview 41 · local playback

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

За восемь секунд фонового проигрывания процесс плеера использовал от 3 до 4 мс процессорного времени. Объём памяти PSS составил около 94–98 МиБ. В таблице отдельно показаны открытая библиотека, капсула поверх рабочего стола и фон без капсулы. Во всех трёх случаях музыка продолжала играть.

Это короткая проверка на эмуляторах с тестовой записью. Она не позволяет сравнить расход батареи с другими плеерами или предсказать поведение конкретного телефона. Для такой проверки нужен долгий сеанс на устройстве с блокировкой экрана и сменой сети.
