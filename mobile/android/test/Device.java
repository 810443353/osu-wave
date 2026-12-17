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
    private final String[] titles = {"Snow", "Midnight Loop", "星の海", "Northern Lights", "Cold Rain", "Afterglow", "Spring"};
    private final String[] artists = {"Wave", "Luma", "Aoi", "Signal", "Iris", "July", "Wave"};
    private void capture(String name) throws IOException {
        waitForIdleSync();
        SystemClock.sleep(650);
        android.graphics.Bitmap image = getUiAutomation().takeScreenshot();
        File file = new File(getTargetContext().getExternalFilesDir(null),name+".jpg");
        try (FileOutputStream stream = new FileOutputStream(file)) {
            if (!image.compress(android.graphics.Bitmap.CompressFormat.JPEG,96,stream)) throw new IOException(name);
        } finally { image.recycle(); }
    }

    private boolean verifyUpgrade;
    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        verifyUpgrade=b!=null && "yes".equals(b.getString("verifyUpgrade"));
        start();
    }

    private void checkUpgrade(Context context) throws Exception {
        Home home=(Home)startActivitySync(new Intent(context,Home.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        Library app=(Library)home.getApplication();
        until("reload after upgrade",()->!app.busy && app.visible);
        if(!"Night Drive".equals(app.lists.get(app.selected)) || app.rows.size()!=titles.length ||
           app.tracks.size()!=titles.length-1)throw new AssertionError("Lost playlist or library");
        Maps.Track first=app.index.match(app.rows.get(0));
        if(!app.liked(first)||app.liked(app.index.match(app.rows.get(1))))throw new AssertionError("Lost favorites");
        if(!"ru".equals(app.getSharedPreferences("wave",0).getString("language","")))throw new AssertionError("Lost language");
        for(Maps.Track track:app.tracks.values()){
            if(new File(app.getDir("music",0),track.file).length()==0)throw new AssertionError("Lost audio");
        }
        if(new File(app.getDir("music",0),first.file+".jpg").length()==0)throw new AssertionError("Lost artwork");
    }

    private void checkControls(Library app) {
        runOnMainSync(()->{
            Home home=app.home;
            android.view.ViewGroup column=(android.view.ViewGroup)home.sleeve.getParent();
            int cover=column.indexOfChild(home.sleeve);
            android.view.View tools=(android.view.View)column.findViewWithTag("guide").getParent();
            if(home.getResources().getConfiguration().screenWidthDp>=600){
                if(cover<column.indexOfChild(tools)+3 || home.sleeve.getTop()<column.getChildAt(cover-2).getBottom())
                    throw new AssertionError("Tablet cover overlaps the navigation");
            }else if(cover>=column.indexOfChild(tools))throw new AssertionError("Changed phone layout");
            if(!home.sleeve.isShown()||column.getChildAt(cover+1).getTop()<home.sleeve.getBottom())
                throw new AssertionError("Player overlaps the cover");
            Capsule style = new Capsule(app);
            for(int i=0;i<3;i++) for(boolean floating : new boolean[]{false,true}) {
                style.size=i;
                android.view.View bar=style.bar(app.home,app.player,floating,true);
                int width=Home.dp(app,style.width(floating)),height=Home.dp(app,style.height(app.player));
                bar.measure(android.view.View.MeasureSpec.makeMeasureSpec(width,android.view.View.MeasureSpec.EXACTLY),
                    android.view.View.MeasureSpec.makeMeasureSpec(height,android.view.View.MeasureSpec.EXACTLY));
                bar.layout(0,0,width,height);
                android.view.View pause=bar.findViewWithTag("toggle"), prev=bar.findViewWithTag("previous"),
                    next=bar.findViewWithTag("next"), title=bar.findViewWithTag("grip");
                if(Math.abs(pause.getLeft()+pause.getRight()-width)>1 || prev.getRight()!=pause.getLeft()
                    || next.getLeft()!=pause.getRight() || title.getRight()!=prev.getLeft())
                    throw new AssertionError("Off-center controls: "+i+" floating="+floating);
                android.view.View end=bar.findViewWithTag(floating?"hide":"heart");
                if(end==null || end.getRight()>((android.view.View)end.getParent()).getWidth())
                    throw new AssertionError("Clipped controls: "+i+" floating="+floating);
            }
        });
    }

    // Sample only this app process, not the emulator, OS media stack or WebView renderer.
    // The smoke APK uses the same WAV files for both displays and both overlay states.
    private void sample(Library app, String name, Bundle result) {
        SystemClock.sleep(1200);
        int[] positions=new int[2];
        runOnMainSync(()->positions[0]=app.player.position());
        long start=SystemClock.elapsedRealtime(),cpu=android.os.Process.getElapsedCpuTime();
        SystemClock.sleep(8000);
        long used=android.os.Process.getElapsedCpuTime()-cpu, elapsed=SystemClock.elapsedRealtime()-start;
        long pss=Debug.getPss();
        runOnMainSync(()->positions[1]=app.player.position());
        int advanced=positions[1]-positions[0];
        if(advanced<elapsed-1000 || advanced>elapsed+1000)throw new AssertionError(name+" clock "+advanced);
        result.putString("wave_"+name,"cpuMs="+used+" wallMs="+elapsed+" pssKiB="+pss+" playedMs="+advanced);
    }

    private void choose(Library app,int resource) {
        String option=Words.t(resource);
        boolean[] found={false};
        runOnMainSync(() -> {
            android.view.View v=app.home.options.getWindow().getDecorView().findViewWithTag(option);
            if(v!=null)found[0]=v.performClick();
        });
        if(!found[0])throw new AssertionError("Option "+option);
        waitForIdleSync();
    }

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
            int length = 44100*2*30;
            ByteBuffer wav = ByteBuffer.allocate(44+length).order(ByteOrder.LITTLE_ENDIAN);
            wav.put("RIFF".getBytes()).putInt(36+length).put("WAVEfmt ".getBytes()).putInt(16)
               .putShort((short)1).putShort((short)1).putInt(44100).putInt(88200).putShort((short)2)
               .putShort((short)16).put("data".getBytes()).putInt(length);
            for (int i=0;i<length/2;i++) wav.putShort((short)(100*Math.sin(i*0.03)));
            zip.putNextEntry(new ZipEntry("art.jpg"));
            try(InputStream art=getTargetContext().getAssets().open("art.jpg")){Maps.copy(art,zip,Maps.MB);}
            for (int i=0;i<titles.length-1;i++) {
                zip.putNextEntry(new ZipEntry(i+".osu"));
                zip.write(("[General]\nAudioFilename: "+i+".wav\n[Metadata]\nTitle: "+titles[i]+
                    "\nArtist: "+artists[i]+"\nBeatmapSetID: "+(73+i)+"\nBeatmapID: "+(74+i)+"\n[Events]\n0,0,\"art.jpg\",0,0").getBytes("UTF-8"));
                zip.putNextEntry(new ZipEntry(i+".wav"));
                wav.putShort(44,(short)i);
                zip.write(wav.array());
            }
        }
        return data.toByteArray();
    }
    private void checkRoom(Library app)throws Exception{
        // Run on the offline Android system image. Only the disposable test
        // APK constructs synthetic frames. No real account or connection.
        Room[] room=new Room[1];
        android.webkit.WebView[] web=new android.webkit.WebView[1];
        String[] result={null};
        runOnMainSync(()->{
            room[0]=new Room(app.home,app);
            room[0].show();
            web[0]=room[0].web();
            web[0].setWebViewClient(new android.webkit.WebViewClient(){
                @Override public void onPageFinished(android.webkit.WebView w,String url){
                    w.evaluateJavascript("typeof mobileRoom==='object'&&typeof createRoomLink==='function'&&"+
                        "typeof createRelayPeer==='function'&&!!crypto.subtle&&!!crypto.randomUUID&&"+
                        "waveRoom.validCode(waveRoom.parseCode(waveRoom.displayCode(waveRoom.newCode())))",v->result[0]=v);
                }
            });
            web[0].loadUrl("file:///android_asset/room.html");
        });
        until("Android transport loaded",()->result[0]!=null);
        if(!"true".equals(result[0]))throw new AssertionError("Android WebView / Web Crypto: "+result[0]);
        Maps.Track track=app.index.match(app.rows.get(0));
        org.json.JSONObject song=new org.json.JSONObject().put("title",track.title).put("artist",track.artist).put("setId",73);
        org.json.JSONObject frame=new org.json.JSONObject().put("song",song).put("duration",30).put("time",5)
            .put("playing",true).put("rate",1).put("tone",0).put("preserve",true).put("hash",track.file);
        result[0]=null;
        runOnMainSync(()->web[0].evaluateJavascript("testLoopback("+frame+")",v->result[0]=v));
        until("start loopback room",()->"true".equals(result[0]));
        until("signed-in desktop handshake and encrypted sync",()->{
            web[0].evaluateJavascript("mobileRoom.tick(null)",v->result[0]=v);
            return result[0]!=null&&result[0].contains(track.file)&&result[0].contains("DesktopTest");
        });
        org.json.JSONObject value=new org.json.JSONObject(result[0]);
        runOnMainSync(()->{
            app.home.room=room[0];
            app.getSharedPreferences("wave",0).edit().putBoolean("overlay",true).apply();
            room[0].register(web[0]);
        });
        until("room service",()->app.player!=null&&app.player.guest==room[0]);

        Runnable event=()->{try{room[0].render(value);}catch(Exception e){throw new AssertionError(e);}};
        runOnMainSync(event);
        until("room decoder",()->room[0].position()>=0);
        runOnMainSync(event);
        until("room playback position",()->room[0].playing()&&room[0].position()>=5000);
        value.getJSONObject("now").put("playing",false).put("time",10);
        runOnMainSync(event);
        until("room pause and seek",()->!room[0].playing()&&Math.abs(room[0].position()-10000)<250);
        value.getJSONObject("now").put("hash","missing");
        runOnMainSync(event);
        until("room missing",()->room[0].position()==-1);
        capture("listening-room");
        runOnMainSync(room[0]::startSync);
        until("live guest",()->app.player.playing&&room[0].playing());
        sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
        until("back keeps room",()->app.visible&&app.home.hasWindowFocus()&&app.activeRoom==room[0]);
        checkControls(app);
        capture("guest");
        runOnMainSync(()->app.home.startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
        until("guest overlay",()->!app.visible&&app.player!=null&&app.player.overlay!=null);
        int[] start={0};
        runOnMainSync(()->start[0]=app.player.position());
        SystemClock.sleep(4300);
        until("guest playing in background",()->app.player.playing&&app.player.position()>start[0]+3800);
        capture("room-overlay");
        runOnMainSync(()->app.player.overlay.findViewWithTag("next").performClick());
        SystemClock.sleep(850);
        runOnMainSync(()->app.player.overlay.findViewWithTag("previous").performClick());
        until("authorized guest next and previous",()->{
            web[0].evaluateJavascript("window.steps",v->result[0]=v);
            return "[1,-1]".equals(result[0]);
        });
        runOnMainSync(()->{
            app.getSharedPreferences("wave",0).edit().remove("overlay").apply();
            app.player.overlay();
            start[0]=app.player.position();
        });
        SystemClock.sleep(2200);
        until("guest playing without overlay",()->app.player.overlay==null&&app.player.playing&&app.player.position()>start[0]+1700);
        runOnMainSync(()->app.startActivity(new Intent(app,Home.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP)));
        until("room returns",()->app.visible&&app.home!=null&&app.activeRoom==room[0]);
        runOnMainSync(()->{room[0].destroy();app.home.room=null;});
        until("guest service stopped",()->app.player==null&&app.activeRoom==null);
    }
    @Override public void onStart() {
        Bundle result = new Bundle();
        try {
            Context context=getTargetContext();
            if(verifyUpgrade){
                checkUpgrade(context);
                result.putString("result","UPGRADE_OK");
                finish(Activity.RESULT_OK,result);
                return;
            }
            SharedPreferences prefs=context.getSharedPreferences("wave",0);
            prefs.edit().putString("language","en").apply();
            Words.init(context);
            if(!"Sign in with osu!".equals(Words.t(R.string.sign_in)))throw new AssertionError("English");
            if(!BrowserLogin.callback(android.net.Uri.parse("osuwave://oauth/callback?code=example"))||
               BrowserLogin.callback(android.net.Uri.parse("osuwave://another/callback")))throw new AssertionError("return");
            prefs.edit().putString("language","ru").apply();
            Words.init(context);
            org.json.JSONArray gallery=new org.json.JSONArray(Maps.text(()->context.getAssets().open("gallery.json"),2*Maps.MB));
            int total=0;
            for(int i=0;i<gallery.length();i++){
                org.json.JSONArray works=gallery.getJSONObject(i).getJSONArray("works");
                for(int j=0;j<works.length();j++){
                    org.json.JSONArray work=works.getJSONArray(j);
                    if(!Appearance.allowed(work.optString(1))&&!Appearance.allowed(work.optString(0)))throw new AssertionError("art");
                    total++;
                }
            }
            if(total<836)throw new AssertionError("catalog");
            result.putString("wave_gallery","art="+total);
            Home activity = (Home)startActivitySync(new Intent(getTargetContext(),Home.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            Library app = (Library)activity.getApplication();
            until("launch",() -> !app.busy && app.visible);
            byte[] data = fixture();
            org.json.JSONArray songs = new org.json.JSONArray();
            for (int i=0;i<titles.length;i++) songs.put(new org.json.JSONObject()
                .put("title",titles[i]).put("artist",artists[i]).put("setId",73+i).put("mapId",74+i));
            byte[] playlist = new org.json.JSONObject().put("format","osu!wave-playlist").put("version",1)
                .put("name","Night Drive").put("songs",songs).toString().getBytes("UTF-8");
            runOnMainSync(() -> app.work(() -> app.playlist(() -> new ByteArrayInputStream(playlist))));
            until("playlist",() -> !app.busy && app.rows.size()==titles.length && app.index.match(app.rows.get(0))==null);
            runOnMainSync(() -> app.work(() -> {
                app.store(Maps.archive(() -> new ByteArrayInputStream(data),app.getCacheDir(),app.getDir("music",0),Library::tint));
                return app.selected;
            }));
            until("relink",() -> !app.busy && app.tracks.size()==titles.length-1 &&
                app.index.match(app.rows.get(0))!=null && app.index.match(app.rows.get(titles.length-1))==null);
            // The system can recreate Home during boot. Exercise a real row on
            // the live screen, including after an explicit configuration restart.
            until("visible playlist",() -> app.home != null && app.home.hasWindowFocus());
            Home[] before = new Home[1];
            runOnMainSync(() -> { before[0] = app.home; app.home.recreate(); });
            until("restored playlist",() -> {
                if (app.home == null || app.home == before[0] || !app.home.hasWindowFocus()) return false;
                android.widget.ListView list = app.home.findViewById(android.R.id.list);
                return list.getCount() == titles.length && list.getChildCount() > 0;
            });
            if(!new File(app.getDir("music",0),app.index.match(app.rows.get(0)).file+".jpg").isFile())
                throw new AssertionError("album image");
            checkRoom(app);
            result.putString("wave_guest","background with and without overlay");
            runOnMainSync(()->{
                android.widget.ListView list=app.home.findViewById(android.R.id.list);
                list.getChildAt(0).findViewWithTag("heart").performClick();
            });
            until("favorite in library",()->app.liked(app.index.match(app.rows.get(0)))&&!app.liked(app.index.match(app.rows.get(1))));
            runOnMainSync(() -> {
                android.widget.ListView list = app.home.findViewById(android.R.id.list);
                list.performItemClick(list.getChildAt(0),0,0);
            });
            until("play",() -> app.player!=null && app.player.ready && app.player.position()>2600);
            sample(app,"foreground",result);
            checkControls(app);
            result.putString("wave_controls","centered in 3 sizes, inline and floating, solo and room");
            capture("player");
            runOnMainSync(()->app.home.sleeve.performClick());
            until("expanded player",()->app.home.sleeve.dialog!=null&&app.home.sleeve.dialog.isShowing());
            capture("expanded");
            runOnMainSync(()->app.home.sleeve.dialog.dismiss());
            until("dismiss player",()->app.home.sleeve.dialog==null);
            runOnMainSync(()->app.home.getWindow().getDecorView().findViewWithTag("themes").performClick());
            capture("themes");
            runOnMainSync(()->app.home.appearance.dialog.getWindow().getDecorView().findViewWithTag("theme2").performClick());
            until("theme",()->prefs.getInt("background",-1)==2 && app.home.appearance.dialog==null);
            try(InputStream art=context.getAssets().open("art.jpg");
                OutputStream out=new FileOutputStream(new File(context.getFilesDir(),"wallpaper.jpg"))){
                Maps.copy(art,out,Maps.MB);
            }
            prefs.edit().putInt("background",-1).apply();
            runOnMainSync(()->app.home.appearance.resume());
            until("wallpaper",()->app.home.appearance.loaded());
            runOnMainSync(()->app.home.appearance.adjust());
            capture("wallpaper");
            runOnMainSync(()->{
                android.view.View v=app.home.appearance.editor.getWindow().getDecorView();
                long at=SystemClock.uptimeMillis();
                for(int action:new int[]{0,2,1}){
                    android.view.MotionEvent e=android.view.MotionEvent.obtain(at,at+40*action,action,
                        v.getWidth()*(action==0?.72f:.23f),v.getHeight()*(action==0?.65f:.26f),0);
                    v.dispatchTouchEvent(e);e.recycle();
                }
                v.findViewWithTag("applyCrop").performClick();
            });
            until("wallpaper moved",()->{
                for(String dir:new String[]{"wallPortrait","wallLandscape"})
                    if(prefs.getFloat(dir+"X",.5f)>.5f||prefs.getFloat(dir+"Y",.5f)>.5f)return true;
                return false;
            });
            result.putString("wave_crop","ok");
            capture("framed");
            runOnMainSync(() -> app.home.settings());
            choose(app,R.string.inside);
            choose(app,R.string.floating);
            choose(app,R.string.small);
            choose(app,R.string.sakura);
            choose(app,R.string.right);
            until("settings",() -> {
                Capsule style=new Capsule(app);
                return style.hidden && style.size==0 && style.position==100 && style.theme==3
                    && app.getSharedPreferences("wave",0).getBoolean("overlay",false);
            });
            choose(app,R.string.inside);
            choose(app,R.string.center);
            capture("settings");
            runOnMainSync(() -> app.home.options.dismiss());
            until("return from settings",() -> app.home.options==null && !new Capsule(app).hidden);
            runOnMainSync(() -> {
                app.player.pause();
                app.player.seek(4000);
            });
            until("seek",() -> app.player!=null && !app.player.playing && app.player.position()>3500);
            runOnMainSync(() -> {
                app.player.toggle();
                app.home.startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            });
            until("background",() -> !app.visible);
            until("overlay permission",() -> android.provider.Settings.canDrawOverlays(app));
            until("overlay",() -> app.player!=null && app.player.overlay!=null);
            capture("capsule");
            runOnMainSync(()->app.player.overlay.findViewWithTag("heart").performClick());
            until("remove like in overlay",()->!app.liked(app.player.track));
            runOnMainSync(()->app.player.overlay.findViewWithTag("heart").performClick());
            until("add like in overlay",()->app.liked(app.player.track));
            until("background audio",() -> app.player!=null && app.player.position()>5100);
            sample(app,"overlay",result);
            runOnMainSync(() -> {
                android.view.ViewGroup bar = (android.view.ViewGroup)app.player.overlay;
                bar.findViewWithTag("next").performClick();
            });
            until("next via overlay",() -> app.player.ready && titles[1].equals(app.player.track.title));
            runOnMainSync(() -> {
                android.view.ViewGroup bar = (android.view.ViewGroup)app.player.overlay;
                bar.findViewWithTag("toggle").performClick();
            });
            until("pause via overlay",() -> !app.player.playing);
            runOnMainSync(() -> app.player.overlay.findViewWithTag("toggle").performClick());
            until("resume via overlay",() -> app.player.playing && app.player.position()>200);
            int[] atClose = new int[1];
            runOnMainSync(() -> {
                atClose[0] = app.player.position();
                app.player.overlay.findViewWithTag("hide").performClick();
            });
            until("hide without stopping",() -> app.player!=null && app.player.overlay==null &&
                !app.getSharedPreferences("wave",0).getBoolean("overlay",false) &&
                app.player.playing && app.player.position()>atClose[0]+500);
            sample(app,"background",result);
            runOnMainSync(() -> app.player.stopSelf());
            until("stop",() -> app.player==null);
            result.putString("result","WAVE_OK");
            finish(Activity.RESULT_OK,result);
        } catch (Throwable t) {
            try { capture("failure"); } catch (Throwable ignored) {}
            result.putString("failure",android.util.Log.getStackTraceString(t));
            finish(Activity.RESULT_CANCELED,result);
        }
    }
}
