package com.tohrumeow.osuwave.preview;

import android.content.Context;
import android.security.keystore.*;
import android.util.Base64;
import java.security.KeyStore;
import javax.crypto.*;
import javax.crypto.spec.GCMParameterSpec;
import org.json.JSONObject;
import java.io.IOException;

final class PairedPC {
    private static final String NAME="wave-connect-v1";
    static SecretKey key(boolean create)throws Exception{
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if(store.containsAlias(NAME))return (SecretKey)store.getKey(NAME,null);
        if(!create)throw new IOException();
        KeyGenerator gen=KeyGenerator.getInstance("AES","AndroidKeyStore");
        gen.init(new KeyGenParameterSpec.Builder(NAME,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE).build());
        return gen.generateKey();
    }
    static void remember(Context ctx,ConnectLink link,JSONObject data,int id)throws Exception{
        if(!data.has("key"))return;
        synchronized(RestorePC.class){
            save(ctx,link,data,id);
            RestorePC.clear(ctx);
        }
    }
    private static synchronized void save(Context ctx,ConnectLink link,JSONObject data,int id)throws Exception{
        int owner=data.getInt("owner");
        if(owner!=0&&owner!=id)throw new IOException();
        data.put("url","osuwave://connect/"+link.host+"/"+link.port+"/"+link.fingerprint+"/"+data.getString("key"));
        data.remove("key");
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
        c.init(Cipher.ENCRYPT_MODE,key(true));
        byte[] ciphertext=c.doFinal(data.toString().getBytes("UTF-8"));
        if(!ctx.getSharedPreferences(NAME,0).edit().putString("iv",Base64.encodeToString(c.getIV(),2))
            .putString("data",Base64.encodeToString(ciphertext,2)).commit())throw new IOException();
    }
    static synchronized JSONObject read(Context ctx){
        try{
            android.content.SharedPreferences prefs=ctx.getSharedPreferences(NAME,0);
            if(!prefs.contains("data"))return null;
            Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
            c.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,Base64.decode(prefs.getString("iv",""),2)));
            return new JSONObject(new String(c.doFinal(Base64.decode(prefs.getString("data",""),2)),"UTF-8"));
        }catch(Exception e){return null;}
    }
    static void forget(Context ctx){
        synchronized(PairedPC.class){ctx.getSharedPreferences(NAME,0).edit().clear().apply();}
        RestorePC.clear(ctx);
    }
}
