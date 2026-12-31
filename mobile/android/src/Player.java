package com.tohrumeow.osuwave.preview;

import static com.tohrumeow.osuwave.preview.Words.t;

import android.app.*;
import android.content.*;
import android.graphics.PixelFormat;
import android.media.*;
import android.media.session.*;
import android.os.*;
import android.provider.Settings;
import android.view.*;
import android.widget.Toast;
import java.io.*;
import java.util.*;
import static com.tohrumeow.osuwave.preview.Maps.Track;

public final class Player extends Service {
    private Library app;
    private MediaPlayer audio;
    private HitMixPlayer mix;
    HitPlayer hits;
    void refreshHits(){
        if(mix!=null)mix.reloadHits();
        else if(hits!=null)hits.refresh();
    }
    void setHitsVolume(float vol){
        if(mix!=null)mix.setHitsVolume(vol);
        if(hits!=null)hits.volume(vol);
    }
    void setHitsOffset(int ms){
        if(mix!=null)mix.setOffsetMs(ms);
        if(hits!=null)hits.offsetMs(ms);
    }
    boolean hasHitsData(){
        return track!=null&&!track.remote&&track.mirrorHash==null&&track.file!=null
            &&track.file.matches("[a-f0-9]{64}")&&new File(getDir("music",0),track.file+".hits").isFile();
    }
    WaveConnect.Audio source;
    private SongStream mirror;
    private File decodedAudio;
    File analysisFile(){return decodedAudio;}
    // An analyzer may close its view without interrupting playback.
    MediaDataSource analysisStream(){
        SongStream channel=mirror;
        if(channel==null)return null;
        return new MediaDataSource(){
            public long getSize(){return channel.size;}
            public int readAt(long pos,byte[] buf,int off,int len)throws IOException{return channel.readAt(pos,buf,off,len);}
            public void close(){}
        };
    }
    static File musicCache(Context c){return new File(c.getCacheDir(),"stream-audio");}
    static long cacheLimit(Context c){return c.getSharedPreferences("wave",0).getInt("streamCacheMB",2000)*1000000L;}
    void stopMirror(){
        if(mirror!=null){release();stopSelf();}
        else if(queue!=null&&track!=null&&guest==null){
            if(originalQueue!=null)originalQueue.removeIf(row->row!=null&&row.mirrorHash!=null);
            List<Track> keep=new ArrayList<>();
            for(Track row:queue)if(row.mirrorHash==null)keep.add(row);
            if(keep.contains(track)){index=keep.indexOf(track);queue=app.queue=keep;}
        }
    }
    void removeTrack(String hash){
        if(hash==null||hash.isEmpty()||guest!=null)return;
        boolean current=track!=null&&!track.remote&&hash.equals(track.file);
        if(originalQueue!=null)originalQueue.removeIf(row->row!=null&&!row.remote&&hash.equals(row.file));
        if(queue!=null&&!queue.isEmpty()){
            List<Track> keep=new ArrayList<>();
            int nextIndex=index;
            for(int i=0;i<queue.size();i++){
                Track row=queue.get(i);
                if(row!=null&&!row.remote&&hash.equals(row.file)){
                    if(i<index)nextIndex--;
                    continue;
                }
                keep.add(row);
            }
            if(keep.isEmpty()){
                resumeOnFocusGain=false;
                originalQueue=null;
                release();track=null;queue=app.queue=new ArrayList<>();index=0;stopSelf();
                if(app.home!=null)app.home.now();
                return;
            }
            queue=app.queue=keep;
            index=Math.max(0,Math.min(nextIndex,keep.size()-1));
            if(current)load();
            else if(app.home!=null)app.home.now();
        }else if(current){
            resumeOnFocusGain=false;
            originalQueue=null;
            release();track=null;stopSelf();
            if(app.home!=null)app.home.now();
        }
    }
    private void playMirror(){
        SongStream channel=mirror=new SongStream(musicCache(this),track.mirrorHash,track.mirrorSet,track.mirrorMap,track.mirrorSize,
            ()->cacheLimit(this));
        MediaPlayer target=audio;
        Handler main=new Handler(Looper.getMainLooper());
        MediaDataSource data=new MediaDataSource(){
            public long getSize(){return channel.size;}
            public int readAt(long pos,byte[] buf,int off,int len)throws IOException{return channel.readAt(pos,buf,off,len);}
            public void close(){channel.close();}
        };
        SongStream.Events events=new SongStream.Events(){
            public void ready(){
                main.post(()->{
                    if(target!=audio)return;
                    try{target.setDataSource(data);target.prepareAsync();}
                    catch(Exception unavailable){fail();}
                });
            }
            public void failed(){main.post(()->{if(target==audio)fail();});}
        };
        boolean online=track.mirrorOnline;
        new Thread(()->{
            if(online)channel.run(events,null,app.allowedMirrors());
            else channel.run(events,(source,sink)->{throw new IOException("Cache miss");});
            main.post(()->{if(app.home!=null)app.home.updateCache();});
        },"mirror-stream").start();
    }
    private MediaSession session;
    private AudioManager manager;
    private AudioFocusRequest focus;
    private WindowManager windows;
    View overlay;
    static final String PREF_PLAYBACK_MODE="playbackMode";
    static final String MODE_NONE="none",MODE_SHUFFLE="shuffle",MODE_REPEAT_ALL="repeatAll",MODE_REPEAT_ONE="repeatOne";
    static String readPlaybackMode(SharedPreferences prefs){
        if(prefs==null)return MODE_NONE;
        String mode=prefs.getString(PREF_PLAYBACK_MODE,MODE_NONE);
        if(MODE_SHUFFLE.equals(mode)||MODE_REPEAT_ALL.equals(mode)||MODE_REPEAT_ONE.equals(mode))return mode;
        return MODE_NONE;
    }
    static void writePlaybackMode(SharedPreferences prefs,boolean shuffle,boolean repeatAll,boolean repeatOne){
        if(prefs==null)return;
        String mode=shuffle?MODE_SHUFFLE:repeatOne?MODE_REPEAT_ONE:repeatAll?MODE_REPEAT_ALL:MODE_NONE;
        prefs.edit().putString(PREF_PLAYBACK_MODE,mode).apply();
    }
    private void loadPlaybackMode(SharedPreferences prefs){
        String mode=readPlaybackMode(prefs);
        shuffle=MODE_SHUFFLE.equals(mode);
        repeatAll=MODE_REPEAT_ALL.equals(mode);
        repeatOne=MODE_REPEAT_ONE.equals(mode);
    }
    private void persistPlaybackMode(){
        writePlaybackMode(getSharedPreferences("wave",0),shuffle,repeatAll,repeatOne);
    }
    static List<Track> buildShuffleQueue(List<Track> source,int currentIndex,Random rng){
        List<Track> out=new ArrayList<>();
        if(source==null||source.isEmpty())return out;
        int cur=Math.max(0,Math.min(currentIndex,source.size()-1));
        out.add(source.get(cur));
        List<Track> rest=new ArrayList<>(source.size()-1);
        for(int i=0;i<source.size();i++)if(i!=cur)rest.add(source.get(i));
        Collections.shuffle(rest,rng);
        out.addAll(rest);
        return out;
    }
    private static boolean sameTrack(Track a,Track b){
        if(a==b)return true;
        if(a==null||b==null)return false;
        return a.file!=null&&a.file.equals(b.file);
    }
    static List<Track> reshuffleNextRound(List<Track> source,Track avoidFirst,Random rng){
        List<Track> out=source==null?new ArrayList<>():new ArrayList<>(source);
        if(out.size()<=1)return out;
        Collections.shuffle(out,rng);
        if(avoidFirst!=null&&sameTrack(out.get(0),avoidFirst)){
            List<Integer> candidates=new ArrayList<>();
            for(int i=1;i<out.size();i++)if(!sameTrack(out.get(i),avoidFirst))candidates.add(i);
            if(!candidates.isEmpty()){
                int swap=candidates.get(rng.nextInt(candidates.size()));
                Collections.swap(out,0,swap);
            }
        }
        return out;
    }
    private void applyQueueOrder(boolean enableShuffle){
        if(queue==null||queue.isEmpty())return;
        Track cur=(index>=0&&index<queue.size())?queue.get(index):track;
        if(originalQueue==null||originalQueue.isEmpty())originalQueue=new ArrayList<>(queue);
        if(enableShuffle){
            int origIdx=cur!=null?originalQueue.indexOf(cur):index;
            if(origIdx<0)origIdx=0;
            queue=app.queue=buildShuffleQueue(originalQueue,origIdx,java.util.concurrent.ThreadLocalRandom.current());
            index=0;
        }else{
            queue=app.queue=new ArrayList<>(originalQueue);
            int origIdx=cur!=null?queue.indexOf(cur):0;
            index=origIdx>=0?origIdx:0;
        }
    }
    boolean shuffle,repeatOne,repeatAll;
    void cycleRepeat(){
        if(guest!=null)return;
        if(repeatAll){repeatAll=false;repeatOne=true;}
        else if(repeatOne)repeatOne=false;
        else{
            boolean wasShuffle=shuffle;
            repeatAll=true;shuffle=false;
            if(wasShuffle)applyQueueOrder(false);
        }
        persistPlaybackMode();
        if(track!=null)update();
        Toast.makeText(this,t(repeatAll?R.string.repeat_all:repeatOne?R.string.wave_repeat:R.string.repeat_off),Toast.LENGTH_SHORT).show();
    }
    void toggleShuffle(){
        if(guest!=null)return;
        shuffle=!shuffle;
        if(shuffle)repeatOne=repeatAll=false;
        applyQueueOrder(shuffle);
        persistPlaybackMode();
        if(track!=null)update();
    }
    float gain=1f,speed=1f;
    WaveTone tone;
    void volume(float value){
        gain=Math.max(0f,Math.min(1f,value));
        if(mix!=null){mix.setMusicVolume(gain);tone.volume(1f);}else tone.volume(gain);
        getSharedPreferences("wave",0).edit().putFloat("gain",gain).apply();
    }
    boolean preserve=true;
    void rate(float value){rate(value,true);}
    void rate(float value,boolean keepPitch){
        if(!Float.isFinite(value))return;
        if(guest!=null&&!guest.canRate()){
            Toast.makeText(this,t(R.string.skip_locked),Toast.LENGTH_SHORT).show();return;
        }
        speed=Math.max(.25f,Math.min(2f,Math.round(100*value)/100f));
        preserve=keepPitch;
        if(guest!=null){guest.requestRate();return;}
        if(inRoom())app.activeRoom.rememberRate(this);
        if(playing&&ready&&(audio!=null||mix!=null))applyRate();
    }
    private void applyRate(){
        try{
            if(mix!=null)mix.setPlaybackParams(speed,preserve);
            else audio.setPlaybackParams(audio.getPlaybackParams().setSpeed(speed).setPitch(preserve?1f:speed));
        }
        catch(IllegalStateException|IllegalArgumentException ex){speed=1f;preserve=true;
            Toast.makeText(this,t(R.string.audio_failed),Toast.LENGTH_SHORT).show();}
        if(mix==null)refreshHits();
        playbackState();
    }
    void showQueue(Home home){
        if(queue==null||guest!=null)return;
        List<Track> snapshot=queue;
        List<String> names=new ArrayList<>();
        for(Track song:snapshot)names.add(song.title+" · "+song.artist);
        WaveUI.choices(home,t(R.string.wave_queue),names,n->{
            if(snapshot!=queue||guest!=null||!snapshot.equals(app.queue))return;
            index=n;load();
        });
    }
    private List<Track> queue,originalQueue;
    private int index;
    // Keep guest pagination independent from the host UI. Never share file paths.
    org.json.JSONObject upcoming(int page)throws org.json.JSONException{
        return upcoming(page,false);
    }
    org.json.JSONObject upcoming(int page,boolean full)throws org.json.JSONException{
        if(track==null||queue==null||(!full&&!repeatOne&&shuffle))return null;
        List<Track> rows=queue;
        if(full){
            rows=new java.util.ArrayList<>();
            for(Track song:queue)if(MapArt.set(song)>0)rows.add(song);
        }
        int first=full?0:repeatOne?index:index+1,end=first;
        while(end<rows.size()&&MapArt.set(rows.get(end))>0){
            end++;if(!full&&repeatOne)break;
        }
        int total=end-first;
        if(total==0)return null;
        int start=page<0||page>(total-1)/4?0:page*4;
        org.json.JSONArray items=new org.json.JSONArray();
        for(int i=first+start;i<Math.min(end,first+start+4);i++){
            Track row=rows.get(i);
            items.put(new org.json.JSONObject().put("setId",MapArt.set(row)).put("mapId",MapArt.map(row))
                .put("title",row.title).put("artist",row.artist));
        }
        return new org.json.JSONObject().put("start",start).put("total",total).put("items",items);
    }
    private int length,publishedLength;
    private int pendingStartPosMs;
    private boolean recordedPlay;
    private final Handler saveClock=new Handler(Looper.getMainLooper());
    private final Runnable periodicSave=new Runnable(){
        public void run(){
            if(playing&&ready){
                savePlaybackState();
                saveClock.postDelayed(this,5000);
            }
        }
    };
    void savePlaybackState(){
        savePlaybackState(ready?position():Math.max(0,pendingStartPosMs));
    }
    private void savePlaybackState(int posMs){
        if(guest!=null||track==null||track.remote||track.mirrorHash!=null||track.file==null||track.file.isEmpty())return;
        StringBuilder q=new StringBuilder();
        if(queue!=null&&!queue.isEmpty()){
            int max=200;
            int from=0,to=queue.size();
            if(to>max){
                from=Math.max(0,Math.min(to-max,index-max/2));
                to=from+max;
            }
            boolean hasCurrent=false;
            for(int i=from;i<to;i++){
                Track item=queue.get(i);
                if(item==null||item.remote||item.mirrorHash!=null||item.file==null||item.file.isEmpty())continue;
                if(item.file.equals(track.file))hasCurrent=true;
                if(q.length()>0)q.append('\n');
                q.append(item.file);
            }
            if(!hasCurrent){
                if(q.length()>0)q.append('\n');
                q.append(track.file);
            }
        }else{
            q.append(track.file);
        }
        int clampedPos=length>0?Math.max(0,Math.min(length,posMs)):Math.max(0,posMs);
        getSharedPreferences("wave",0).edit()
            .putString("lastTrackFile",track.file)
            .putInt("lastTrackPosMs",clampedPos)
            .putString("lastQueueFiles",q.toString())
            .apply();
    }
    private void recordPlayIfNeeded(){
        if(recordedPlay||track==null||track.file==null||track.file.isEmpty())return;
        recordedPlay=true;
        android.content.SharedPreferences plays=getSharedPreferences("plays",0);
        plays.edit().putInt(track.file,plays.getInt(track.file,0)+1).putInt("ms/"+track.file,length).apply();
        PlayHistory.record(this,track);
    }
    private Track published;
    private Track artTrack;
    private android.graphics.Bitmap artwork;
    private int artRequest;
    private void requestArtwork(){
        int request=++artRequest;
        artTrack=track;
        MapArt.mediaCover(app,track,image->{
            if(request!=artRequest||track==null||track!=artTrack)return;
            artwork=image;
            published=null;
            update();
        });
    }
    private boolean publishedPlaying;
    boolean ready, playing;
    Track track;
    Room guest;
    private final Track waiting = new Track(t(R.string.room),"osu!wave",null);
    boolean inRoom(){return app.activeRoom!=null;}
    void roomChanged(){
        published=null;
        if(track!=null)update();
    }
    void guestState(Room room){
        if(room!=guest)return;
        Track current=room.currentTrack();
        if(current==null)current=waiting;
        boolean active=room.playing(),prepared=room.position()>=0;
        if(track==current&&playing==active&&ready==prepared&&length==room.duration())return;
        track=current;
        ready=prepared;
        playing=active;
        length=room.duration();
        update();
    }
    void favorite(){app.toggleHeart(track);}
    boolean liked(){return app.liked(track);}

    private final BroadcastReceiver unplug = new BroadcastReceiver() {
        public void onReceive(Context c, Intent i) { pause(); }
    };
    private final AudioAttributes attributes = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build();

    @Override public IBinder onBind(Intent intent) { return null; }

    static final int FOCUS_IGNORE=0,FOCUS_PAUSE_TRANSIENT=1,FOCUS_PAUSE_PERMANENT=2,FOCUS_RESUME=3;
    static int audioFocusAction(int change,boolean isPlaying,boolean pendingResume){
        if(change==AudioManager.AUDIOFOCUS_GAIN)return !isPlaying&&pendingResume?FOCUS_RESUME:FOCUS_IGNORE;
        if(change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT||change==AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK)
            return isPlaying?FOCUS_PAUSE_TRANSIENT:FOCUS_IGNORE;
        if(change==AudioManager.AUDIOFOCUS_LOSS)return isPlaying?FOCUS_PAUSE_PERMANENT:FOCUS_IGNORE;
        return FOCUS_IGNORE;
    }
    private boolean resumeOnFocusGain;
    private void onAudioFocusChange(int change){
        if(guest!=null)return;
        int action=audioFocusAction(change,playing,resumeOnFocusGain);
        if(change==AudioManager.AUDIOFOCUS_LOSS)resumeOnFocusGain=false;
        switch(action){
            case FOCUS_PAUSE_TRANSIENT:
                resumeOnFocusGain=true;
                pauseInternal(false);
                break;
            case FOCUS_PAUSE_PERMANENT:
                resumeOnFocusGain=false;
                pauseInternal(true);
                break;
            case FOCUS_RESUME:
                resumeOnFocusGain=false;
                if(audio!=null||mix!=null)resumeAudio(true);
                break;
            default:
                break;
        }
    }

    @Override public void onCreate() {
        app = (Library)getApplication();
        SharedPreferences prefs=getSharedPreferences("wave",0);
        app.player = this;gain=prefs.getFloat("gain",1);
        loadPlaybackMode(prefs);
        tone=new WaveTone(prefs);
        windows = getSystemService(WindowManager.class);
        manager = getSystemService(AudioManager.class);
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attributes).setWillPauseWhenDucked(true).setAcceptsDelayedFocusGain(true)
            .setOnAudioFocusChangeListener(this::onAudioFocusChange,saveClock).build();
        IntentFilter filter = new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if (Build.VERSION.SDK_INT >= 33) registerReceiver(unplug,filter,RECEIVER_EXPORTED);
        else registerReceiver(unplug,filter);
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel("music","osu!wave",NotificationManager.IMPORTANCE_LOW));
        session = new MediaSession(this,"osu!wave");
        session.setSessionActivity(open());
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { resumeAudio(); }
            @Override public void onPause() { pause(); }
            @Override public void onSkipToPrevious() { move(-1); }
            @Override public void onSkipToNext() { move(1); }
            @Override public void onSeekTo(long ms) { seek((int)ms); }
            @Override public void onStop() { stopSelf(); }
        });
        session.setActive(true);
    }

    @Override public int onStartCommand(Intent intent,int flags,int id) {
        String cmd = intent == null ? "" : intent.getAction();
        if ("room".equals(cmd)) {
            if(!inRoom()||!app.activeRoom.guest()){stopSelf();return START_NOT_STICKY;}
            if(playing)pause();
            release();
            queue=null;
            originalQueue=null;
            guest=app.activeRoom;
            track=null;
            guestState(guest);
        } else if ("play".equals(cmd) && !app.queue.isEmpty() && guest==null) {
            originalQueue = new ArrayList<>(app.queue);
            int startIdx = Math.max(0,Math.min(app.start,originalQueue.size()-1));
            if(shuffle){
                queue = app.queue = buildShuffleQueue(originalQueue,startIdx,java.util.concurrent.ThreadLocalRandom.current());
                index = 0;
            }else{
                queue = app.queue = new ArrayList<>(originalQueue);
                index = startIdx;
            }
            load();
        } else if ("shuffle".equals(cmd) && !app.queue.isEmpty() && guest==null) {
            Track avoid = track;
            shuffle = true;
            repeatOne = false;
            repeatAll = false;
            persistPlaybackMode();
            originalQueue = new ArrayList<>(app.queue);
            queue = app.queue = reshuffleNextRound(originalQueue, avoid, java.util.concurrent.ThreadLocalRandom.current());
            index = 0;
            load();
        } else if ("restore".equals(cmd) && !app.queue.isEmpty() && guest==null) {
            originalQueue = new ArrayList<>(app.queue);
            int startIdx = Math.max(0,Math.min(app.start,originalQueue.size()-1));
            if(shuffle){
                queue = app.queue = buildShuffleQueue(originalQueue,startIdx,java.util.concurrent.ThreadLocalRandom.current());
                index = 0;
            }else{
                queue = app.queue = new ArrayList<>(originalQueue);
                index = startIdx;
            }
            int pos = app.restorePosMs;
            app.restorePosMs = 0;
            load(false,pos);
        } else if (track == null || "stop".equals(cmd)) stopSelf();
        else if ("next".equals(cmd)) move(1);
        else if ("prev".equals(cmd)) move(-1);
        else if ("toggle".equals(cmd)) toggle();
        return START_NOT_STICKY;
    }

    private Thread converting;
    private void release() {
        if(converting!=null){converting.interrupt();converting=null;}
        if(hits!=null){hits.stop();hits=null;}
        HitMixPlayer oldMix=mix;mix=null;
        if(oldMix!=null)oldMix.release();
        tone.release();
        ready = playing = false;
        length = 0;
        MediaPlayer old=audio;
        audio = null;
        if(mirror!=null)mirror.close();
        if(old!=null){
            // MediaDataSource may be waiting for a network read. Never block the UI here.
            if(source==null&&mirror==null)old.release();
            else new Thread(old::release,"pc-release").start();
        }
        source=null;mirror=null;
        if(decodedAudio!=null){decodedAudio.delete();decodedAudio=null;}
    }
    void pcClosed(){
        if(guest!=null||queue==null||track==null)return;
        if(track.remote&&track.mirrorHash==null){release();stopSelf();return;}
        if(originalQueue!=null)originalQueue.removeIf(row->row!=null&&row.remote&&row.mirrorHash==null);
        List<Track> local=new ArrayList<>();
        int selected=index;
        for(int i=0;i<queue.size();i++){
            if(i==selected)index=local.size();
            if(!queue.get(i).remote||queue.get(i).mirrorHash!=null)local.add(queue.get(i));
        }
        queue=app.queue=local;
    }
    private void fail() {
        release();
        if(track!=null&&track.mirrorHash!=null)Toast.makeText(this,t(R.string.cache_failed),Toast.LENGTH_LONG).show();
        else if(track!=null&&track.remote&&app.connectedPC!=null)app.connectedPC.verifyPlayback();
        else Toast.makeText(this,t(track!=null&&track.remote?R.string.pc_offline:R.string.audio_failed),Toast.LENGTH_SHORT).show();
        stopSelf();
    }
    private void localFailure(MediaPlayer target,boolean retried){
        if(target!=audio||converting!=null)return;
        if(track.remote||ready||retried){fail();return;}
        File file=new File(getDir("music",0),track.file);
        try(DataInputStream data=new DataInputStream(new FileInputStream(file))){
            if(data.readInt()!=0x4f676753){fail();return;}
        }catch(IOException missing){fail();return;}
        Toast.makeText(this,t(R.string.ogg_prepare),Toast.LENGTH_SHORT).show();
        Handler main=new Handler(Looper.getMainLooper());
        Track original=track;
        converting=new Thread(()->{
            File temp=null;
            try{
                temp=File.createTempFile("wave-vorbis-",".wav",getCacheDir());
                VorbisAudio.decode(file,temp);
                try{original.waveform=Peaks.decoded(temp,file.getName(),getCacheDir());}catch(IOException ignored){}
                File result=temp;
                main.post(()->{
                    try{
                        if(target!=audio)return;
                        converting=null;
                        boolean resume=playing;
                        release();
                        playing=resume;
                        decodedAudio=result;prepare(result);
                    }finally{if(decodedAudio!=result)result.delete();}
                });
                temp=null;
            }catch(Exception error){
                main.post(()->{if(target==audio){
                    if(error instanceof Maps.LowSpace)Toast.makeText(this,t(R.string.low_space),Toast.LENGTH_SHORT).show();
                    fail();
                }});
            }finally{if(temp!=null)temp.delete();}
        },"vorbis-audio");
        converting.start();
    }
    private void load() { load(true,0); }
    private void load(boolean autoPlay,int startPosMs) {
        saveClock.removeCallbacks(periodicSave);
        resumeOnFocusGain = false;
        release();
        track = queue.get(index);
        if(inRoom()&&guest==null)app.activeRoom.beforeTrack(this);
        if(track.remote&&track.mirrorHash==null){
            Track fresh=app.playable(track);
            if(fresh!=null)track=fresh;
        }
        playing = autoPlay;
        pendingStartPosMs = Math.max(0,startPosMs);
        recordedPlay = false;
        update();
        prepare(null);
    }
    private void prepare(File decoded){
        boolean localHash=!track.remote&&track.mirrorHash==null&&track.file!=null&&track.file.matches("[a-f0-9]{64}");
        File hitsSidecar=localHash?new File(getDir("music",0),track.file+".hits"):null;
        if(localHash&&hitsSidecar.isFile()){
            File audioSource=decoded!=null?decoded:new File(getDir("music",0),track.file);
            HitMixPlayer[] holder=new HitMixPlayer[1];
            HitMixPlayer unified=new HitMixPlayer(this,audioSource,track.file,attributes,new HitMixPlayer.Callbacks(){
                public void onPrepared(int durationMs){
                    if(mix!=holder[0])return;
                    length=Math.max(0,durationMs);
                    ready=true;
                    mix.setMusicVolume(gain);
                    tone.attach(mix.audioTrack(),1f);
                    if(pendingStartPosMs>0){
                        int target=Math.min(length,pendingStartPosMs);
                        pendingStartPosMs=0;
                        mix.seekTo(target);
                    }
                    if(playing){
                        recordPlayIfNeeded();
                        resumeAudio();
                    }else{
                        update();
                    }
                    if(app.connectedPC!=null)app.connectedPC.refreshBackground();
                }
                public void onSeekComplete(){
                    if(mix!=holder[0])return;
                    savePlaybackState();
                    playbackState();
                    if(app.home!=null)app.home.syncPosition();
                }
                public void onCompletion(){
                    if(mix!=holder[0])return;
                    advanceOnCompletion();
                }
                public void onError(){
                    if(mix!=holder[0])return;
                    if(decoded==null){
                        File src=new File(getDir("music",0),track.file);
                        try(DataInputStream d=new DataInputStream(new FileInputStream(src))){
                            if(d.readInt()==0x4f676753){
                                release();
                                playing=true;
                                localFailure(null,false);
                                return;
                            }
                        }catch(IOException ignored){}
                    }
                    release();
                    playing=true;
                    prepareLegacy(decoded);
                }
            });
            holder[0]=mix=unified;
            unified.prepareAsync();
            return;
        }
        prepareLegacy(decoded);
    }
    private void prepareLegacy(File decoded){
        if(!track.remote&&track.mirrorHash==null&&track.file!=null&&track.file.matches("[a-f0-9]{64}"))
            hits=new HitPlayer(this,track.file);
        audio = new MediaPlayer();
        audio.setAudioAttributes(attributes);
        audio.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
        audio.setOnErrorListener((p,what,extra) -> { if (audio == p) localFailure(p,decoded!=null); return true; });
        audio.setOnPreparedListener(p -> {
            if (audio != p) return;
            length = Math.max(0,p.getDuration());
            ready = true;
            tone.attach(p,gain);
            if(pendingStartPosMs>0){
                int target=Math.min(length,pendingStartPosMs);
                pendingStartPosMs=0;
                p.seekTo(target);
            }
            if (playing) {
                recordPlayIfNeeded();
                resumeAudio();
            } else {
                update();
            }
            if(app.connectedPC!=null)app.connectedPC.refreshBackground();
        });
        audio.setOnSeekCompleteListener(p -> {
            if (audio != p) return;
            savePlaybackState();
            playbackState();
            if(mix==null)refreshHits();
            if(app.home!=null)app.home.syncPosition();
        });
        audio.setOnCompletionListener(p -> {
            if (audio != p) return;
            advanceOnCompletion();
        });
        if(track.mirrorHash!=null){playMirror();return;}
        if(track.remote){
            WaveConnect.Audio channel=source=app.connectedPC==null?null:app.connectedPC.source(track);
            if(channel==null){fail();return;}
            MediaPlayer target=audio;
            Handler main=new Handler(Looper.getMainLooper());
            new Thread(()->{
                try{
                    channel.prepare();
                    main.post(()->{
                        if(target!=audio)return;
                        try{
                            target.setDataSource(channel);
                            target.prepareAsync();
                            if(channel.item.hasCover)MapArt.loadPC(app,channel,()->{
                                if(target!=audio)return;
                                requestArtwork();
                                if(app.home!=null){
                                    app.home.sleeve.reloadCover(this);
                                    app.home.now();
                                }
                            });
                        }catch(Exception e){fail();}
                    });
                }catch(Exception e){main.post(()->{if(target==audio)fail();});}
            },"pc-prepare").start();
            return;
        }
        try {
            audio.setDataSource((decoded!=null?decoded:new File(getDir("music",0),track.file)).getPath());
            audio.prepareAsync();
        } catch (IOException | RuntimeException e) { localFailure(audio,decoded!=null); }
    }

    private void advanceOnCompletion(){
        if(repeatOne)load();
        else if(shuffle&&queue!=null&&!queue.isEmpty()){
            if(index+1<queue.size())move(1);
            else if(queue.size()>1){
                Track finished=queue.get(index);
                List<Track> base=originalQueue!=null&&!originalQueue.isEmpty()?originalQueue:queue;
                queue=app.queue=reshuffleNextRound(base,finished,java.util.concurrent.ThreadLocalRandom.current());
                index=0;
                load();
            }else load();
        }else if(repeatAll||(queue!=null&&index+1<queue.size()))move(1);
        else stopSelf();
    }
    Track nearby(int delta){
        if(guest!=null||queue==null||queue.size()<2)return null;
        return queue.get((index+queue.size()+delta)%queue.size());
    }
    void move(int delta) {
        if(guest!=null){guest.skip(delta);return;}
        if (queue == null || queue.isEmpty()) return;
        index = (index + queue.size() + delta) % queue.size();
        load();
    }
    void toggle() { if(guest!=null)guest.togglePause();else if (playing) pause(); else resumeAudio(); }
    void pause() {
        if(guest!=null){guest.background();return;}
        boolean wasWaiting=resumeOnFocusGain;
        resumeOnFocusGain=false;
        if(!playing){
            if(wasWaiting)manager.abandonAudioFocusRequest(focus);
            return;
        }
        pauseInternal(true);
    }
    private void pauseInternal(boolean abandonFocus) {
        if (!playing) return;
        saveClock.removeCallbacks(periodicSave);
        savePlaybackState();
        playing = false;
        if(hits!=null)hits.stop();
        if (ready) {
            if(mix!=null)mix.pause();
            else if(audio!=null)audio.pause();
        }
        if(abandonFocus)manager.abandonAudioFocusRequest(focus);
        update();
    }
    private void resumeAudio() { resumeAudio(false); }
    private void resumeAudio(boolean alreadyHasFocus) {
        if(guest!=null){if(guest.paused())guest.togglePause();return;}
        resumeOnFocusGain = false;
        if (audio == null && mix == null) return;
        playing = true;
        if (ready) {
            if (!alreadyHasFocus) {
                int result = manager.requestAudioFocus(focus);
                if (result == AudioManager.AUDIOFOCUS_REQUEST_DELAYED) {
                    playing = false;
                    resumeOnFocusGain = true;
                    update();
                    return;
                }
                if (result != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
                    playing = false;
                    update();
                    return;
                }
            }
            recordPlayIfNeeded();
            if(mix!=null)mix.start();
            else audio.start();
            applyRate();
            saveClock.removeCallbacks(periodicSave);
            saveClock.postDelayed(periodicSave,5000);
            savePlaybackState();
        }
        update();
    }
    int duration() { return length; }
    int position() {
        if(guest!=null)return Math.max(0,guest.position());
        if(!ready)return 0;
        if(mix!=null)return mix.getCurrentPosition();
        return audio!=null?audio.getCurrentPosition():0;
    }
    MediaTimestamp mediaTimestamp(){
        if(guest!=null||!ready||audio==null)return null;
        try{return audio.getTimestamp();}catch(IllegalStateException e){return null;}
    }
    void seek(int ms) {
        if(guest==null&&ready){
            int target=Math.min(duration(),Math.max(0,ms));
            if(mix!=null)mix.seekTo(target);
            else if(audio!=null){
                if(hits!=null)hits.stop();
                audio.seekTo(target);
            }
            savePlaybackState(target);
        }
    }

    private PendingIntent open() {
        return PendingIntent.getActivity(this,inRoom()?1:0,new Intent(this,Home.class)
            .setAction(inRoom()?"listening-room":Intent.ACTION_MAIN),PendingIntent.FLAG_IMMUTABLE);
    }
    void openRoom(){
        if(app.home!=null)app.home.openRoom();
        else startActivity(new Intent(this,Home.class).setAction("listening-room").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK|Intent.FLAG_ACTIVITY_SINGLE_TOP));
    }
    private Notification.Action button(String cmd,int icon) {
        PendingIntent action = PendingIntent.getService(this,0,new Intent(this,Player.class)
            .setAction(cmd),PendingIntent.FLAG_IMMUTABLE);
        int label = "prev".equals(cmd) ? R.string.previous_song :
            "next".equals(cmd) ? R.string.next_song :
            "stop".equals(cmd) ? R.string.stop : playing ? R.string.pause : R.string.play;
        return new Notification.Action.Builder(icon,t(label),action).build();
    }
    void refreshLanguage() {
        if (track==null || published==null) return;
        published=null;
        update();
    }
    private void playbackState() {
        int state = !playing ? PlaybackState.STATE_PAUSED : ready ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_BUFFERING;
        session.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE |
                PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SKIP_TO_NEXT |
                (guest==null?PlaybackState.ACTION_SEEK_TO:0) | PlaybackState.ACTION_STOP)
            .setState(state,position(),playing && ready ? speed : 0f).build());
    }
    Object mediaToken(){return mix!=null?mix:audio;}
    private void update() {
        app.listening.wake();
        boolean redraw=published!=track||publishedPlaying!=playing||publishedLength!=length;
        if(published!=track||publishedLength!=length){
            if(artTrack!=track){
                artwork=null;
                requestArtwork();
            }
            MediaMetadata.Builder metadata=new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE,track.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST,track.artist)
                .putLong(MediaMetadata.METADATA_KEY_DURATION,duration());
            if(artwork!=null)metadata.putBitmap(MediaMetadata.METADATA_KEY_ALBUM_ART,artwork)
                .putBitmap(MediaMetadata.METADATA_KEY_ART,artwork)
                .putBitmap(MediaMetadata.METADATA_KEY_DISPLAY_ICON,artwork);
            session.setMetadata(metadata.build());
            published=track;
            publishedLength=length;
        }
        playbackState();
        if(!redraw){
            if(app.home!=null)app.home.syncPosition();
            return;
        }
        publishedPlaying=playing;
        session.setSessionActivity(open());
        Notification.Builder builder = new Notification.Builder(this,"music").setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(track.title).setContentText(track.artist).setContentIntent(open())
            .setOnlyAlertOnce(true).setOngoing(playing||inRoom());
        if(artwork!=null)builder.setLargeIcon(artwork);
        if(inRoom())builder.setSubText(t(R.string.room));
        builder.addAction(button("prev",android.R.drawable.ic_media_previous));
        builder.addAction(button("toggle",playing ? android.R.drawable.ic_media_pause : android.R.drawable.ic_media_play));
        builder.addAction(button("next",android.R.drawable.ic_media_next));
        Notification note=builder.addAction(button("stop",android.R.drawable.ic_menu_close_clear_cancel))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken())
                .setShowActionsInCompactView(0,1,2)).build();
        startForeground(1,note);
        if (app.home != null) app.home.now();
        overlay();
    }

    private boolean expandedIsland,allIsland;
    private final Runnable collapseIsland=this::closeIsland;
    void closeIsland(){expandedIsland=allIsland=false;overlay();}
    void expandIsland(){expandedIsland=true;allIsland=false;overlay();}
    void fullIsland(){expandedIsland=allIsland=true;overlay();}
    private android.widget.FrameLayout islandHost;
    private void detachIsland(){
        if(overlay!=null){overlay.removeCallbacks(collapseIsland);overlay.animate().cancel();}
        if(islandHost!=null&&islandHost.isAttachedToWindow())windows.removeView(islandHost);
        islandHost=null;overlay=null;expandedIsland=allIsland=false;
    }
    void overlay() {
        if (track == null || app.visible || !app.getSharedPreferences("wave",0).getBoolean("overlay",false)
                || !Settings.canDrawOverlays(this)){detachIsland();return;}
        Capsule style = new Capsule(this);
        boolean full=expandedIsland&&(allIsland||style.controls()==4);
        View pill = full?style.bar(this,this,true,false):expandedIsland?new Island(this,style,this,false,true):style.compact(this,this,false);
        int screen = getResources().getDisplayMetrics().widthPixels;
        int width = Math.min(Home.dp(this,full?style.width(true):expandedIsland?style.openWidth():style.compactWidth()),screen-Home.dp(this,24));
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(width,Home.dp(this,full?style.height(this):expandedIsland?style.openHeight():style.compactHeight()),
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.CENTER_HORIZONTAL;
        params.x = 0;
        params.y = Home.dp(this,style.offset);
        try {
            View prior=overlay;
            if(prior!=null)prior.removeCallbacks(collapseIsland);
            if(islandHost==null)islandHost=new android.widget.FrameLayout(this);
            android.widget.FrameLayout host=islandHost;
            style.drag(pill,windows,params,host);
            int height=params.height;
            boolean resize=prior!=null&&(prior.getWidth()!=width||prior.getHeight()!=height)
                &&prior.getWidth()>0&&android.animation.ValueAnimator.areAnimatorsEnabled();
            for(int i=host.getChildCount()-1;i>=0;i--){
                View child=host.getChildAt(i);
                child.animate().cancel();
                if(!resize||child!=prior)host.removeViewAt(i);
            }
            if(resize){
                params.width=Math.max(width,prior.getWidth());
                params.height=Math.max(height,prior.getHeight());
                prior.setVisibility(View.VISIBLE);
                prior.setClickable(false);
                prior.setEnabled(false);
            }
            host.addView(pill,new android.widget.FrameLayout.LayoutParams(width,height,Gravity.TOP|Gravity.CENTER_HORIZONTAL));
            if(prior==null)windows.addView(host,params);else windows.updateViewLayout(host,params);
            overlay=pill;
            if(resize){
                float scale=Math.max(.55f,Math.min(1f,prior.getWidth()/(float)width));
                pill.setAlpha(0f);pill.setScaleX(scale);pill.setScaleY(.87f);
                prior.animate().alpha(0f).scaleX(Math.min(1f,width/(float)prior.getWidth())).scaleY(.87f).setDuration(125).start();
                pill.animate().alpha(1f).scaleX(1f).scaleY(1f).setDuration(185).withEndAction(()->{
                    if(overlay!=pill||islandHost!=host)return;
                    host.removeView(prior);
                    if(params.width!=width||params.height!=height){
                        params.width=width;params.height=height;
                        if(host.isAttachedToWindow())windows.updateViewLayout(host,params);
                    }
                }).start();
            }
            if(expandedIsland)pill.postDelayed(collapseIsland,5000); }
        catch (RuntimeException e) { detachIsland();app.getSharedPreferences("wave",0).edit().remove("overlay").apply(); }
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration config) {
        super.onConfigurationChanged(config);
        overlay();
    }
    @Override public void onTaskRemoved(Intent rootIntent) {
        savePlaybackState();
        super.onTaskRemoved(rootIntent);
    }
    @Override public void onDestroy() {
        saveClock.removeCallbacks(periodicSave);
        resumeOnFocusGain=false;
        savePlaybackState();
        Room room=guest;
        guest=null;
        if(room!=null&&app.activeRoom==room){app.activeRoom=null;room.end();}
        release();
        manager.abandonAudioFocusRequest(focus);
        session.release();
        unregisterReceiver(unplug);
        track = null;
        overlay();
        app.player = null;
        app.listening.wake();
        app.queue = new ArrayList<>();
        originalQueue = null;
        if (app.home != null) app.home.now();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
