package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.net.*;
import java.util.*;
import java.util.zip.*;
import static com.tohrumeow.osuwave.preview.Maps.*;

// The cloud catalog supplies exact audio length and SHA-256, never a URL or path.
final class ArchiveAudio {
    private static final int LIMIT=256*MB, TAIL=128*1024;
    interface Sink { void audio(InputStream in)throws IOException; }
    private final int set,map,size;
    private final String hash;
    private final File work;
    private volatile HttpURLConnection connection;
    private volatile boolean stopped;
    ArchiveAudio(File work,int set,int map,int size,String hash){
        this.work=work;this.set=set;this.map=map;this.size=size;this.hash=hash;
    }
    void cancel(){
        stopped=true;
        HttpURLConnection c=connection;
        if(c!=null)new Thread(c::disconnect,"mirror-close").start();
    }
    private void check()throws IOException{
        if(stopped||Thread.currentThread().isInterrupted())throw new Mirror.Pause();
    }
    private HttpURLConnection request(String url,String range)throws IOException{
        check();
        HttpURLConnection c=connection=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(6500);c.setReadTimeout(20000);
        c.setInstanceFollowRedirects(false);c.setUseCaches(false);
        c.setRequestProperty("Accept-Encoding","identity");
        c.setRequestProperty("User-Agent","osu!wave/2.1 (https://github.com/tohrumeow/osu-wave)");
        if(range!=null)c.setRequestProperty("Range","bytes="+range);
        check();
        int status=c.getResponseCode();
        if(status==429||status==451||status==410)throw new Mirror.Pause();
        if(status==403||status==503)throw new Mirror.Unavailable();
        if(c.getContentLengthLong()>LIMIT)throw new IOException();
        return c;
    }
    private static int u16(byte[] b,int at){return (b[at]&255)|((b[at+1]&255)<<8);}
    private static int u32(byte[] b,int at){return u16(b,at)|(u16(b,at+2)<<16);}
    private static boolean audio(String name){
        return key(name).matches(".*\\.(mp3|ogg|wav|m4a|flac|opus|aac)");
    }
    // Standard single-disk ZIP, no ZIP64. Refuse ambiguous lengths.
    static int[] locate(byte[] tail,int total,int wanted){
        if(total<tail.length||total>LIMIT)return null;
        int end=tail.length-22;
        while(end>=0&&(u32(tail,end)!=0x06054b50||end+22+u16(tail,end+20)!=tail.length))end--;
        if(end<0||u32(tail,end+4)!=0)return null;
        int n=u16(tail,end+10),pos=u32(tail,end+16)-(total-tail.length);
        if(n>4096||pos<0||pos>end||end-pos!=u32(tail,end+12))return null;
        int[] found=null;
        for(int i=0;i<n;i++){
            if(pos>end-46||u32(tail,pos)!=0x02014b50)return null;
            int len=u16(tail,pos+28),next=pos+46+len+u16(tail,pos+30)+u16(tail,pos+32);
            if(next>end)return null;
            if(u32(tail,pos+24)==wanted&&audio(new String(tail,pos+46,len,java.nio.charset.StandardCharsets.UTF_8))){
                int method=u16(tail,pos+10),start=u32(tail,pos+42),packed=u32(tail,pos+20);
                if(found!=null||(u16(tail,pos+8)&1)!=0||(method!=0&&method!=8)||start<0||packed<=0||start+30L+packed>total)return null;
                found=new int[]{start,packed,method};
            }
            pos=next;
        }
        return pos==end?found:null;
    }
    private static void skipFully(InputStream in,int bytes)throws IOException{
        while(bytes>0){
            int n=(int)in.skip(bytes);
            if(n<=0){if(in.read()<0)throw new EOFException();n=1;}
            bytes-=n;
        }
    }
    private static void extract(InputStream source,int[] item,Sink sink)throws IOException{
        byte[] header=new byte[30];
        new DataInputStream(source).readFully(header);
        if(u32(header,0)!=0x04034b50||u16(header,8)!=item[2]||(u16(header,6)&1)!=0)throw new IOException();
        skipFully(source,u16(header,26)+u16(header,28));
        InputStream packed=new FilterInputStream(source){
            int left=item[1];
            public int read(byte[] b,int off,int n)throws IOException{
                if(left==0)return -1;
                int got=super.read(b,off,Math.min(n,left));
                if(got>0)left-=got;
                return got;
            }
            public int read()throws IOException{if(left<=0)return -1;left--;return super.read();}
        };
        if(item[2]==0)sink.audio(packed);
        else{
            Inflater z=new Inflater(true);
            try{sink.audio(new InflaterInputStream(packed,z,32768));}
            finally{z.end();}
        }
    }
    void fetch(String url,Sink sink)throws IOException{
        try{
            HttpURLConnection c=request(url,"-"+TAIL);
            if(c.getResponseCode()==206){
                String range=c.getHeaderField("Content-Range");
                if(range!=null&&range.matches("bytes [0-9]{1,9}-[0-9]{1,9}/[0-9]{1,9}")){
                    int total=Integer.parseInt(range.substring(range.indexOf('/')+1));
                    int start=Math.max(0,total-TAIL);
                    if(range.equals("bytes "+start+"-"+(total-1)+"/"+total)){
                        byte[] tail=new byte[total-start];
                        try(InputStream in=c.getInputStream()){new DataInputStream(in).readFully(tail);}
                        c.disconnect();
                        int[] item=locate(tail,total,size);
                        if(item!=null){
                            if(item[0]>=start){
                                extract(new ByteArrayInputStream(tail,item[0]-start,total-item[0]),item,sink);
                                return;
                            }
                            int end=Math.min(total-1,item[0]+item[1]+131100);
                            c=request(url,item[0]+"-"+end);
                            if(c.getResponseCode()==206&&("bytes "+item[0]+"-"+end+"/"+total).equals(c.getHeaderField("Content-Range"))){
                                try(InputStream in=new BufferedInputStream(c.getInputStream())){extract(in,item,sink);}
                                return;
                            }
                        }
                    }
                }
            }
            if(c.getResponseCode()!=200){
                c.disconnect();c=request(url,null);
            }
            if(c.getResponseCode()!=200)throw new IOException();
            try(InputStream in=c.getInputStream()){sequential(in,sink);}
        }finally{if(connection!=null)connection.disconnect();}
    }
    void sequential(InputStream network,Sink sink)throws IOException{
        File zip=new File(work,"map.zip");
        try(FileOutputStream out=new FileOutputStream(zip)){
            InputStream tee=new FilterInputStream(new BufferedInputStream(network,65536)){
                long left=Math.min(LIMIT,work.getUsableSpace()-size-RESERVE);
                public int read(byte[] b,int off,int n)throws IOException{
                    check();
                    int got=super.read(b,off,n);
                    if(got>0){
                        if((left-=got)<0)throw new IOException("Archive limit");
                        out.write(b,off,got);
                    }
                    return got;
                }
                public int read()throws IOException{
                    byte[] b=new byte[1];return read(b,0,1)<0?-1:b[0]&255;
                }
            };
            try(ZipInputStream entries=new ZipInputStream(new BufferedInputStream(tee,32768))){
                byte[] buf=new byte[32768];
                int count=0,expanded=0;
                for(ZipEntry e;(e=entries.getNextEntry())!=null;){
                    if(++count>4096)throw new IOException();
                    if(audio(e.getName())&&e.getSize()==size){sink.audio(entries);return;}
                    int n;
                    while((n=entries.read(buf))!=-1)if((expanded+=n)>160*MB)throw new IOException();
                }
                // Descriptor-only ZIP entries have no length in the local header.
                // All buffered bytes already passed through tee, including the directory.
                while(tee.read(buf)!=-1)check();
            }
        }
        check();
        String key=Maps.restore(zip,work,set,map,hash);
        try(InputStream in=new FileInputStream(new File(work,key))){sink.audio(in);}
        finally{Maps.clearHits(work,key);}
    }
}
