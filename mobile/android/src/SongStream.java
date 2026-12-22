package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.nio.file.Files;
import java.security.*;
import java.util.*;
import static com.tohrumeow.osuwave.preview.Maps.*;

// One producer, random-access readers. Publish only verified files to the LRU.
final class SongStream implements Closeable {
    interface Events { void ready(); void failed(); }
    interface Limit { long bytes(); }
    final File root;
    final String hash;
    final int set,map,size;
    final Limit limit;
    private volatile boolean closed,started;
    private volatile ArchiveAudio network;
    private RandomAccessFile reader;
    private int available;
    private IOException error;
    private static final Set<File> busy=new HashSet<>();
    SongStream(File root,String hash,int set,int map,int size,Limit limit){
        this.root=root;this.hash=hash;this.set=set;this.map=map;this.size=size;this.limit=limit;
    }
    static synchronized long trim(File root,long limit){
        File[] files=root.listFiles(f->f.getName().matches("[0-9a-f]{64}")&&f.isFile());
        if(files==null)return 0;
        long used=0;
        Map<File,Long> times=new HashMap<>();
        for(File f:files){used+=f.length();times.put(f,f.lastModified());}
        Arrays.sort(files,Comparator.comparingLong(times::get));
        for(File f:files){
            if(used<=limit)break;
            long bytes=f.length();
            if(f.delete())used-=bytes;
        }
        // Open descriptors remain readable on Android even after eviction.
        return used;
    }
    private static void discard(File dir){
        File[] files=dir.listFiles();
        if(files!=null)for(File f:files)if(f.isFile())f.delete();
        dir.delete();
    }
    static synchronized void cleanup(File root){
        File[] stale=root.listFiles(f->f.isDirectory()&&f.getName().startsWith("loading-"));
        if(stale!=null)for(File f:stale)if(!busy.contains(f))discard(f);
    }
    private synchronized void open(File file)throws IOException{
        if(closed)throw new IOException();
        reader=new RandomAccessFile(file,"r");
    }
    private synchronized void publish(int n,Events events)throws IOException{
        if(closed)throw new IOException();
        available=n;
        notifyAll();
        if(!started&&n>=Math.min(96*1024,size)){started=true;events.ready();}
    }
    synchronized int readAt(long pos,byte[] buf,int off,int len)throws IOException{
        if(len==0)return 0;
        if(pos<0||pos>=size)return -1;
        long deadline=System.nanoTime()+35000000000L;
        while(!closed&&error==null&&pos>=available){
            if(System.nanoTime()>=deadline)throw new IOException("Buffer timeout");
            try{wait(500);}catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException(e);}
        }
        if(error!=null)throw error;
        if(closed||reader==null)throw new IOException();
        reader.seek(pos);
        return reader.read(buf,off,Math.min(len,available-(int)pos));
    }
    public synchronized void close(){
        closed=true;notifyAll();
        if(network!=null)network.cancel();
        if(reader!=null)try{reader.close();}catch(IOException ignored){}
    }
    private void write(File part,InputStream in,Events events)throws IOException{
        MessageDigest sha;
        try{sha=MessageDigest.getInstance("SHA-256");}catch(NoSuchAlgorithmException ex){throw new AssertionError(ex);}
        try(FileOutputStream out=new FileOutputStream(part)){
            byte[] buf=new byte[32768];
            int n,total=0;
            while((n=in.read(buf))!=-1){
                if(closed||(total+=n)>size)throw new IOException();
                out.write(buf,0,n);sha.update(buf,0,n);
                if(total<size)publish(total,events);
            }
            StringBuilder id=new StringBuilder();
            for(byte b:sha.digest())id.append(Integer.toHexString((b&255)+256).substring(1));
            if(total!=size||!hash.contentEquals(id))throw new IOException("Recording mismatch");
        }
        synchronized(SongStream.class){
            if(closed)throw new IOException();
            File target=new File(root,hash);
            if(limit.bytes()>=size&&!target.exists()){
                synchronized(this){
                    if(closed)throw new IOException();
                    reader.close();
                    Files.move(part.toPath(),target.toPath());
                    open(target);
                }
            }
            trim(root,limit.bytes());
        }
        publish(size,events);
    }
    interface Fetch { void load(ArchiveAudio source,ArchiveAudio.Sink sink)throws IOException; }
    void run(Events events){
        run(events,null);
    }
    void run(Events events,Fetch fixture){run(events,fixture,0);}
    void run(Events events,Fetch fixture,int allowed){
        File dir=null;
        try{
            if(!hash.matches("[a-f0-9]{64}")||size<1||size>128*MB||set<1||map<0)throw new IOException();
            synchronized(SongStream.class){
                if(!root.isDirectory()&&!root.mkdirs())throw new IOException();
                cleanup(root);
                File saved=new File(root,hash);
                if(saved.isFile()&&saved.length()==size){
                    open(saved);
                    saved.setLastModified(System.currentTimeMillis());
                    publish(size,events);
                    return;
                }
                if(saved.exists()&&!saved.delete())throw new IOException();
                trim(root,limit.bytes());
                if(root.getUsableSpace()<size+RESERVE)trim(root,Math.max(0,trim(root,Long.MAX_VALUE)-size-RESERVE));
                if(root.getUsableSpace()<size+RESERVE)throw new LowSpace();
                dir=Files.createTempDirectory(root.toPath(),"loading-").toFile();
                busy.add(dir);
            }
            File part=new File(dir,"audio.part");
            if(!part.createNewFile())throw new IOException();
            open(part);
            ArchiveAudio source=network=new ArchiveAudio(dir,set,map,size,hash);
            if(closed)throw new IOException();
            ArchiveAudio.Sink sink=in->write(part,in,events);
            if(fixture!=null)fixture.load(source,sink);
            else new Mirror(allowed).choose(set,()->!closed&&!started,url->{source.fetch(url,sink);return hash;});
        }catch(Exception e){
            synchronized(this){
                error=new IOException("Audio unavailable",e);notifyAll();
                if(!closed)events.failed();
            }
        }finally{
            network=null;
            if(dir!=null)synchronized(SongStream.class){busy.remove(dir);discard(dir);}
        }
    }
}
