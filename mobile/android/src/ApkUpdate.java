package com.tohrumeow.osuwave.preview;

import android.app.PendingIntent;
import android.content.Intent;
import android.content.pm.*;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import java.io.*;
import java.net.*;
import java.security.MessageDigest;
import java.util.Arrays;
import static com.tohrumeow.osuwave.preview.Words.t;

final class ApkUpdate {
    private final Library app;
    private final Handler main=new Handler(Looper.getMainLooper());
    private MobileUpdate permission;
    private volatile boolean cancelled;
    private volatile HttpURLConnection request;
    int progress=-1;
    boolean committed;

    ApkUpdate(Library app){this.app=app;}

    private void draw(){
        if(app.home!=null)app.home.showUpdate();
    }
    void finish(boolean failed){
        progress=-1;
        committed=false;
        draw();
        if(failed && app.home!=null)app.home.toast(t(R.string.install_failed));
    }
    void resume(){
        MobileUpdate item=permission;
        permission=null;
        if(item!=null && app.getPackageManager().canRequestPackageInstalls())start(item);
    }
    void start(MobileUpdate item){
        if(committed)return;
        if(progress>=0){
            cancelled=true;
            HttpURLConnection active=request;
            if(active!=null)new Thread(active::disconnect).start();
            return;
        }
        if(item.hash==null || app.home==null){finish(true);return;}
        if(!app.getPackageManager().canRequestPackageInstalls()){
            permission=item;
            try{
                app.home.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:"+app.getPackageName())));
            }catch(RuntimeException e){permission=null;finish(true);}
            return;
        }
        cancelled=false;
        progress=0;
        draw();
        new Thread(()->{
            File file=null;
            try{
                file=File.createTempFile("update-",".apk",app.getCacheDir());
                download(item,file);
                verify(app.getPackageManager(),app.getPackageName(),item.build,file);
                if(cancelled)throw new InterruptedIOException();
                install(item,file);
            }catch(Exception e){main.post(()->finish(!cancelled));}
            finally{request=null;if(file!=null)file.delete();}
        },"wave-apk").start();
    }
    private void download(MobileUpdate item,File file)throws Exception{
        URL url=new URL(item.url());
        for(int i=0;i<5;i++){
            if(cancelled || !"https".equals(url.getProtocol()) || url.getPort()!=-1 || url.getUserInfo()!=null ||
               !Arrays.asList("github.com","release-assets.githubusercontent.com","objects.githubusercontent.com").contains(url.getHost()))
                throw new IOException();
            HttpURLConnection conn=(HttpURLConnection)url.openConnection();
            request=conn;
            conn.setInstanceFollowRedirects(false);
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Accept-Encoding","identity");
            try{
                int code=conn.getResponseCode();
                if(code==301||code==302||code==303||code==307||code==308){
                    url=new URL(url,conn.getHeaderField("Location"));
                    continue;
                }
                if(code!=200)throw new IOException();
                try(InputStream in=conn.getInputStream();FileOutputStream out=new FileOutputStream(file)){
                    checkedCopy(item,in,out,true);
                }
                return;
            }finally{conn.disconnect();}
        }
        throw new IOException();
    }
    void checkedCopy(MobileUpdate item,InputStream in,OutputStream out,boolean report)throws Exception{
        MessageDigest hash=MessageDigest.getInstance("SHA-256");
        byte[] buffer=new byte[65536];
        long received=0;
        int last=0;
        for(int n;(n=in.read(buffer))!=-1;){
            received+=n;
            if(cancelled||received>item.size)throw new IOException();
            hash.update(buffer,0,n);
            out.write(buffer,0,n);
            int pct=(int)(received*100/item.size);
            if(report && last!=pct){
                last=pct;
                main.post(()->{progress=pct;draw();});
            }
        }
        StringBuilder actual=new StringBuilder("sha256:");
        for(byte b:hash.digest())actual.append(Integer.toHexString((b&255)+256).substring(1));
        if(received!=item.size || !actual.toString().equals(item.hash))throw new IOException();
    }

    @SuppressWarnings("deprecation")
    static void verify(PackageManager pm,String name,int build,File file)throws Exception{
        // Android 9 can return a null signingInfo for an APK archive.
        // Compare both packages through the same signature API.
        boolean modern=Build.VERSION.SDK_INT>=29;
        int flags=modern?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        PackageInfo old=pm.getPackageInfo(name,flags);
        PackageInfo next=pm.getPackageArchiveInfo(file.getPath(),flags);
        if(next==null||!name.equals(next.packageName)||next.versionCode!=build||build<=old.versionCode)throw new IOException();
        Signature[] before=modern?old.signingInfo.getApkContentsSigners():old.signatures;
        Signature[] after=modern?next.signingInfo.getApkContentsSigners():next.signatures;
        if(before==null || before.length==0 || !Arrays.equals(before,after))throw new IOException();
    }
    private void install(MobileUpdate item,File file)throws Exception{
        PackageInstaller installer=app.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params=new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(app.getPackageName());
        params.setSize(item.size);
        if(Build.VERSION.SDK_INT>=31)params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        int id=installer.createSession(params);
        boolean sent=false;
        try(PackageInstaller.Session session=installer.openSession(id)){
            try(InputStream in=new FileInputStream(file);OutputStream out=session.openWrite("base.apk",0,item.size)){
                checkedCopy(item,in,out,false);
                session.fsync(out);
            }
            Intent result=new Intent(app,InstallResult.class);
            PendingIntent callback=PendingIntent.getBroadcast(app,id,result,PendingIntent.FLAG_UPDATE_CURRENT |
                (Build.VERSION.SDK_INT>=31?PendingIntent.FLAG_MUTABLE:0));
            if(cancelled)throw new InterruptedIOException();
            main.post(()->{committed=true;draw();});
            session.commit(callback.getIntentSender());
            sent=true;
        }finally{if(!sent)installer.abandonSession(id);}
    }
}
