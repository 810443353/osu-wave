package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.*;
import android.net.Uri;
import android.os.*;
import android.widget.*;
import android.util.Base64;
import java.io.*;
import java.util.concurrent.*;
import java.net.*;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

final class Listening implements Runnable {
    private final Library app;
    private final SharedPreferences prefs;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final ExecutorService io=Executors.newSingleThreadExecutor();
    private java.lang.ref.WeakReference<Object> source=new java.lang.ref.WeakReference<>(null);
    private Maps.Track song;
    private long started,heard,last,nextDiscord;
    private int duration,position,was;
    private boolean sent,announced;
    private ConnectLink active;
    Listening(Library a){app=a;prefs=a.getSharedPreferences("listening",0);}
    private JSONObject call(String method,JSONObject args)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL("https://connect.osuwave.app/api/wave").openConnection();
        c.setRequestMethod("POST");c.setDoOutput(true);c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(6000);c.setReadTimeout(11000);c.setRequestProperty("Content-Type","application/json");
        try{
            try(OutputStream out=c.getOutputStream()){
                out.write(new JSONObject().put("method",method).put("args",args).toString().getBytes("UTF-8"));
            }
            try(InputStream in=c.getInputStream();ByteArrayOutputStream data=new ByteArrayOutputStream()){
                Maps.copy(in,data,16384);
                JSONObject result=new JSONObject(data.toString("UTF-8"));
                if(result.has("error"))throw new IOException();
                return result;
            }
        }finally{c.disconnect();}
    }
    private static String seal(String key)throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.ENCRYPT_MODE,PairedPC.key(true));
        cipher.updateAAD("Last.fm".getBytes("UTF-8"));
        return Base64.encodeToString(cipher.getIV(),2)+"."+Base64.encodeToString(cipher.doFinal(key.getBytes("UTF-8")),2);
    }
    private String session()throws Exception{
        String[] parts=prefs.getString("session","").split("[.]");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,PairedPC.key(false),new GCMParameterSpec(128,Base64.decode(parts[0],2)));
        cipher.updateAAD("Last.fm".getBytes("UTF-8"));
        return new String(cipher.doFinal(Base64.decode(parts[1],2)),"UTF-8");
    }
    void settings(Home h,boolean discord){
        MobileDesign design=h.design;
        LinearLayout body=design.page(discord?"Discord":"Last.fm");
        Dialog page=design.page;
        design.paragraph(body,t(discord?R.string.discord_pc:R.string.fm_info));
        if(discord){
            Switch toggle=new Switch(h);toggle.setText("Discord Rich Presence");toggle.setTextColor(WHITE);
            toggle.setChecked(prefs.getBoolean("discord",false));
            toggle.setOnCheckedChangeListener((b,on)->{
                prefs.edit().putBoolean("discord",on).apply();
                nextDiscord=0;wake();
            });
            body.addView(toggle,-1,dp(h,64));
            body.addView(h.button("osu!wave Connect  ›",()->{page.dismiss();h.connect.listen();}),-1,-2);return;
        }
        boolean connected=prefs.contains("session");
        if(connected)design.paragraph(body,prefs.getString("name",""));
        TextView action=h.button(t(connected?R.string.sign_out:prefs.contains("grant")?R.string.confirm_fm:R.string.link_fm),null);
        action.setBackground(bg(h,0x24ff80ab,14));body.addView(action,-1,-2);
        action.setOnClickListener(v->{
            if(connected){prefs.edit().remove("session").remove("name").apply();announced=false;page.dismiss();return;}
            action.setEnabled(false);
            String grant=prefs.getString("grant","");
            io.execute(()->{
                try{
                    if(grant.isEmpty()){
                        JSONObject data=call("auth.getToken",new JSONObject());
                        Uri url=Uri.parse("https://www.last.fm/api/auth/").buildUpon()
                            .appendQueryParameter("api_key",data.getString("client")).appendQueryParameter("token",data.getString("token")).build();
                        prefs.edit().putString("grant",data.getString("grant")).apply();
                        main.post(()->{
                            if(!page.isShowing())return;
                            action.setText(t(R.string.confirm_fm));action.setEnabled(true);
                            try{h.startActivity(new Intent(Intent.ACTION_VIEW,url));}catch(Exception e){h.toast(t(R.string.no_browser));}
                        });
                    }else{
                        JSONObject data=call("auth.getSession",new JSONObject().put("grant",grant)).getJSONObject("session");
                        prefs.edit().remove("grant").putString("session",seal(data.getString("key"))).putString("name",data.getString("name")).apply();
                        main.post(()->{heard=0;announced=sent=false;wake();if(page.isShowing()){page.dismiss();settings(h,false);}});
                    }
                }catch(Exception e){
                    prefs.edit().remove("grant").apply();
                    main.post(()->{action.setEnabled(true);action.setText(t(R.string.link_fm));h.toast("Last.fm · "+t(R.string.login_failed));});
                }
            });
        });
    }
    private void report(boolean save){
        String artist=song.artist,title=song.title;
        long stamp=started;
        int seconds=duration/1000;
        String id=prefs.getString("session","");
        io.execute(()->{
            if(id.isEmpty()||!id.equals(prefs.getString("session","")))return;
            try{
                JSONObject args=new JSONObject().put("artist",artist).put("track",title).put("duration",seconds).put("sk",session());
                if(save)args.put("timestamp",stamp);
                call(save?"track.scrobble":"track.updateNowPlaying",args);
            }catch(Exception ignored){}
        });
    }
    private void presence(ConnectLink link,int id){
        String path="/presence/"+id+"/"+Math.min(position,duration)+"/"+duration;
        io.execute(()->{try{if(id==0||prefs.getBoolean("discord",false))link.read(path,64);}catch(Exception ignored){}});
    }
    void wake(){main.removeCallbacks(this);main.post(this);}
    public void run(){
        main.removeCallbacks(this);
        boolean fm=prefs.contains("session"),discord=prefs.getBoolean("discord",false);
        WaveConnect remote=app.stream;
        Player local=app.player;
        boolean stream=remote!=null&&remote.audible();
        boolean playing=stream||local!=null&&local.ready&&local.playing&&local.guest==null;
        long now=SystemClock.elapsedRealtime();
        if(!playing||(!fm&&!discord)){
            if(active!=null)presence(active,0);
            active=null;last=nextDiscord=0;return;
        }
        Object token=stream?remote.mediaToken():local.mediaToken();
        Maps.Track current=stream?remote.streamingTrack():local.track;
        if(token==null||current==null)return;
        if(source.get()!=token){
            source=new java.lang.ref.WeakReference<>(token);song=current;last=heard=nextDiscord=0;sent=announced=false;started=System.currentTimeMillis()/1000;
        }
        duration=stream?remote.mediaLength():local.duration();
        position=stream?remote.mediaPosition():local.position();
        if(last>0&&position>was&&position-was<=2*(now-last)+500)heard+=Math.min(2000,now-last);
        was=position;last=now;
        if(fm&&duration>=1000&&!announced){announced=true;report(false);}
        if(fm&&!sent&&duration/1000>30&&heard>=Math.min(240000,duration/2)){sent=true;report(true);}
        WaveConnect pc=app.home==null?null:app.home.connect;
        ConnectLink link=discord&&pc!=null?pc.live():null;
        if(link!=active||now>=nextDiscord){
            int id=link==null?0:pc.songId(song);
            if(active!=null&&(active!=link||id==0))presence(active,0);
            active=id==0?null:link;
            if(active!=null)presence(active,id);
            nextDiscord=now+12000;
        }
        main.postDelayed(this,1000);
    }
}
