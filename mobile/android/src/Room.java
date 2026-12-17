package com.tohrumeow.osuwave.preview;

import static com.tohrumeow.osuwave.preview.Words.t;

import android.app.*;
import android.content.*;
import android.media.*;
import android.net.Uri;
import android.os.*;
import android.text.InputType;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import java.io.*;
import java.util.*;
import org.json.*;
import static com.tohrumeow.osuwave.preview.Home.*;

// Only the offline transport asset runs in WebView. Sign-in uses the browser.
final class Room {
    private static final String ASSET="file:///android_asset/room.html";
    private static final String OSU="https://osu.ppy.sh/";
    private Home home;
    private final Library app;
    private final Handler timer=new Handler(Looper.getMainLooper());
    private final AudioManager audio;
    private final AudioFocusRequest focus;
    private AlertDialog dialog;
    private WebView engine;
    private boolean loaded,reading;
    private final Runnable nextPoll=this::poll;
    private JSONObject account;
    private TextView status,song,copy,join,create,enter,accept,reject,leave,hold,hide,map;
    private LinearLayout list;
    private EditText code;
    private boolean host,paused,ready;
    private Switch permit;
    private boolean allowGuest,allowed;
    void skip(int direction){
        if(!allowed){
            Toast.makeText(app,t(R.string.skip_locked),Toast.LENGTH_SHORT).show();
            return;
        }
        send("mobileRoom.skip("+(direction>0?1:-1)+")");
    }
    private JSONObject lastFrame;
    boolean guest(){return !host;}
    boolean paused(){return paused;}
    int duration(){return ready?deck.getDuration():0;}
    Maps.Track currentTrack(){return app.tracks.get(current);}
    void togglePause(){
        if(paused){paused=false;poll();}
        else background();
    }
    void detach(){
        if(dialog!=null)dialog.dismiss();
        dialog=null;
        home=null;
        status=song=copy=join=create=enter=accept=reject=leave=hold=hide=map=null;
        list=null;code=null;permit=null;lastList="";
    }
    void attach(Home h){
        home=h;
        show();
        dialog.hide();
        if(lastFrame!=null)try{render(lastFrame);}catch(Exception e){stop();entry(t(R.string.sync_failed));}
    }
    private MediaPlayer deck;
    private String current="",lastList="";
    private int set;
    private long started;
    Room(Home h,Library a){
        home=h; app=a; account=a.login.profile();
        audio=a.getSystemService(AudioManager.class);
        focus=new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN)
            .setOnAudioFocusChangeListener(change->{ if(change<0)background(); }).build();
    }
    private TextView label(LinearLayout body,int size){
        TextView t=text(home,"",size,0xffeeeeee);
        t.setSingleLine(false);
        body.addView(t,-1,-2);
        return t;
    }
    private TextView action(LinearLayout body,String title,Runnable run){
        TextView b=home.button(title,run);
        body.addView(b,-1,-2);
        return b;
    }
    private void visible(View v,boolean yes){v.setVisibility(yes?View.VISIBLE:View.GONE);}
    boolean connected(){return engine!=null;}
    void show(){
        if(dialog!=null){dialog.show();return;}
        LinearLayout body=line(home,true);
        int pad=dp(home,16);
        body.setPadding(pad,pad,pad,pad);
        body.setBackgroundColor(0xff1e1b21);
        ScrollView scroll=new ScrollView(home);
        scroll.addView(body);
        TextView title=label(body,21);
        title.setText("Listening Room");
        title.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        status=label(body,15);
        status.setTextColor(0xffcbc7ce);
        status.setPadding(0,pad/2,0,pad);
        song=label(body,16);
        song.setPadding(pad,pad,pad,pad);
        song.setBackground(bg(home,0xff33262e,10));
        song.setTypeface(android.graphics.Typeface.DEFAULT_BOLD);
        permit=new Switch(home);
        permit.setText(t(R.string.share_controls));
        permit.setTextColor(0xfff7f6f7);
        permit.setMinHeight(dp(home,48));
        permit.setChecked(allowGuest);
        permit.setOnCheckedChangeListener((b,on)->{
            allowGuest=on;
            send("mobileRoom.permit("+on+")");
        });
        body.addView(permit,-1,-2);
        enter=action(body,t(R.string.sign_in),()->{
            if(account==null)app.login.start();
            else{account=null;app.login.logout();entry(t(R.string.signed_out));}
        });
        code=new EditText(home);
        code.setHint(t(R.string.code));
        code.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        code.setSingleLine();
        body.addView(code,-1,-2);
        join=action(body,t(R.string.join),()->connect(false));
        create=action(body,t(R.string.create),()->connect(true));
        copy=action(body,"",()->home.getSystemService(ClipboardManager.class)
            .setPrimaryClip(ClipData.newPlainText("osu!wave",copy.getText())));
        copy.setBackground(bg(home,0xff33262e,10));
        copy.setTextSize(17);
        accept=action(body,t(R.string.accept),()->send("mobileRoom.accept()"));
        reject=action(body,t(R.string.decline),()->send("mobileRoom.reject()"));
        map=action(body,t(R.string.open_map),()->openMap(set));
        list=line(home,true);
        body.addView(list,-1,-2);
        hold=action(body,t(R.string.pause),this::togglePause);
        hide=action(body,t(R.string.to_player),()->dialog.hide());
        hide.setTag("toPlayer");
        leave=action(body,t(R.string.leave),()->{stop();entry("");});
        dialog=new AlertDialog.Builder(home).setView(scroll).create();
        dialog.setOnKeyListener((d,key,event)->{
            if(key!=KeyEvent.KEYCODE_BACK||engine==null)return false;
            if(event.getAction()==KeyEvent.ACTION_UP)dialog.hide();
            return true;
        });
        dialog.setOnCancelListener(d->{
            dialog=null;
            if(connected()&&home!=null)attach(home);
        });
        dialog.setCanceledOnTouchOutside(false);
        entry("");
        dialog.show();
    }
    private void entry(String note){
        status.setText((note.isEmpty()?"":note+"\n")+(account==null?
            t(R.string.account_help):
            account.optString("username")+t(R.string.relay_help)));
        visible(enter,true);
        visible(permit,false);
        enter.setText(account==null?t(R.string.sign_in):t(R.string.sign_out));
        for(View v:new View[]{code,join,create})visible(v,account!=null);
        for(View v:new View[]{song,copy,accept,reject,map,list,hold,hide,leave})visible(v,false);
    }
    private void openMap(int id){
        if(id<=0)return;
        try{home.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(OSU+"beatmapsets/"+id)));}
        catch(ActivityNotFoundException e){Toast.makeText(home,t(R.string.browser_missing),Toast.LENGTH_SHORT).show();}
    }
    WebView web(){
        WebView v=new WebView(app);
        WebSettings settings=v.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(v,false);
        return v;
    }
    void signedIn(String message){
        account=app.login.profile();
        show();
        entry(message);
    }
    private JSONObject local(){
        Player p=app.player;
        if(!host||p==null||!p.ready||p.track==null||p.track.ids.isEmpty()||p.duration()<=0)return null;
        try{
            int id=p.track.ids.keySet().iterator().next();
            JSONObject ref=new JSONObject().put("setId",id).put("title",p.track.title).put("artist",p.track.artist);
            return new JSONObject().put("song",ref).put("hash",p.track.file).put("duration",p.duration()/1000.0)
                .put("time",Math.min(p.position(),p.duration())/1000.0).put("rate",1).put("tone",0)
                .put("preserve",true).put("playing",p.playing);
        }catch(JSONException e){return null;}
    }
    private void connect(boolean owner){
        if(account==null||engine!=null)return;
        host=owner;
        if(host&&local()==null){entry(t(R.string.play_first));return;}
        final String input=owner?"null":JSONObject.quote(code.getText().toString().trim());
        code.setText("");
        final WebView v=web();
        register(v);
        started=SystemClock.elapsedRealtime();
        for(View b:new View[]{enter,code,join,create})visible(b,false);
        visible(leave,true);
        status.setText(t(R.string.connecting));
        v.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public void onPageFinished(WebView w,String url){
                if(v!=engine||!ASSET.equals(url))return;
                v.evaluateJavascript("(()=>{if(!window.isSecureContext||!crypto.subtle||!crypto.randomUUID)return false;"+
                    "mobileRoom.begin("+account+","+input+");return true})()",ok->{
                    if(engine!=v)return;
                    if(!"true".equals(ok)){stop();entry(t(R.string.update_web));return;}
                    startSync();
                });
            }
        });
        v.loadUrl(ASSET);
        timer.postDelayed(()->{if(v==engine&&!loaded&&SystemClock.elapsedRealtime()-started>=15000){
            stop();entry(t(R.string.room_failed));
        }},16000);
    }
    void register(WebView v){
        engine=v; paused=false;
        app.activeRoom=this;
        if(!host)app.startForegroundService(new Intent(app,Player.class).setAction("room"));
        else if(app.player!=null)app.player.roomChanged();
        if(app.home!=null)app.home.now();
    }
    void startSync(){loaded=true;poll();}
    private void send(String js){if(engine!=null)engine.evaluateJavascript(js,null);}
    private void poll(){
        final WebView v=engine;
        if(v==null||!loaded||reading)return;
        timer.removeCallbacks(nextPoll);
        reading=true;
        v.evaluateJavascript("mobileRoom.tick("+local()+")",value->{
            if(v!=engine)return;
            reading=false;
            try{
                if(home!=null)render(new JSONObject(value));
            }catch(Exception e){stop();entry(t(R.string.sync_failed));}
            // A minimized host still publishes a clock (expires at 1800 ms).
            if(engine==v)timer.postDelayed(nextPoll,app.visible?350:host?1000:650);
        });
    }
    void visibility(boolean visible){
        if(engine==null)return;
        timer.removeCallbacks(nextPoll);
        poll();
    }
    void render(JSONObject value) throws JSONException,IOException{
        lastFrame=value;
        String state=value.getString("state");
        boolean request="request".equals(state),live="live".equals(state),waiting="waiting".equals(state);
        String label;
        switch(state){
            case "connecting":label=t(R.string.connecting);break;
            case "waiting":label=t(R.string.copy_invite);break;
            case "pending":case "request":label=t(R.string.verify)+value.optString("digits");break;
            case "reconnecting":label=t(R.string.reconnecting);break;
            case "live":label=t(R.string.together);break;
            default:
                stop();entry("invalid".equals(state)?t(R.string.relay_code):
                    "failed".equals(state)?t(R.string.offline):t(R.string.room_closed));return;
        }
        JSONObject other=value.optJSONObject("member");
        if(request&&!dialog.isShowing()&&app.visible)dialog.show();
        for(View b:new View[]{enter,code,join,create})visible(b,false);
        visible(leave,true);
        visible(copy,waiting);
        String invitation=value.optString("invite");
        if(!invitation.contentEquals(copy.getText()))copy.setText(invitation);
        visible(accept,request);visible(reject,request);
        visible(hide,live||waiting);
        visible(song,live);
        visible(permit,live&&host);
        allowed=live&&!host&&value.optBoolean("allowed");
        int delta=value.optInt("delta");
        value.remove("delta");
        if(live&&host&&allowGuest&&(delta==1||delta==-1)&&app.player!=null){
            app.player.move(delta);
        }
        boolean missing=false;
        JSONObject frame=host?local():value.optJSONObject("now");
        if(!live||frame==null){
            release();
            if(live)label=t(R.string.waiting);
            if(!t(R.string.waiting).contentEquals(song.getText()))song.setText(t(R.string.waiting));
        }else{
            JSONObject ref=frame.getJSONObject("song");
            set=ref.getInt("setId");
            String track=ref.optString("artist")+" — "+ref.optString("title");
            if(!track.contentEquals(song.getText()))song.setText(track);
            if(!frame.getBoolean("playing"))label=t(R.string.host_paused);
            if(!host){
                if(app.player!=null&&app.player.guest==null&&app.player.playing)app.player.pause();
                if(!app.tracks.containsKey(frame.getString("hash"))){
                    release();missing=true;
                }else{
                    follow(frame);
                    missing=ready&&Math.abs(deck.getDuration()-frame.getDouble("duration")*1000)>250;
                }
            }
        }
        if(!host&&live&&paused)label=t(R.string.paused);
        if(missing)label=t(R.string.missing);
        if(other!=null&&(request||live||"pending".equals(state)))
            label=other.getString("username")+" (#"+other.getInt("id")+")\n"+label;
        visible(map,missing);
        visible(hold,!host&&live&&frame!=null&&!missing);
        String toggle=paused?t(R.string.catch_up):t(R.string.pause);
        if(!toggle.contentEquals(hold.getText()))hold.setText(toggle);
        if(!label.contentEquals(status.getText()))status.setText(label);
        if(!host&&app.player!=null)app.player.guestState(this);
        queue(live&&frame!=null?frame.optJSONObject("upcoming"):null);
    }
    private void queue(JSONObject q)throws JSONException{
        String key=String.valueOf(q);
        if(key.equals(lastList))return;
        lastList=key;list.removeAllViews();visible(list,q!=null);
        if(q==null)return;
        int offset=q.getInt("start"),total=q.getInt("total");
        JSONArray items=q.getJSONArray("items");
        label(list,14).setText(t(R.string.queue)+(offset+1)+"–"+(offset+items.length())+" / "+total);
        for(int i=0;i<items.length();i++){
            JSONObject row=items.getJSONObject(i);
            int id=row.getInt("setId");
            action(list,row.optString("title")+"  ↗",()->openMap(id));
        }
        if(offset>0)action(list,t(R.string.back),()->send("mobileRoom.page("+(offset/4-1)+")"));
        if(offset+items.length()<total)action(list,t(R.string.next),()->send("mobileRoom.page("+(offset/4+1)+")"));
    }
    int position(){return ready?deck.getCurrentPosition():-1;}
    boolean playing(){return ready&&deck.isPlaying();}
    private void follow(JSONObject data)throws JSONException,IOException{
        String hash=data.getString("hash");
        if(!hash.equals(current)){
            release();
            current=hash;
            deck=new MediaPlayer();
            deck.setWakeMode(app,PowerManager.PARTIAL_WAKE_LOCK);
            deck.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build());
            deck.setOnPreparedListener(p->{if(deck==p)ready=true;});
            deck.setOnErrorListener((p,a,b)->{if(deck==p){release();paused=true;}return true;});
            deck.setDataSource(new File(app.getDir("music",0),app.tracks.get(hash).file).getPath());
            deck.prepareAsync();
        }
        if(!ready)return;
        double duration=data.getDouble("duration");
        if(Math.abs(deck.getDuration()-duration*1000)>250){if(deck.isPlaying())deck.pause();return;}
        boolean play=!paused&&data.getBoolean("playing")&&data.getDouble("time")<duration;
        if(!play&&deck.isPlaying())deck.pause();
        long target=(long)(data.getDouble("time")*1000);
        if(!paused&&Math.abs(deck.getCurrentPosition()-target)>(play?230:60))deck.seekTo(target,MediaPlayer.SEEK_CLOSEST);
        if(!play)return;
        if(!deck.isPlaying()&&audio.requestAudioFocus(focus)!=AudioManager.AUDIOFOCUS_REQUEST_GRANTED){background();return;}
        float speed=(float)data.getDouble("rate");
        float pitch=(float)Math.pow(2,data.getDouble("tone")/12)*(data.getBoolean("preserve")?1:speed);
        PlaybackParams params=deck.getPlaybackParams();
        if(Math.abs(params.getSpeed()-speed)>.001||Math.abs(params.getPitch()-pitch)>.001)
            deck.setPlaybackParams(params.setSpeed(speed).setPitch(pitch));
        if(!deck.isPlaying())deck.start();
    }
    void background(){
        paused=true;
        if(ready&&deck.isPlaying())deck.pause();
        if(deck!=null)audio.abandonAudioFocusRequest(focus);
        if(!host&&app.player!=null)app.player.guestState(this);
    }
    private void release(){
        if(deck!=null){deck.release();audio.abandonAudioFocusRequest(focus);}
        deck=null;ready=false;current="";
    }
    void end(){
        stop();
        if(dialog!=null)entry("");
    }
    private void stop(){
        lastFrame=null;
        allowGuest=allowed=false;
        if(permit!=null)permit.setChecked(false);
        timer.removeCallbacksAndMessages(null);
        loaded=reading=false;
        release();
        lastList="";
        if(engine!=null){
            WebView old=engine;
            engine=null;
            old.evaluateJavascript("mobileRoom.stop()",null);
            new Handler(Looper.getMainLooper()).postDelayed(old::destroy,250);
        }
        if(app.activeRoom==this){
            app.activeRoom=null;
            if(app.player!=null){
                if(app.player.guest==this)app.player.stopSelf();
                else app.player.roomChanged();
            }
            if(app.home!=null)app.home.now();
        }
    }
    void destroy(){
        stop();
        if(dialog!=null)dialog.dismiss();
    }
}
