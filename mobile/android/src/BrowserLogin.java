package com.tohrumeow.osuwave.preview;

import android.content.*;
import android.net.Uri;
import android.os.*;
import android.util.Base64;
import org.json.*;
import java.net.*;
import java.io.*;
import java.security.*;
import java.nio.charset.StandardCharsets;
import static com.tohrumeow.osuwave.preview.Words.t;

// Only the external browser sees osu! authentication. A link can finish one
// pending request but cannot supply an identity or choose the exchange URL.
final class BrowserLogin {
    private static final String API="https://connect.osuwave.app/api/osu";
    private final SharedPreferences prefs;
    private final Library app;
    private final Handler main=new Handler(Looper.getMainLooper());
    private boolean busy;
    BrowserLogin(Library app){
        this.app=app;
        prefs=app.getSharedPreferences("osu-login",0);
    }
    JSONObject profile(){
        try{
            int id=prefs.getInt("id",0);
            return id>0?new JSONObject().put("id",id).put("username",prefs.getString("name","")):null;
        }catch(JSONException e){return null;}
    }
    private static String seal(String token)throws Exception{
        if(!token.startsWith("android."))return "";
        javax.crypto.Cipher c=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
        c.init(javax.crypto.Cipher.ENCRYPT_MODE,PairedPC.key(true));
        return base(c.getIV())+"."+base(c.doFinal(token.getBytes(StandardCharsets.US_ASCII)));
    }
    String cloud(){
        try{
            String[] parts=prefs.getString("cloud","").split("[.]");
            javax.crypto.Cipher c=javax.crypto.Cipher.getInstance("AES/GCM/NoPadding");
            c.init(javax.crypto.Cipher.DECRYPT_MODE,PairedPC.key(false),
                new javax.crypto.spec.GCMParameterSpec(128,Base64.decode(parts[0],Base64.URL_SAFE)));
            return new String(c.doFinal(Base64.decode(parts[1],Base64.URL_SAFE)),StandardCharsets.US_ASCII);
        }catch(Exception e){return "";}
    }
    void logout(){
        prefs.edit().clear().apply();
        RestorePC.clearCloud(app);
        if(app.player!=null)app.player.stopMirror();
        if(app.home!=null)app.home.clearAccountLibrary();
        JSONObject saved=PairedPC.read(app);
        if(saved!=null&&saved.optInt("owner")!=0)PairedPC.forget(app);
        if(app.home!=null&&app.home.connect!=null)app.home.connect.close();
    }
    static boolean callback(Uri uri){
        return uri!=null&&"osuwave".equals(uri.getScheme())&&"oauth".equals(uri.getEncodedAuthority())
            &&"/callback".equals(uri.getEncodedPath())&&uri.getFragment()==null;
    }
    private static String base(byte[] bytes){
        return Base64.encodeToString(bytes,Base64.URL_SAFE|Base64.NO_WRAP|Base64.NO_PADDING);
    }
    private JSONObject post(JSONObject input)throws Exception{
        HttpURLConnection conn=(HttpURLConnection)new URL(API).openConnection();
        conn.setConnectTimeout(8000);
        conn.setReadTimeout(17000);
        conn.setInstanceFollowRedirects(false);
        conn.setRequestMethod("POST");
        conn.setRequestProperty("Content-Type","application/json");
        conn.setDoOutput(true);
        try{
            try(OutputStream out=conn.getOutputStream()){out.write(input.toString().getBytes(StandardCharsets.UTF_8));}
            if(conn.getResponseCode()!=200)throw new IOException();
            return new JSONObject(Maps.text(conn::getInputStream,4096));
        }finally{conn.disconnect();}
    }
    private void update(String message){
        busy=false;
        if(app.home!=null)app.home.loginStatus(message);
        else app.loginMessage=message;
    }
    private void failed(){main.post(()->update(t(R.string.login_failed)));}
    void start(){
        if(busy||profile()!=null)return;
        busy=true;
        new Thread(()->{
            try{
                byte[] key=new byte[32];
                new SecureRandom().nextBytes(key);
                String verifier=base(key);
                String challenge=base(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(StandardCharsets.US_ASCII)));
                JSONObject data=post(new JSONObject().put("action","begin").put("platform","android").put("challenge",challenge));
                String state=data.getString("state"),id=data.getString("id");
                if(!id.matches("[1-9][0-9]{0,9}")||!state.startsWith("android.")||state.length()>200||
                    !state.contains("."+challenge+"."))throw new IOException();
                Uri uri=Uri.parse("https://osu.ppy.sh/oauth/authorize").buildUpon()
                    .appendQueryParameter("client_id",id).appendQueryParameter("redirect_uri",API)
                    .appendQueryParameter("response_type","code").appendQueryParameter("scope","identify")
                    .appendQueryParameter("code_challenge_method","S256").appendQueryParameter("code_challenge",challenge)
                    .appendQueryParameter("state",state).build();
                if(!prefs.edit().putString("state",state).putString("key",verifier)
                    .putLong("expires",System.currentTimeMillis()+300000).commit())throw new IOException();
                main.post(()->{
                    busy=false;
                    if(app.home==null)return;
                    try{app.home.startActivity(new Intent(Intent.ACTION_VIEW,uri).addCategory(Intent.CATEGORY_BROWSABLE));}
                    catch(ActivityNotFoundException e){update(t(R.string.no_browser));}
                });
            }catch(Exception e){failed();}
        },"osu-authorize").start();
    }
    void finish(Uri uri){
        if(!callback(uri)||busy||uri.toString().length()>12000)return;
        String state=prefs.getString("state",""),verifier=prefs.getString("key","");
        if(state.isEmpty()||!state.equals(uri.getQueryParameter("state"))||verifier.isEmpty())return;
        long expires=prefs.getLong("expires",0);
        prefs.edit().remove("state").remove("key").remove("expires").apply();
        String code=uri.getQueryParameter("code");
        if(uri.getQueryParameter("error")!=null||code==null||code.isEmpty()||System.currentTimeMillis()>expires){
            update(t(R.string.login_failed));return;
        }
        busy=true;
        new Thread(()->{
            try{
                JSONObject result=post(new JSONObject().put("action","finish").put("library","preview19").put("state",state)
                    .put("code",code).put("verifier",verifier));
                int id=result.getInt("id");
                String name=result.getString("username");
                String sealed=seal(result.optString("library"));
                if(id<=0||!name.matches("[a-zA-Z0-9_ \\[\\]-]{1,32}"))throw new IOException();
                main.post(()->{
                    prefs.edit().putString("cloud",sealed).putInt("id",id).putString("name",name).apply();
                    update("");
                });
            }catch(Exception e){failed();}
        },"osu-profile").start();
    }
}
