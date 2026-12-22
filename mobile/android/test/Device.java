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
    private void expandOverlay(Library app){
        runOnMainSync(()->{
            if(app.player.overlay.findViewWithTag("next")==null)
                app.player.overlay.findViewWithTag("grip").performClick();
            if(app.player.overlay.findViewWithTag("next")==null)throw new AssertionError("Overlay did not expand");
        });
    }
    private void captureSettings(Dialog dialog,String name)throws IOException{
        captureWindow(dialog.getWindow(),name);
    }
    private void captureWindow(android.view.Window window,String name)throws IOException{
        waitForIdleSync();
        SystemClock.sleep(500);
        android.graphics.Bitmap[] image=new android.graphics.Bitmap[1];
        runOnMainSync(()->{
            android.view.View v=window.getDecorView();
            image[0]=android.graphics.Bitmap.createBitmap(v.getWidth(),v.getHeight(),android.graphics.Bitmap.Config.ARGB_8888);
            v.draw(new android.graphics.Canvas(image[0]));
        });
        try(FileOutputStream file=new FileOutputStream(new File(getTargetContext().getExternalFilesDir(null),name+".jpg"))){
            image[0].compress(android.graphics.Bitmap.CompressFormat.JPEG,96,file);
        }finally{image[0].recycle();}
    }
    private int waveHash(Player player){
        android.view.View v=player.overlay.findViewWithTag("island-wave");
        android.graphics.Bitmap b=android.graphics.Bitmap.createBitmap(v.getWidth(),v.getHeight(),android.graphics.Bitmap.Config.ARGB_8888);
        v.draw(new android.graphics.Canvas(b));
        int[] pixels=new int[b.getWidth()*b.getHeight()];
        b.getPixels(pixels,0,b.getWidth(),0,0,b.getWidth(),b.getHeight());
        b.recycle();return java.util.Arrays.hashCode(pixels);
    }
    private void capture(String name) throws IOException {
        if(!name.startsWith("visualizer"))waitForIdleSync();
        SystemClock.sleep(850);
        android.graphics.Bitmap image = getUiAutomation().takeScreenshot();
        File file = new File(getTargetContext().getExternalFilesDir(null),name+".jpg");
        try (FileOutputStream stream = new FileOutputStream(file)) {
            if (!image.compress(android.graphics.Bitmap.CompressFormat.JPEG,96,stream)) throw new IOException(name);
        } finally { image.recycle(); }
    }

    private void checkVisuals(Library app,SharedPreferences prefs)throws Exception{
        Home h=app.home;
        Spectrum.Analyzer meter=new Spectrum.Analyzer();
        float quiet=0,loud=0;
        int low=0,high=0;
        for(int pass=0;pass<3;pass++){
            for(int i=0;i<4096;i++)meter.add(Math.sin(2*Math.PI*i*(pass==2?120:6)/1024)*(pass==0?.003:.75));
            float[] bins=meter.analyze(44100);
            int k=0;
            for(int j=1;j<bins.length;j++)if(bins[j]>bins[k])k=j;
            if(pass==0)quiet=bins[k];else if(pass==1){loud=bins[k];low=k;}else high=k;
        }
        if(!(Spectrum.smooth(0,0,1,32)<Spectrum.smooth(95,0,1,32)
                &&Spectrum.smooth(0,1,0,32)>Spectrum.smooth(95,1,0,32)))
            throw new AssertionError("Bass response should be more gradual");
        if(loud<quiet*2||high<=low+35)throw new AssertionError("Amplitude or frequency mismatch");
        runOnMainSync(()->{
            android.view.View v=h.getWindow().getDecorView();
            v.findViewWithTag("filter-2").performClick();
        });
        until("downloaded",()->h.getWindow().getDecorView().findViewWithTag("filter-2").isSelected()&&h.firstPlayable()!=null);
        runOnMainSync(h::playFirst);
        until("playback",()->app.player!=null&&app.player.ready&&app.player.position()>100);
        capture("downloaded");
        runOnMainSync(()->{
            for(int i=0;i<6;i++){
                android.widget.TextView tab=h.getWindow().getDecorView().findViewWithTag("filter-"+i);
                if(tab.getLayout()!=null&&tab.getLayout().getEllipsisCount(0)!=0)
                    throw new AssertionError("Truncated library filter "+tab.getText());
            }
        });
        Dialog[] rate=new Dialog[1];
        runOnMainSync(()->{
            Player p=app.player;
            rate[0]=h.sleeve.speedSheet(p);
            android.view.View v=rate[0].getWindow().getDecorView();
            v.findViewWithTag("Nightcore").performClick();
            if(p.preserve||p.speed!=1.5f)throw new AssertionError("Nightcore");
            v.findViewWithTag("Daycore").performClick();
            if(p.preserve||p.speed!=.75f)throw new AssertionError("Daycore");
            v.findViewWithTag("Half Time").performClick();
            ((android.widget.SeekBar)v.findViewWithTag("rateSlider")).setProgress(80);
            if(!p.preserve||p.speed!=1.05f)throw new AssertionError("1.05 playback");
        });
        capture("speed");
        runOnMainSync(()->{rate[0].dismiss();app.player.rate(1);});
        runOnMainSync(()->h.appearance.show());
        capture("themes");
        runOnMainSync(()->h.appearance.dialog.dismiss());
        if(h.tablet!=null){
            runOnMainSync(h.tablet::expand);
            capture("cover");
            SystemClock.sleep(3400);
            capture("cover-idle");
            runOnMainSync(()->{
                android.view.View v=h.tablet.full.getWindow().getDecorView().findViewWithTag("spectrumMode");
                if(v.isShown())throw new AssertionError("Cover transport did not fade");
            });
            runOnMainSync(()->h.tablet.full.getWindow().getDecorView().findViewWithTag("spectrumMode").performClick());
            capture("visualizer");
            SystemClock.sleep(3300);
            capture("visualizer-idle");
            runOnMainSync(()->{
                android.view.View mode=h.tablet.full.getWindow().getDecorView().findViewWithTag("spectrumMode");
                if(mode.isShown())throw new AssertionError("Transport did not fade");
                long t=SystemClock.uptimeMillis();
                for(int a:new int[]{0,1}){
                    android.view.MotionEvent touch=android.view.MotionEvent.obtain(t,t,a,120,100,0);
                    h.tablet.full.dispatchTouchEvent(touch);
                    touch.recycle();
                }
                if(!mode.isShown())throw new AssertionError("Tap did not wake transport");
            });
            runOnMainSync(()->h.tablet.full.dismiss());
            for(int style=0;style<3;style++){
                final int choice=style;
                runOnMainSync(()->{
                    prefs.edit().putBoolean("desktopStyle",false).putBoolean("vinylStyle",true).apply();
                    h.appearance.show();
                    h.appearance.dialog.getWindow().getDecorView().findViewWithTag("variant-"+choice).performClick();
                });
                capture("vinyl-"+style);
            }
            File art=new File(h.getCacheDir(),"personal.jpg");
            try(InputStream image=h.getAssets().open("art.jpg");OutputStream output=new FileOutputStream(art)){Maps.copy(image,output,Maps.MB);}
            runOnMainSync(()->{
                prefs.edit().putBoolean("vinylStyle",false).apply();
                h.appearance.custom(android.net.Uri.fromFile(art));
            });
            until("wallpaper",()->h.appearance.loaded()&&h.appearance.editor!=null);
            runOnMainSync(()->{
                h.appearance.editor.dismiss();
                if(h.tablet.getBackground()!=null)throw new AssertionError("Opaque panel");
            });
            capture("wallpaper");
        }else{
            runOnMainSync(h.sleeve::expand);capture("player");runOnMainSync(()->h.sleeve.dialog.dismiss());
            for(String style:new String[]{"Classic","Vinyl","Desktop"}){
                runOnMainSync(()->{
                    prefs.edit().putBoolean("desktopStyle",style.equals("Desktop")).putBoolean("vinylStyle",style.equals("Vinyl")).apply();
                    h.appearance.resume();h.refresh();
                });
                capture("phone-"+style);
            }
        }
        // Exercise the real join UI with two offline fixture users and the player's next page.
        SharedPreferences login=h.getSharedPreferences("osu-login",0);
        for(int id:new int[]{987654321,987654320}){
            File avatar=new File(h.getCacheDir(),"avatar-"+id+".jpg");
            try(InputStream image=h.getAssets().open("art.jpg");OutputStream output=new FileOutputStream(avatar)){Maps.copy(image,output,Maps.MB);}
        }
        login.edit().putInt("id",987654321).putString("name","Aster").apply();
        runOnMainSync(()->{
            try{
                h.refresh();
                h.getWindow().getDecorView().findViewWithTag("openRoom").performClick();
                Maps.Track track=app.player.track;
                org.json.JSONObject upcoming=app.player.upcoming(0);
                if(upcoming==null||upcoming.getInt("total")!=app.tracks.size()-1)throw new AssertionError("Host page");
                org.json.JSONObject song=new org.json.JSONObject().put("setId",MapArt.set(track)).put("title",track.title).put("artist",track.artist);
                org.json.JSONObject frame=new org.json.JSONObject().put("song",song).put("hash",track.file).put("duration",30)
                    .put("time",1).put("playing",true).put("upcoming",upcoming);
                org.json.JSONObject other=new org.json.JSONObject().put("id",987654320).put("username","Signal");
                h.room.render(new org.json.JSONObject().put("member",other).put("state","live").put("now",frame));
            }catch(Exception e){throw new AssertionError(e);}
        });
        capture("room");runOnMainSync(()->h.room.destroy());
        login.edit().remove("id").remove("name").apply();
    }

    private void checkGraphite(Home h,Library app)throws IOException{
        captureWindow(h.getWindow(),"graphite-library");
        Dialog[] dialogs=new Dialog[2];
        waitForIdleSync();
        runOnMainSync(()->{
            android.view.ViewGroup host=h.getWindow().getDecorView().findViewWithTag("mini-info");
            android.widget.TextView brand=h.getWindow().getDecorView().findViewWithTag("home-brand");
            if(brand==null||!"osu!wave".contentEquals(brand.getText())||
                brand.getPaint().measureText("osu!wave")+brand.getCompoundPaddingLeft()+brand.getCompoundPaddingRight()>brand.getWidth())
                throw new AssertionError("Missing or clipped home logo");
            if(h.tablet==null&&brand.getWidth()>=Home.dp(h,120)&&brand.getTextSize()<Home.dp(h,19))
                throw new AssertionError("Undersized phone logo");
            if(h.tablet!=null){
                if(host!=null)throw new AssertionError("Duplicate tablet transport");
            }else{
                if(host==null||host.getChildCount()!=2||host.getWidth()<=0||
                    !app.player.track.title.contentEquals(((android.widget.TextView)host.getChildAt(0)).getText())||
                    !app.player.track.artist.contentEquals(((android.widget.TextView)host.getChildAt(1)).getText()))
                    throw new AssertionError("Missing mini player title or artist");
            }
            java.util.List<String> titles=new java.util.ArrayList<>();
            java.util.List<Runnable> taps=new java.util.ArrayList<>();
            for(int key:new int[]{R.string.stream_pc,R.string.pc_qr,R.string.cloud_music,R.string.pc_restore,R.string.pc_profile,R.string.pc_discover,R.string.pc_forget}){
                titles.add(Words.t(key));taps.add(()->{});
            }
            dialogs[0]=WaveUI.hub(h,"Wave",1,titles,taps);
        });
        captureSettings(dialogs[0],"graphite-connect");
        runOnMainSync(()->{
            android.widget.ScrollView scroll=(android.widget.ScrollView)((android.view.ViewGroup)dialogs[0].findViewById(android.R.id.content)).getChildAt(0);
            android.view.ViewGroup menu=(android.view.ViewGroup)scroll.getChildAt(0);
            if(menu.getChildAt(0).getTop()>Home.dp(h,8))throw new AssertionError("Connect header is not at top");
            if(scroll.isVerticalScrollBarEnabled()||scroll.canScrollVertically(1))throw new AssertionError("Connect does not fit");
            dialogs[0].dismiss();h.sleeve.expand();
        });
        if(h.tablet==null)captureSettings(h.sleeve.dialog,"graphite-player");
        runOnMainSync(()->{
            if(h.tablet!=null){
                if(h.sleeve.dialog!=null)throw new AssertionError("Unexpected phone player on tablet");
                android.view.ViewGroup deck=h.tablet.findViewWithTag("tablet-deck");
                android.view.View jacket=deck.getChildAt(1);
                if(!deck.getChildAt(0).isShown()||jacket.getWidth()!=jacket.getHeight()||jacket.getRight()>=deck.getWidth())
                    throw new AssertionError("Expected separate square jacket and visible record");
            }else{
                android.view.View root=h.sleeve.dialog.getWindow().getDecorView();
                android.view.ViewGroup tray=root.findViewWithTag("player-tools");
                int[] pos=new int[2];int y=-1;
                for(int i=0;i<4;i++){
                    ((android.view.ViewGroup)tray.getChildAt(i)).getChildAt(0).getLocationInWindow(pos);
                    if(i>0&&pos[1]!=y)throw new AssertionError("Tool alignment");
                    y=pos[1];
                }
            }
            dialogs[1]=h.sleeve.speedSheet(app.player);
            dialogs[1].getWindow().getDecorView().findViewWithTag("Nightcore").performClick();
        });
        captureSettings(dialogs[1],"graphite-mods");
        runOnMainSync(()->{
            if(!dialogs[1].getWindow().getDecorView().findViewWithTag("Nightcore").isSelected())throw new AssertionError("Preset selection");
            dialogs[1].dismiss();app.player.rate(1);dialogs[1]=h.sleeve.mixerSheet(app.player);
        });
        captureSettings(dialogs[1],"graphite-mixer");
        runOnMainSync(()->{
            dialogs[1].dismiss();if(h.sleeve.dialog!=null)h.sleeve.dialog.dismiss();
        });
    }
    private boolean catalogCheck,islandCheck;
    private boolean verifyUpgrade,screensOnly,absolute,showUpdate,roomOnly;
    @Override public void onCreate(Bundle b) {
        super.onCreate(b);
        catalogCheck=b!=null&&"yes".equals(b.getString("catalog"));
        islandCheck=b!=null&&"yes".equals(b.getString("island"));
        fastArt=b!=null&&"yes".equals(b.getString("fastArt"));
        coverCheck=b!=null&&"yes".equals(b.getString("cover"));
        playlistCheck=b!=null&&"yes".equals(b.getString("playlist"));
        roomOnly=b!=null&&"only".equals(b.getString("room"));
        screensOnly=b!=null&&"yes".equals(b.getString("screens"));
        showUpdate=b!=null&&"yes".equals(b.getString("update"));
        if(screensOnly){
            String[] samples={"After the Last Train","Northern Lights","Velvet Skies","Signal Bloom","Light Years Away","Sunday Orbit","Downstream"};
            String[] names={"Aster Lane","Aster Lane","Ao Echo","Paper Comet","Violet Courier","Haze Theory","Paper Comet"};
            System.arraycopy(samples,0,titles,0,titles.length);
            System.arraycopy(names,0,artists,0,artists.length);
            absolute="yes".equals(b.getString("absolute"));
            if(absolute){titles[0]="absolute";artists[0]="nuphory";}
        }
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
            if(home.tablet!=null){
                if(!home.tablet.isShown()||home.tablet.getWidth()==0)throw new AssertionError("Missing tablet panel");
            }else{
                android.view.ViewGroup column=(android.view.ViewGroup)home.sleeve.getParent();
                int cover=column.indexOfChild(home.sleeve);
                if(!home.sleeve.isShown())throw new AssertionError("Missing cover");
                android.view.View controls=column.getChildAt(cover+1);
                if("miniPlayer".equals(column.getTag())){
                    if(controls.getLeft()<home.sleeve.getRight())throw new AssertionError("Mini player overlaps cover");
                }else if(controls.getTop()<home.sleeve.getBottom())throw new AssertionError("Player overlaps cover");
            }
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
            // The decoder test needs a calibrated quiet/loud staircase. For the header
            // gallery give each recording its own dynamics, as in the iOS simulator.
            boolean gallery=screensOnly && showUpdate;
            if(!gallery)for (int i=0;i<length/2;i++) wav.putShort((short)((70+(i/16000%7)*150)*Math.sin(i*0.03)));
            zip.putNextEntry(new ZipEntry("art.jpg"));
            try(InputStream art=getTargetContext().getAssets().open("art.jpg")){Maps.copy(art,zip,Maps.MB);}
            for (int i=0;i<titles.length-1;i++) {
                String image="art"+i+".jpg";
                zip.putNextEntry(new ZipEntry(image));
                int[] covers={absolute?R.drawable.absolute:R.drawable.jacket0,R.drawable.jacket6,R.drawable.jacket2,R.drawable.jacket1,R.drawable.jacket7,R.drawable.jacket5};
                try(InputStream art=screensOnly&&!gallery?getTargetContext().getResources().openRawResource(covers[i]):getTargetContext().getAssets().open(image)){Maps.copy(art,zip,Maps.MB);}
                zip.putNextEntry(new ZipEntry(i+".osu"));
                zip.write(("[General]\nMode: "+(i%4)+"\nAudioFilename: "+i+".wav\n[Metadata]\nTitle: "+titles[i]+
                    "\nArtist: "+artists[i]+"\nBeatmapSetID: "+(73+i)+"\nBeatmapID: "+(74+i)+"\nVersion: Hard\n[TimingPoints]\n0,400,4,0,0,100,1,0\n[Events]\n0,0,\""+image+"\",0,0").getBytes("UTF-8"));
                zip.putNextEntry(new ZipEntry(i+".wav"));
                if(gallery){
                    wav.position(44);
                    double step=2*Math.PI*(220+33*i)/44100;
                    short[] tone=new short[11025];
                    // Wide-band chord fixture so the live display exercises bass and treble too.
                    for(int j=0;j<tone.length;j++){
                        double sample=0;
                        for(int k=0;k<32;k++){
                            double frequency=(52+i*7)*Math.pow(1.19,k);
                            sample+=Math.sin(2*Math.PI*frequency*j/44100+k*k)*2050/(1+k*.11);
                        }
                        tone[j]=(short)sample;
                    }
                    for(int beat=0;beat<120;beat++){
                        double gain=.6+.18*Math.sin(beat*.23)+.13*Math.cos(beat*(1.3+i*.2));
                        for(short sample:tone)wav.putShort((short)(gain*sample));
                    }
                }
                wav.putShort(44,(short)i);
                zip.write(wav.array());
            }
        }
        return data.toByteArray();
    }
    // Serve another recording through Connect's normal chunk reader. Its bytes
    // differ from the host, as with a transcoded AAC transfer.
    private void pairedSong(Library app,Maps.Track track,Room room)throws Exception{
        byte[] raw=java.nio.file.Files.readAllBytes(new File(app.getDir("music",0),track.file).toPath());
        raw[44]=101;
        WaveConnect pc=new WaveConnect(app.home,app);
        ConnectLink link=new ConnectLink("osuwave://connect/127.0.0.1/54321/"+String.format("%064x",1)+"/"+String.format("%048x",2),true);
        link.peer=new ConnectLink.Direct(){
            public byte[] read(String route,String token,int limit)throws IOException{
                if(route.equals("/list"))return ("{\"rate\":128,\"groups\":[],\"songs\":[{\"id\":1,\"title\":\"Paired recording\",\"artist\":\"Test\",\"setId\":777,\"mapId\":778,\"bytes\":"+raw.length+",\"length\":"+raw.length+"}]}").getBytes("UTF-8");
                if(!route.startsWith("/audio/1/"))throw new IOException(route);
                int offset=Integer.parseInt(route.substring(9));
                return java.util.Arrays.copyOfRange(raw,offset,Math.min(raw.length,offset+limit));
            }
            public void close(){}
        };
        java.lang.reflect.Field connection=WaveConnect.class.getDeclaredField("link");
        connection.setAccessible(true);connection.set(pc,link);
        java.lang.reflect.Method method=WaveConnect.class.getDeclaredMethod("readCatalog",ConnectLink.class,boolean.class,boolean.class);
        method.setAccessible(true);method.invoke(pc,link,false,true);
        until("paired catalog",()->app.connectedPC==pc);
        org.json.JSONObject ref=new org.json.JSONObject().put("setId",777).put("mapId",778).put("title","Paired recording").put("artist","Test");
        org.json.JSONObject frame=new org.json.JSONObject().put("song",ref).put("time",7).put("duration",30)
            .put("hash",String.format("%064x",999)).put("rate",1.05).put("tone",0).put("preserve",true).put("playing",true);
        org.json.JSONObject live=new org.json.JSONObject().put("state","live").put("now",frame);
        Runnable event=()->{try{room.render(live);}catch(Exception e){throw new AssertionError(e);}};
        runOnMainSync(event);
        until("room automatically saves the paired PC recording",()->!app.busy&&app.index.lookup.get("777/778")!=null);
        runOnMainSync(event);
        until("paired decoder",()->room.position()>=0);
        runOnMainSync(event);
        until("paired recording starts at host position",()->room.playing()&&room.position()>=7000);
        runOnMainSync(()->{app.connectedPC=null;link.closed=true;});
    }
    private void manualRoomImport(Library app,Maps.Track track,Room room)throws Exception{
        byte[] raw=java.nio.file.Files.readAllBytes(new File(app.getDir("music",0),track.file).toPath());
        raw[44]=102;
        ByteArrayOutputStream data=new ByteArrayOutputStream();
        try(ZipOutputStream zip=new ZipOutputStream(data)){
            zip.putNextEntry(new ZipEntry("download.osu"));
            zip.write(("[General]\nAudioFilename: full.wav\n[Metadata]\nTitle: Manual download\nArtist: Test\n"+
                "BeatmapSetID: 901\nBeatmapID: 902\nVersion: Normal\n").getBytes("UTF-8"));
            zip.putNextEntry(new ZipEntry("full.wav"));
            zip.write(raw);
        }
        org.json.JSONObject ref=new org.json.JSONObject().put("setId",901).put("mapId",902).put("title","Manual download");
        org.json.JSONObject frame=new org.json.JSONObject().put("song",ref).put("time",6).put("duration",30)
            .put("hash",String.format("%064x",901)).put("rate",1).put("tone",0).put("preserve",true).put("playing",true);
        org.json.JSONObject live=new org.json.JSONObject().put("state","live").put("now",frame);
        Runnable event=()->{try{room.render(live);}catch(Exception e){throw new AssertionError(e);}};
        android.content.SharedPreferences prefs=app.getSharedPreferences("wave",0);
        prefs.edit().putBoolean("roomAuto",false).apply();
        runOnMainSync(event);
        until("room waiting for manual .osz",()->room.position()<0&&app.index.lookup.get("901/902")==null);
        runOnMainSync(()->app.work(()->app.importArchive(()->new ByteArrayInputStream(data.toByteArray()),"1/1",false,app.selected)));
        until("manual .osz imported",()->!app.busy&&app.index.lookup.get("901/902")!=null);
        runOnMainSync(event);
        until("manual decoder",()->room.position()>=0);
        runOnMainSync(event);
        until("import starts without skipping",()->room.playing()&&room.position()>=6000);
        prefs.edit().putBoolean("roomAuto",true).apply();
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
                        "typeof createRelayPeer==='function'&&!!crypto.subtle&&!!crypto.getRandomValues&&"+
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
        Maps.Track second=app.index.match(app.rows.get(1));
        org.json.JSONObject alternative=new org.json.JSONObject().put("hash",second.file)
            .put("song",new org.json.JSONObject().put("setId",MapArt.set(second)).put("mapId",MapArt.map(second))
            .put("title",second.title).put("artist",second.artist));
        runOnMainSync(()->web[0].evaluateJavascript("testLoopback("+frame+","+alternative+")",v->result[0]=v));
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
        runOnMainSync(()->{
            try{
                room[0].render(new org.json.JSONObject().put("state","connecting"));
                room[0].render(new org.json.JSONObject().put("state","pending").put("digits","123456"));
            }catch(Exception e){throw new AssertionError(e);}
            if(app.player!=null&&app.player.guest!=null)throw new AssertionError("Guest started before approval");
        });
        Runnable event=()->{try{room[0].render(value);}catch(Exception e){throw new AssertionError(e);}};
        runOnMainSync(event);
        until("room service",()->app.player!=null&&app.player.guest==room[0]);
        runOnMainSync(event);
        until("room decoder",()->room[0].position()>=0);
        runOnMainSync(event);
        until("room playback position",()->room[0].playing()&&room[0].position()>=5000);
        value.getJSONObject("now").put("playing",false).put("time",10);
        runOnMainSync(event);
        until("room pause and seek",()->!room[0].playing()&&Math.abs(room[0].position()-10000)<250);
        value.getJSONObject("now").put("hash",String.format("%064x",123)).put("playing",true);
        runOnMainSync(event);
        until("matching reimport by map ID",()->room[0].playing());
        capture("room-reimport");
        value.getJSONObject("now").put("hash","missing").getJSONObject("song").put("setId",99887766);
        runOnMainSync(event);
        until("room missing",()->room[0].position()==-1);
        capture("listening-room");
        value.put("canStream",true).put("directState","live");
        value.getJSONObject("now").put("time",7).getJSONObject("song").put("title","Remote fixture");
        runOnMainSync(event);
        until("direct room player",()->app.player.playing&&app.player.ready&&app.player.track.title.equals("Remote fixture")&&app.player.position()==7000);
        runOnMainSync(()->app.player.toggle());
        until("direct guest pause",()->!app.player.playing);
        runOnMainSync(()->app.player.toggle());
        runOnMainSync(event);
        until("direct guest resume",()->app.player.playing);
        value.put("canStream",false).put("directState","off");
        runOnMainSync(event);
        if(roomOnly){pairedSong(app,track,room[0]);manualRoomImport(app,track,room[0]);}
        runOnMainSync(room[0]::startSync);
        until("live guest",()->app.player.playing&&room[0].playing());
        sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
        until("back keeps room",()->app.visible&&app.home.hasWindowFocus()&&app.activeRoom==room[0]);
        runOnMainSync(()->{
            android.widget.ListView list=app.home.findViewById(android.R.id.list);
            list.performItemClick(list.getChildAt(1),1,1);
        });
        until("phone song reaches host",()->{
            web[0].evaluateJavascript("window.chosen",v->result[0]=v);
            return ("["+MapArt.set(second)+","+MapArt.map(second)+"]").equals(result[0]);
        });
        until("different song returns from host and plays on phone",()->app.player.playing&&app.player.track.file!=null&&app.player.track.file.equals(second.file));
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
        expandOverlay(app);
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
    private boolean playlistCheck,coverCheck,fastArt;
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
            if(!"ru".equals(Words.preferred(android.os.LocaleList.forLanguageTags("uk-UA,ru-RU,en-US")).getLanguage())
                    ||!"en".equals(Words.preferred(android.os.LocaleList.forLanguageTags("en-GB,ru-RU")).getLanguage())
                    ||!"en".equals(Words.preferred(android.os.LocaleList.forLanguageTags("ko-KR")).getLanguage()))
                throw new AssertionError("Preferred supported language");
            prefs.edit().remove("language").apply();
            Words.init(context);
            if(!Words.language().equals(Words.t(R.string.system_language)))throw new AssertionError("System by default");
            String[] labels={"","Language","Язык","言語","语言","Idioma","Langue","Idioma","Sprache"};
            for(int i=1;i<Words.codes.length;i++){
                prefs.edit().putString("language",Words.codes[i]).apply();
                Words.init(context);
                if(!labels[i].equals(Words.t(R.string.language)))throw new AssertionError(Words.codes[i]);
            }
            prefs.edit().putString("language","en").apply();
            Words.init(context);
            if(!"Sign in with osu!".equals(Words.t(R.string.sign_in)))throw new AssertionError("English");
            android.net.Uri map=android.net.Uri.parse("content://provider/test.osz");
            Intent share=new Intent(Intent.ACTION_SEND).putExtra(Intent.EXTRA_STREAM,map);
            share.setClipData(ClipData.newRawUri("map",map));
            if(!Home.sharedFiles(share).equals(java.util.Collections.singletonList(map)))throw new AssertionError("shared duplicate");
            android.net.Uri next=android.net.Uri.parse("content://provider/next.osz");
            share.setAction(Intent.ACTION_SEND_MULTIPLE).putParcelableArrayListExtra(Intent.EXTRA_STREAM,
                new java.util.ArrayList<>(java.util.Arrays.asList(map,next,android.net.Uri.parse("file:///private.osz"))));
            if(!Home.sharedFiles(share).equals(java.util.Arrays.asList(map,next)))throw new AssertionError("multiple shared maps");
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
            if(catalogCheck){
                java.lang.reflect.Field status=Home.class.getDeclaredField("catalogStatus"),spinner=Home.class.getDeclaredField("librarySpinner"),opening=Home.class.getDeclaredField("openingSaved");
                status.setAccessible(true);spinner.setAccessible(true);opening.setAccessible(true);
                android.widget.TextView label=(android.widget.TextView)status.get(activity);
                android.view.View wheel=(android.view.View)spinner.get(activity);
                opening.setBoolean(activity,true);
                runOnMainSync(()->{
                    activity.catalogLoading(true);activity.catalogStep(500,8350);
                    if(!label.getText().toString().contains("500 / 8350"))throw new AssertionError("count");
                    activity.catalogReady(false);
                    if(wheel.getVisibility()!=android.view.View.GONE||label.getVisibility()!=android.view.View.GONE)throw new AssertionError("stale spinner");
                });
                Room sample=new Room(activity,app);
                java.lang.reflect.Field profile=Room.class.getDeclaredField("account"),dialog=Room.class.getDeclaredField("dialog");
                profile.setAccessible(true);dialog.setAccessible(true);
                profile.set(sample,new org.json.JSONObject().put("id",1234567).put("username","Sample"));
                runOnMainSync(sample::show);
                captureSettings((Dialog)dialog.get(sample),"profile140");
                runOnMainSync(sample::destroy);
                runOnMainSync(()->activity.getWindow().getDecorView().findViewWithTag("filter-0").performClick());
                captureWindow(activity.getWindow(),"filters142");
                PlaylistGrid[] sheet=new PlaylistGrid[1];
                runOnMainSync(()->{sheet[0]=new PlaylistGrid(activity,app,id->{},()->{});sheet[0].show();});
                captureWindow(sheet[0].getWindow(),"lists142");
                runOnMainSync(sheet[0]::dismiss);
                result.putString("result","PASS catalog count and interrupted saved list, tablet="+(activity.tablet!=null));finish(Activity.RESULT_OK,result);return;
            }
            if(screensOnly && !showUpdate){
                capture("intro");
                for(int variant:new int[]{1,2,0}){
                    runOnMainSync(()->{
                        prefs.edit().putBoolean("vinylStyle",true).putInt("introStyle",variant).apply();
                        activity.design.resetIntro();activity.refresh();
                    });
                    capture(new String[]{"Vinyl-start","Vinyl-outline","Vinyl-soft"}[variant]);
                }
                runOnMainSync(()->{
                    prefs.edit().putBoolean("vinylStyle",false).apply();
                    activity.design.resetIntro();activity.refresh();
                });
            }
            byte[] data = fixture();
            if(coverCheck){
                android.graphics.Bitmap picture=android.graphics.Bitmap.createBitmap(1600,900,android.graphics.Bitmap.Config.ARGB_8888);
                picture.eraseColor(0xffcc6699);
                ByteArrayOutputStream png=new ByteArrayOutputStream();
                picture.compress(android.graphics.Bitmap.CompressFormat.PNG,100,png);
                byte[] original=png.toByteArray();
                java.util.Map<String,Maps.Source> files=new java.util.HashMap<>();
                files.put("bg.png",()->new ByteArrayInputStream(original));
                files.put("song.wav",()->new ByteArrayInputStream("sound".getBytes()));
                files.put("a.osu",()->new ByteArrayInputStream(("[General]\nAudioFilename: song.wav\n[Events]\n0,0,\"bg.png\",0,0").getBytes()));
                File dir=new File(app.getCacheDir(),"test-"+System.nanoTime());
                if(!dir.mkdir())throw new AssertionError();
                Maps.Track track=Maps.charts(files,dir,Library.chartArt,new Maps.ImportReport()).get(0);
                File saved=Library.background(dir,track.file);
                if(saved==null||!java.util.Arrays.equals(original,java.nio.file.Files.readAllBytes(saved.toPath())))throw new AssertionError("Original bytes");
                files.put("song.wav",()->new ByteArrayInputStream("compact".getBytes()));
                files.put("a.osu",()->new ByteArrayInputStream(("[General]\nWaveCompact:1\nAudioFilename: song.wav\n[Events]\n0,0,\"bg.png\",0,0").getBytes()));
                Maps.Track compact=Maps.charts(files,dir,Library.chartArt,new Maps.ImportReport()).get(0);
                if(Library.background(dir,compact.file)!=null)throw new AssertionError("Compact export");
                ByteArrayOutputStream tiny=new ByteArrayOutputStream();
                android.graphics.Bitmap.createScaledBitmap(picture,320,180,true).compress(android.graphics.Bitmap.CompressFormat.PNG,100,tiny);
                Library.chartArt.original(()->new ByteArrayInputStream(tiny.toByteArray()),new File(dir,compact.file+".jpg"));
                if(Library.background(dir,compact.file)!=null)throw new AssertionError("Thumbnail export");
                File download=new File(dir,"received.part");
                java.nio.file.Files.write(download.toPath(),original);
                if(!Library.adoptBackground(dir,compact.file,download)||
                    !java.util.Arrays.equals(original,java.nio.file.Files.readAllBytes(Library.background(dir,compact.file).toPath()))
                    ||Library.adoptBackground(dir,compact.file,download))throw new AssertionError("Connect background");
                runOnMainSync(()->{
                    Capsule originalStyle=new Capsule(activity),island=new Capsule(activity);
                    android.graphics.Bitmap sheet=android.graphics.Bitmap.createBitmap(1296,480,android.graphics.Bitmap.Config.ARGB_8888);
                    sheet.eraseColor(0xff41414b);
                    android.graphics.Canvas canvas=new android.graphics.Canvas(sheet);
                    for(int mode=1;mode<=3;mode++)for(int size=0;size<=2;size++){
                        island.layout=mode;island.size=size;island.save();
                        Capsule restored=new Capsule(activity);
                        if(restored.design()!=mode||restored.size!=size)throw new AssertionError("Island settings");
                        android.view.View bar=restored.compact(activity,null,true);
                        int w=Home.dp(activity,restored.compactWidth()),h=Home.dp(activity,restored.compactHeight());
                        bar.measure(android.view.View.MeasureSpec.makeMeasureSpec(w,1073741824),android.view.View.MeasureSpec.makeMeasureSpec(h,1073741824));
                        bar.layout(0,0,w,h);
                        android.view.View toggle=bar.findViewWithTag("toggle"),grip=bar.findViewWithTag("grip");
                        if(toggle.getRight()!=w||toggle.getWidth()!=h||toggle.getLeft()!=grip.getRight())throw new AssertionError("Island controls");
                        canvas.save();canvas.translate((mode-1)*432+216,80+size*160);
                        float scale=3f/activity.getResources().getDisplayMetrics().density;
                        canvas.scale(scale,scale);canvas.translate(-w/2f,-h/2f);bar.draw(canvas);canvas.restore();
                    }
                    originalStyle.save();
                    try(FileOutputStream file=new FileOutputStream(new File(activity.getExternalFilesDir(null),"islands.png"))){
                        sheet.compress(android.graphics.Bitmap.CompressFormat.PNG,100,file);
                    }catch(IOException e){throw new AssertionError(e);}
                    WaveUI.PlayerCover view=new WaveUI.PlayerCover(activity);
                    android.widget.FrameLayout layout=WaveUI.deck(activity,view,300);
                    view.setImageBitmap(picture);
                    int exact=android.view.View.MeasureSpec.EXACTLY;
                    for(boolean fit:new boolean[]{false,true,false}){
                        prefs.edit().putBoolean("originalCover",fit).apply();
                        WaveUI.styleDeck(activity,layout,view,300);
                        layout.measure(android.view.View.MeasureSpec.makeMeasureSpec(420,exact),android.view.View.MeasureSpec.makeMeasureSpec(300,exact));
                        if(view.getMeasuredWidth()!=(fit?420:300)||view.getMeasuredHeight()!=(fit?236:300))throw new AssertionError("Aspect ratio");
                    }
                });
                result.putString("result","PASS 9 island layouts, settings, PNG exact bytes, fit and square");finish(Activity.RESULT_OK,result);return;
            }
            if(islandCheck){
                Capsule initial=new Capsule(activity);initial.clearParts();initial.save();
                runOnMainSync(()->{
                    Capsule style=new Capsule(activity);
                    android.graphics.Bitmap sheet=android.graphics.Bitmap.createBitmap(1320,1360,android.graphics.Bitmap.Config.ARGB_8888);
                    sheet.eraseColor(0xff34343b);
                    android.graphics.Canvas canvas=new android.graphics.Canvas(sheet);
                    for(int i=0;i<24;i++){
                        boolean open=i>=15;
                        style.layout=open?4:4+i/3;style.size=i%3;style.motion=1;
                        style.transport=open?1+(i-15)/3:0;style.save();
                        Capsule restored=new Capsule(activity);
                        if(restored.layout!=style.layout||restored.size!=style.size||restored.transport!=style.transport)
                            throw new AssertionError("Style persistence");
                        android.view.View v=open?new Island(activity,restored,null,true,true):restored.compact(activity,null,true);
                        int w=Home.dp(activity,open?restored.openWidth():restored.compactWidth());
                        int h=Home.dp(activity,open?restored.openHeight():restored.compactHeight());
                        v.measure(android.view.View.MeasureSpec.makeMeasureSpec(w,1073741824),android.view.View.MeasureSpec.makeMeasureSpec(h,1073741824));
                        v.layout(0,0,w,h);
                        if(v.findViewWithTag("grip")==null||open!=(v.findViewWithTag("toggle")!=null))
                            throw new AssertionError("Control visibility");
                        float scale=(open?2f:3f)/activity.getResources().getDisplayMetrics().density;
                        canvas.save();canvas.translate((i%3)*440+220,(i/3)*170+85);
                        canvas.scale(scale,scale);canvas.translate(-w/2f,-h/2f);v.draw(canvas);canvas.restore();
                    }
                    try(FileOutputStream file=new FileOutputStream(new File(activity.getExternalFilesDir(null),"islands113.png"))){
                        sheet.compress(android.graphics.Bitmap.CompressFormat.PNG,100,file);
                    }catch(IOException e){throw new AssertionError(e);}
                    style.layout=4;style.transport=0;style.size=1;style.clearParts();
                    for(int i=0;i<36;i++){
                        style.frame=i%3;style.backdrop=i/3%3;style.jacket=i/9%3;
                        style.labels=i/4%3;style.wave=i%4;style.finish=i%5;style.save();
                        Capsule restored=new Capsule(activity);
                        if(restored.frame!=style.frame||restored.backdrop!=style.backdrop||restored.jacket!=style.jacket||
                           restored.wave!=style.wave||restored.labels!=style.labels||restored.finish!=style.finish)
                            throw new AssertionError("Lost capsule option");
                        android.view.View v=restored.compact(activity,null,true);
                        if((v.findViewWithTag("island-wave")!=null)!=(style.wave>0))throw new AssertionError("Wave toggle");
                        int w=Home.dp(activity,style.compactWidth()),h=Home.dp(activity,style.compactHeight());
                        v.measure(1073741824|w,1073741824|h);v.layout(0,0,w,h);
                        android.graphics.Bitmap tile=android.graphics.Bitmap.createBitmap(w,h,android.graphics.Bitmap.Config.ARGB_8888);
                        v.draw(new android.graphics.Canvas(tile));
                        if((android.graphics.Color.alpha(tile.getPixel(0,0))>128)!=(style.frame==2))throw new AssertionError("Unexpected corner "+i);
                        tile.recycle();
                    }
                    style.clearParts();style.save();
                    activity.design.settings();
                });
                captureSettings(activity.design.panel,"main-settings");
                runOnMainSync(()->activity.design.panel.getWindow().getDecorView().findViewWithTag("capsule").performClick());
                captureSettings(activity.options,"island-settings");
                runOnMainSync(()->{
                    android.view.View root=activity.options.getWindow().getDecorView();
                    for(int id:new int[]{R.string.part_round,R.string.theme,R.string.part_record,R.string.island_progress,R.string.island_titleartist}){
                        android.view.View choice=root.findViewWithTag(id==R.string.island_titleartist?"part-text-2":Words.t(id));
                        if(choice==null||!choice.performClick())throw new AssertionError("Missing constructor button "+id);
                    }
                    Capsule edited=new Capsule(activity);
                    if(edited.labels!=2||edited.wave!=2||edited.jacket!=2||edited.backdrop!=0||edited.frame!=1)
                        throw new AssertionError("Independent settings "+edited.frame+" "+edited.backdrop+" "+edited.jacket+" "+edited.wave+" "+edited.labels);
                    android.widget.ScrollView scroll=root.findViewWithTag("island-settings-scroll");
                    android.view.View target=root.findViewWithTag(Words.t(R.string.part_round));
                    scroll.post(()->scroll.scrollTo(0,((android.view.View)target.getParent()).getTop()-Home.dp(activity,55)));
                });
                captureSettings(activity.options,"builder134");
                for(int state=0;state<2;state++){
                    runOnMainSync(()->{
                        android.widget.FrameLayout preview=activity.options.getWindow().getDecorView().findViewWithTag("island-preview");
                        android.view.View left=(android.view.View)preview.getParent();
                        boolean phone=activity.getResources().getConfiguration().smallestScreenWidthDp<600;
                        if(!phone&&Math.abs(preview.getTop()+preview.getBottom()-left.getHeight())>1)
                            throw new AssertionError("Off-center left column");
                        android.widget.ScrollView settings=activity.options.getWindow().getDecorView().findViewWithTag("island-settings-scroll");
                        int[] location=new int[2];
                        settings.getLocationInWindow(location);
                        if(location[1]+settings.getHeight()!=settings.getRootView().getHeight())
                            throw new AssertionError("Settings do not reach window bottom");
                        settings.scrollTo(0,settings.getChildAt(0).getHeight());
                        if(phone&&(preview.getTop()!=0||preview.getWidth()!=settings.getWidth()||settings.getTop()<left.getBottom()||
                            preview.getWidth()<=preview.getHeight()||left.findViewWithTag("island-preview-action").getWidth()!=preview.getWidth()))
                            throw new AssertionError("Phone preview, action and controls must stack at full width");
                        if(preview.getWidth()==0||!phone&&preview.getWidth()!=preview.getHeight())
                            throw new AssertionError("Expected square Vinyl preview");
                        android.view.View v=preview.getChildAt(0);
                        if(Math.abs(2*v.getX()+v.getWidth()*v.getScaleX()-preview.getWidth())>1||
                            Math.abs(2*v.getY()+v.getHeight()*v.getScaleY()-preview.getHeight())>1)
                            throw new AssertionError("Off-center preview");
                        preview.performClick();
                    });
                    waitForIdleSync();
                }
                runOnMainSync(()->{activity.options.dismiss();app.work(()->app.importArchive(()->new ByteArrayInputStream(data),"1/1",false,0));});
                until("local songs",()->!app.busy&&app.tracks.size()>1);
                runOnMainSync(()->activity.playTracks(new java.util.ArrayList<>(app.tracks.values()),0));
                until("playing",()->app.player!=null&&app.player.ready&&app.player.playing);
                checkGraphite(activity,app);
                if(activity.tablet==null){
                    runOnMainSync(()->{prefs.edit().putBoolean("originalCover",true).apply();activity.sleeve.expand();});
                    waitForIdleSync();
                    captureSettings(activity.sleeve.dialog,"graphite-original");
                    runOnMainSync(()->{
                        android.view.View root=activity.sleeve.dialog.getWindow().getDecorView();
                        android.view.ViewGroup deck=root.findViewWithTag("cover-column");
                        if(deck.getWidth()<root.getWidth()-2)throw new AssertionError("Original cover has gutters");
                        activity.sleeve.dialog.dismiss();prefs.edit().putBoolean("originalCover",false).apply();
                    });
                }
                runOnMainSync(()->activity.startActivity(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)));
                until("background",()->!app.visible);
                until("system artwork",()->{
                    for(android.service.notification.StatusBarNotification entry:app.getSystemService(android.app.NotificationManager.class).getActiveNotifications()){
                        android.app.Notification note=entry.getNotification();
                        android.media.session.MediaSession.Token token=note.extras.getParcelable(android.app.Notification.EXTRA_MEDIA_SESSION);
                        if(token==null||note.getLargeIcon()==null)continue;
                        android.media.MediaMetadata meta=new android.media.session.MediaController(app,token).getMetadata();
                        if(meta==null)continue;
                        android.graphics.Bitmap cover=meta.getBitmap(android.media.MediaMetadata.METADATA_KEY_ALBUM_ART);
                        if(cover!=null&&cover.getWidth()==cover.getHeight()&&cover.getWidth()<=384
                            &&meta.getDescription().getIconBitmap()!=null)return true;
                    }
                    return false;
                });
                for(int m=-1;m<=2;m++){
                    int mode=m;
                    runOnMainSync(()->{
                        prefs.edit().putBoolean("overlay",mode>=0).putInt("islandMotion",Math.max(0,mode)).putInt("islandPartWave",mode+1).apply();
                        app.player.overlay();
                    });
                    SystemClock.sleep(650);
                    int[] pos=new int[2],hash=new int[2];
                    runOnMainSync(()->{
                        pos[0]=app.player.position();
                        if(mode>=0){
                            android.view.View island=app.player.overlay;
                            int[] xy=new int[2];island.getLocationOnScreen(xy);
                            if(Math.abs(2*xy[0]+island.getWidth()-app.getResources().getDisplayMetrics().widthPixels)>1)
                                throw new AssertionError("Off-center overlay");
                            hash[0]=waveHash(app.player);
                        }
                        if(mode>=0&&(app.player.overlay==null||app.player.overlay.findViewWithTag("island-wave")==null))
                            throw new AssertionError("Wave missing");
                    });
                    long start=SystemClock.elapsedRealtime(),cpu=android.os.Process.getElapsedCpuTime();
                    SystemClock.sleep(4100);
                    long used=android.os.Process.getElapsedCpuTime()-cpu,elapsed=SystemClock.elapsedRealtime()-start;
                    runOnMainSync(()->{
                        pos[1]=app.player.position();
                        if(mode>=0)hash[1]=waveHash(app.player);
                    });
                    if(mode>=0&&(hash[0]==hash[1])!=(mode==0))throw new AssertionError("Unexpected motion "+mode);
                    if(Math.abs(pos[1]-pos[0]-elapsed)>400)throw new AssertionError("Playback timing");
                    result.putString("mode"+mode,"cpu="+used+" wall="+elapsed+" playback="+(pos[1]-pos[0]));
                }
                expandOverlay(app);
                runOnMainSync(()->app.player.overlay.findViewWithTag("toggle").performClick());
                until("pause",()->!app.player.playing);
                runOnMainSync(()->app.player.overlay.findViewWithTag("toggle").performClick());
                until("resume",()->app.player.playing);
                until("collapse",()->app.player.overlay.findViewWithTag("island-wave")!=null);
                runOnMainSync(()->app.player.overlay.findViewWithTag("grip").performLongClick());
                runOnMainSync(()->app.player.overlay.findViewWithTag("hide").performClick());
                until("hide",()->app.player.overlay==null&&app.player.playing);
                runOnMainSync(()->app.player.stopSelf());
                result.putString("result","PASS 24 layouts, background playback, pause/resume, collapse and hide");
                finish(Activity.RESULT_OK,result);return;
            }
            if(fastArt){
                runOnMainSync(()->app.work(()->app.importArchive(()->new ByteArrayInputStream(data),"1/1",false,0)));
                until("songs",()->!app.busy&&app.tracks.size()>2);
                java.util.List<Maps.Track> songs=new java.util.ArrayList<>(app.tracks.values());
                songs.removeIf(song->MapArt.localPreview(app,song)==null);
                if(songs.size()<3)throw new AssertionError("Missing test art");
                runOnMainSync(()->activity.playTracks(songs,0));
                until("player",()->app.player!=null&&app.player.playing&&app.player.ready);
                for(int i=0;i<18;i++){
                    runOnMainSync(()->{
                        app.player.move(1);
                        Maps.Track selected=app.player.track;
                        android.graphics.Bitmap cached=MapArt.cached(selected);
                        if(cached==null||activity.sleeve.artwork()!=cached)throw new AssertionError("Preview missing on switch "+selected.title);
                        android.widget.ImageView mini=activity.sleeve.miniImage();
                        activity.sleeve.bindMini(mini);
                        if(((android.graphics.drawable.BitmapDrawable)mini.getDrawable()).getBitmap()!=cached)
                            throw new AssertionError("Wrong mini image");
                    });
                    SystemClock.sleep(55);
                }
                until("settled",()->app.player.ready&&app.player.playing);
                SystemClock.sleep(700);
                android.graphics.Bitmap expected=MapArt.cover(app,app.player.track,true);
                runOnMainSync(()->{
                    if(expected==null||!expected.sameAs(activity.sleeve.artwork()))throw new AssertionError("Stale full image");
                });
                result.putString("result","PASS 18 fast switches, mini preview, final poster "+(activity.tablet==null?"phone":"tablet"));
                finish(Activity.RESULT_OK,result);return;
            }
            if(playlistCheck){
                runOnMainSync(()->app.work(()->app.importArchive(()->new ByteArrayInputStream(data),"1/1",false,0)));
                until("local songs",()->!app.busy&&app.tracks.size()>1);
                java.util.List<Maps.Track> songs=new java.util.ArrayList<>(app.tracks.values());
                runOnMainSync(()->app.addImported(0,"Loop",java.util.Arrays.asList(songs.get(1),songs.get(0))));
                until("playlist",()->!app.busy&&app.rows.size()==2&&app.selected>0);
                if(!songs.get(1).file.equals(app.rows.get(0).file))throw new AssertionError("Order");
                runOnMainSync(()->app.home.playTracks(app.rows,1));
                until("last track",()->app.player!=null&&app.player.playing&&app.player.ready);
                runOnMainSync(()->{
                    app.player.shuffle=true;app.player.cycleRepeat();
                    if(!app.player.repeatAll||app.player.shuffle)throw new AssertionError("Ordered mode");
                    app.player.seek(app.player.duration()-200);
                });
                until("wrap",()->app.player!=null&&app.player.ready&&app.player.playing&&songs.get(1).file.equals(app.player.track.file));
                result.putString("result","PASS ordered playlist wrap");finish(Activity.RESULT_OK,result);return;
            }
            if(showUpdate){
                runOnMainSync(()->app.work(()->app.importArchive(()->new ByteArrayInputStream(data),"1/1",false,0)));
                until("update library",()->!app.busy&&!app.tracks.isEmpty()&&app.home.hasWindowFocus());
                runOnMainSync(()->{
                    app.update=MobileUpdate.newer("osu-wave-android-v2.1-preview22-79.apk","v2.1-preview22",78);
                    app.home.showUpdate();
                });
                capture("update-banner");
                runOnMainSync(()->{
                    android.view.View v=app.home.getWindow().getDecorView();
                    java.util.ArrayList<android.view.View> links=new java.util.ArrayList<>();
                    for(String name:new String[]{"Telegram · @osuwave","TikTok · @osuwaveuwu",Words.t(R.string.hide_version)})
                        v.findViewsWithText(links,name,android.view.View.FIND_VIEWS_WITH_CONTENT_DESCRIPTION);
                    if(links.size()!=3)throw new AssertionError("Missing header buttons");
                    for(android.view.View link:links)if(!link.isShown()||!link.isClickable()||link.getWidth()==0)
                        throw new AssertionError("Inactive control "+link.getContentDescription());
                    links.get(2).performClick();
                    if(app.update!=null||prefs.getInt("hiddenBuild",0)!=79)throw new AssertionError("Dismiss update");
                    prefs.edit().remove("hiddenBuild").apply();
                });
                capture("social-library");
                runOnMainSync(()->{
                    android.view.View root=app.home.getWindow().getDecorView();
                    root.findViewWithTag("filter-0").performClick();
                    root.findViewWithTag(Integer.valueOf(8)).performClick();
                    if(app.home.firstPlayable()==null || (app.home.firstPlayable().modes&8)==0)
                        throw new AssertionError("mania did not match");
                });
                capture("mode-mania");
                runOnMainSync(()->{
                    android.view.View root=app.home.getWindow().getDecorView();
                    for(int bit:new int[]{1,2,4,8}){
                        root.findViewWithTag(Integer.valueOf(bit)).performClick();
                        if(app.home.firstPlayable()==null || (app.home.firstPlayable().modes&bit)==0)
                            throw new AssertionError("missing game mode "+bit);
                    }
                    root.findViewWithTag(Integer.valueOf(0)).performClick();
                    root.findViewWithTag("filter-0").performClick();
                });
                checkVisuals(app,prefs);
                result.putString("result","WAVE_OK");finish(Activity.RESULT_OK,result);return;
            }
            org.json.JSONArray songs = new org.json.JSONArray();
            for (int i=0;i<titles.length;i++) songs.put(new org.json.JSONObject()
                .put("title",titles[i]).put("artist",artists[i]).put("setId",73+i).put("mapId",74+i));
            byte[] playlist = new org.json.JSONObject().put("format","osu!wave-playlist").put("version",1)
                .put("name","Night Drive").put("songs",songs).toString().getBytes("UTF-8");
            runOnMainSync(() -> app.work(() -> app.playlist(() -> new ByteArrayInputStream(playlist))));
            until("playlist",() -> !app.busy && app.rows.size()==titles.length && app.index.match(app.rows.get(0))==null);
            long originalList = app.selected;
            runOnMainSync(() -> app.work(() -> app.playlist(() -> new ByteArrayInputStream(playlist))));
            until("duplicate playlist",() -> !app.busy && app.selected==originalList && app.lists.size()==1);
            org.json.JSONObject desktop = new org.json.JSONObject().put("format","osu-wave-data").put("version",1)
                .put("favorites",new org.json.JSONArray().put(songs.getJSONObject(2)))
                .put("lists",new org.json.JSONArray().put(new org.json.JSONObject().put("name","Night Drive").put("songs",songs)));
            byte[] backup = desktop.toString().getBytes("UTF-8");
            runOnMainSync(() -> app.work(() -> app.mobileFile(() -> new ByteArrayInputStream(backup),true)));
            until("desktop favorites awaiting maps",() -> !app.busy && app.lists.size()==2 && app.rows.size()==1 &&
                app.index.match(app.rows.get(0))==null);
            if(!"Избранное с ПК".equals(app.listName(app.selected))||app.listNames().contains("♥ · PC"))
                throw new AssertionError("Localized PC favorites");
            prefs.edit().putString("language","en").apply();
            Words.init(context);
            if(!"PC favorites".equals(app.listName(app.selected))||!"Night Drive".equals(app.listName(originalList)))
                throw new AssertionError("Dynamic playlist language");
            prefs.edit().putString("language","ru").apply();
            Words.init(context);
            ByteArrayOutputStream transfer = new ByteArrayOutputStream();
            try (ZipOutputStream zip = new ZipOutputStream(transfer)) {
                zip.putNextEntry(new ZipEntry("broken.osuwave"));
                zip.write("{}".getBytes("UTF-8"));
                zip.closeEntry();
                zip.putNextEntry(new ZipEntry("Lists/Night.OSUWAVE"));
                zip.write(playlist);
                zip.closeEntry();
                zip.putNextEntry(new ZipEntry("Maps/songs.osz"));
                zip.write(data);
                zip.closeEntry();
            }
            runOnMainSync(() -> app.work(() -> app.importArchive(
                () -> new ByteArrayInputStream(transfer.toByteArray()),"1/1",true,0)));
            until("relink",() -> !app.busy && app.tracks.size()==titles.length-1 &&
                app.index.match(app.rows.get(0))!=null && app.index.match(app.rows.get(titles.length-1))==null);
            until("matched desktop favorite",() -> app.liked(app.index.match(app.rows.get(2))));
            runOnMainSync(() -> app.toggleHeart(app.index.match(app.rows.get(2))));
            byte[] portable = desktop.put("format","osu!wave-library").toString().getBytes("UTF-8");
            runOnMainSync(() -> app.work(() -> {
                app.mobileFile(() -> new ByteArrayInputStream(portable),false);
                return originalList;
            }));
            until("desktop re-import keeps unlike",() -> !app.busy && app.selected==originalList &&
                app.lists.size()==2 && !app.liked(app.index.match(app.rows.get(2))));
            if(roomOnly){
                checkRoom(app);
                result.putString("wave_guest","approval, paired PC audio, manual .osz, switching songs, background and exit");
                result.putString("result","WAVE_OK");
                finish(Activity.RESULT_OK,result);
                return;
            }
            if(screensOnly){
                // Supply the same offline beatmap metadata as the design sample.
                org.json.JSONObject chart=new org.json.JSONObject().put("id",74).put("version","Insane")
                    .put("difficulty_rating",5.42).put("bpm",174);
                java.nio.file.Files.write(new File(app.getCacheDir(),"osu-meta-73").toPath(),
                    new org.json.JSONArray().put(chart).toString().getBytes("UTF-8"));
                runOnMainSync(()->app.select(0));
                until("songs",()->app.rows.size()>0&&!app.busy);
                waitForIdleSync();
                runOnMainSync(()->{
                    android.widget.ListView list=app.home.findViewById(android.R.id.list);
                    list.performItemClick(list.getChildAt(0),0,0);
                });
                until("preview playback",()->app.player!=null&&app.player.ready);
                runOnMainSync(()->{
                    for(Maps.Track t:app.tracks.values())if((t.title.equals(titles[1])||t.title.equals(titles[5]))&&!app.liked(t))app.toggleHeart(t);
                });
                java.util.List<RestorePC.Song> cloud=new java.util.ArrayList<>();
                for(int i=0;i<titles.length;i++)cloud.add(new RestorePC.Song(new org.json.JSONObject()
                    .put("title",titles[i]).put("artist",artists[i]).put("setId",i==0||i==4?73+i:350+i).put("mapId",i==0||i==4?74+i:550+i)
                    .put("bytes",4100000+i*532000).put("hash",String.format("%064x",i+1))));
                for(String style:new String[]{"Classic","Vinyl"}){
                    runOnMainSync(()->{
                        prefs.edit().putBoolean("desktopStyle",false).putBoolean("vinylStyle",style.equals("Vinyl")).apply();
                        app.home.paired=true;app.home.appearance.resume();app.home.refresh();
                    });
                    runOnMainSync(()->{
                        if(!app.liked(app.player.track))app.toggleHeart(app.player.track);
                        app.player.seek(10500);
                    });
                    capture(style+"-library");
                    if(app.home.tablet==null){
                    runOnMainSync(()->app.home.sleeve.performClick());
                    until("decoded waveform",()->new File(app.getCacheDir(),"peaks2-"+app.player.track.file).length()==Peaks.COUNT);
                    byte[] peaks=java.nio.file.Files.readAllBytes(new File(app.getCacheDir(),"peaks2-"+app.player.track.file).toPath());
                    // The fixture ramps every 16000 frames at 44.1 kHz. Compare
                    // the quiet first step with the loud seventh one by time.
                    int quiet=peaks[Peaks.COUNT/300]&255,loud=peaks[Peaks.COUNT*23/300]&255;
                    if(loud<180||quiet>loud/4)throw new AssertionError("flat waveform "+quiet+"/"+loud);
                    capture(style+"-expanded");
                    runOnMainSync(()->{
                        android.view.View root=app.home.sleeve.dialog.getWindow().getDecorView();
                        android.view.ViewGroup transport=root.findViewWithTag("playbackControls");
                        int[] xy=new int[2];
                        int[] centers=new int[5];
                        transport.getLocationInWindow(xy);
                        for(int i=0;i<5;i++){
                            android.view.View action=transport.getChildAt(i);
                            // Previous mirrors its drawable with scaleX(-1), so its
                            // transformed origin is its right edge, not its left.
                            int left=xy[0]+action.getLeft()+Math.round(action.getTranslationX());
                            if(left<0||left+action.getWidth()>root.getWidth())throw new AssertionError("Offscreen action "+i);
                            centers[i]=left+action.getWidth()/2;
                        }
                        if(Math.abs(centers[0]+centers[4]-2*centers[2])>2||
                           Math.abs(centers[1]+centers[3]-2*centers[2])>2)throw new AssertionError("Transport alignment "+java.util.Arrays.toString(centers));
                        android.view.View repeat=transport.getChildAt(4);
                        repeat.performClick();
                        if(!app.player.repeatAll||app.player.shuffle)throw new AssertionError("Repeat all");
                        repeat.performClick();
                        if(!app.player.repeatOne||app.player.repeatAll)throw new AssertionError("Repeat one");
                        repeat.performClick();
                    });
                    runOnMainSync(()->app.home.sleeve.dialog.dismiss());
                    }
                    runOnMainSync(()->app.home.design.settings());
                    capture(style+"-settings");
                    runOnMainSync(()->app.home.design.panel.dismiss());
                    runOnMainSync(()->app.home.appearance.show());
                    capture(style+"-appearance");
                    runOnMainSync(()->app.home.appearance.dialog.dismiss());
                    runOnMainSync(()->app.home.design.guide());
                    capture(style+"-guide");
                    runOnMainSync(()->app.home.design.page.dismiss());
                    Dialog[] current=new Dialog[1];
                    runOnMainSync(()->app.home.connect.open(""));
                    capture(style+"-connect");
                    sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
                    until("return from Connect",()->app.home.hasWindowFocus());
                    runOnMainSync(()->current[0]=RestorePC.choose(app.home,app,"cloud:fixture",cloud));
                    waitForIdleSync();
                    runOnMainSync(()->{
                        android.widget.ListView choices=current[0].getWindow().getDecorView().findViewWithTag("downloads");
                        choices.performItemClick(choices.getChildAt(1),1,1);
                        choices.performItemClick(choices.getChildAt(2),2,2);
                        choices.performItemClick(choices.getChildAt(3),3,3);
                    });
                    capture(style+"-downloads");
                    runOnMainSync(()->current[0].dismiss());
                }
                runOnMainSync(()->app.home.appearance.show());
                runOnMainSync(()->app.home.appearance.dialog.getWindow().getDecorView().findViewWithTag("Classic").performClick());
                until("Classic reapplied",()->app.home.appearance.dialog==null&&!app.home.design.vinyl());
                // Simulate an already signed-in test user with a locally cached avatar.
                // No token, browser, or external account is needed for this UI check.
                SharedPreferences login=app.getSharedPreferences("osu-login",0);
                if(!login.contains("id")){
                    File avatar=new File(app.getCacheDir(),"avatar-987654321.jpg");
                    try(InputStream art=app.getAssets().open("art.jpg");OutputStream out=new FileOutputStream(avatar)){
                        Maps.copy(art,out,Maps.MB);
                    }
                    try{
                        login.edit().putInt("id",987654321).putString("name","TestUser").apply();
                        runOnMainSync(()->app.home.refresh());
                        until("profile avatar",()->app.home.getWindow().getDecorView().findViewWithTag("avatar-987654321").getPaddingTop()==0);
                        capture("signed-in");
                        runOnMainSync(()->app.home.getWindow().getDecorView().findViewWithTag("avatar-987654321").performClick());
                        capture("account");
                        sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
                        until("return from profile",()->app.home.hasWindowFocus());
                    }finally{
                        login.edit().remove("id").remove("name").apply();
                        avatar.delete();
                    }
                }
                result.putString("result","WAVE_OK");finish(Activity.RESULT_OK,result);return;
            }
            // The system can recreate Home during boot. Exercise a real row on
            // the live screen, including after an explicit configuration restart.
            until("visible playlist",() -> app.home != null && app.home.hasWindowFocus());
            runOnMainSync(() -> {
                app.update = MobileUpdate.newer("osu-wave-android-v2.1-preview8-51.apk","v2.1-preview8",50);
                app.home.showUpdate();
            });
            capture("update-banner");
            runOnMainSync(() -> {
                app.update = null;
                app.home.showUpdate();
                android.widget.ListView list = app.home.findViewById(android.R.id.list);
                android.view.View toggle = app.home.getWindow().getDecorView().findViewWithTag("missingFilter");
                toggle.performClick();
                if (list.getCount()!=1) throw new AssertionError("Missing filter");
                toggle.performClick();
                if (list.getCount()!=titles.length) throw new AssertionError("Restore playlist");
            });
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
            if(app.home.tablet==null){
            runOnMainSync(()->app.home.sleeve.performClick());
            until("expanded player",()->app.home.sleeve.dialog!=null&&app.home.sleeve.dialog.isShowing());
            capture("expanded");
            runOnMainSync(()->app.home.sleeve.dialog.dismiss());
            until("dismiss player",()->app.home.sleeve.dialog==null);
            }
            for(String styleName:new String[]{"Vinyl","Classic","Wallpaper"}){
                runOnMainSync(()->app.home.getWindow().getDecorView().findViewWithTag("settingsHome").performClick());
                until("settings panel",()->app.home.design.panel!=null&&app.home.design.panel.isShowing());
                runOnMainSync(()->app.home.design.panel.getWindow().getDecorView().findViewWithTag("themes").performClick());
                until("appearance",()->app.home.appearance.dialog!=null&&app.home.appearance.dialog.isShowing());
                if(styleName.equals("Wallpaper"))break;
                runOnMainSync(()->app.home.appearance.dialog.getWindow().getDecorView().findViewWithTag(styleName).performClick());
                until(styleName,()->app.home.appearance.dialog==null&&app.home.design.vinyl()==styleName.equals("Vinyl"));
            }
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
            until("settings",() -> {
                Capsule style=new Capsule(app);
                return style.hidden && style.size==0 && style.theme==3
                    && app.getSharedPreferences("wave",0).getBoolean("overlay",false);
            });
            choose(app,R.string.inside);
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
            runOnMainSync(()->app.player.fullIsland());
            runOnMainSync(()->app.player.overlay.findViewWithTag("heart").performClick());
            until("remove like in overlay",()->!app.liked(app.player.track));
            runOnMainSync(()->app.player.overlay.findViewWithTag("heart").performClick());
            until("add like in overlay",()->app.liked(app.player.track));
            until("background audio",() -> app.player!=null && app.player.position()>5100);
            sample(app,"overlay",result);
            expandOverlay(app);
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
            runOnMainSync(()->app.player.fullIsland());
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
