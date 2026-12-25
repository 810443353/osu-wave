package com.tohrumeow.osuwave.preview;

import android.os.*;
import java.io.*;
import java.nio.file.Files;
import java.util.concurrent.*;
import static com.tohrumeow.osuwave.preview.Maps.*;

// The peer supplies only IDs and the expected digest. Downloads use our paired
// Connect session or the built-in mirrors, never a URL from a room message.
final class RoomFetch {
    private static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler main=new Handler(Looper.getMainLooper());
    private Future<?> job;
    private volatile long generation;
    private long next;
    private String requested="";
    private WaveConnect tried;
    boolean loading;
    volatile boolean fromPC;
    boolean failed(){return !loading&&!requested.isEmpty();}
    void reset(){
        generation++;
        if(job!=null)job.cancel(true);
        job=null;requested="";loading=false;tried=null;
    }
    private static boolean sameDuration(File audio,double seconds){
        android.media.MediaMetadataRetriever info=new android.media.MediaMetadataRetriever();
        try{
            info.setDataSource(audio.getPath());
            String value=info.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION);
            return Math.abs(Long.parseLong(value)-seconds*1000)<=350;
        }catch(RuntimeException invalid){return false;}
        finally{try{info.release();}catch(Exception ignored){}}
    }
    void request(Room owner,Library app,Track ref,String hash,double seconds) {
        if(!hash.matches("[a-f0-9]{64}")||MapArt.set(ref)<=0)return;
        if(!hash.equals(requested))reset();
        if(app.busy||loading||!app.visible&&app.player==null||SystemClock.elapsedRealtime()<next)return;
        if(!requested.isEmpty()&&(app.connectedPC==null||app.connectedPC==tried))return;
        requested=hash;tried=app.connectedPC;
        Track remote=tried==null?null:tried.match(ref);
        WaveConnect.Audio source=remote==null?null:tried.source(remote);
        fromPC=source!=null;
        long id=++generation;
        loading=true;
        next=SystemClock.elapsedRealtime()+3000;
        job=worker.submit(()->{
            File stage=null;
            try{
                if(id!=generation)return;
                stage=Files.createTempDirectory(app.getCacheDir().toPath(),"room-").toFile();
                if(source!=null)try{
                    source.prepare();
                    // Connect transcodes to AAC. Only the authenticated, paired PC may
                    // supply a different digest for the matching public map and duration.
                    String local=save(()->new InputStream(){
                        int offset;
                        public int read(byte[] b,int start,int len)throws IOException{
                            if(id!=generation)throw new InterruptedIOException();
                            int n=source.readAt(offset,b,start,len);
                            if(n>0)offset+=n;
                            return n;
                        }
                        public int read()throws IOException{
                            byte[] b=new byte[1];return read(b,0,1)<0?-1:b[0]&255;
                        }
                    },stage);
                    File recording=new File(stage,local);
                    if(!hash.equals(local)&&!sameDuration(recording,seconds)){
                        recording.delete();
                    }else{
                        ref.file=local;
                        ref.title=remote.title;ref.artist=remote.artist;
                        remote.ids.forEach((s,maps)->{for(int m:maps)ref.add(s,m);});
                        ref.modes=remote.modes;
                        ref.waveform=remote.waveform;
                        if(source.item.hasCover&&id==generation)try{
                            byte[] bytes=source.link.read("/art/"+source.item.id,MB);
                            ref.tint=Library.tint(()->new ByteArrayInputStream(bytes),new File(stage,local+".jpg"));
                        }catch(IOException ignored){}
                    }
                }catch(LowSpace full){throw full;}
                catch(Exception unavailable){ /* Fall back to the public map. */ }
                if(id!=generation)return;
                if(ref.file==null){
                    fromPC=false;
                    Mirror mirror=new Mirror(app.allowedMirrors());
                    mirror.colors=Library.chartArt;
                    ref.file=mirror.fetch(app.getCacheDir(),stage,MapArt.set(ref),MapArt.map(ref),hash,()->id==generation);
                }
                if(id!=generation||ref.file==null)return;
                File ready=stage;
                main.post(()->{
                    if(id!=generation||app.activeRoom!=owner||app.tracks.containsKey(ref.file)){discard(ready,ref.file);return;}
                    app.addRoomSong(owner,ref,ready);
                });
                stage=null;
            }catch(Exception unavailable){
                // The room stays connected. Import and explicit retry remain available.
            }finally{
                if(stage!=null)discard(stage,ref.file==null?hash:ref.file);
                main.post(()->{if(id==generation)loading=false;});
            }
        });
    }
    static void discard(File stage,String hash){
        for(String suffix:new String[]{"",".jpg",".chart",".bg.jpg",".bg.png",".bg.webp"})new File(stage,hash+suffix).delete();
        Maps.clearHits(stage,hash);
        stage.delete();
    }
}
