# osu!wave 二次开发交接说明（DEV_NOTES）

本文档面向跨电脑协作的开发者及后续接手的 AI Agent，记录本仓库相对于上游 `tohrumeow/osu-wave` 的改造内容、运行方式、接口约定、安全边界与已知踩坑点。

## 1. 基线与改造概览

- **上游仓库**：`tohrumeow/osu-wave`（v2.22 桌面重建版，`main` 分支）
- **基线提交**：`89e3919a3ac2155d3e2f692698afb3b7a510ed9f`（`2026-12-24 00:33:27 +0300` — *Explain desktop widgets and show Extensions on the release history page*）
- **当前改造目标**：
  1. **完整简体中文汉化（`zh`）**：扩展四列词表并将默认界面语言设为 `zh`。
  2. **内置「发现」页（在线搜谱 + 多维筛选 + 镜像下载 `.osz` + 直接播放 `.osz`）**：支持在线搜谱/筛选/流式试听/镜像回退下载入库后自动播放、本地按钮选择 `.osz`、全局窗口拖拽 `.osz` 即放即播、命令行及第二实例传入 `.osz` 自动导入播放。
- **Git 状态提示**：截至本说明创建时，上述改动**尚未提交**，直接位于上游 `main` 的工作区之上。若需跨电脑通过 Git 同步，建议先切出个人分支并提交，例如：
  ```powershell
  git checkout -b custom-zh-discover
  git add -A
  git commit -m "feat: add Simplified Chinese i18n, Discover search, and direct OSZ playback"
  ```

---

## 2. 换新电脑快速启动

- **环境要求**：Node.js 22+（当前验证环境：Node `v24.16.0`、Windows）。
- **PowerShell 注意**：默认执行策略可能拦截 `npm.ps1` / `codex.ps1`，在 Windows PowerShell 中请始终使用 **`npm.cmd`** / **`codex.cmd`**。

```powershell
# 1. 安装依赖
npm.cmd install

# 2. 构建辅助二进制与 WASM（图标、bar-metrics.exe、cursor-session.exe、stretch.mjs）
npm.cmd run prestart

# 3. 启动开发版（默认简体中文）
npm.cmd start
```

- **快捷启动脚本（仓库根目录）**：
  - `启动 osu!wave.cmd`：自动检查缺失依赖/辅助文件并无黑框启动 Electron（支持把 `.osz` 拖到脚本图标上打开）。
  - `创建桌面快捷方式.cmd`：在当前用户桌面生成带图标的 `osu!wave.lnk`，指向仓库内 `node_modules\electron\dist\electron.exe`。
- **打包命令**：
  - `npm.cmd run pack`：输出 `dist/osu-wave/osu-wave.exe`（不打 `asar`，与开发版共用本地曲库/配置）。
  - `npm.cmd run portable`：生成便携单文件 exe。

---

## 3. 架构与改动文件地图

### A. 简体中文汉化（`zh`）
- `src/i18n.js`：格式从 3 列 `ru|en|ja` 扩展为 **4 列 `ru|en|ja|zh`**（保留俄语 key 不变），浏览器未设置 `localStorage.lang` 时默认 `'zh'`，无效语言码仍回退 `'ru'` 以兼容上游测试。
- 同步补齐语言分支与曲名翻译的文件：
  - `src/index.html`（`<select id="lang">` 新增 `简体中文`、`<select id="translationTarget">` 新增 `中文`、`#titleDictionary` 新增 `#translationZh`）
  - `src/title-lookup.cjs`、`src/sources.js`、`src/music.js`、`src/transfer.js`
  - `src/connect-view.js`、`src/connect.cjs`、`src/library-modes.js`、`src/room-view.js`
  - `src/settings.js`、`src/themes.js`、`src/ui.js`、`src/launch.js`、`src/main.cjs`、`src/updates.cjs`、`src/style.css`
- 注：`src/main.cjs` 中的 `support-zh` 按上游站点现有目录回退至英文支持页，避免 404。

### B. 在线搜谱、镜像下载与直接播放 `.osz`
- **新增文件**：
  - `src/online-search.cjs`：主进程服务，支持依赖注入 `request=fetch` 离线单测。导出：`createService`、`parseSetId`、`buildOsuDirectQuery`、`normalizeSet`、`matchesFilters`。
  - `src/online-search.js`：「发现」页渲染逻辑（默认 `osu!` / `Ranked` / `ranked_date:desc` 最新 Ranked，筛选偏好持久化至 `localStorage.discoverPrefs`，切 tab 保留当前结果与状态）、分页、试听联动、下载进度、曲库 `sync` 后自动播放队列（15 秒超时兜底）及全局 `.osz` 拖拽覆层。
  - `src/online-search.css`：严格复用原版 `--pink` / `--muted` / `--panel` / `--base` / `--line` 等 CSS 变量，适配 820px 窄窗。
  - `tests/online-search.cjs`：离线单元测试（解析、筛选构造、回退、镜像重定向/大小上限/取消、ZIP 导入兼容性、四列词表校验）。
- **修改文件**：
  - `src/map-import.cjs`：保留 `importSet(...)` 原有返回 `'added' | 'exists'` 的向后兼容签名，新增导出 `importSetDetailed(...)` 返回 `{ state, setId, dir }`。
  - `src/main.cjs`：
    - 注册受信任 IPC：`online-search`、`online-download`、`online-cancel`、`import-osz-direct`；
    - 推送事件：`onlineProgress`、`playImportedOsz`；
    - 启动参数与 `second-instance` 事件中检测存在的 `.osz` 绝对路径并自动导入播放；
    - 导入后置位 `importReady = true` 并触发 `send('sync')` 使 `mapRoot` 自动并入曲库。
  - `src/preload.cjs`：暴露 `onlineSearch`、`onlineDownload`、`onlineCancel`、`importOszDirect`，以及基于 Electron `webUtils.getPathForFile(file)` 的 `pathForFile`。
  - `src/index.html`、`src/icons.js`、`src/shelf.js`、`src/ui.js`、`src/settings.js`：新增 `data-page="discover"` 导航项、`compass` 图标、语言切换回调与曲库同步挂钩。
  - `scripts/pack.cjs`：打包白名单 `files` 中已加入 `online-search.cjs`、`online-search.js`、`online-search.css`。
  - `package.json`、`tests/preview.cjs`、`tests/test.cjs`：`scripts.test` 已加入 `tests/online-search.cjs`，界面烟测新增 `--discover` 用例。

---

## 4. 镜像站接口与安全边界

### 搜索接口
- **主源 `osu.direct`**：`GET https://osu.direct/api/v2/search`（支持 Meilisearch 过滤前缀 `[...]`，如 `bpm`、`genre_id`、`language_id`、`beatmaps.difficulty_rating`）；纯 SetID / 官网链接优先直查 `GET https://osu.direct/api/v2/s/{setId}`。
- **备用源 `catboy.best`**：`GET https://catboy.best/api/v2/search`（主源异常/限流/超时或手动选择时切换，并在本地通过 `matchesFilters` 做安全网过滤与排序）。

### `.osz` 下载镜像链
按顺序自动回退（用户选定 `catboy` 时将 `catboy.best` 提前）：
1. `https://osu.direct/api/d/{setId}`（默认无视频时加 `?noVideo=1`）
2. `https://mirror.hinamizawa.ai/api/v1/hinai/d/{setId}n`
3. `https://api.nerinyan.moe/d/{setId}?nv=1`
4. `https://catboy.best/d/{setId}n`

- **重定向与体积校验**：仅允许 HTTPS 且无 userinfo 的白名单主机（含各镜像域名、`storage.osu.direct`、`dl.nerinyan.moe`），单包严格限制 **256 MB** 上限。
- **渲染端安全策略未放宽**：保持 `contextIsolation: true`、`sandbox: true`、`nodeIntegration: false`；沿用原有 CSP 与 `ses.webRequest.onBeforeRequest` 白名单（`assets.ppy.sh` 封面与 `b.ppy.sh` 试听已在白名单内）。

---

## 5. Agent / 维护者必看踩坑点

1. **禁止在 `src/i18n.js` 翻译文本中出现英文竖线 `|`**：词表按 `|` 分列，每一行必须严格为 4 个非空列（`ru|en|ja|zh`）。
2. **新增 `src/` 文件必须同步更新 `scripts/pack.cjs`**：否则开发版正常，但 `npm.cmd run pack` 打包产物会缺文件。
3. **保持 `importSet` 返回值兼容**：上游与测试依赖它返回 `'added' | 'exists'` 字符串；需要 `{ state, setId, dir }` 请调用 `importSetDetailed`。
4. **Electron 45 移除了隔离渲染进程中的 `File.prototype.path`**：拖拽本地文件必须继续通过 `player.pathForFile(file)`（即 `webUtils.getPathForFile`）获取真实路径。
5. **Windows 下 `npm.cmd test` 遇到 libuv `fs-event.c` 断言**：若系统 `TEMP`/`TMP` 使用 8.3 短路径（如 `MASTER~1`），`tests/test.cjs` 的 `fs.watch` 用例会崩溃。运行测试前先改为完整路径：
   ```powershell
   $env:TEMP = Join-Path $env:LOCALAPPDATA 'Temp'
   $env:TMP = $env:TEMP
   npm.cmd test
   ```
6. **未改动 Windows 系统级 `.osz` 文件关联**：播放器已支持接收系统或命令行传入的 `.osz` 路径，但不会擅自修改注册表默认打开方式。

---

## 6. 验证命令

```powershell
# 全量单元测试（Windows 先设完整路径 TEMP/TMP；包含 tests/online-search.cjs，当前 289 通过 / 0 失败 / 1 跳过）
$env:TEMP = Join-Path $env:LOCALAPPDATA 'Temp'
$env:TMP = $env:TEMP
npm.cmd test

# Electron 45「发现」页与四语言离线界面烟测
npm.cmd run test:ui -- --discover

# 检查代码空白与格式
git diff --check
```

---

## 7. 安卓端改造与构建说明（`mobile/android/`）

在保留原包名 `com.tohrumeow.osuwave.preview`（`versionCode=161`, `versionName=2.22`）及原签名密钥 `mobile/android/out/preview.keystore`（用于直接覆盖安装不丢数据）的前提下，安卓端已新增：

1. **打击音效引擎与单流统一混音（Hitsounds + `HitMixPlayer.java`）**：
   - `Hitsounds.java`：解析 `.osu` 的 `[TimingPoints]`/`[HitObjects]`、启发式难度分、二进制 `.hits` 读写与纯 Java WAV PCM 解码；兼容桌面导出精简谱面 `WaveCompact:1`。
   - `HitSkins.java`：内置默认 `osu! · Classic (Legacy)` 12 个官方 `.wav` 采样（来源 `.mobile-tools/classic-legacy/`）、支持导入/切换/删除 `.osk` 皮肤采样，并提供内置合成音兜底。
   - `HitPlayer.java`：64 声道 `Mixer` + `softClip` 软限幅防爆音，兼容内置合成音、谱面采样与皮肤采样。
   - `HitMixPlayer.java`：对本地带 `.hits` 的曲目采用**单流统一 PCM 混音**（WAV 直读 / `Mp3Index` + `Mp3Source` 逐帧精确索引 + `CodecSource` PTS 预卷定位，合流至单一 `AudioTrack`），消除双管线延迟及拖动进度条后的偏移，并保留 **600 ms** 尾音排空；`getCurrentPosition()` 已修复暂停 flush 后 `anchorHead` 归零假设与 `speed` 重复乘算问题。
   - `WaveTone.java`：兼容 `AudioTrack` 与 `MediaPlayer`。
   - `HitDialog.java`：手机更多菜单、平板工具栏与设置页入口；支持 **按单曲独立记忆** 的 `±500 ms` 同步偏移（`hitsOffsetMs/<trackHash>`，默认 `0 ms`）、测试打击音效、难度/皮肤切换；**默认自动选中最高星级难度，无星级时按难度分选最难谱面**。
   - **独立音量混音（音乐 + 打击乐比例调节）**：`Sleeve.java`（底部混音面板 `mixerSheet`）、`TabletPlayer.java`、`HitDialog.java` 均支持音乐音量 **0–100%** 与打击音效音量 **0–200%**（超过 100% 经 `softClip` 平滑限幅不破音）。
   - **桌面导出 `Phone-*.zip` / Connect 打包与兼容**：`src/phone-export.cjs` 保留 `SampleSet:` 并按谱面收集标准 `normal/soft/drum-hit*`（含 44 字节静音 WAV）与 `[HitObjects]` 引用的自定义/子目录/无后缀采样；`src/connect.cjs` + `src/connect-worker.cjs` 同步打包完整谱面与谱面音效（控制在 140 MB 内以兼容旧版客户端，`WaveConnect.java` 上限提至 192 MB）；`mobile/export-audio.cjs` 支持安全相对路径与 UTF-8 文件名；`Maps.java` 解析 `WaveCompact:1` `.osu`，支持 `alreadyLocal` 重导补写 `.hits` 与 `.samples`，单包限制提高至 `32768` 条目 / `1024 MB`。
   - **谱面音效优先与解码修复**：默认开启正向开关「优先使用谱面自带音效」（`HitDialog.java`，替代原「仅使用皮肤打击音效」，8 语言同步至 Android 385 键 / iOS 209 键），即使 `sampleIndex == 0` 也优先匹配谱面包内同名音效，缺失再回退全局皮肤与内置合成音；修复 44 字节静音 WAV（返回 `short[0]` 不回退）、`WAVE_FORMAT_EXTENSIBLE (0xfffe)` WAV、`PCM_FLOAT` 压缩音频、Vorbis Ogg 兜底，并在 `HitMixPlayer` 同步预解码 `.wav` 及前 16 个非 WAV 采样（400 ms 预算）；`Library.storeImport` 修复重导时 `HitMixPlayer` 未刷新问题。
   - `test/HitsoundsTest.java`：JVM 单元测试（覆盖时序、难度排序、二进制读写、PCM、皮肤、精简谱面、Classic、混音器、`sampleIndex=0` 谱面优先、子目录/无后缀采样、静音/扩展 WAV 与回填）。
2. **「发现」页三源在线搜谱、防卡死与 5 镜像下载 `.osz`**：
   - `OnlineSearch.java`：
     - 支持 **SayoBot**（`api.sayobot.cn` 热门/最新/筛选/`beatmapinfo`、`dl.sayobot.cn` 下载、`cdn.sayobot.cn:25225` 封面/试听）、**osu.direct** 与 **catboy.best** 三源自动回退（选 `sayobot` 时顺序为 `sayobot -> osudirect -> catboy`；默认保持 `osudirect -> catboy -> sayobot`）。
     - `.osz` 下载采用 5 镜像自动回退链（`osu.direct` / `Hinamizawa` / `Nerinyan` / `catboy.best` / `SayoBot`，随首选搜索源前置），严格 HTTPS 白名单重定向（最多 3 跳）与 256 MB 上限。
     - 新增 `SearchCancel` 支持主动 `disconnect()` 阻塞中的 `HttpURLConnection`，统一 `fetch()` / `postJson()`（连接 6s / 读取 10s）并返回清晰报错摘要。
   - `DiscoverDialog.java`：
     - 改用 daemon cached thread pool（避免固定 2 线程被卡死连接堵死），配合 `SearchCancel`、**22 秒 UI 看门狗**与 `catch (Throwable)` 兜底，任何异常或超时均退出“加载中…”，在提示栏显示具体报错并启用重试。
     - 顶部快捷栏新增「搜索源」切换芯片（`SayoBot` / `osu.direct` / `catboy.best`，中文环境默认 `SayoBot`）；筛选默认 **`osu!` / `Ranked` / `ranked_date:desc`（最近上架 / 最新 Ranked）**，全部筛选条件与无视频偏好持久化至 `SharedPreferences`。
     - 通过 `Home.discoverState` 在切到其他选项卡并回到「发现」页时，完整保留上次筛选条件、关键词、已加载列表、提示状态与滚动位置（不重新请求网络）。
     - 支持流式试听、无视频开关、进度与取消、导入时传入精确 `beatmapStars` 并自动播放最高星级打击音效；当 SayoBot 列表缺少 BPM 或时长时自动隐藏 `0.0 BPM` / `0:00`。
   - `test/OnlineSearchTest.java`：JVM 单元测试（覆盖 SayoBot 列表/详情、`status=-1` 空结果、POST 体、三源回退、5 镜像与域名白名单）。
3. **播放历史页与上次播放暂停恢复**：
   - `PlayHistory.java` / `HistoryDialog.java`：底部导航新增第 5 个「历史」页（`wave_history.xml`），持久化最近 200 条播放记录（去重、置顶、时间戳与播放次数），支持搜索、点击续播队列与确认清空。
   - **重开 App 恢复上次曲目与位置（暂停状态）**：`Player.java` 在播放启动、定期（5 秒）、暂停、拖动、`onStop`、`onTaskRemoved`、`onDestroy` 保存 `lastTrackFile` / `lastTrackPosMs` / `lastQueueFiles`；`Library.maybeRestorePlayback()` 在启动完成后自动以 `action="restore"` 加载到暂停状态，不增加播放次数或刷写历史时间。
4. **8 语言资源校验**：`mobile/android/res/values*/strings.xml` 已全部同步（Android **385** 键 / iOS **209** 键），`node mobile/check-languages.cjs` 校验通过。
5. **免 Gradle 编译、复用 Vorbis 库与资源打包踩坑**：
   - `mobile/android/vorbis.cjs` 在无 NDK 时会自动复用 `.mobile-tools/vorbis-prebuilt/` 中的 4 架构 `libwavevorbis.so`。
   - **Windows `aapt2 -A` 反斜杠踩坑**：嵌套资源目录用 `aapt2 -A` 打包会写入 `\` 分隔符导致 Android `AssetManager` 找不到文件；`mobile/android/build.cjs` 已改用 `jar uf` 写入 `assets/hit-skins/classic-legacy/*.wav`，确保 APK 内路径全为 POSIX `/`（当前校验：`backslash_entries=0`、`classic_wav_count=12`、`vorbis_so_count=4`）。
   - 构建工具链位于 `.mobile-tools/`（已 gitignore）：Microsoft OpenJDK 17 + Android SDK 35（`build-tools;35.0.0` + `platforms;android-35`）。
   - 云端发布工作流 `.github/workflows/android-release.yml` 已自动从固定提交 `ppy/osu-resources@1559a7073c54fefd127cd12a730562ac0ad851f0` 拉取并校验全部 12 个 Classic (Legacy) `.wav`、4 架构 `libwavevorbis.so` 与 `0` 反斜杠路径。
   - 签名与覆盖安装约定：始终保持 `package="com.tohrumeow.osuwave.preview"` 与原 `preview.keystore`（当前 `versionCode="163"`、`versionName="2.22.2"`）。

```powershell
# 8 语言资源校验
node mobile/check-languages.cjs

# 编译、跑 MapsTest/HitsoundsTest/OnlineSearchTest 并输出签名 APK
$jdk = (Get-ChildItem ".mobile-tools\jdk-17" -Directory | Where-Object { Test-Path (Join-Path $_.FullName "bin\javac.exe") } | Select-Object -First 1).FullName
$env:JAVA_HOME = $jdk
$env:ANDROID_HOME = (Resolve-Path ".mobile-tools\android-sdk").Path
$env:PATH = "$jdk\bin;$env:PATH"
node mobile/android/build.cjs
# 产物：mobile/android/out/osu-wave-android-v2.22.2-163.apk
```

---

## 8. 近期变更日志与新对话交接模板

### 近期变更日志
1. **桌面端汉化 + 「发现」页**：完成 `zh` 四列词表（默认简体中文）、`osu.direct` / `catboy.best` 在线搜谱、多镜像 `.osz` 下载与直接拖放播放；`npm.cmd test`（289 通过 / 0 失败 / 1 跳过）及 `test:ui -- --discover` 通过。
2. **安卓端初版 Hitsounds + 「发现」页**：接入打击音效解析/混音、`.osk` 导入、在线搜谱与镜像下载，并修复 `Translations.json` 过期键。
3. **Classic (Legacy) 默认皮肤 + `Phone-*.zip` 兼容**：内置 12 个官方 Classic `.wav`（通过 `jar uf` 解决 Windows 反斜杠路径问题），支持 `WaveCompact:1` `.osu` 解析与 `.hits` 回填，`src/phone-export.cjs` 保留 `SampleSet:`。
4. **单流统一混音 `HitMixPlayer` + 独立音量混音器**：淘汰双管线同步方案，改用单一 `AudioTrack` 统一 PCM 混音（消除延迟、保留 600 ms 尾音），支持 `±500 ms` 偏移、音乐 `0–100%` 与打击音效 `0–200%`（`softClip` 限幅）。
5. **安卓端「发现」页 SayoBot 与防卡死修复**：新增 `SayoBot` 国内直连镜像（中文默认优先）、`SearchCancel` 主动断连、daemon cached 线程池、22s 看门狗与 `Throwable` 错误提示；实测 `SayoBot` 热门 `62 ms` / 搜索 `67 ms` / 试听 `30 ms`，`osu.direct` / `catboy.best` 均 HTTP 200；重新打包输出 `mobile/android/out/osu-wave-android-v2.22-161.apk`（`6.33 MB`，`apksigner` v2/v3 通过）。
6. **双端「发现」页默认筛选与切页状态保留**：桌面端与安卓端默认筛选统一设为 **模式 `osu!`、状态 `Ranked`、排序 `ranked_date:desc`（最新发布 / 最新 Ranked）**，筛选偏好分别持久化到 `localStorage.discoverPrefs` 与 `SharedPreferences`；安卓端通过 `Home.discoverState` 在切回其他页面后再打开「发现」页时保留筛选、关键词、结果列表与滚动位置。
7. **安卓端拖动进度条后打击音效不对位修复**：在 `HitMixPlayer.java` 新增纯 Java `Mp3Index` / `Mp3Source`（跳过 ID3v2 与 Xing/Info/VBRI 元数据帧，逐帧建立精确偏移与采样索引，拖动时提前 8 帧预卷解码并按 `presentationTimeUs` 精确裁剪），同步升级 `CodecSource` 为 250 ms PTS 预卷定位，修复 `AudioTrack` 暂停 `flush` 后 `anchorHead` 归零假设与 `getCurrentPosition()` 重复乘 `speed` 的问题；`HitsoundsTest` 已新增 `Mp3Index` CBR/VBR 单元测试。
8. **安卓端暂停恢复、播放历史页与单曲独立偏移**：重开 App 自动恢复上次曲目、队列与播放位置并保持暂停状态；底部导航新增「历史」页（`PlayHistory.java` + `HistoryDialog.java`，最多 200 条，支持搜索、播放次数与清空）；打击音效同步偏移改为按歌曲哈希独立记忆（`hitsOffsetMs/<trackHash>`，默认 `0 ms`）；8 语言同步至 Android 382 键 / iOS 209 键。
9. **全链路谱面自带打击音效与「优先使用谱面自带音效」开关（v2.22.2 / 163）**：打通桌面 `Phone-*.zip` 导出（含发送到手机）、Wi-Fi Connect 单曲下载与安卓 `.zip`/`.osz` 直接导入，支持标准同名音效（含 `sampleIndex=0` 强制优先与 `alreadyLocal` 回填）、子目录/无后缀自定义采样、44 字节静音 WAV / 扩展 WAV / `PCM_FLOAT` / Vorbis Ogg 解码与谱面 -> 全局皮肤 -> 合成音回退链；「打击音效」页替换为正向开关「优先使用谱面自带音效」（默认开）并显示当前曲目谱面音效状态；8 语言同步至 Android 385 键 / iOS 209 键；`.github/workflows/android-release.yml` 自动拉取并校验 12 个 Classic (Legacy) `.wav`（`ppy/osu-resources@1559a7073c54fefd127cd12a730562ac0ad851f0`）、4 架构 `libwavevorbis.so` 及 0 反斜杠路径。
10. **桌面端打击音效逻辑对齐 v2.22.2**：`src/hitsounds.cjs` 支持 UTF-8 BOM、`sampleIndex=0` 与 `index>1` 回退优先使用谱面音效、子目录与无后缀自定义采样（含 `stable` 大小写不敏感解析与防符号链接）、单文件 `2 MB` / 总计 `32 MB` 预算、返回 `fallbackUrl` 与 `mapSampleCount`；`src/hit-player.js` / `src/index.html` / `src/playback.css` / `src/i18n.js` / `src/settings.js` 将原「仅使用皮肤打击音效」替换为正向开关「优先使用谱面自带音效」（`#hitPreferMap`，兼容旧 `localStorage.waveHitSkinOnly`）、增加当前曲目谱面音效状态 `#hitMapStatus`（随语言切换刷新）与 44 字节静音 WAV 检测（静音不回退皮肤或合成音，损坏/缺失采样按 `谱面 -> 全局皮肤 -> 内置合成音` 回退）；`src/map-import.cjs` 与 `src/pc-export.cjs` 同步支持子目录/无后缀自定义采样安全导入与便携导出。

### 新开对话快速接手提示词
上下文窗口满时，可直接使用 `/compact` 压缩当前对话，或新开对话并粘贴下面这段话：

```text
请先阅读仓库根目录的 DEV_NOTES.md 并检查 git status，了解当前 osu!wave（桌面端 + 安卓端）的改造基线、构建命令与约束条件（尤其保持原包名/签名密钥、Java 8、8 语言同步）。
我接下来的需求是：<在这里填写新需求>
```

