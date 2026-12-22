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
    private AlertDialog confirmLeave;
    private WebView engine;
    private boolean loaded,reading;
    private int syncErrors;
    private String previousState="";
    // Never log invitations, song data, account details or exception messages.
    private void syncError(Exception error){
        if(syncErrors++==0){
            String where="";
            for(StackTraceElement line:error.getStackTrace()){
                if(line.getClassName().startsWith("com.tohrumeow.osuwave.")){
                    where=" "+line.getFileName()+":"+line.getLineNumber();
                    break;
                }
            }
            android.util.Log.w("WaveRoom","sync "+error.getClass().getSimpleName()+where);
        }
        // One transient WebView response or media transition must not send
        // a leave command to the other device. Bound retries on persistent errors.
        if(syncErrors>=5){stop();entry(t(R.string.sync_failed));}
    }
    private final Runnable nextPoll=this::poll;
    private JSONObject account;
    private TextView artist,elapsed,retry,bring;
    private ProgressBar timeline;
    private LinearLayout recovery;
    private TextView status,song,copy,join,create,enter,accept,reject,leave,hold,hide,map;
    private LinearLayout list,members,playingCard;
    private void roomButton(LinearLayout bar,TextView button,boolean primary){
        button.setSingleLine(true);WaveUI.select(button,primary,10);
        button.setAutoSizeTextTypeUniformWithConfiguration(9,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
        button.setPadding(dp(home,5),0,dp(home,5),0);
        LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,dp(home,44),1);
        slot.setMargins(dp(home,3),dp(home,3),dp(home,3),dp(home,3));
        bar.addView(button,slot);
    }
    private ImageView artwork;
    private int hostPage,guestPage;
    private String people="",picture="";
    private void participants(JSONObject peer){
        String key=host+"/"+(account==null?0:account.optInt("id"))+"/"+peer;
        if(people.equals(key))return;
        members.removeAllViews();people=key;
        for(JSONObject person:new JSONObject[]{account,peer}){
            if(person==null)continue;
            LinearLayout chip=line(home,false);
            chip.setPadding(dp(home,8),dp(home,8),dp(home,8),dp(home,8));
            chip.setBackground(WaveUI.choice(home,false,13));
            ImageView image=new ImageView(home);MapArt.avatar(image,person);
            chip.addView(image,dp(home,34),dp(home,34));
            String role=peer==null?"#"+person.optInt("id"):t((person==account)==host?R.string.room_host:R.string.room_guest);
            if(peer!=null&&home.getResources().getConfiguration().screenWidthDp>=600)role+=" · #"+person.optInt("id");
            LinearLayout identity=labels(home,person.optString("username"),role);
            identity.setPadding(dp(home,7),0,0,0);
            for(int j=0;j<2;j++)((TextView)identity.getChildAt(j)).setAutoSizeTextTypeUniformWithConfiguration(9,j==0?15:13,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            chip.addView(identity,stretch());
            LinearLayout.LayoutParams slot=stretch();slot.gravity=Gravity.TOP;slot.setMargins(dp(home,2),dp(home,4),dp(home,4),dp(home,4));
            members.addView(chip,slot);
        }
    }
    private EditText code;
    private boolean host,paused,ready,startingGuest;
    private Switch permit,autoDownload,shareList;
    private String missingAudio="";
    private Maps.Track streamed;
    private int streamTime,streamLength;
    private boolean streamLive,streamPlaying;
    private float[] streamLevels;
    private long meterUntil,lastSample;
    private boolean sampling;
    float[] levels(){
        WebView view=engine;
        if(streamed==null||view==null||!streamPlaying||paused)return null;
        long now=SystemClock.elapsedRealtime();
        meterUntil=now+350;
        if(!sampling&&now-lastSample>=16){
            sampling=true;lastSample=now;
            Maps.Track target=streamed;
            // Only the local WebView analyser runs at display cadence. No room traffic.
            view.evaluateJavascript("mobileRoom.spectrum()",result->{
                if(view!=engine)return;
                sampling=false;
                if(streamed!=target)return;
                if(result==null||result.length()!=122){streamLevels=null;return;}
                if(streamLevels==null)streamLevels=new float[120];
                for(int i=0;i<120;i++)streamLevels[i]=Math.max(0,Math.min(255,result.charAt(i+1)-256))/255f;
            });
        }
        return streamLevels;
    }
    private boolean fullList;
    private TextView controlsHint;
    private boolean allowGuest,allowed;
    private final RoomFetch fetch=new RoomFetch();
    private String expected="",rejected="",saveOnce="";
    private Maps.Index lastIndex;
    void pick(Maps.Track row){
        pick(MapArt.set(row),MapArt.map(row));
    }
    private void pick(int setId,int mapId){
        if(!allowed||engine==null){home.toast(t(R.string.skip_locked));return;}
        if(setId<=0){home.toast(t(R.string.room_no_song));return;}
        WebView view=engine;
        view.evaluateJavascript("mobileRoom.pick("+setId+","+mapId+")",ok->{
            if(view!=engine||home==null)return;
            if(!"true".equals(ok))home.toast(t(R.string.skip_locked));
            else paused=false;
        });
    }
    void skip(int direction){
        if(!allowed){
            Toast.makeText(app,t(R.string.skip_locked),Toast.LENGTH_SHORT).show();
            return;
        }
        send("mobileRoom.skip("+(direction>0?1:-1)+")");
    }
    private TextView roomMods;
    boolean allTracks=true;
    private boolean modAllowed;
    private String singleTrack;
    boolean canRate(){return !guest()||allowed&&modAllowed;}
    private final Runnable publishRate=this::sendRate;
    private void sendRate(){
        Player p=app.player;
        if(engine!=null&&canRate()&&p!=null&&p.guest==this&&p.track!=null&&rateFile.equals(p.track.file))
            send("mobileRoom.rate("+p.speed+","+p.preserve+","+allTracks+")");
    }
    private long ratePending;
    private String rateFile="";
    void requestRate(){
        ratePending=SystemClock.elapsedRealtime()+900;
        rateFile=app.player.track.file;
        timer.removeCallbacks(publishRate);
        timer.postDelayed(publishRate,135);
    }
    void rememberRate(Player p){
        if(!host||p.track==null)return;
        singleTrack=allTracks?null:p.track.file;
    }
    void beforeTrack(Player p){
        if(singleTrack!=null&&!singleTrack.equals(p.track.file)){
            singleTrack=null;p.speed=1;p.preserve=true;
        }
    }
    private JSONObject lastFrame;
    boolean guest(){return !host;}
    boolean paused(){return paused;}
    int duration(){return streamed!=null?streamLength:ready?deck.getDuration():0;}
    Maps.Track currentTrack(){return streamed!=null?streamed:app.tracks.get(current);}
    void togglePause(){
        if(paused){paused=false;poll();}
        else background();
    }
    void detach(){
        dismissLeave();
        if(dialog!=null)dialog.dismiss();
        dialog=null;
        home=null;
        status=song=copy=join=create=enter=accept=reject=leave=hold=hide=map=null;
        members=playingCard=list=null;artwork=null;code=null;permit=null;lastList=people=picture="";
    }
    void attach(Home h){
        home=h;
        show();
        dialog.dismiss();
        if(lastFrame!=null)try{render(lastFrame);}catch(Exception e){syncError(e);}
    }
    private long lastCorrection;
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
    private void dismissLeave(){
        if(confirmLeave!=null)confirmLeave.dismiss();
        confirmLeave=null;
    }
    private void askLeave(){
        if(engine==null||confirmLeave!=null)return;
        WebView session=engine;
        confirmLeave=new AlertDialog.Builder(home)
            .setTitle(t(R.string.room))
            .setNegativeButton(t(R.string.cancel),null)
            .setPositiveButton(t(R.string.room_exit_short),(d,i)->{
                if(engine==session){stop();entry("");}
            }).create();
        confirmLeave.setOnDismissListener(d->{if(d==confirmLeave)confirmLeave=null;});
        confirmLeave.show();
    }
    void show(){
        if(dialog!=null){dialog.show();return;}
        LinearLayout body=line(home,true);
        int pad=dp(home,16);
        body.setPadding(pad,pad,pad,0);
        ScrollView scroll=new ScrollView(home);
        scroll.setVerticalScrollBarEnabled(false);
        scroll.setVerticalFadingEdgeEnabled(true);scroll.setFadingEdgeLength(dp(home,12));
        scroll.addView(body);
        TextView title=label(body,21);
        title.setText(t(R.string.room));
        title.setTypeface(face(home,true));
        status=label(body,15);
        status.setTextColor(0xffcbc7ce);
        status.setPadding(0,pad/2,0,pad);
        members=line(home,false);members.setGravity(Gravity.TOP);members.setPadding(0,dp(home,4),0,dp(home,6));members.setBaselineAligned(false);people=picture=lastList="";body.addView(members,-1,-2);
        playingCard=line(home,false);
        playingCard.setBackground(WaveUI.choice(home,false,16));
        playingCard.setPadding(pad,pad,pad,pad);
        artwork=new ImageView(home);artwork.setScaleType(ImageView.ScaleType.CENTER_CROP);
        artwork.setBackground(bg(home,PANEL,8));artwork.setClipToOutline(true);
        int side=dp(home,home.getResources().getConfiguration().screenWidthDp>=600?102:80);
        playingCard.addView(artwork,side,side);
        LinearLayout info=line(home,true);info.setPadding(pad,0,0,0);
        TextView now=label(info,12);now.setText(t(R.string.wave_now));now.setTextColor(PINK);
        song=label(info,16);song.setTypeface(face(home,true));song.setMaxLines(2);
        song.setEllipsize(android.text.TextUtils.TruncateAt.END);
        artist=label(info,13);artist.setTextColor(MUTED);artist.setMaxLines(1);
        artist.setEllipsize(android.text.TextUtils.TruncateAt.END);
        timeline=new ProgressBar(home,null,android.R.attr.progressBarStyleHorizontal);
        timeline.setMax(1000);timeline.setProgressTintList(android.content.res.ColorStateList.valueOf(PINK));
        timeline.setProgressBackgroundTintList(android.content.res.ColorStateList.valueOf(0x35ffffff));
        info.addView(timeline,-1,dp(home,12));
        elapsed=label(info,11);elapsed.setTextColor(0xffddd5dd);
        playingCard.addView(info,stretch());body.addView(playingCard,-1,-2);
        roomMods=action(body,t(R.string.wave_mods),()->{
            if(app.player!=null&&canRate())home.sleeve.speedSheet(app.player);
            else home.toast(t(R.string.skip_locked));
        });
        WaveUI.select(roomMods,false,10);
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
        shareList=new Switch(home);
        shareList.setText(t(R.string.room_full_list));
        shareList.setTextColor(WHITE);shareList.setMinHeight(dp(home,46));
        shareList.setChecked(fullList);
        shareList.setOnCheckedChangeListener((b,on)->{fullList=on;hostPage=0;});
        body.addView(shareList,-1,-2);
        controlsHint=label(body,13);controlsHint.setText(t(R.string.room_hint));
        controlsHint.setTextColor(MUTED);controlsHint.setPadding(0,pad/2,0,0);
        autoDownload=new Switch(home);
        autoDownload.setText(t(R.string.room_auto));autoDownload.setTextSize(13);
        autoDownload.setTextColor(WHITE);autoDownload.setMinHeight(dp(home,46));
        autoDownload.setChecked(app.getSharedPreferences("wave",0).getBoolean("roomAuto",true));
        autoDownload.setOnCheckedChangeListener((b,on)->{
            app.getSharedPreferences("wave",0).edit().putBoolean("roomAuto",on).apply();
            saveOnce="";fetch.reset();poll();
        });
        body.addView(autoDownload,-1,-2);
        for(Switch s:new Switch[]{permit,shareList,autoDownload}){
            s.setSwitchPadding(dp(home,8));
            s.setThumbTintList(new android.content.res.ColorStateList(
                new int[][]{new int[]{android.R.attr.state_checked},new int[]{}},new int[]{PINK,MUTED}));
            s.setTrackTintList(android.content.res.ColorStateList.valueOf(0x40ff80ab));
        }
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
        WaveUI.select(copy,false,10);
        copy.setTextSize(17);
        accept=action(body,t(R.string.accept),()->send("mobileRoom.accept()"));
        reject=action(body,t(R.string.decline),()->send("mobileRoom.reject()"));
        recovery=line(home,false);body.addView(recovery,-1,-2);
        retry=home.button(t(R.string.wave_refresh),()->{
            String selected=expected;
            Runnable restart=()->{
                if(!selected.equals(expected))return;
                fetch.reset();rejected="";saveOnce=selected;poll();
            };
            if((app.connectedPC==null||fetch.failed())&&app.allowedMirrors()==0)home.chooseMirrors(restart);
            else restart.run();
        });
        bring=home.button(t(R.string.import_action),()->{dialog.dismiss();home.imports();});
        roomButton(recovery,retry,false);roomButton(recovery,bring,false);
        map=action(body,t(R.string.open_map),()->openMap(set));
        list=line(home,true);
        body.addView(list,-1,-2);
        LinearLayout footer=line(home,false);
        footer.setPadding(pad-dp(home,3),dp(home,9),pad-dp(home,3),pad-dp(home,3));
        hold=home.button(t(R.string.pause),this::togglePause);
        hide=home.button(t(R.string.to_player),()->dialog.dismiss());hide.setTag("toPlayer");
        leave=home.button(t(R.string.room_exit_short),this::askLeave);
        leave.setContentDescription(t(R.string.leave));
        roomButton(footer,hold,false);roomButton(footer,hide,true);roomButton(footer,leave,false);
        LinearLayout content=line(home,true);
        content.setBackground(WaveUI.panel(home,22));content.setClipToOutline(true);
        content.addView(scroll,new LinearLayout.LayoutParams(-1,-2,1));
        content.addView(footer,-1,-2);
        dialog=new AlertDialog.Builder(home).setView(content).create();
        dialog.setOnKeyListener((d,key,event)->{
            if(key!=KeyEvent.KEYCODE_BACK||engine==null)return false;
            if(event.getAction()==KeyEvent.ACTION_UP&&!event.isCanceled()&&d==dialog)dialog.dismiss();
            return true;
        });
        dialog.setOnCancelListener(d->{
            // Gesture back may cancel the native dialog without sending KEYCODE_BACK.
            // Keep the bound views for reopening. Reattaching can replay a stale frame.
            if(d==dialog&&!connected())dialog=null;
        });
        dialog.getWindow().setBackgroundDrawable(new android.graphics.drawable.ColorDrawable(0));
        dialog.getWindow().setDimAmount(.65f);
        dialog.setCanceledOnTouchOutside(false);
        entry("");
        dialog.show();
        int width=home.getResources().getDisplayMetrics().widthPixels;
        dialog.getWindow().setLayout(Math.min(width-dp(home,32),dp(home,560)),-2);
    }
    private void entry(String note){
        participants(null);hostPage=guestPage=0;
        status.setText((note.isEmpty()?"":note+"\n")+(account==null?
            t(R.string.account_help):
            t(R.string.relay_help).replaceFirst("^\\s*·\\s*","")));
        visible(enter,true);
        visible(permit,false);
        visible(shareList,false);
        enter.setText(account==null?t(R.string.sign_in):t(R.string.sign_out));
        for(View v:new View[]{code,join,create})visible(v,account!=null);
        for(View v:new View[]{roomMods,playingCard,copy,accept,reject,map,list,hold,hide,leave,recovery,autoDownload,controlsHint})visible(v,false);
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
        settings.setMediaPlaybackRequiresUserGesture(false);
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
        if(!host||p==null||!p.ready||p.track==null||p.track.remote||p.track.ids.isEmpty()||p.duration()<=0)return null;
        try{
            int id=p.track.ids.keySet().iterator().next();
            JSONObject ref=new JSONObject().put("setId",id).put("mapId",MapArt.map(p.track)).put("title",p.track.title).put("artist",p.track.artist);
            return new JSONObject().put("song",ref).put("hash",p.track.file).put("duration",p.duration()/1000.0)
                .put("time",Math.min(p.position(),p.duration())/1000.0).put("rate",p.speed).put("tone",0)
                .put("preserve",p.preserve).put("playing",p.playing).put("upcoming",p.upcoming(guestPage,fullList));
        }catch(JSONException e){return null;}
    }
    private void connect(boolean owner){
        if(account==null||engine!=null)return;
        host=owner;
        missingAudio="";
        if(host&&local()==null){entry(t(R.string.play_first));return;}
        final String input=owner?"null":JSONObject.quote(code.getText().toString().trim());
        android.view.inputmethod.InputMethodManager ime=home.getSystemService(android.view.inputmethod.InputMethodManager.class);
        if(ime!=null)ime.hideSoftInputFromWindow(code.getWindowToken(),0);
        code.clearFocus();
        code.setText("");
        final WebView v;
        try { v=web(); }
        catch(RuntimeException | LinkageError unavailable){entry(t(R.string.update_web));return;}
        register(v);
        started=SystemClock.elapsedRealtime();
        for(View b:new View[]{enter,code,join,create})visible(b,false);
        visible(leave,true);
        status.setText(t(R.string.connecting));
        v.setWebViewClient(new WebViewClient(){
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                if(view==engine){
                    engine=null;
                    stop();
                    if(home!=null&&dialog!=null)entry(t(R.string.update_web));
                }
                view.destroy();
                return true;
            }
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public void onPageFinished(WebView w,String url){
                if(v!=engine||!ASSET.equals(url))return;
                v.evaluateJavascript("(()=>{if(!window.isSecureContext||!crypto.subtle||!crypto.getRandomValues)return false;"+
                    "mobileRoom.begin("+account+","+input+");return true})()",ok->{
                    if(engine!=v)return;
                    if(!"true".equals(ok)){stop();if(home!=null)entry(t(R.string.update_web));return;}
                    startSync();
                });
            }
        });
        v.loadUrl(ASSET);
        timer.postDelayed(()->{if(v==engine&&!loaded&&SystemClock.elapsedRealtime()-started>=15000){
            stop();if(home!=null)entry(t(R.string.room_failed));
        }},16000);
    }
    void register(WebView v){
        engine=v; paused=false; syncErrors=0;previousState="";
        app.activeRoom=this;
        // A code starts a handshake, not a media session. Keep the existing
        // player intact until the host accepts and we have a local recording.
        if(host&&app.player!=null)app.player.roomChanged();
        if(app.home!=null)app.home.now();
    }
    void startSync(){loaded=true;poll();}
    private void send(String js){if(engine!=null)engine.evaluateJavascript(js,null);}
    private void poll(){
        final WebView v=engine;
        if(v==null||!loaded||reading)return;
        timer.removeCallbacks(nextPoll);
        reading=true;
        v.evaluateJavascript("mobileRoom.tick("+local()+","+paused+","+JSONObject.quote(missingAudio)+","+(SystemClock.elapsedRealtime()<meterUntil)+")",value->{
            if(v!=engine)return;
            reading=false;
            try{
                if(home!=null){render(new JSONObject(value));syncErrors=0;}
            }catch(Exception e){syncError(e);}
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
        String event=state+" "+value.optString("route")+" audio="+value.optString("directState");
        if(!event.equals(previousState)){
            previousState=event;
            android.util.Log.i("WaveRoom",(host?"host ":"guest ")+event);
        }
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
        home.roomCaption(live,waiting||request);
        JSONObject other=value.optJSONObject("member");
        if(request&&!dialog.isShowing()&&app.visible)dialog.show();
        for(View b:new View[]{enter,code,join,create})visible(b,false);
        visible(leave,true);
        visible(copy,waiting);
        String invitation=value.optString("invite");
        if(!invitation.contentEquals(copy.getText()))copy.setText(invitation);
        visible(accept,request);visible(reject,request);
        visible(hide,live||waiting);
        visible(playingCard,live);
        if(host)guestPage=value.optInt("requestedPage",0);
        visible(permit,live&&host);
        visible(shareList,live&&host);
        allowed=live&&!host&&value.optBoolean("allowed");
        modAllowed=value.optBoolean("canRate");
        visible(roomMods,live);
        JSONObject mod=value.optJSONObject("rateChange");
        value.remove("rateChange");
        if(live&&host&&allowGuest&&mod!=null&&app.player!=null&&app.player.track!=null&&
            mod.optString("hash").equals(app.player.track.file)){
            allTracks=mod.optBoolean("all",true);
            app.player.rate((float)mod.optDouble("rate"),mod.optBoolean("preserve",true));
            if(home.tablet!=null)home.tablet.sync();
        }
        int delta=value.optInt("delta");
        value.remove("delta");
        if(live&&host&&allowGuest&&(delta==1||delta==-1)&&app.player!=null){
            app.player.move(delta);
        }
        JSONObject picked=value.optJSONObject("pick");
        value.remove("pick");
        if(live&&host&&allowGuest&&picked!=null){
            Maps.Track chosen=app.index.roomSong("",picked.optInt("setId"),picked.optInt("mapId"));
            if(chosen!=null){
                ArrayList<Maps.Track> songs=app.queue==null?new ArrayList<>():new ArrayList<>(app.queue);
                if(!songs.contains(chosen))songs.add(chosen);
                home.playTracks(songs,songs.indexOf(chosen));
            }
        }
        if(live&&!host&&value.optBoolean("pickFailed"))home.toast(t(R.string.room_no_song));
        value.remove("pickFailed");
        boolean missing=false,offerSave=false;
        missingAudio="";
        JSONObject frame=host?local():value.optJSONObject("now");
        if(!live||frame==null){
            streamed=null;
            release();fetch.reset();expected=rejected=saveOnce="";timeline.setProgress(0);elapsed.setText("");artist.setText("");
            picture="";artwork.setTag(null);artwork.setImageDrawable(null);
            if(live)label=t(R.string.waiting);
            if(!t(R.string.waiting).contentEquals(song.getText()))song.setText(t(R.string.waiting));
        }else{
            JSONObject ref=frame.getJSONObject("song");
            set=ref.getInt("setId");
            String track=ref.optString("title");
            String hash=frame.optString("hash");
            int mapId=ref.optInt("mapId");
            if(!expected.equals(hash)){
                fetch.reset();expected=hash;rejected=saveOnce="";
            }
            if(lastIndex!=app.index){lastIndex=app.index;rejected="";}
            Maps.Track match=app.index.roomSong(hash,set,mapId);
            if(match!=null&&(match.remote||match.file==null||match.file.equals(rejected)||
                !new File(app.getDir("music",0),match.file).isFile()))match=null;
            String key=hash+"/"+set+"/"+(match==null?"":match.file);
            if(!picture.equals(key)){
                picture=key;
                art(artwork,match,set);
            }
            if(!track.contentEquals(song.getText()))song.setText(track);
            artist.setText(ref.optString("artist"));
            double time=frame.optDouble("time",0),duration=frame.optDouble("duration",0);
            timeline.setProgress((int)(1000*time/Math.max(.001,duration)));
            elapsed.setText(clock(time)+"  /  "+clock(duration));
            if(!frame.getBoolean("playing"))label=t(R.string.host_paused);
            if(!host){
                Player listener=app.player;
                if(listener!=null&&listener.guest==this&&SystemClock.elapsedRealtime()>ratePending){
                    float nextRate=(float)frame.optDouble("rate",1);
                    boolean keep=frame.optBoolean("preserve",true);
                    if(nextRate!=listener.speed||keep!=listener.preserve){
                        listener.speed=nextRate;listener.preserve=keep;
                        if(home.tablet!=null)home.tablet.sync();
                    }
                }
                if(app.player!=null&&app.player.guest==null&&app.player.playing)app.player.pause();
                boolean canStream=value.optBoolean("canStream");
                String file="room-"+set+"-"+mapId+"-"+hash;
                // A live stream contains no complete file. Fetch a verified copy separately
                // and keep the current stream playing while the library indexes it.
                offerSave=match==null&&canStream&&set>0&&hash.matches("[a-f0-9]{64}");
                if(match==null&&!fetch.loading&&engine!=null&&app.activeRoom==this&&
                    (hash.equals(saveOnce)||app.getSharedPreferences("wave",0).getBoolean("roomAuto",true))&&
                    (app.connectedPC!=null||app.allowedMirrors()!=0)){
                    Maps.Track wanted=new Maps.Track(track,ref.optString("artist"),null);
                    wanted.add(set,mapId);
                    fetch.request(this,app,wanted,hash,duration);
                }
                if(streamed!=null&&(!file.equals(streamed.file)||!canStream||
                    (match!=null&&!"live".equals(value.optString("directState")))))streamed=null;
                if(canStream&&(match==null||streamed!=null)){
                    missingAudio=hash;
                    release();
                    if(streamed==null||!file.equals(streamed.file)){
                        streamLevels=null;
                        streamed=new Maps.Track(track,ref.optString("artist"),file);
                        streamed.remote=true;
                        streamed.add(set,mapId);
                    }
                    streamTime=(int)(time*1000);streamLength=(int)(duration*1000);
                    streamPlaying=frame.optBoolean("playing");
                    streamLive="live".equals(value.optString("directState"));
                    if(!streamLive)label=t(R.string.connecting);
                    if(engine!=null&&(app.player==null||app.player.guest!=this)&&!startingGuest&&app.visible){
                        app.startForegroundService(new Intent(app,Player.class).setAction("room"));
                        startingGuest=true;
                    }else if(app.player!=null&&app.player.guest==this)startingGuest=false;
                }else if(match==null){
                    release();missing=true;
                }else if(engine!=null&&(app.player==null||app.player.guest!=this)){
                    if(!startingGuest&&app.visible){
                        app.startForegroundService(new Intent(app,Player.class).setAction("room"));
                        startingGuest=true;
                    }
                    label=t(R.string.connecting);
                }else{
                    startingGuest=false;
                    if(fetch.loading)fetch.reset();
                    try{follow(frame,match);}
                    catch(IOException|IllegalArgumentException|IllegalStateException unavailable){
                        rejected=match.file;release();
                    }
                    missing=!rejected.isEmpty()&&current.isEmpty();
                }
            }
        }
        if(!host&&live&&paused)label=t(R.string.paused);
        boolean loading=missing&&(fetch.loading||app.busy);
        if(missing)label=loading?(app.busy?t(R.string.loading):"↓ "+t(fetch.fromPC?R.string.from_pc:R.string.mirror_download)+"…"):t(R.string.room_import);
        status.setTextColor(live&&!missing?0xff8adbb6:missing?PINK:MUTED);
        participants(request||live||"pending".equals(state)||"reconnecting".equals(state)?other:null);
        if(other!=null&&(request||"pending".equals(state)))label=other.optString("username")+" (#"+other.optInt("id")+")\n"+label;
        visible(map,missing&&!loading);
        visible(recovery,missing&&!loading||offerSave&&!fetch.loading&&!app.busy);
        visible(bring,!offerSave);
        String actionLabel=t(offerSave?R.string.mirror_download:R.string.wave_refresh);
        if(!actionLabel.contentEquals(retry.getText()))retry.setText(actionLabel);
        visible(autoDownload,live&&!host);
        visible(controlsHint,live&&!host&&allowed);
        visible(hold,!host&&live&&frame!=null&&!missing);
        String toggle=paused?t(R.string.catch_up):t(R.string.pause);
        if(!toggle.contentEquals(hold.getText()))hold.setText(toggle);
        if(!label.contentEquals(status.getText()))status.setText(label);
        if(!host&&app.player!=null)app.player.guestState(this);
        if(!live){lastList="";visible(list,false);}
        else queue(frame==null?null:host&&app.player!=null?app.player.upcoming(hostPage,fullList):frame.optJSONObject("upcoming"));
    }
    private static String clock(double seconds){
        int n=(int)Math.max(0,seconds);
        return String.format(Locale.ROOT,"%d:%02d",n/60,n%60);
    }
    private void art(ImageView view,Maps.Track song,int setId){
        if(song==null)song=app.index.lookup.get("s"+setId);
        if(song==null){
            Maps.Track ref=new Maps.Track("","",null);ref.add(setId,0);
            song=app.connectedPC==null?null:app.connectedPC.match(ref);
            if(song==null)song=ref;
            else{
                WaveConnect.Audio source=app.connectedPC.source(song);
                if(source!=null&&source.item.hasCover){
                    Maps.Track pc=song;
                    MapArt.loadPC(app,source,()->{if(pc.file.equals(view.getTag()))MapArt.bind(view,pc);});
                }
            }
        }
        MapArt.bind(view,song);
        if(view.getDrawable()==null)view.setImageResource(R.drawable.wave_logo);
    }
    private void page(int page){
        if(!host){send("mobileRoom.page("+page+")");return;}
        hostPage=page;
        if(app.player!=null)try{queue(app.player.upcoming(page,fullList));}catch(JSONException ignored){}
    }
    private void queue(JSONObject q)throws JSONException{
        String key=allowed+":"+String.valueOf(q);
        if(key.equals(lastList))return;
        lastList=key;list.removeAllViews();visible(list,true);
        int gap=dp(home,home.getResources().getConfiguration().screenHeightDp<850?6:10);
        list.setPadding(0,gap,0,0);
        if(q==null){
            TextView empty=label(list,14);empty.setText(t(R.string.queue_empty));empty.setTextColor(MUTED);
            empty.setPadding(gap,gap,gap,gap);
            return;
        }
        int offset=q.getInt("start"),total=q.getInt("total");
        JSONArray items=q.getJSONArray("items");
        LinearLayout paging=line(home,false);list.addView(paging,-1,dp(home,40));
        TextView header=text(home,t(R.string.queue)+(offset+1)+"–"+(offset+items.length())+" / "+total,13,MUTED);
        paging.addView(header,stretch());
        if(total>4){
            TextView prev=home.button("‹",()->page(offset/4-1)),next=home.button("›",()->page(offset/4+1));
            prev.setContentDescription(t(R.string.back));next.setContentDescription(t(R.string.next));
            prev.setEnabled(offset>0);next.setEnabled(offset+items.length()<total);
            for(TextView button:new TextView[]{prev,next}){
                button.setTextSize(25);button.setAlpha(button.isEnabled()?1f:.3f);button.setMinHeight(0);
                paging.addView(button,dp(home,42),dp(home,40));
            }
        }
        for(int i=0;i<items.length();i++){
            JSONObject row=items.getJSONObject(i);
            int id=row.getInt("setId");
            LinearLayout item=line(home,false);item.setPadding(gap,gap,gap,gap);
            item.setBackground(WaveUI.choice(home,false,12));
            ImageView jacket=new ImageView(home);jacket.setScaleType(ImageView.ScaleType.CENTER_CROP);
            jacket.setBackground(bg(home,PANEL,7));jacket.setClipToOutline(true);
            art(jacket,null,id);item.addView(jacket,dp(home,42),dp(home,42));
            String artist=row.optString("artist");
            LinearLayout text=labels(home,row.optString("title"),artist);
            item.addView(text,stretch());
            if(allowed){
                item.addView(text(home,"▶",17,PINK));
                item.setOnClickListener(v->pick(id,row.optInt("mapId")));
            }else{
                item.addView(text(home,"↗",17,MUTED));
                item.setOnClickListener(v->openMap(id));
            }
            LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(-1,-2);
            params.bottomMargin=dp(home,6);list.addView(item,params);
        }

    }
    int position(){return streamed!=null?(streamLive?streamTime:-1):ready?deck.getCurrentPosition():-1;}
    boolean playing(){return streamed!=null?streamLive&&streamPlaying&&!paused:ready&&deck.isPlaying();}
    private long lastSeek=-1,seekPoint,seekBias;
    private long previousTarget=-1,previousTick;
    private double seekRate;
    private void follow(JSONObject data,Maps.Track track)throws JSONException,IOException{
        String hash=track.file;
        if(!hash.equals(current)){
            release();
            current=hash;
            deck=new MediaPlayer();
            deck.setWakeMode(app,PowerManager.PARTIAL_WAKE_LOCK);
            deck.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build());
            deck.setOnPreparedListener(p->{
                if(deck!=p)return;
                if(app.player!=null&&app.player.guest==this)app.player.tone.attach(p,app.player.gain);
                ready=true;
            });
            deck.setOnErrorListener((p,a,b)->{if(deck==p){rejected=hash;release();}return true;});
            deck.setDataSource(new File(app.getDir("music",0),app.tracks.get(hash).file).getPath());
            deck.prepareAsync();
        }
        if(!ready)return;
        double duration=data.getDouble("duration");
        // Identical files may report different lengths on Android (VBR metadata).
        // A re-tagged map still needs both a unique ID match and a matching duration.
        if(!hash.equals(expected)&&Math.abs(deck.getDuration()-duration*1000)>350){
            rejected=hash;release();return;
        }
        boolean play=!paused&&data.getBoolean("playing")&&data.getDouble("time")<duration;
        if(!play&&deck.isPlaying())deck.pause();
        long target=(long)(data.getDouble("time")*1000);
        long clock=SystemClock.elapsedRealtime();
        long actual=deck.getCurrentPosition(),drift=Math.abs(actual-target);
        double rate=play?data.getDouble("rate"):0;
        // A late relay sample can briefly move the host clock backwards.
        // Wait one tick before seeking an already playing decoder on such a sample.
        // Large jumps, pauses and initial playback must still apply immediately.
        boolean late=play&&deck.isPlaying()&&previousTarget>=0&&drift<1400
            &&previousTarget+(clock-previousTick)*rate-target>250;
        previousTarget=play?target:-1;
        previousTick=clock;
        // Some Android AAC decoders land consistently ahead of the requested
        // timestamp. Measure the landing after the seek settles, per recording.
        // Never learn an offset from a host jump, pause or rate change.
        if(lastSeek>=0){
            long age=clock-lastSeek;
            double projected=seekPoint+age*seekRate;
            if(!play||seekRate!=rate||Math.abs(projected-target)>250)lastSeek=-1;
            else if(age>=320){
                // A delayed network sample can disagree with the actual seek landing.
                // Only compensate when both clocks agree on the direction.
                long landing=Math.round(actual-projected);
                if(age<1300&&drift>150&&drift<1400&&Math.abs(landing)>100
                        &&Long.signum(landing)==Long.signum(actual-target))
                    seekBias=Math.max(-1200,Math.min(1200,seekBias+landing));
                lastSeek=-1;
            }
        }
        boolean settling=play&&deck.isPlaying()&&drift<1200&&clock-lastCorrection<1500;
        if(!paused&&!late&&!settling&&drift>(play?180:60)&&lastSeek<0){
            lastCorrection=clock;
            deck.seekTo(Math.max(0,target-(play?seekBias:0)),MediaPlayer.SEEK_CLOSEST);
            if(play){lastSeek=clock;seekPoint=target;seekRate=rate;}
        }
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
        if(!missingAudio.isEmpty())poll();
        if(ready&&deck.isPlaying())deck.pause();
        if(deck!=null)audio.abandonAudioFocusRequest(focus);
        if(!host&&app.player!=null)app.player.guestState(this);
    }
    private void release(){
        if(deck!=null&&app.player!=null&&app.player.guest==this)app.player.tone.release();
        if(deck!=null){deck.release();audio.abandonAudioFocusRequest(focus);}
        deck=null;ready=false;current="";lastSeek=-1;seekBias=0;previousTarget=-1;
    }
    void end(){
        stop();
        if(dialog!=null)entry("");
    }
    private void stop(){
        dismissLeave();
        lastFrame=null;fetch.reset();expected=rejected=saveOnce="";
        fullList=allowGuest=allowed=modAllowed=false;allTracks=true;singleTrack=null;ratePending=0;
        if(shareList!=null)shareList.setChecked(false);
        if(permit!=null)permit.setChecked(false);
        timer.removeCallbacksAndMessages(null);
        sampling=false;streamLevels=null;streamed=null;startingGuest=loaded=reading=false;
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
