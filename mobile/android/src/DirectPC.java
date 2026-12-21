package com.tohrumeow.osuwave.preview;

import android.os.*;
import android.webkit.*;
import android.util.Base64;
import org.json.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;
import java.io.*;

// Only load the bundled, CSP-restricted transport. Never accept a URL from a peer.
final class DirectPC implements ConnectLink.Direct {
    private static final String PAGE="file:///android_asset/connect-peer.html";
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final WebView web;
    private final CountDownLatch ready=new CountDownLatch(1);
    private final AtomicInteger next=new AtomicInteger();
    private volatile boolean closed;
    private static final class Job {
        final ByteArrayOutputStream data=new ByteArrayOutputStream();
        final CompletableFuture<byte[]> result=new CompletableFuture<>();
        final int limit;
        Job(int size){limit=size;}
    }
    private final ConcurrentHashMap<Integer,Job> jobs=new ConcurrentHashMap<>();
    DirectPC(Home home){
        web=new WebView(home.getApplicationContext());
        WebSettings settings=web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setJavaScriptEnabled(true);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        web.setWebViewClient(new WebViewClient(){
            public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
            public void onPageFinished(WebView w,String url){if(PAGE.equals(url))ready.countDown();}
        });
        web.addJavascriptInterface(this,"WaveAndroid");
        web.loadUrl(PAGE);
    }
    @JavascriptInterface public void receive(String message){
        if(closed||message.length()>34000)return;
        Job job=null;
        try{
            JSONArray a=new JSONArray(message);
            job=jobs.get(a.getInt(0));
            if(job==null||job.result.isDone())return;
            if(a.isNull(1))throw new IOException();
            String b64=a.getString(1);
            if(b64.isEmpty()){job.result.complete(job.data.toByteArray());return;}
            byte[] bytes=Base64.decode(b64,Base64.NO_WRAP);
            if(job.data.size()+bytes.length>job.limit)throw new IOException();
            job.data.write(bytes);
        }catch(Exception e){if(job!=null)job.result.completeExceptionally(new IOException());}
    }
    public byte[] read(String route,String token,int limit)throws IOException{
        if(Looper.myLooper()==Looper.getMainLooper())throw new IOException();
        int id=next.incrementAndGet();
        Job job=new Job(limit);
        jobs.put(id,job);
        try{
            if(!ready.await(8,TimeUnit.SECONDS)||closed)throw new IOException();
            String script="waveRequest("+id+","+JSONObject.quote(route)+","+JSONObject.quote(token)+","+limit+");void 0";
            ui.post(()->{if(!closed)web.evaluateJavascript(script,null);});
            return job.result.get(route.startsWith("/prepare/")?215:55,TimeUnit.SECONDS);
        }catch(Exception e){throw new IOException("Direct connection unavailable");}
        finally{jobs.remove(id);}
    }
    public void close(){
        closed=true;
        ready.countDown();
        for(Job job:jobs.values())job.result.completeExceptionally(new IOException());
        ui.post(()->{web.removeJavascriptInterface("WaveAndroid");web.destroy();});
    }
}
