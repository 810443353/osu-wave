package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.net.*;
import static com.tohrumeow.osuwave.preview.Maps.*;

final class Mirror {
    static final class Pause extends IOException {}
    interface Access { boolean allowed() throws Exception; }
    private static final String[] sources={"https://mirror.hinamizawa.ai/api/v1/hinai/d/","https://catboy.best/d/"};
    Maps.ColorReader colors;
    private final int allowed;
    Mirror(int allowed){this.allowed=allowed&3;}
    private int preferred;
    private final boolean[] unavailable=new boolean[sources.length];
    interface Attempt { String download(String url)throws Exception; }
    String choose(int set,Access access,Attempt attempt)throws Exception{
        for(int i=0;i<sources.length;i++){
            int index=(preferred+i)%sources.length;
            if((allowed&(1<<index))==0||unavailable[index])continue;
            if(!access.allowed())throw new Pause();
            try{
                String result=attempt.download(sources[index]+set+"n");
                preferred=index;
                return result;
            }catch(Pause | LowSpace stop){throw stop;}
            catch(Unavailable e){unavailable[index]=true;}
            catch(IOException retry){ /* Try the other mirror once. */ }
        }
        for(int i=0;i<sources.length;i++)if((allowed&(1<<i))!=0&&!unavailable[i])throw new IOException();
        throw new Pause();
    }
    static final class Unavailable extends IOException {}
    String fetch(File cache,File dir,int set,int map,String hash,Access access)throws Exception{
        if(set<1||map<0||!hash.matches("[a-f0-9]{64}"))throw new IOException();
        return choose(set,access,url->download(url,cache,dir,set,map,hash,access));
    }
    private String download(String url,File cache,File dir,int set,int map,String hash,Access access)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setRequestProperty("User-Agent","osu!wave/2.1 (https://github.com/tohrumeow/osu-wave)");
        c.setConnectTimeout(6500);c.setReadTimeout(20000);
        File temp=File.createTempFile("wave-", ".zip",cache);
        try{
            int code=c.getResponseCode();
            if(code==429||code==451||code==410)throw new Pause();
            if(code==503||code==403)throw new Unavailable();
            if(code!=200||c.getContentLengthLong()>256L*MB)throw new IOException();
            try(InputStream in=new FilterInputStream(c.getInputStream()){
                @Override public int read(byte[] b,int off,int len)throws IOException{
                    if(Thread.currentThread().isInterrupted())throw new Pause();
                    return super.read(b,off,len);
                }
            };FileOutputStream out=new FileOutputStream(temp)){
                copy(in,out,256*MB,temp.getUsableSpace());
            }
            if(!access.allowed())throw new Pause();
            return Maps.restore(temp,dir,set,map,hash,colors);
        }finally{c.disconnect();temp.delete();}
    }
}
