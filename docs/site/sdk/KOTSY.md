# kotsy!wi 1.2.1 · optional Qt adapter

Target the [1.2.1 tree](https://github.com/DamageA40/kotsy-wi/tree/1.2.1).
The [engine](https://github.com/DamageA40/kotsy-wi/blob/1.2.1/src/osuwaveengine.cpp) owns the player properties, D-Bus calls, game detection and CAVA. [Main.qml](https://github.com/DamageA40/kotsy-wi/blob/1.2.1/qml/Main.qml) already binds the title, artist, artwork, buttons and position. Keep those bindings and the existing Linux layer-shell panel capsule. The [floating mini-player](widget.cjs) is a separate example and needs no panel integration.

## Add a second transport in your own checkout

Copy [WaveLocal.h](WaveLocal.h) into src. Add Qt WebSockets alongside the existing Qt Network and DBus targets in CMake after the executable is defined.

```cmake
find_package(Qt6 REQUIRED COMPONENTS WebSockets)
target_link_libraries(kotsy-wi PRIVATE Qt6::WebSockets)
```

Include "WaveLocal.h" and add a private member `WaveLocal wave;` at the end of OsuWaveEngine. At the end of its constructor set up the callback below. For a one-session example use a dedicated user action to call `wave.open(QGuiApplication::clipboard()->text())` after copying the key. Include QGuiApplication and QClipboard. Avoid monitoring the clipboard, printing the key or saving it in QML configuration. Create a fresh adapter for a replacement key.

```cpp
wave.changed = [this] {
    if (!wave.active()) { pollMpris(); return; }
    const auto &s = wave.snapshot();
    m_playerBus = QStringLiteral("local-api"); // Main.qml requires a nonempty source
    m_title = s["title"].toString();
    m_artist = s["artist"].toString();
    m_status = s["trackId"].isNull() ? "Stopped" :
               s["playing"].toBool() ? "Playing" : "Paused";
    m_lengthSec = s["durationMs"].toDouble() / 1000.0;
    m_positionSec = wave.position();
    m_artUrl = wave.art;
    emit metadataChanged();
    emit positionChanged();
};
```

In pollMpris() retain pollOsuGame(). Immediately after it, before findOsuWaveService(), add the following. The existing timer now advances progress locally. The first valid WebSocket snapshot selects Local API. With no key, a failed handshake or a disconnect, normal MPRIS polling runs. If you want completely offline fallback, disable any upstream online cover lookup inside resolveCover.

```cpp
if (wave.active()) {
    m_positionSec = wave.position();
    emit positionChanged();
    return;
}
```

Insert the corresponding guard at the beginning of each existing method. Leave the existing DBus code after it.

| Method | Guard |
| --- | --- |
| playPause() | `if (wave.command("toggle")) return;` |
| nextTrack() | `if (wave.command("next")) return;` |
| previousTrack() | `if (wave.command("previous")) return;` |
| seekTo(double seconds) | `if (wave.command("seek", seconds)) return;` |

Keep the existing click-to-seek behavior. For drag controls, capture trackId on press and cancel on a track change. The adapter sends absolute source milliseconds. MPRIS retains its own relative microsecond conversion. No failed command is repeated over DBus. Use a control key for interactive playback and automatic pause. In display-only mode disable the buttons and auto-pause, including during fallback if the widget must remain passive.

Authorization goes in the [QWebSocket handshake request](https://doc.qt.io/qt-6/qwebsocket.html) and HTTP headers. The adapter skips proxies, uses [manual HTTP redirect handling](https://doc.qt.io/qt-6/qnetworkrequest.html), verifies the artwork ETag and passes a local data URL to QML. The player supplies metadata and timing. Keep CAVA or your existing audio source for spectrum bars. No raw PCM or game telemetry is exposed.

## Linux verification checklist

Build the upstream client with the Qt WebSockets development package. Start without a key and verify MPRIS. Connect with a display key and check metadata, cover and paused progress. With a fresh control key check previous, next, pause and seek at DT and HT. Revoke during playback, check that MPRIS resumes and that no old command is repeated. This adapter is a source example and has not been compiled against the Linux client in this Windows workspace.
