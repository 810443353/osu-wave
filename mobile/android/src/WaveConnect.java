package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.Intent;
import android.media.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import android.text.*;
import java.util.*;
import java.io.*;
import java.security.SecureRandom;
import org.json.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;
import static com.tohrumeow.osuwave.preview.Maps.*;

final class WaveConnect {
    static final class Item {
        final int id;
        final boolean chunks;
        volatile int bytes,length;
        synchronized void prepare(ConnectLink link)throws Exception{
            if(length>0)return;
            JSONObject info=new JSONObject(new String(link.read("/prepare/"+id,512),"UTF-8"));
            int size=info.getInt("bytes"),n=info.getInt("length");
            if(size<=0||size>192*MB||n<=0||n>128*MB)throw new IOException();
            if(info.optInt("wave")==Peaks.COUNT)try{
                byte[] values=link.read("/wave/"+id,Peaks.COUNT);
                if(values.length==Peaks.COUNT)stream.waveform=values;
            }catch(IOException ignored){}
            hasCover=info.optBoolean("art");
            bytes=size;length=n;
        }
        volatile boolean hasCover;
        final Track track,stream;
        final String label;
        Item(JSONObject row)throws Exception{
            id=row.getInt("id");bytes=row.getInt("bytes");length=row.getInt("length");
            chunks=length==0;
            if(id<1||id>999999||bytes<=0||bytes>192*MB||length<0||length>128*MB)throw new IOException();
            track=new Track(row.getString("title"),row.getString("artist"),null);
            int set=row.optInt("setId"),map=row.optInt("mapId");
            track.add(set,map);
            stream=new Track(track.title,track.artist,"pc-"+set+"-"+map+(set<=0||map<=0?"-"+id:""));
            stream.remote=true;
            stream.modes=row.optInt("modes")&15;
            stream.add(set,map);
            JSONObject info=row.optJSONObject("info");
            if(info!=null){
                String name=info.optString("name","").replace('\n',' ').replace('\r',' ').trim();
                double stars=info.optDouble("stars"),bpm=info.optDouble("bpm");
                if(name.length()<=100&&stars>0&&stars<100&&bpm>0&&bpm<10000)
                    stream.chartLabel=String.format(Locale.getDefault(),"★ %.2f  · %s  \ufffc   │   %d BPM",stars,name,Math.round(bpm));
            }
            JSONArray aliases=row.optJSONArray("maps");
            if(aliases!=null&&set>0)for(int j=0;j<Math.min(aliases.length(),256);j++){
                int diff=aliases.optInt(j);
                if(diff>0)stream.add(set,diff);
            }
            label=track.artist+" — "+track.title;
        }
    }
    static final class Audio extends MediaDataSource {
        final ConnectLink link;
        final Item item;
        // MediaPlayer and the spectrum reader share a bounded set of aligned ranges.
        final android.util.LruCache<Integer,byte[]> chunks=new android.util.LruCache<>(8);
        Audio(ConnectLink link,Item item){this.link=link;this.item=item;}
        public long getSize(){return item.length;}
        void prepare()throws Exception{
            if(link.closed)throw new IOException();
            item.prepare(link);
            if(link.closed)throw new IOException();
        }
        public synchronized int readAt(long pos,byte[] buf,int start,int size)throws IOException{
            if(pos<0||pos>=item.length)return -1;
            int offset=((int)pos/262144)*262144;
            byte[] chunk=chunks.get(offset);
            if(chunk==null){
                chunk=link.read("/audio/"+item.id+"/"+offset,262144);
                if(chunk.length!=Math.min(262144,item.length-offset))throw new IOException();
                chunks.put(offset,chunk);
            }
            int n=Math.min(size,offset+chunk.length-(int)pos);
            System.arraycopy(chunk,(int)pos-offset,buf,start,n);
            return n;
        }
        public void close(){}
    }
    private Home home;
    void rotate(){
        if(incoming!=null){incoming.dismiss();incoming=null;offered="";}
        if(dialog!=null){dialog.dismiss();dialog=null;}
        main.removeCallbacks(tick);
        main.removeCallbacks(inbox);
        main.removeCallbacks(monitor);
    }
    void attach(Home next){
        home=next;
        main.postDelayed(monitor,9000);
        if(inboxEnabled)main.postDelayed(inbox,500);
    }
    private final Library app;
    private final AudioManager audio;
    private final AudioFocusRequest focus;
    private final Handler main=new Handler(Looper.getMainLooper());
    private ConnectLink link;
    // Opt in for this connection only. Never accept a path or a filename from the PC.
    private Thread sharing;
    private boolean shareV2;
    void verifyPlayback(){
        ConnectLink client=live();
        if(client==null){home.toast(t(R.string.pc_offline));return;}
        new Thread(()->{
            boolean online;
            try{client.read("/version",16);online=true;}catch(Exception error){online=false;}
            boolean reachable=online;
            main.post(()->{
                if(client!=live())return;
                if(!reachable)close();
                if(app.home==home)home.toast(t(reachable?R.string.audio_failed:R.string.pc_offline));
            });
        },"pc-playback-check").start();
    }
    private void startSharing(){
        ConnectLink client=live();
        if(client==null||client.peer!=null){home.toast(t(R.string.link_error));return;}
        boolean fast=shareV2;
        sharing=new Thread(()->shareLoop(client,fast),"connect-phone-library");
        sharing.start();
    }
    private void shareLoop(ConnectLink client,boolean fast){
        Thread owner=Thread.currentThread();
        boolean failed=false;
        try{
            Map<String,Track> published=null;
            List<File> files=new ArrayList<>();
            List<Track> artwork=new ArrayList<>();
            while(!client.closed&&!owner.isInterrupted()){
                Map<String,Track> current=app.tracks;
                // Selecting a playlist reloads the same files into a fresh map.
                // Keep the live request IDs stable while only the view changes.
                if(current!=published&&published!=null&&current.keySet().equals(published.keySet()))published=current;
                if(current!=published){
                    files.clear();artwork.clear();
                    JSONArray rows=new JSONArray();
                    File dir=app.getDir("music",0);
                    for(Track song:current.values()){
                        if(song.remote||song.file==null||!song.file.matches("[a-f0-9]{64}"))continue;
                        File file=new File(dir,song.file);
                        if(!file.isFile()||file.length()==0||file.length()>128L*MB)continue;
                        JSONObject row=new JSONObject().put("title",song.title).put("artist",song.artist).put("modes",song.modes);
                        if(!song.ids.isEmpty()){
                            Map.Entry<Integer,Set<Integer>> first=song.ids.entrySet().iterator().next();
                            row.put("setId",first.getKey());
                            if(!first.getValue().isEmpty())row.put("mapId",first.getValue().iterator().next());
                        }
                        rows.put(row);files.add(file);artwork.add(song);
                        if(files.size()>=50000)break;
                    }
                    byte[] data=rows.toString().getBytes("UTF-8");
                    if(data.length>12*MB)throw new IOException();
                    client.upload("/device/catalog",new ByteArrayInputStream(data),data.length);
                    published=current;
                }
                String cmd=client.upload(fast?"/device/wait":"/device/poll",new ByteArrayInputStream(new byte[0]),0);
                if(cmd.equals("refresh")){published=null;continue;}
                if(cmd.equals("idle")){if(!fast)Thread.sleep(1500);continue;}
                if(fast&&cmd.matches("art/[a-f0-9]{48}/[0-9]{1,5}(,[0-9]{1,5}){0,5}")){
                    JSONArray images=new JSONArray();
                    for(String id:cmd.substring(53).split(","))images.put(MapArt.thumbnail(app,artwork.get(Integer.parseInt(id))));
                    byte[] data=images.toString().getBytes("UTF-8");
                    try{client.upload("/device/art/"+cmd.substring(4,52),new ByteArrayInputStream(data),data.length);}
                    catch(IOException skipped){if(client.closed)return;}
                    continue;
                }
                if(!cmd.matches("[a-f0-9]{48}/[0-9]{1,5}"))throw new IOException();
                File song=files.get(Integer.parseInt(cmd.substring(49)));
                try(InputStream in=new FileInputStream(song)){
                    client.upload("/device/audio/"+cmd.substring(0,48),in,song.length());
                }catch(IOException skipped){
                    if(!client.closed&&!owner.isInterrupted())Thread.sleep(500);
                }
            }
        }catch(InterruptedException stopped){
            // Connect closed.
        }catch(Exception error){failed=!client.closed&&!owner.isInterrupted();}
        finally{
            Thread.interrupted();
            if(!client.closed)try{client.upload("/device/stop",new ByteArrayInputStream(new byte[0]),0);}catch(IOException ignored){}
            boolean warn=failed;
            main.post(()->{
                if(sharing!=owner)return;
                sharing=null;
                if(app.home==home)home.refresh();
                if(warn)main.postDelayed(()->{
                    if(app.home==home&&client==live()&&sharing==null&&shareV2&&client.local&&client.peer==null)startSharing();
                },10000);
            });
        }
    }
    private ConnectLink restoring;
    private boolean paused;
    private int backoff=3000;
    private final Runnable reconnect=new Runnable(){
        public void run(){
            if(app.home!=home||!app.visible||home.isFinishing())return;
            main.postDelayed(this,backoff);
            if(paused||link!=null||restoring!=null||app.activeRoom!=null||app.busy||
                (dialog!=null&&dialog.isShowing()))return;
            JSONObject saved=PairedPC.read(home);
            if(saved==null||(saved.optInt("owner")!=0&&saved.optInt("owner")!=profile()))return;
            // Background retries stay on the pinned LAN endpoint. No relay or discovery.
            final ConnectLink client;
            try{client=new ConnectLink(saved.getString("url"));}catch(Exception invalid){return;}
            client.quick=true;
            restoring=client;
            backoff=Math.min(30000,backoff*2);
            new Thread(()->{
                try{
                    client.pair(null);
                    main.post(()->{
                        if(restoring!=client)return;
                        restoring=null;
                        if(link!=null||app.home!=home||app.activeRoom!=null||!paired()||paused||
                            (dialog!=null&&dialog.isShowing())){client.closed=true;return;}
                        link=client;
                        new Thread(()->{
                            try{fetchList(client,true,true);}
                            catch(Exception offline){main.post(()->{if(link==client)close();});}
                        },"pc-auto-catalog").start();
                    });
                }catch(Exception offline){main.post(()->{if(restoring==client)restoring=null;});}
            },"pc-auto-resume").start();
        }
    };
    void visible(boolean shown){
        main.removeCallbacks(reconnect);
        if(shown){backoff=3000;main.postDelayed(reconnect,900);}
        else cancelRestore();
    }
    private void cancelRestore(){
        if(restoring!=null)restoring.closed=true;
        restoring=null;
    }
    String pcSummary(){return live()==null?"":link.host+" · "+sources.size();}

    private Dialog dialog;
    private MediaPlayer player;
    private TextView status,restoreStatus,position;
    private LinearLayout playbackBar;
    private ImageButton toggle;
    private String restoreProgress="";
    private SeekBar seek;
    private CheckBox control;
    private boolean ready,drag;
    private int rev,epoch,playID,version,retries;
    private long lastControl;
    private boolean syncing,preparing;
    private float volume=1;
    private final Map<Integer,Item> songs=new LinkedHashMap<>();
    private Map<String,Item> sources=Collections.emptyMap();
    private Index catalog;
    private int missed;
    private Dialog incoming;
    private boolean inboxEnabled,checkingInbox;
    private String offered="";
    private final Runnable inbox=new Runnable(){
        public void run(){
            ConnectLink client=live();
            if(client==null||!inboxEnabled)return;
            main.postDelayed(this,3500);
            if(!app.visible||app.busy||checkingInbox||incoming!=null)return;
            checkingInbox=true;
            new Thread(()->{
                try{
                    JSONObject data=new JSONObject(new String(client.read("/inbox",512*1024),"UTF-8"));
                    String id=data.optString("id");
                    if(!id.matches("[0-9a-f]{24}"))return;
                    JSONArray parts=data.getJSONArray("sizes");
                    if(parts.length()<1||parts.length()>50000)return;
                    int[] sizes=new int[parts.length()];
                    long total=0,largest=0;
                    for(int i=0;i<sizes.length;i++){
                        int n=parts.getInt(i);
                        if(n<1||n>200*MB)return;
                        total+=n;largest=Math.max(largest,n);sizes[i]=n;
                    }
                    String detail=Words.tracks(data.getInt("tracks"))+" · "+size(total);
                    long required=total+2*largest+RESERVE;
                    main.post(()->{
                        if(client!=live()||!app.visible||app.busy||offered.equals(id)||app.home!=home)return;
                        offered=id;
                        String route="/inbox/"+id;
                        if(home.getCacheDir().getUsableSpace()<required){
                            home.toast(t(R.string.low_space));respond(client,route,"failed");return;
                        }
                        incoming=new AlertDialog.Builder(home).setTitle(t(R.string.incoming_music)).setMessage(detail)
                            .setNegativeButton(t(R.string.cancel),(d,w)->respond(client,route,"declined"))
                            .setOnCancelListener(d->respond(client,route,"declined"))
                            .setPositiveButton(t(R.string.import_action),(d,w)->{
                                if(client==live()){
                                    if(dialog!=null)dialog.dismiss();
                                    app.receiveTransfer(client,route,sizes);
                                }
                            }).setOnDismissListener(d->incoming=null).show();
                    });
                }catch(Exception ignored){}
                finally{main.post(()->{if(live()==client)checkingInbox=false;});}
            },"wave-inbox").start();
        }
    };
    private void respond(ConnectLink client,String route,String result){
        new Thread(()->{try{client.read(route+"/"+result,16);}catch(IOException ignored){}},"wave-reply").start();
    }
    private final Runnable monitor=new Runnable(){
        public void run(){
            if(live()==null)return;
            if(app.visible&&!syncing)updateList();
            main.postDelayed(this,9000);
        }
    };
    private boolean backgrounds,fetchingBG;
    private Runnable pendingBG;
    private final Set<String> missedBG=new HashSet<>();
    void refreshBackground(){refreshBackground(false);}
    private boolean automaticBG(){return app.getSharedPreferences("wave",0).getBoolean("autoBG",true);}
    void refreshBackground(boolean manual){
        if(pendingBG!=null)main.removeCallbacks(pendingBG);
        ConnectLink client=live();
        Track row=app.player==null?null:app.player.track;
        if(!manual&&!automaticBG())return;
        if(!backgrounds||client==null||!client.local||client.peer!=null||row==null||row.remote||
            row.file==null||!row.file.matches("[a-f0-9]{64}")||(!manual&&missedBG.contains(row.file))){
            if(manual)home.toast(t(R.string.bg_missing));
            return;
        }
        int snapshot=version;
        main.postDelayed(pendingBG=()->{
            if(client!=live()||snapshot!=version||app.player==null||app.player.track!=row)return;
            if(fetchingBG){main.postDelayed(pendingBG,500);return;}
            Track match=match(row);
            Item item=match==null?null:sources.get(match.file);
            int set=MapArt.set(row),map=MapArt.map(row);
            if(item==null||set<=0||map<=0||!item.stream.ids.containsKey(set)||!item.stream.ids.get(set).contains(map)){
                if(manual)home.toast(t(R.string.bg_missing));
                return;
            }
            fetchingBG=true;
            new Thread(()->{
                android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
                File part=null;
                boolean saved=false;
                try{
                    File dir=app.getDir("music",0);
                    if(Library.background(dir,row.file)!=null){saved=true;return;}
                    if(dir.getUsableSpace()<48L*MB)return;
                    part=File.createTempFile("bg-",".part",dir);
                    try(OutputStream out=new FileOutputStream(part)){
                        client.fetch("/background/"+snapshot+"/"+item.id,out,12*MB);
                    }
                    saved=!client.closed&&(manual||automaticBG())&&Library.adoptBackground(dir,row.file,part);
                    if(saved)main.post(()->{
                        Home h=app.home;
                        if(h!=null&&h.sleeve!=null&&app.player!=null&&app.player.track==row)h.sleeve.reloadCover(app.player);
                    });
                    else main.post(()->{if(snapshot==version&&client==live())missedBG.add(row.file);});
                }catch(IOException|RuntimeException ignored){
                    // Older or unavailable PCs must never interrupt local playback.
                }finally{
                    if(part!=null)part.delete();
                    boolean success=saved;
                    main.post(()->{
                        fetchingBG=false;
                        if(manual&&app.home!=null)app.home.toast(t(success?R.string.bg_saved:R.string.bg_missing));
                    });
                }
            },"connect-background").start();
        },manual?0:1200);
    }
    Track match(Track row){
        if(catalog==null)return null;
        if(row.remote&&!row.file.startsWith("account-"))return catalog.tracks.get(row.file);
        return catalog.recording(row);
    }
    Collection<Track> entries(){return catalog==null?Collections.emptyList():catalog.tracks.values();}
    Audio source(Track row){
        Item song=sources.get(row.file);
        return song==null||live()==null?null:new Audio(link,song);
    }
    void save(Track row){
        Item song=sources.get(row.file);
        if(song!=null)download(Collections.singletonList(song));
    }
    private final List<List<Item>> groups=new ArrayList<>();
    private final List<Item> shown=new ArrayList<>();
    private BaseAdapter rows;
    private EditText search;
    private Spinner filter;
    private final Set<Integer> hearts=new HashSet<>();

    WaveConnect(Home home,Library app){
        this.home=home;this.app=app;
        audio=home.getSystemService(AudioManager.class);
        focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setOnAudioFocusChangeListener(change->{
                if(change<0 && player!=null){
                    if(control!=null)control.setChecked(false);
                    stop();
                }
            }).build();
    }
    Object mediaToken(){return player;}
    Track streamingTrack(){return current==null?null:current.track;}
    int mediaLength(){return player.getDuration();}
    int mediaPosition(){return player.getCurrentPosition();}
    ConnectLink live(){return titles==null?null:link;}
    int songId(Track track){
        if(current!=null&&current.track==track)return current.id;
        for(Item item:songs.values()){
            for(Map.Entry<Integer,Set<Integer>> group:track.ids.entrySet()){
                Set<Integer> ids=item.track.ids.get(group.getKey());
                if(ids!=null&&group.getValue().stream().anyMatch(id->id>0&&ids.contains(id)))return item.id;
            }
        }
        return 0;
    }
    boolean audible(){return ready&&player!=null&&player.isPlaying();}
    void publish(){
        updateControls();
        app.listening.wake();
        if(app.stream==this&&current!=null)home.streaming(current.track,audible());
        if(app.stream==this&&app.streamService!=null&&current!=null){
            app.streamService.show(current,audible(),!ready,ready?player.getCurrentPosition():desired,ready?player.getDuration():0);
        }
    }
    void endPlayback(){
        if(control!=null)control.setChecked(false);
        stop();
    }
    void mediaCommand(boolean on){
        if(control!=null&&control.isChecked()){
            if(!on)endPlayback();
            return;
        }
        start=on;
        if(ready){if(on)startAudio();else if(audible())player.pause();}
        publish();
    }
    private void startAudio(){
        if(audio.requestAudioFocus(focus)==AudioManager.AUDIOFOCUS_REQUEST_GRANTED)player.start();
    }
    private NearbyPC searchPC;
    boolean signingIn;
    private int profile(){
        JSONObject user=app.login.profile();
        return user==null?0:user.optInt("id");
    }
    void signedIn(String message){
        signingIn=false;
        if(profile()>0)open("");else home.toast(message);
    }
    private void findPC(){
        close();
        searchPC=new NearbyPC(home,profile(),invite->{
            dialog.dismiss();
            if(invite==null)new AlertDialog.Builder(home).setTitle(t(R.string.pc_music)).setMessage(t(R.string.pc_guide))
                .setPositiveButton(t(R.string.pc_music),(d,w)->findPC())
                .setNeutralButton(t(R.string.pc_qr),(d,w)->paste(""))
                .setNegativeButton(t(R.string.pc_profile),(d,w)->open("")).show();
            else pair(invite);
        });
        dialog=new AlertDialog.Builder(home).setTitle(t(R.string.pc_music)).setMessage(t(R.string.pc_guide))
            .setNegativeButton(t(R.string.cancel),(d,w)->close()).setOnCancelListener(d->close()).show();
        searchPC.start();
    }
    void open(String invitation){
        cancelRestore();
        if(app.activeRoom!=null){home.toast(t(R.string.leave));return;}
        if(link!=null&&invitation.isEmpty()){if(dialog==null||!dialog.isShowing())browse();return;}
        if(!invitation.isEmpty()){paste(invitation);return;}
        JSONObject saved=PairedPC.read(home);
        boolean known=saved!=null&&(saved.optInt("owner")==0||saved.optInt("owner")==profile());
        List<String> options=new ArrayList<>();
        List<Runnable> actions=new ArrayList<>();
        if(!known){options.add(t(R.string.pc_qr));actions.add(this::qr);}
        if(known||profile()>0){
            options.add(t(known?R.string.stream_pc:R.string.pc_find));
            actions.add(this::listen);
        }
        if(known){options.add(t(R.string.pc_qr));actions.add(this::qr);}
        if(profile()>0){
            options.add(t(R.string.cloud_music));
            actions.add(this::cloud);
        }
        if(known&&RestorePC.available(app)){
            options.add(t(R.string.pc_restore));
            actions.add(()->RestorePC.open(home,app));
        }
        if(profile()>0){
            options.add(t(R.string.pc_profile));
            actions.add(()->new ProfileMusic(home,app).open(profile()));
        }else{
            options.add(t(R.string.sign_in));
            actions.add(()->{signingIn=true;app.login.start();});
        }
        options.add(t(R.string.pc_discover));
        actions.add(()->ProfileMusic.site(home,0));
        if(saved!=null){
            options.add(t(R.string.pc_forget));
            actions.add(()->new AlertDialog.Builder(home).setTitle(t(R.string.pc_forget))
                .setNegativeButton(t(R.string.cancel),null).setPositiveButton(t(R.string.pc_forget),(d,w)->{
                    PairedPC.forget(home);home.refreshPairing();home.refresh();
                }).show());
        }
        dialog=WaveUI.hub(home,profile()>0?app.login.profile().optString("username"):"",profile(),options,actions);
    }
    private void resume(JSONObject saved){
        String url=saved.optString("url"),remote=saved.optString("remote");
        Runnable direct=()->connect(url,"P2P",null);
        connect(url,"",remote.isEmpty()?direct:()->connect(url,remote,direct));
    }
    boolean paired(){
        JSONObject saved=PairedPC.read(home);
        return saved!=null&&(saved.optInt("owner")==0||saved.optInt("owner")==profile());
    }
    void manual(){paste("");}
    void qr(){
        if(app.activeRoom!=null){home.toast(t(R.string.leave));return;}
        if(link!=null){open("");return;}
        home.startActivityForResult(new Intent(home,ConnectScanner.class),42);
    }
    void scanned(String invite){
        if(app.activeRoom==null&&link==null)pair(invite);
    }
    void cloud(){
        if(profile()>0)RestorePC.open(home,app,true);
        else{signingIn=true;app.login.start();}
    }
    private void paste(String invitation){
        EditText input=new EditText(home);
        input.setHint("osuwave://connect/…");
        input.setSingleLine();
        input.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_VARIATION_PASSWORD);
        input.setText(invitation);
        new AlertDialog.Builder(home).setTitle("osu!wave Connect").setMessage(t(R.string.pc_guide)+"\n"+t(R.string.link_hint))
            .setView(input).setNegativeButton(t(R.string.cancel),null)
            .setPositiveButton("Connect",(d,w)->pair(input.getText().toString().trim())).show();
    }
    private void pair(String invite){connect(invite,null,null);}
    private void connect(String invite,String remote,Runnable fallback){
        final ConnectLink client;
        boolean direct="P2P".equals(remote);
        try{
            client=new ConnectLink(invite,false,direct||remote==null?"":remote);
            client.quick=fallback!=null;
            if(direct)client.peer=new DirectPC(home);
        }catch(Exception bad){home.toast(t(R.string.link_error));return;}
        close();
        paused=false;
        link=client;
        String code=remote!=null?null:String.valueOf(new SecureRandom().nextInt(900000)+100000);
        dialog=new AlertDialog.Builder(home).setTitle(code==null?t(R.string.pc_music)+"…":code)
            .setMessage(code==null?"":client.fingerprint.substring(0,12)+"\n"+t(R.string.link_confirm)+"\n"+t(R.string.pc_bidirectional)).setNegativeButton(t(R.string.cancel),(d,w)->close())
            .setOnCancelListener(d->close()).show();
        new Thread(()->{
            try{
                client.pair(code);
                if(code!=null&&!client.closed){
                    main.post(()->{if(link==client&&dialog instanceof AlertDialog){
                        dialog.setTitle(t(R.string.pc_music));((AlertDialog)dialog).setMessage(t(R.string.pc_reading)+"…");
                    }});
                    JSONObject info=new JSONObject(new String(client.read("/binding",1024),"UTF-8"));
                    if(!client.closed)PairedPC.remember(home,client,info,profile());
                    main.post(()->{if(app.home==home){home.refreshPairing();home.refresh();}});
                }
                fetchList(client,true);
            }catch(Exception e){main.post(()->{if(link==client){
                close();
                if(fallback!=null)fallback.run();
                else if(direct)new AlertDialog.Builder(home).setMessage(t(R.string.pc_offline))
                    .setPositiveButton(t(R.string.pc_music),(d,w)->open(""))
                    .setNegativeButton(t(R.string.done),null).show();
                else home.toast(t(R.string.link_error));
            }});}
        }).start();
    }
    private void updateList(){
        if(syncing||link==null)return;
        syncing=true;
        ConnectLink client=link;
        int previous=version;
        new Thread(()->{
            try{
                int latest=Integer.parseInt(new String(client.read("/version",16),"UTF-8"));
                if(latest!=previous)fetchList(client,false);
                main.post(()->{if(link==client)missed=0;});
            }catch(Exception offline){main.post(()->{
                if(link==client&&++missed>=2){close();if(app.home==home)home.toast(t(R.string.pc_offline));}
            });}
            finally{main.post(()->{if(link==client)syncing=false;});}
        }).start();
    }
    private void fetchList(ConnectLink client,boolean initial)throws Exception{
        fetchList(client,initial,false);
    }
    private void fetchList(ConnectLink client,boolean initial,boolean silent)throws Exception{
        main.post(()->{if(link==client&&app.home==home)home.catalogLoading(true);});
        try{readCatalog(client,initial,silent);}
        finally{main.post(()->{if(app.home==home&&link==client)home.catalogLoading(false);});}
    }
    private void readCatalog(ConnectLink client,boolean initial,boolean silent)throws Exception{
                JSONObject data=new JSONObject(new String(client.read("/list",32*MB),"UTF-8"));
                JSONArray entries=data.getJSONArray("songs"),lists=data.getJSONArray("groups");
                Map<Integer,Item> index=new LinkedHashMap<>();
                if(entries.length()>50000||lists.length()>3001)throw new IOException();
                for(int i=0;i<entries.length();i++){
                    Item item=new Item(entries.getJSONObject(i));
                    if(index.put(item.id,item)!=null)throw new IOException();
                    if((i+1)%500==0||i+1==entries.length()){
                        int done=i+1,total=entries.length();
                        main.post(()->{if(link==client&&app.home==home)home.catalogStep(done,total);});
                    }
                }
                Map<String,Item> byFile=new LinkedHashMap<>();
                Map<String,Track> tracks=new LinkedHashMap<>();
                for(Item item:index.values()){
                    // Older desktop builds can list a stable and lazer copy of one map.
                    // Keep both transport IDs valid while showing a single library entry.
                    Item first=byFile.get(item.stream.file);
                    if(first!=null){
                        first.stream.modes|=item.stream.modes;
                        item.stream.ids.forEach((set,maps)->{for(int map:maps)first.stream.add(set,map);});
                        continue;
                    }
                    byFile.put(item.stream.file,item);
                    tracks.put(item.stream.file,item.stream);
                }
                Index lookup=new Index(tracks);
                Set<Integer> favorites=new HashSet<>();
                List<List<Item>> items=new ArrayList<>();
                List<String> names=new ArrayList<>();
                names.add(t(R.string.all_music)+" · "+byFile.size()+" · "+data.getInt("rate")+" kbps");
                items.add(new ArrayList<>(byFile.values()));
                for(int i=0;i<lists.length();i++){
                    JSONObject list=lists.getJSONObject(i);
                    JSONArray ids=list.getJSONArray("ids");
                    Set<Item> members=new LinkedHashSet<>();
                    for(int j=0;j<ids.length();j++){
                        Item item=index.get(ids.getInt(j));
                        if(item!=null)members.add(byFile.get(item.stream.file));
                    }
                    boolean liked=i==0&&list.getString("name").equals("♥");
                    if(liked)for(Item member:members)favorites.add(member.id);
                    items.add(new ArrayList<>(members));names.add(liked?t(R.string.pc_favorites):list.getString("name"));
                }
                main.post(()->{
                    if(link!=client)return;
                    version=data.optInt("version");
                    int next=version;
                    restoreProgress="";
                    if(restoreStatus!=null)restoreStatus.setText("");
                    client.snapshot=next;
                    if(next>0)new Thread(()->RestorePC.snapshot(app,client,next,value->main.post(()->{
                        if(link!=client||version!=next)return;
                        restoreProgress=value.equals("—")?t(R.string.pc_index_failed):t(R.string.pc_index)+" · "+value;
                        if(restoreStatus!=null)restoreStatus.setText(restoreProgress);
                        if(app.home==home)home.snapshotStep(restoreProgress);
                        if(value.startsWith("✓")||value.equals("—"))main.postDelayed(()->{
                            if(link==client&&version==next&&app.home==home)home.snapshotStep("");
                        },3000);
                    })),"pc-index").start();
                    hearts.clear();hearts.addAll(favorites);
                    songs.clear();groups.clear();
                    songs.putAll(index);groups.addAll(items);titles=names;
                    catalog=lookup;sources=byFile;
                    app.connectedPC=this;
                    backgrounds=data.optBoolean("backgrounds");
                    missedBG.clear();
                    refreshBackground();
                    Set<String> likedKeys=new HashSet<>();
                    for(int id:favorites){
                        Track song=index.get(id).stream,local=app.index.recording(song);
                        likedKeys.add(local==null?song.file:local.file);
                    }
                    app.desktopHearts(likedKeys);
                    if(initial){
                        backoff=3000;
                        if(!silent&&dialog!=null){dialog.dismiss();dialog=null;}
                        main.removeCallbacks(monitor);main.postDelayed(monitor,9000);
                        shareV2=data.optInt("phoneShare")==2;
                        if(shareV2&&client.local&&client.peer==null&&sharing==null)startSharing();
                        inboxEnabled=data.optBoolean("inbox");
                        if(inboxEnabled)main.post(inbox);
                    }
                    else if(dialog!=null&&dialog.isShowing()){
                        int selected=filter.getSelectedItemPosition();
                        filter.setAdapter(new ArrayAdapter<>(home,android.R.layout.simple_spinner_dropdown_item,titles));
                        if(selected>=0&&selected<titles.size())filter.setSelection(selected);
                        refresh();
                    }
                    if(app.home==home)home.catalogReady(initial&&!silent);
                });
    }
    private List<String> titles;
    void listen(){
        if(app.activeRoom!=null){home.toast(t(R.string.leave));return;}
        if(link!=null){open("");return;}
        JSONObject saved=PairedPC.read(home);
        if(saved!=null&&(saved.optInt("owner")==0||saved.optInt("owner")==profile()))resume(saved);
        else if(profile()>0)findPC();else qr();
    }
    private void updateControls(){
        if(toggle==null||control==null)return;
        boolean playing=audible();
        boolean own=ready&&!control.isChecked();
        toggle.setEnabled(own);toggle.setAlpha(own?1f:.45f);seek.setEnabled(own);
        toggle.setImageResource(playing?R.drawable.glyph_pause:R.drawable.glyph_play);
        toggle.setContentDescription(t(playing?R.string.pause:R.string.play));
        if(!ready){seek.setProgress(0);position.setText("");}
    }
    private void disconnect(){
        paused=true;
        ConnectLink session=link;
        if(session!=null)new Thread(()->{try{session.read("/disconnect",16);}catch(Exception ignored){}}).start();
        close();
    }
    private void actions(){
        if(dialog==null||!dialog.isShowing())return;
        List<String> options=new ArrayList<>(Arrays.asList(t(R.string.link_save),t(R.string.link_lists),
            (control.isChecked()?"✓  ":"")+t(R.string.link_control),t(R.string.link_end)));
        if(home.paired&&RestorePC.available(app))options.add(t(R.string.pc_restore));
        WaveUI.choices(home,t(R.string.pc_more),options,i->{
            if(link==null)return;
            if(i==0)download(shown);
            if(i==1&&!app.busy){app.fromPC(link,Collections.emptyList());dialog.dismiss();}
            if(i==2)control.toggle();
            if(i==3)disconnect();
            if(i==4){dialog.dismiss();RestorePC.open(home,app);}
        });
    }
    private void browse(){
        if(titles==null)return;
        LinearLayout content=line(home,true);
        dialog=new Dialog(home,android.R.style.Theme_Material_NoActionBar);
        WaveUI.insets(home,content,740,19);content.setBackground(home.design.surface());
        LinearLayout header=WaveUI.header(home,dialog,t(R.string.stream_pc));
        header.addView(WaveUI.icon(home,R.drawable.glyph_dots,23,WHITE,t(R.string.pc_more),this::actions),dp(home,44),dp(home,48));
        content.addView(header,-1,-2);
        TextView tip=text(home,t(R.string.stream_hint),13,MUTED);tip.setSingleLine(false);
        tip.setPadding(0,dp(home,6),0,dp(home,8));content.addView(tip,-1,-2);
        filter=new Spinner(home);
        filter.setAdapter(new ArrayAdapter<>(home,android.R.layout.simple_spinner_dropdown_item,titles));
        LinearLayout lists=line(home,false);
        lists.setBackground(bg(home,0x0cffffff,12));lists.addView(filter,stretch());
        ImageButton liked=WaveUI.icon(home,R.drawable.glyph_heart,19,PINK,t(R.string.favorites),()->{
            if(!hearts.isEmpty())filter.setSelection(filter.getSelectedItemPosition()==1?0:1);
            else home.toast(t(R.string.no_hearts));
        });
        liked.setContentDescription(t(R.string.favorites));lists.addView(liked,dp(home,48),dp(home,48));
        content.addView(lists,-1,-2);
        content.addView(new Space(home),1,dp(home,8));
        search=new EditText(home);search.setSingleLine();search.setHint(t(R.string.search));
        WaveUI.search(home,search);content.addView(search,-1,dp(home,46));
        ListView list=new ListView(home);
        list.setDivider(null);
        rows=new BaseAdapter(){
            public int getCount(){return shown.size();}
            public Item getItem(int i){return shown.get(i);}
            public long getItemId(int i){return getItem(i).id;}
            public View getView(int i,View recycled,ViewGroup parent){
                LinearLayout row=(LinearLayout)recycled;
                if(row==null){
                    row=line(home,false);row.setMinimumHeight(dp(home,64));
                    ImageView art=new ImageView(home);
                    art.setBackground(bg(home,PANEL,8));art.setClipToOutline(true);
                    art.setScaleType(ImageView.ScaleType.CENTER_CROP);
                    row.addView(art,dp(home,44),dp(home,44));
                    LinearLayout title=labels(home,"","");
                    title.setPadding(dp(home,10),0,0,0);row.addView(title,stretch());
                    row.addView(text(home,"",20,PINK),dp(home,46),dp(home,50));
                    row.addView(home.mapButton(),dp(home,44),dp(home,36));
                }
                Track t=getItem(i).stream,local=app.index.recording(t);
                home.thumbnail((ImageView)row.getChildAt(0),local==null?t:local,t.title);
                LinearLayout title=(LinearLayout)row.getChildAt(1);
                ((TextView)title.getChildAt(0)).setText(t.title);
                ((TextView)title.getChildAt(1)).setText(t.artist);
                TextView save=(TextView)row.getChildAt(2);
                save.setCompoundDrawables(WaveUI.glyph(home,local==null?R.drawable.glyph_import:R.drawable.glyph_check,20,local==null?PINK:MUTED),null,null,null);
                save.setPadding(dp(home,13),0,dp(home,13),0);
                Item song=getItem(i);
                int set=MapArt.set(t);
                save.setOnClickListener(v->{if(local==null)download(Collections.singletonList(song));});
                save.setContentDescription(local==null?t(R.string.pc_saveone)+" · "+t(R.string.from_pc):t(R.string.pc_on_device));
                View site=row.getChildAt(3);
                site.setVisibility(set>0?View.VISIBLE:View.GONE);
                site.setContentDescription(t(R.string.osz_site)+" · "+t.title);
                site.setOnClickListener(v->{dialog.dismiss();home.officialMap(set);});
                save.setFocusable(false);
                boolean playing=app.stream==WaveConnect.this&&current!=null&&current.id==song.id||
                    app.stream==null&&app.player!=null&&app.player.track==(local==null?t:local);
                row.setBackground(playing?WaveUI.choice(home,true,12):null);
                ((TextView)title.getChildAt(0)).setTextColor(playing?PINK:WHITE);
                return row;
            }
        };
        list.setAdapter(rows);
        list.setPadding(0,dp(home,6),0,dp(home,6));list.setVerticalScrollBarEnabled(false);
        content.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        TextView empty=text(home,t(R.string.pc_no_results),14,MUTED);
        empty.setGravity(Gravity.CENTER);empty.setSingleLine(false);
        content.addView(empty,new LinearLayout.LayoutParams(-1,0,1));list.setEmptyView(empty);

        LinearLayout transport=line(home,false);transport.setGravity(Gravity.CENTER_VERTICAL);
        transport.setBackground(WaveUI.panel(home,16));
        int pad=dp(home,10);transport.setPadding(pad,dp(home,6),pad,dp(home,6));
        toggle=WaveUI.icon(home,R.drawable.glyph_play,20,0xff21151d,t(R.string.play),()->{
            if(ready&&!control.isChecked())mediaCommand(!audible());
        });
        toggle.setBackground(bg(home,WHITE,23));transport.addView(toggle,dp(home,44),dp(home,44));
        LinearLayout timeline=line(home,true);
        timeline.setPadding(pad,0,0,0);
        LinearLayout labels=line(home,false);
        status=text(home,"",13,WHITE);status.setTypeface(face(home,true));labels.addView(status,stretch());
        position=text(home,"",11,MUTED);position.setPadding(dp(home,5),0,0,0);labels.addView(position,-2,-2);
        timeline.addView(labels,-1,-2);
        seek=new SeekBar(home);
        android.content.res.ColorStateList tint=android.content.res.ColorStateList.valueOf(PINK);
        seek.setThumbTintList(tint);seek.setProgressTintList(tint);seek.setPadding(pad,0,pad,0);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onProgressChanged(SeekBar s,int n,boolean user){if(user)position.setText(stamp(n));}
            public void onStartTrackingTouch(SeekBar s){drag=true;}
            public void onStopTrackingTouch(SeekBar s){drag=false;if(ready&&!control.isChecked())player.seekTo(s.getProgress());}
        });
        timeline.addView(seek,-1,dp(home,30));transport.addView(timeline,stretch());
        content.addView(transport,-1,-2);
        transport.setVisibility(app.stream==this?View.VISIBLE:View.GONE);
        playbackBar=transport;

        LinearLayout buttons=line(home,false);
        buttons.setPadding(0,pad,0,pad);
        TextView save=home.button(t(R.string.pc_saveone)+" · "+t(R.string.from_pc),()->download(shown));
        WaveUI.select(save,true,14);
        save.setCompoundDrawables(WaveUI.glyph(home,R.drawable.glyph_import,18,0xff21151d),null,null,null);
        save.setCompoundDrawablePadding(dp(home,6));save.setSingleLine(false);save.setPadding(pad,0,pad,0);
        buttons.addView(save,stretch());
        TextView keep=home.button(t(R.string.link_lists),()->{
            if(!app.busy){app.fromPC(link,Collections.emptyList());dialog.dismiss();}
        });
        keep.setTextColor(WHITE);keep.setSingleLine(false);keep.setPadding(pad,0,pad,0);
        WaveUI.select(keep,false,14);
        LinearLayout.LayoutParams keepParams=stretch();keepParams.leftMargin=pad;
        buttons.addView(keep,keepParams);
        content.addView(buttons,-1,-2);
        restoreStatus=text(home,restoreProgress,12,MUTED);
        restoreStatus.setSingleLine(false);restoreStatus.setGravity(Gravity.CENTER);
        content.addView(restoreStatus,-1,-2);
        control=new CheckBox(home);control.setText(t(R.string.link_control));control.setTypeface(face(home,false));
        control.setTextSize(14);control.setMinHeight(dp(home,46));control.setButtonTintList(tint);
        content.addView(control,-1,-2);
        // Keep tracks reachable when a keyboard or a split window takes up most of the height.
        content.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            int available=b-t-v.getPaddingTop()-v.getPaddingBottom();
            tip.setVisibility(available>dp(home,530)?View.VISIBLE:View.GONE);
            restoreStatus.setVisibility(available>dp(home,470)?View.VISIBLE:View.GONE);
            buttons.setVisibility(available>dp(home,420)?View.VISIBLE:View.GONE);
            lists.setVisibility(available>dp(home,375)?View.VISIBLE:View.GONE);
            control.setVisibility(available>dp(home,330)?View.VISIBLE:View.GONE);
        });
        updateControls();
        control.setOnCheckedChangeListener((b,on)->{
            epoch++;stop();seek.setEnabled(!on);rev=0;volume=1;retries=0;lastControl=SystemClock.elapsedRealtime();
            updateControls();if(on)poll(epoch);
        });
        list.setOnItemClickListener((v,row,i,id)->{
            control.setChecked(false);
            List<Track> selection=new ArrayList<>(shown.size());
            for(Item song:shown)selection.add(song.stream);
            dialog.dismiss();
            home.playTracks(selection,i);
        });
        list.setOnItemLongClickListener((v,row,i,id)->{download(Collections.singletonList(shown.get(i)));return true;});
        filter.setOnItemSelectedListener(new AdapterView.OnItemSelectedListener(){
            public void onItemSelected(AdapterView<?> v,View child,int pos,long id){
                liked.setImageResource(!hearts.isEmpty()&&pos==1?R.drawable.glyph_liked:R.drawable.glyph_heart);
                if(child instanceof TextView){
                    TextView text=(TextView)child;text.setTextSize(14);text.setTypeface(face(home,true));
                    text.setSingleLine(true);text.setEllipsize(TextUtils.TruncateAt.END);
                }
                refresh();
            }
            public void onNothingSelected(AdapterView<?> v){}
        });
        search.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(Editable s){refresh();}
        });
        dialog.setContentView(content);
        dialog.setOnDismissListener(d->{
            if(dialog!=d)return;
            epoch++;main.removeCallbacks(tick);
            if(control.isChecked())stop();
        });
        if(current!=null&&app.stream==this){
            status.setText(current.label);
            if(ready){seek.setMax(player.getDuration());seek.setProgress(player.getCurrentPosition());}
        }
        dialog.show();
        dialog.getWindow().setLayout(-1,-1);
        dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        refresh();main.post(tick);
    }
    private void refresh(){
        if(groups.isEmpty())return;
        String q=search.getText().toString().trim().toLowerCase(Locale.ROOT);
        shown.clear();
        int selected=Math.min(groups.size()-1,Math.max(0,filter.getSelectedItemPosition()));
        for(Item item:groups.get(selected)){
            if(!item.label.toLowerCase(Locale.ROOT).contains(q))continue;
            shown.add(item);
        }
        rows.notifyDataSetChanged();
    }
    private String size(long n){return ((n+MB-1)/MB)+" MiB";}
    private void download(List<Item> items){
        if(app.busy){home.toast(t(R.string.loading));return;}
        Set<Item> batch=new LinkedHashSet<>();
        long bytes=0,largest=0;
        for(Item s:items)if(app.index.recording(s.stream)==null&&batch.add(s)){
            bytes+=s.bytes;largest=Math.max(largest,s.bytes);
        }
        if(batch.isEmpty()){home.toast("✓");return;}
        long free=home.getCacheDir().getUsableSpace();
        if(bytes+largest*2+RESERVE>free){home.toast(t(R.string.low_space));return;}
        if(items.size()==1){
            if(link==null||link.closed){home.toast(t(R.string.pc_offline));return;}
            app.fromPC(link,new ArrayList<>(batch));
            if(dialog!=null)dialog.dismiss();
            return;
        }
        AlertDialog.Builder choice=new AlertDialog.Builder(home).setTitle(t(R.string.pc_saveone)+" · "+batch.size())
         .setMessage("↓ ≈ "+size(bytes)+" · "+t(R.string.link_free)+" "+size(free))
         .setNegativeButton(t(R.string.cancel),null).setPositiveButton(t(R.string.pc_saveone),(d,w)->{
            if(link!=null){app.fromPC(link,new ArrayList<>(batch));if(dialog!=null)dialog.dismiss();}
         });
        int set=batch.size()==1?MapArt.set(batch.iterator().next().stream):0;
        if(set>0)choice.setNeutralButton("osu! · .osz",(d,i)->{
            if(dialog!=null)dialog.dismiss();
            home.officialMap(set);
        });
        choice.show();
    }
    private void stop(){
        releaseAudio();
        if(playbackBar!=null)playbackBar.setVisibility(View.GONE);
        updateControls();
        if(rows!=null)rows.notifyDataSetChanged();
        if(app.stream==this){
            app.stream=null;home.streaming(null,false);app.listening.wake();
            home.stopService(new Intent(home,ConnectPlayback.class));
        }
    }
    private void releaseAudio(){
        playID++;preparing=false;ready=false;
        if(player!=null){
            audio.abandonAudioFocusRequest(focus);
            MediaPlayer old=player;
            player=null;
            new Thread(old::release).start();
        }
    }
    private Item current;
    private int desired;
    private boolean start;
    private void play(Item song,int ms,boolean playing){
        releaseAudio();
        if(app.player!=null)app.player.pause();
        current=song;desired=ms;start=playing;status.setText(song.label);
        playbackBar.setVisibility(View.VISIBLE);
        if(app.stream!=this){
            app.stream=this;
            try{home.startForegroundService(new Intent(home,ConnectPlayback.class));}
            catch(RuntimeException denied){endPlayback();home.toast(t(R.string.link_error));return;}
        }
        publish();
        if(song.length==0){
            int request=playID;
            ConnectLink client=link;
            preparing=true;
            status.setText(t(R.string.loading)+" "+song.label);
            new Thread(()->{
                try{
                    song.prepare(client);
                    main.post(()->{if(request==playID)play(song,desired,start);});
                }catch(Exception e){main.post(()->{
                    if(request==playID){stop();control.setChecked(false);home.toast(t(R.string.link_error));}
                });}
            }).start();
            return;
        }
        MediaPlayer p=player=new MediaPlayer();
        try{
            p.setWakeMode(home,PowerManager.PARTIAL_WAKE_LOCK);
            p.setDataSource(new Audio(link,song));
            p.setOnCompletionListener(m->{
                if(player!=m)return;
                int index=shown.indexOf(current);
                if(!control.isChecked()&&index>=0&&index+1<shown.size()){
                    play(shown.get(index+1),0,true);rows.notifyDataSetChanged();
                }else{publish();if(!control.isChecked())stop();}
            });
            p.setOnSeekCompleteListener(m->{if(player==m)publish();});
            p.setOnPreparedListener(m->{
                if(player!=m)return;
                ready=true;m.setVolume(volume,volume);seek.setMax(m.getDuration());m.seekTo(desired);
                if(start)startAudio();
                publish();
            });
            p.setOnErrorListener((m,a,b)->{if(player==m){endPlayback();home.toast(t(R.string.link_error));}return true;});
            p.prepareAsync();
        }catch(Exception e){stop();home.toast(t(R.string.link_error));}
    }
    private final Runnable tick=new Runnable(){
        public void run(){
            if(control.isChecked()&&SystemClock.elapsedRealtime()-lastControl>3200&&(ready||preparing)){
                stop();rev=0;status.setText(t(R.string.connecting));
            }
            if(ready&&!drag){
                int elapsed=player.getCurrentPosition();seek.setProgress(elapsed);
                position.setText(stamp(elapsed)+" / "+stamp(player.getDuration()));
            }
            if(player==null&&app.busy)status.setText("↓ "+app.progress);
            main.postDelayed(this,450);
        }
    };
    private void poll(int generation){
        if(generation!=epoch||link==null)return;
        ConnectLink client=link;
        String path="/control/"+rev+"/"+(ready?player.getCurrentPosition():desired);
        new Thread(()->{
            try{
                JSONObject cmd=new JSONObject(new String(client.read(path,1024),"UTF-8"));
                int next=cmd.getInt("rev"),id=cmd.getInt("id"),ms=cmd.getInt("ms");
                boolean on=cmd.getBoolean("play");
                main.post(()->{
                    if(epoch!=generation)return;
                    retries=0;lastControl=SystemClock.elapsedRealtime();
                    if(cmd.optInt("version",version)!=version)updateList();
                    if(next!=rev){
                        rev=next;
                        Item song=songs.get(id);
                        volume=(float)Math.max(0,Math.min(1,cmd.optDouble("volume",1)));
                        if(song==null){stop();if(id!=0)rev=0;}
                        else if(current==null||current.id!=id||(player==null&&!preparing))play(song,ms,on);
                        else{
                            desired=ms;start=on;
                            if(ready){player.setVolume(volume,volume);player.seekTo(ms);if(on)startAudio();else if(player.isPlaying())player.pause();publish();}
                        }
                    }
                    main.postDelayed(()->poll(generation),650);
                });
            }catch(Exception e){main.post(()->{
                if(generation!=epoch)return;
                stop();rev=0;
                if(++retries<=3){status.setText(t(R.string.connecting));main.postDelayed(()->poll(generation),1000);}
                else{control.setChecked(false);home.toast(t(R.string.link_error));}
            });}
        }).start();
    }
    void close(){
        if(app.home==home)home.catalogLoading(false);
        if(sharing!=null){sharing.interrupt();sharing=null;}
        cancelRestore();
        boolean wasLive=app.connectedPC==this;
        if(wasLive){
            app.connectedPC=null;
            if(app.player!=null)app.player.pcClosed();
        }
        main.removeCallbacks(inbox);checkingInbox=false;inboxEnabled=false;offered="";
        if(incoming!=null){incoming.dismiss();incoming=null;}
        main.removeCallbacks(monitor);missed=0;syncing=false;
        catalog=null;sources=Collections.emptyMap();
        if(searchPC!=null){searchPC.cancel();searchPC=null;}
        epoch++;
        if(link!=null){
            link.closed=true;
            if(link.peer!=null)link.peer.close();
        }
        link=null;
        restoreProgress="";
        restoreStatus=null;
        if(dialog!=null)dialog.dismiss();
        main.removeCallbacks(tick);stop();songs.clear();groups.clear();titles=null;
        current=null;rev=0;volume=1;drag=false;
        if(wasLive&&app.home==home){home.refreshPairing();home.refresh();}
    }
}
