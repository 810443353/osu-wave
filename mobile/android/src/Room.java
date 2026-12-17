package com.tohrumeow.osuwave.preview;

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

// The login window and the packaged room transport never share a JS bridge.
// Only the transport loads local scripts. Audio is played by Android.
final class Room {
    private static final String ASSET="file:///android_asset/room.html";
    private static final String OSU="https://osu.ppy.sh/";
    private final Home home;
    private final Library app;
    private final Handler timer=new Handler(Looper.getMainLooper());
    private final AudioManager audio;
    private final AudioFocusRequest focus;
    private AlertDialog dialog,login;
    private WebView engine,browser;
    private JSONObject account;
    private TextView status,song,copy,join,create,enter,accept,reject,leave,hold,hide,map;
    private LinearLayout list;
    private EditText code;
    private boolean host,paused,dead,ready;
    private MediaPlayer deck;
    private String current="",lastList="";
    private int set;
    private long started;
    Room(Home h,Library a){
        home=h; app=a;
        audio=h.getSystemService(AudioManager.class);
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
        enter=action(body,"Войти через osu!",()->{
            if(account==null)signIn();
            else{account=null;CookieManager.getInstance().removeAllCookies(null);entry("Вышли из osu!");}
        });
        code=new EditText(home);
        code.setHint("Код друга");
        code.setInputType(InputType.TYPE_CLASS_TEXT|InputType.TYPE_TEXT_FLAG_NO_SUGGESTIONS);
        code.setSingleLine();
        body.addView(code,-1,-2);
        join=action(body,"Войти в комнату",()->connect(false));
        create=action(body,"Создать комнату",()->connect(true));
        copy=action(body,"",()->home.getSystemService(ClipboardManager.class)
            .setPrimaryClip(ClipData.newPlainText("osu!wave",copy.getText())));
        copy.setBackground(bg(home,0xff33262e,10));
        copy.setTextSize(17);
        accept=action(body,"Принять",()->send("mobileRoom.accept()"));
        reject=action(body,"Отклонить",()->send("mobileRoom.reject()"));
        map=action(body,"Открыть карту на osu!",()->openMap(set));
        list=line(home,true);
        body.addView(list,-1,-2);
        hold=action(body,"Пауза",()->{if(paused)paused=false;else background();});
        hide=action(body,"К плееру",()->dialog.hide());
        leave=action(body,"Выйти из комнаты",()->{stop();entry("");});
        dialog=new AlertDialog.Builder(home).setView(scroll).create();
        dialog.setOnCancelListener(d->{stop();dialog=null;});
        dialog.setCanceledOnTouchOutside(false);
        entry("");
        dialog.show();
    }
    private void entry(String note){
        status.setText((note.isEmpty()?"":note+"\n")+(account==null?
            "Для комнаты нужен вход через osu!. Собеседник увидит ваш ник и ID.":
            account.optString("username")+" · Реле osu!wave\nУ каждого играет своя копия карты. При подключении вы обменяетесь никами и ID."));
        visible(enter,true);
        enter.setText(account==null?"Войти через osu!":"Выйти из osu!");
        for(View v:new View[]{code,join,create})visible(v,account!=null);
        for(View v:new View[]{song,copy,accept,reject,map,list,hold,hide,leave})visible(v,false);
    }
    private void openMap(int id){
        if(id<=0)return;
        try{home.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(OSU+"beatmapsets/"+id)));}
        catch(ActivityNotFoundException e){Toast.makeText(home,"Нет браузера",Toast.LENGTH_SHORT).show();}
    }
    WebView web(){
        WebView v=new WebView(home);
        WebSettings settings=v.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setJavaScriptEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(v,false);
        return v;
    }
    private void signIn(){
        if(browser!=null)return;
        final WebView view=browser=web();
        view.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
                return !r.getUrl().toString().startsWith(OSU);
            }
        });
        login=new AlertDialog.Builder(home).setTitle("osu.ppy.sh").setView(view)
            .setNegativeButton("Отмена",null).setPositiveButton("Проверить вход",null).create();
        login.setOnDismissListener(d->{
            if(view.getParent() instanceof ViewGroup)((ViewGroup)view.getParent()).removeView(view);
            view.destroy();browser=null;login=null;
        });
        login.show();
        login.getButton(-1).setOnClickListener(v->{
            if(view.getUrl()==null||!view.getUrl().startsWith(OSU))return;
            // Read only the current authenticated ID and display name from
            // the official page, never public profile data or login inputs.
            view.evaluateJavascript("(()=>{if(location.origin!=='https://osu.ppy.sh')return null;"+
                "const u=JSON.parse(document.getElementById('json-current-user')?.textContent||'null');"+
                "return u&&{id:u.id,username:u.username}})()",value->{
                if(dead||view!=browser||view.getUrl()==null||!view.getUrl().startsWith(OSU))return;
                try{
                    JSONObject u=new JSONObject(value);
                    if(u.getInt("id")<=0||!u.getString("username").matches("[a-zA-Z0-9_ \\[\\]-]{1,32}"))throw new JSONException("profile");
                    account=u;
                    login.dismiss();
                    entry("");
                }catch(JSONException e){
                    view.loadUrl(OSU);
                    Toast.makeText(home,"После входа дождитесь загрузки страницы и нажмите ещё раз",Toast.LENGTH_LONG).show();
                }
            });
        });
        view.loadUrl(OSU);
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
        if(host&&local()==null){entry("Сначала включите скачанную карту с номером osu!");return;}
        final String input=owner?"null":JSONObject.quote(code.getText().toString().trim());
        code.setText("");
        final WebView v=engine=web();
        paused=false;
        started=SystemClock.elapsedRealtime();
        for(View b:new View[]{enter,code,join,create})visible(b,false);
        visible(leave,true);
        status.setText("Соединяемся…");
        v.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            @Override public void onPageFinished(WebView w,String url){
                if(v!=engine||!ASSET.equals(url))return;
                v.evaluateJavascript("(()=>{if(!window.isSecureContext||!crypto.subtle||!crypto.randomUUID)return false;"+
                    "mobileRoom.begin("+account+","+input+");return true})()",ok->{
                    if(engine!=v)return;
                    if(!"true".equals(ok)){stop();entry("Обновите Android System WebView");return;}
                    poll();
                });
            }
        });
        v.loadUrl(ASSET);
        timer.postDelayed(()->{if(v==engine&&SystemClock.elapsedRealtime()-started>=15000){
            stop();entry("Не удалось запустить комнату");
        }},16000);
    }
    private void send(String js){if(engine!=null)engine.evaluateJavascript(js,null);}
    private void poll(){
        final WebView v=engine;
        if(v==null)return;
        v.evaluateJavascript("mobileRoom.tick("+local()+")",value->{
            if(v!=engine)return;
            started=SystemClock.elapsedRealtime();
            try{render(new JSONObject(value));}
            catch(Exception e){stop();entry("Не удалось обновить комнату");}
            if(engine==v)timer.postDelayed(this::poll,350);
        });
    }
    void render(JSONObject value) throws JSONException,IOException{
        String state=value.getString("state");
        boolean request="request".equals(state),live="live".equals(state),waiting="waiting".equals(state);
        String label;
        switch(state){
            case "connecting":label="Соединяемся…";break;
            case "waiting":label="Нажмите на код, чтобы скопировать. Он действует 10 минут.";break;
            case "pending":case "request":label="Сверьте с другом · "+value.optString("digits");break;
            case "reconnecting":label="Восстанавливаем соединение…";break;
            case "live":label="Слушаете вместе";break;
            default:
                stop();entry("invalid".equals(state)?"Нужен код реле osu!wave без префикса P-":
                    "failed".equals(state)?"Нет связи. Проверьте код и сеть.":"Комната закрыта");return;
        }
        JSONObject other=value.optJSONObject("member");
        if(request&&!dialog.isShowing()&&app.visible)dialog.show();
        for(View b:new View[]{enter,code,join,create})visible(b,false);
        visible(leave,true);
        visible(copy,waiting);
        String invitation=value.optString("invite");
        if(!invitation.contentEquals(copy.getText()))copy.setText(invitation);
        visible(accept,request);visible(reject,request);
        visible(hide,host&&(live||waiting));
        visible(song,live);
        boolean missing=false;
        JSONObject frame=host?local():value.optJSONObject("now");
        if(!live||frame==null){
            release();
            if(live)label="Ждём карту…";
            if(!"Ждём карту…".contentEquals(song.getText()))song.setText("Ждём карту…");
        }else{
            JSONObject ref=frame.getJSONObject("song");
            set=ref.getInt("setId");
            String track=ref.optString("artist")+" — "+ref.optString("title");
            if(!track.contentEquals(song.getText()))song.setText(track);
            if(!frame.getBoolean("playing"))label="Ведущий на паузе";
            if(!host){
                if(app.player!=null&&app.player.playing)app.player.pause();
                if(!app.tracks.containsKey(frame.getString("hash"))){
                    release();missing=true;
                }else{
                    follow(frame);
                    missing=ready&&Math.abs(deck.getDuration()-frame.getDouble("duration")*1000)>250;
                }
            }
        }
        if(!host&&live&&paused)label="Вы на паузе";
        if(missing)label="Нет записи. Ждём следующий трек.";
        if(other!=null&&(request||live||"pending".equals(state)))
            label=other.getString("username")+" (#"+other.getInt("id")+")\n"+label;
        visible(map,missing);
        visible(hold,!host&&live&&frame!=null&&!missing);
        String toggle=paused?"Догнать":"Пауза";
        if(!toggle.contentEquals(hold.getText()))hold.setText(toggle);
        if(!label.contentEquals(status.getText()))status.setText(label);
        queue(live&&frame!=null?frame.optJSONObject("upcoming"):null);
    }
    private void queue(JSONObject q)throws JSONException{
        String key=String.valueOf(q);
        if(key.equals(lastList))return;
        lastList=key;list.removeAllViews();visible(list,q!=null);
        if(q==null)return;
        int offset=q.getInt("start"),total=q.getInt("total");
        JSONArray items=q.getJSONArray("items");
        label(list,14).setText("Очередь ведущего · "+(offset+1)+"–"+(offset+items.length())+" / "+total);
        for(int i=0;i<items.length();i++){
            JSONObject row=items.getJSONObject(i);
            int id=row.getInt("setId");
            action(list,row.optString("title")+"  ↗",()->openMap(id));
        }
        if(offset>0)action(list,"Назад",()->send("mobileRoom.page("+(offset/4-1)+")"));
        if(offset+items.length()<total)action(list,"Далее",()->send("mobileRoom.page("+(offset/4+1)+")"));
    }
    int position(){return ready?deck.getCurrentPosition():-1;}
    boolean playing(){return ready&&deck.isPlaying();}
    private void follow(JSONObject data)throws JSONException,IOException{
        String hash=data.getString("hash");
        if(!hash.equals(current)){
            release();
            current=hash;
            deck=new MediaPlayer();
            deck.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).build());
            deck.setOnPreparedListener(p->{if(deck==p)ready=true;});
            deck.setOnErrorListener((p,a,b)->{if(deck==p){release();paused=true;}return true;});
            deck.setDataSource(new File(home.getDir("music",0),app.tracks.get(hash).file).getPath());
            deck.prepareAsync();
        }
        if(!ready)return;
        double duration=data.getDouble("duration");
        if(Math.abs(deck.getDuration()-duration*1000)>250){if(deck.isPlaying())deck.pause();return;}
        boolean play=app.visible&&!paused&&data.getBoolean("playing")&&data.getDouble("time")<duration;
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
    }
    private void release(){
        if(deck!=null){deck.release();audio.abandonAudioFocusRequest(focus);}
        deck=null;ready=false;current="";
    }
    private void stop(){
        timer.removeCallbacksAndMessages(null);
        release();
        lastList="";
        if(engine!=null){
            WebView old=engine;
            engine=null;
            old.evaluateJavascript("mobileRoom.stop()",null);
            new Handler(Looper.getMainLooper()).postDelayed(old::destroy,250);
        }
    }
    void destroy(){
        dead=true;stop();
        if(login!=null)login.dismiss();
        if(dialog!=null)dialog.dismiss();
    }
}
