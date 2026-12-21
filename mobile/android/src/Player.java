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
    WaveConnect.Audio source;
    private MediaSession session;
    private AudioManager manager;
    private AudioFocusRequest focus;
    private WindowManager windows;
    View overlay;
    boolean shuffle,repeatOne;
    float gain=1f,speed=1f;
    WaveTone tone;
    void volume(float value){
        gain=value;
        tone.volume(value);
        getSharedPreferences("wave",0).edit().putFloat("gain",gain).apply();
    }
    boolean preserve=true;
    void rate(float value){rate(value,true);}
    void rate(float value,boolean keepPitch){
        if(guest!=null||!Float.isFinite(value))return;
        speed=Math.max(.25f,Math.min(2f,Math.round(100*value)/100f));
        preserve=keepPitch;
        if(playing&&ready&&audio!=null)applyRate();
    }
    private void applyRate(){
        try{audio.setPlaybackParams(audio.getPlaybackParams().setSpeed(speed).setPitch(preserve?1f:speed));}
        catch(IllegalStateException|IllegalArgumentException ex){speed=1f;preserve=true;
            Toast.makeText(this,t(R.string.audio_failed),Toast.LENGTH_SHORT).show();}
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
    private List<Track> queue;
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
    private Track published;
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
        if(track==current&&playing==active&&ready==prepared)return;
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

    @Override public void onCreate() {
        app = (Library)getApplication();
        app.player = this;gain=getSharedPreferences("wave",0).getFloat("gain",1);
        tone=new WaveTone(getSharedPreferences("wave",0));
        windows = getSystemService(WindowManager.class);
        manager = getSystemService(AudioManager.class);
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setAudioAttributes(attributes).setWillPauseWhenDucked(true)
            .setOnAudioFocusChangeListener(change -> { if (change < 0) pause(); }).build();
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
            guest=app.activeRoom;
            track=null;
            guestState(guest);
        } else if ("play".equals(cmd) && !app.queue.isEmpty() && guest==null) {
            queue = app.queue;
            index = app.start;
            load();
        } else if (track == null || "stop".equals(cmd)) stopSelf();
        else if ("next".equals(cmd)) move(1);
        else if ("prev".equals(cmd)) move(-1);
        else if ("toggle".equals(cmd)) toggle();
        return START_NOT_STICKY;
    }

    private void release() {
        tone.release();
        ready = playing = false;
        length = 0;
        MediaPlayer old=audio;
        audio = null;
        if(old!=null){
            // MediaDataSource may be waiting for a network read. Never block the UI here.
            if(source==null)old.release();
            else new Thread(old::release,"pc-release").start();
        }
        source=null;
    }
    void pcClosed(){
        if(guest!=null||queue==null||track==null)return;
        if(track.remote){release();stopSelf();return;}
        List<Track> local=new ArrayList<>();
        int selected=index;
        for(int i=0;i<queue.size();i++){
            if(i==selected)index=local.size();
            if(!queue.get(i).remote)local.add(queue.get(i));
        }
        queue=app.queue=local;
    }
    private void fail() {
        release();
        Toast.makeText(this,t(track!=null&&track.remote?R.string.pc_offline:R.string.audio_failed),Toast.LENGTH_SHORT).show();
        stopSelf();
    }
    private void load() {
        release();
        track = queue.get(index);
        if(track.remote){
            Track fresh=app.playable(track);
            if(fresh!=null)track=fresh;
        }
        playing = true;
        update();
        audio = new MediaPlayer();
        audio.setAudioAttributes(attributes);
        audio.setWakeMode(this,PowerManager.PARTIAL_WAKE_LOCK);
        audio.setOnErrorListener((p,what,extra) -> { if (audio == p) fail(); return true; });
        audio.setOnPreparedListener(p -> {
            if (audio != p) return;
            length = Math.max(0,p.getDuration());
            ready = true;
            tone.attach(p,gain);
            android.content.SharedPreferences plays=getSharedPreferences("plays",0);
            plays.edit().putInt(track.file,plays.getInt(track.file,0)+1).putInt("ms/"+track.file,length).apply();
            if (playing) resumeAudio(); else update();
        });
        audio.setOnSeekCompleteListener(p -> {
            if (audio != p) return;
            playbackState();
            if(app.home!=null)app.home.syncPosition();
        });
        audio.setOnCompletionListener(p -> {
            if (audio != p) return;
            if(repeatOne)load();
            else if (shuffle||index+1 < queue.size()) move(1);
            else stopSelf();
        });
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
                                if(target==audio&&app.home!=null){
                                    app.home.sleeve.clear();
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
            audio.setDataSource(new File(getDir("music",0),track.file).getPath());
            audio.prepareAsync();
        } catch (IOException | RuntimeException e) { fail(); }
    }

    void move(int delta) {
        if(guest!=null){guest.skip(delta);return;}
        if (queue == null) return;
        if(shuffle&&delta==1&&queue.size()>1)delta=java.util.concurrent.ThreadLocalRandom.current().nextInt(1,queue.size());
        index = (index + queue.size() + delta) % queue.size();
        load();
    }
    void toggle() { if(guest!=null)guest.togglePause();else if (playing) pause(); else resumeAudio(); }
    void pause() {
        if(guest!=null){guest.background();return;}
        if (!playing) return;
        playing = false;
        if (ready) audio.pause();
        manager.abandonAudioFocusRequest(focus);
        update();
    }
    private void resumeAudio() {
        if(guest!=null){if(guest.paused())guest.togglePause();return;}
        if (audio == null) return;
        playing = true;
        if (ready) {
            if (manager.requestAudioFocus(focus) != AudioManager.AUDIOFOCUS_REQUEST_GRANTED) {
                playing = false;
            } else {audio.start();applyRate();}
        }
        update();
    }
    int duration() { return length; }
    int position() { return guest!=null ? Math.max(0,guest.position()) : ready ? audio.getCurrentPosition() : 0; }
    void seek(int ms) { if (guest==null && ready) audio.seekTo(Math.min(duration(),Math.max(0,ms))); }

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
            .setState(state,position(),playing && ready ? (guest==null?speed:1f) : 0f).build());
    }
    Object mediaToken(){return audio;}
    private void update() {
        app.listening.wake();
        boolean redraw=published!=track||publishedPlaying!=playing||publishedLength!=length;
        if(published!=track||publishedLength!=length){
            session.setMetadata(new MediaMetadata.Builder()
                .putString(MediaMetadata.METADATA_KEY_TITLE,track.title)
                .putString(MediaMetadata.METADATA_KEY_ARTIST,track.artist)
                .putLong(MediaMetadata.METADATA_KEY_DURATION,duration()).build());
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

    void overlay() {
        if (overlay != null) {
            windows.removeView(overlay);
            overlay = null;
        }
        if (track == null || app.visible || !app.getSharedPreferences("wave",0).getBoolean("overlay",false)
                || !Settings.canDrawOverlays(this)) return;
        Capsule style = new Capsule(this);
        View pill = style.bar(this,this,true,false);
        int screen = getResources().getDisplayMetrics().widthPixels;
        int width = Math.min(Home.dp(this,style.width(true)),screen-Home.dp(this,24));
        WindowManager.LayoutParams params = new WindowManager.LayoutParams(width,Home.dp(this,style.height(this)),
            WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE,
            PixelFormat.TRANSLUCENT);
        params.gravity = Gravity.TOP | Gravity.LEFT;
        int margin = Home.dp(this,12), travel = Math.max(0,screen-width-2*margin);
        params.x = margin + Math.round(style.position*travel/100f);
        params.y = Home.dp(this,style.offset);
        style.drag(pill,windows,params,margin,travel);
        try { windows.addView(pill,params); overlay = pill; }
        catch (RuntimeException e) { app.getSharedPreferences("wave",0).edit().remove("overlay").apply(); }
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration config) {
        super.onConfigurationChanged(config);
        overlay();
    }
    @Override public void onDestroy() {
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
        if (app.home != null) app.home.now();
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
