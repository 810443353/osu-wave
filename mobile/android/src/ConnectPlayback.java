package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.*;
import android.media.*;
import android.media.session.*;
import android.os.*;
import static com.tohrumeow.osuwave.preview.Words.t;

// Keep the open Connect session audible with the screen locked. No pairing data in intents.
public final class ConnectPlayback extends Service {
    private Library app;
    private MediaSession media;
    private final BroadcastReceiver unplug=new BroadcastReceiver(){
        public void onReceive(Context context,Intent intent){command(false);}
    };
    public IBinder onBind(Intent intent){return null;}
    private void command(boolean play){
        WaveConnect owner=app.stream;
        if(owner!=null)owner.mediaCommand(play);
        else stopSelf();
    }
    public void onCreate(){
        super.onCreate();
        app=(Library)getApplication();
        app.streamService=this;
        getSystemService(NotificationManager.class).createNotificationChannel(
            new NotificationChannel("music","osu!wave",NotificationManager.IMPORTANCE_LOW));
        media=new MediaSession(this,"osu!wave Connect");
        media.setCallback(new MediaSession.Callback(){
            public void onPlay(){command(true);}
            public void onPause(){command(false);}
            public void onStop(){if(app.stream!=null)app.stream.endPlayback();stopSelf();}
        });
        media.setActive(true);
        IntentFilter filter=new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY);
        if(Build.VERSION.SDK_INT>=33)registerReceiver(unplug,filter,RECEIVER_EXPORTED);
        else registerReceiver(unplug,filter);
    }
    public int onStartCommand(Intent intent,int flags,int id){
        if(app.stream==null){stopSelf();return START_NOT_STICKY;}
        if(intent!=null&&"toggle".equals(intent.getAction()))command(!app.stream.audible());
        if(app.stream!=null)app.stream.publish();
        return START_NOT_STICKY;
    }
    void show(WaveConnect.Item song,boolean playing,boolean loading,int position,int duration){
        PendingIntent open=PendingIntent.getActivity(this,14,new Intent(this,Home.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP),PendingIntent.FLAG_IMMUTABLE);
        PendingIntent toggle=PendingIntent.getService(this,14,new Intent(this,ConnectPlayback.class).setAction("toggle"),PendingIntent.FLAG_IMMUTABLE);
        media.setSessionActivity(open);
        media.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE,song.track.title)
            .putString(MediaMetadata.METADATA_KEY_ARTIST,song.track.artist).putLong(MediaMetadata.METADATA_KEY_DURATION,duration).build());
        media.setPlaybackState(new PlaybackState.Builder()
            .setActions(PlaybackState.ACTION_PLAY|PlaybackState.ACTION_PAUSE|PlaybackState.ACTION_PLAY_PAUSE|PlaybackState.ACTION_STOP)
            .setState(loading?PlaybackState.STATE_BUFFERING:playing?PlaybackState.STATE_PLAYING:PlaybackState.STATE_PAUSED,
                position,playing?1f:0f).build());
        Notification note=new Notification.Builder(this,"music").setSmallIcon(android.R.drawable.ic_media_play)
            .setContentTitle(song.track.title).setContentText(song.track.artist).setSubText("osu!wave Connect")
            .setOnlyAlertOnce(true).setContentIntent(open).setOngoing(playing||loading)
            .addAction(new Notification.Action.Builder(playing?android.R.drawable.ic_media_pause:android.R.drawable.ic_media_play,
                t(playing?R.string.pause:R.string.play),toggle).build())
            .setStyle(new Notification.MediaStyle().setMediaSession(media.getSessionToken()).setShowActionsInCompactView(0)).build();
        startForeground(14,note);
    }
    public void onDestroy(){
        unregisterReceiver(unplug);
        media.release();
        if(app.streamService==this)app.streamService=null;
        stopForeground(STOP_FOREGROUND_REMOVE);
        super.onDestroy();
    }
}
