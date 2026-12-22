package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.util.*;
import java.nio.file.*;
import java.net.*;
import java.util.concurrent.*;
import java.util.zip.*;
import java.security.*;

public class StreamTest {
    static final byte[] audio=new byte[512*1024];
    static String hash;
    static File root;
    static byte[] archive;
    static int requests;
    static byte[] zip(boolean descriptor)throws Exception{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try(ZipOutputStream z=new ZipOutputStream(out)){
            ZipEntry song=new ZipEntry("audio.mp3");
            if(!descriptor){
                CRC32 crc=new CRC32();crc.update(audio);
                song.setMethod(ZipEntry.STORED);song.setSize(audio.length);song.setCrc(crc.getValue());
            }
            z.putNextEntry(song);z.write(audio);z.closeEntry();
            z.putNextEntry(new ZipEntry("test.osu"));
            z.write("[General]\nAudioFilename: audio.mp3\n[Metadata]\nBeatmapSetID: 42\nBeatmapID: 1\n".getBytes("UTF-8"));
            z.closeEntry();
            z.putNextEntry(new ZipEntry("extra.jpg"));z.write(audio);z.closeEntry();
        }
        return out.toByteArray();
    }
    static SongStream create(long cap){return new SongStream(root,hash,42,1,audio.length,()->cap);}
    static class Events implements SongStream.Events{
        volatile boolean ready,failed;
        public void ready(){ready=true;}
        public void failed(){failed=true;}
    }
    static void same(SongStream stream,int pos)throws Exception{
        byte[] buf=new byte[256];
        assert stream.readAt(pos,buf,0,buf.length)==256;
        assert Arrays.equals(buf,Arrays.copyOfRange(audio,pos,pos+256));
    }
    static void ranges(){
        URL.setURLStreamHandlerFactory(protocol->!"http".equals(protocol)?null:new URLStreamHandler(){
            protected URLConnection openConnection(URL url){return new HttpURLConnection(url){
                int first,last;
                public int getResponseCode(){
                    String[] range=getRequestProperty("Range").substring(6).split("-");
                    first=range[0].isEmpty()?archive.length-Integer.parseInt(range[1]):Integer.parseInt(range[0]);
                    last=range[0].isEmpty()?archive.length-1:Integer.parseInt(range[1]);
                    return 206;
                }
                public String getHeaderField(String key){return "Content-Range".equals(key)?"bytes "+first+"-"+last+"/"+archive.length:null;}
                public InputStream getInputStream(){requests++;return new ByteArrayInputStream(archive,first,last-first+1);}
                public void disconnect(){}
                public boolean usingProxy(){return false;}
                public void connect(){}
            };}
        });
    }
    public static void main(String[] args)throws Exception{
        new Random(123).nextBytes(audio);
        StringBuilder text=new StringBuilder();
        for(byte b:MessageDigest.getInstance("SHA-256").digest(audio))text.append(String.format("%02x",b&255));
        hash=text.toString();root=Files.createTempDirectory("wave-stream-test").toFile();
        ranges();
        File cached=new File(root,hash);
        try{
            CountDownLatch resume=new CountDownLatch(1),signal=new CountDownLatch(1);
            Events events=new Events(){public void ready(){super.ready();signal.countDown();}};
            SongStream s=create(2000000000L);
            byte[] zip=zip(false);
            Thread writer=new Thread(()->s.run(events,(source,sink)->source.sequential(new ByteArrayInputStream(zip){
                public int read(byte[] b,int off,int len){
                    if(pos>=196608)try{if(!resume.await(10,TimeUnit.SECONDS))throw new AssertionError();}
                    catch(InterruptedException e){throw new AssertionError(e);}
                    return super.read(b,off,Math.min(16384,len));
                }
            },sink)));
            writer.start();
            assert signal.await(5,TimeUnit.SECONDS);
            assert writer.isAlive()&&!cached.exists();
            same(s,1234);
            FutureTask<Boolean> seek=new FutureTask<>(()->{same(s,400000);return true;});
            new Thread(seek).start();
            Thread.sleep(25);assert !seek.isDone();
            resume.countDown();writer.join(5000);
            if(events.failed)s.readAt(0,new byte[1],0,1);
            assert seek.get(2,TimeUnit.SECONDS)&&!events.failed&&cached.length()==audio.length;
            s.close();
            SongStream hit=create(2000000000L);
            hit.run(events,(source,sink)->{throw new AssertionError("cache miss");});
            same(hit,20000);
            File old=new File(root,hash.replaceFirst("^.","z").replaceFirst("^z",hash.startsWith("0")?"1":"0"));
            Files.write(old.toPath(),new byte[200]);old.setLastModified(10000000);
            assert SongStream.trim(root,audio.length)==audio.length&&!old.exists();
            same(hit,0);hit.close();
            assert SongStream.trim(root,0)==0&&!cached.exists();
            archive=zip(true);
            SongStream partial=create(0);
            partial.run(events,(source,sink)->source.fetch("http://fixture/",sink));
            assert !events.failed&&requests==2&&!cached.exists();
            same(partial,1000);partial.close();
            SongStream fallback=create(0);
            fallback.run(events,(source,sink)->source.sequential(new ByteArrayInputStream(archive),sink));
            assert !events.failed;
            same(fallback,1000);fallback.close();
            for(byte[] bad:new byte[][]{new byte[audio.length],new byte[90000]}){
                SongStream invalid=create(2000000000L);
                Events failure=new Events();
                invalid.run(failure,(source,sink)->sink.audio(new ByteArrayInputStream(bad)));
                assert failure.failed&&!cached.exists();
                invalid.close();
            }
            SongStream cancelled=create(2000000000L);
            cancelled.run(new Events(){public void ready(){cancelled.close();}},(source,sink)->sink.audio(new ByteArrayInputStream(audio)));
            SongStream.cleanup(root);
            assert !cached.exists()&&root.list().length==0;
            System.out.println("PASS early playback, blocking seek, ZIP ranges, sequential fallback, cache hit, eviction, cancellation, corrupt and short streams");
        }finally{
            SongStream.trim(root,0);SongStream.cleanup(root);root.delete();
        }
    }
}