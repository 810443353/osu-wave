package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.*;
import android.os.*;
import java.util.function.BooleanSupplier;
import java.io.*;
import java.nio.*;
import java.util.zip.*;

// Compiled into the disposable instrumentation APK only.
public final class Device extends Instrumentation {
    @Override public void onCreate(Bundle b) { super.onCreate(b); start(); }

    private void until(String message,BooleanSupplier condition) {
        for (int i=0;i<120;i++) {
            boolean[] ok = {false};
            runOnMainSync(() -> ok[0] = condition.getAsBoolean());
            if (ok[0]) return;
            SystemClock.sleep(100);
        }
        throw new AssertionError(message);
    }

    private byte[] fixture() throws IOException {
        ByteArrayOutputStream data = new ByteArrayOutputStream();
        try (ZipOutputStream zip = new ZipOutputStream(data)) {
            zip.putNextEntry(new ZipEntry("map.osu"));
            zip.write(("[General]\nAudioFilename: test.wav\n[Metadata]\nTitle: Snow\nArtist: Wave\nBeatmapSetID: 73\nBeatmapID: 74").getBytes("UTF-8"));
            zip.putNextEntry(new ZipEntry("test.wav"));
            int length = 44100*2*30;
            ByteBuffer wav = ByteBuffer.allocate(44+length).order(ByteOrder.LITTLE_ENDIAN);
            wav.put("RIFF".getBytes()).putInt(36+length).put("WAVEfmt ".getBytes()).putInt(16)
               .putShort((short)1).putShort((short)1).putInt(44100).putInt(88200).putShort((short)2)
               .putShort((short)16).put("data".getBytes()).putInt(length);
            for (int i=0;i<length/2;i++) wav.putShort((short)(100*Math.sin(i*0.03)));
            zip.write(wav.array());
        }
        return data.toByteArray();
    }
    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            Home activity = (Home)startActivitySync(new Intent(getTargetContext(),Home.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            Library app = (Library)activity.getApplication();
            until("launch",() -> !app.busy && app.visible);
            byte[] data = fixture();
            byte[] playlist = ("{\"format\":\"osu!wave-playlist\",\"version\":1,\"name\":\"Mix\",\"songs\":["+
                "{\"artist\":\"Wave\",\"title\":\"Snow\",\"setId\":73,\"mapId\":74},"+
                "{\"artist\":\"Wave\",\"title\":\"Spring\",\"setId\":80}]}").getBytes("UTF-8");
            runOnMainSync(() -> app.work(() -> app.playlist(() -> new ByteArrayInputStream(playlist))));
            until("playlist",() -> !app.busy && app.rows.size()==2 && app.index.match(app.rows.get(0))==null);
            runOnMainSync(() -> app.work(() -> {
                app.store(Maps.archive(() -> new ByteArrayInputStream(data),app.getCacheDir(),app.getDir("music",0)));
                return app.selected;
            }));
            until("relink",() -> !app.busy && app.index.match(app.rows.get(0))!=null && app.index.match(app.rows.get(1))==null);
            // The system can recreate Home during boot. Exercise a real row on
            // the live screen, including after an explicit configuration restart.
            until("visible playlist",() -> app.home != null && app.home.hasWindowFocus());
            Home[] before = new Home[1];
            runOnMainSync(() -> { before[0] = app.home; app.home.recreate(); });
            until("restored playlist",() -> {
                if (app.home == null || app.home == before[0] || !app.home.hasWindowFocus()) return false;
                android.widget.ListView list = app.home.findViewById(android.R.id.list);
                return list.getCount() == 2 && list.getChildCount() > 0;
            });
            runOnMainSync(() -> {
                android.widget.ListView list = app.home.findViewById(android.R.id.list);
                list.performItemClick(list.getChildAt(0),0,0);
            });
            until("play",() -> app.player!=null && app.player.ready && app.player.position()>150);
            runOnMainSync(() -> {
                app.player.pause();
                app.player.seek(4000);
            });
            until("seek",() -> app.player!=null && !app.player.playing && app.player.position()>3500);
            runOnMainSync(() -> {
                app.player.toggle();
                app.getSharedPreferences("wave",0).edit().putBoolean("overlay",true).apply();
                app.home.moveTaskToBack(true);
            });
            until("background and overlay",() -> !app.visible && app.player!=null && app.player.overlay!=null && app.player.position()>5100);
            runOnMainSync(() -> app.player.stopSelf());
            until("stop",() -> app.player==null);
            result.putString("result","WAVE_OK");
            finish(Activity.RESULT_OK,result);
        } catch (Throwable t) {
            result.putString("failure",android.util.Log.getStackTraceString(t));
            finish(Activity.RESULT_CANCELED,result);
        }
    }
}
