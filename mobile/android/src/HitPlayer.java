package com.tohrumeow.osuwave.preview;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.*;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import java.io.*;
import java.nio.*;
import java.util.*;
import java.util.concurrent.*;
import static com.tohrumeow.osuwave.preview.Hitsounds.*;

final class HitPlayer {
    static final int RATE=44100;
    private static final int BLOCK=220;
    private final Player player;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final SharedPreferences prefs;
    private final String hash;
    private final File file,samples;
    private volatile float volume;
    private volatile int offsetMs;
    private volatile Clock clock;
    private long lastAdvance;
    private volatile Session current;

    // Pure-Java sample-exact stereo PCM mixer shared by HitMixPlayer and host unit tests.
    static final class Mixer {
        private static final class Voice {
            short[] data;
            int offset;
            float level;
        }
        private final Voice[] voices=new Voice[64];
        private int nextVoice;
        private int cursor;

        Mixer(){
            for(int i=0;i<voices.length;i++)voices[i]=new Voice();
        }
        void reset(List<Event> events,double startMs,int offsetMs){
            for(Voice v:voices)v.data=null;
            cursor=lowerBound(events,startMs+offsetMs-15.0);
        }
        boolean hasActiveVoices(){
            for(Voice v:voices)if(v.data!=null)return true;
            return false;
        }
        int cursor(){return cursor;}
        static int lowerBound(List<Event> events,double time){
            if(events==null||events.isEmpty())return 0;
            int lo=0,hi=events.size();
            while(lo<hi){
                int mid=(lo+hi)>>>1;
                if(events.get(mid).timeMs<time)lo=mid+1;else hi=mid;
            }
            return lo;
        }
        interface SampleProvider {
            short[] get(int soundIndex);
        }
        // Smooth soft-limiter: linear below 26000, gently compresses peaks up to 32767.
        static short softClip(float v){
            float abs=Math.abs(v);
            if(abs<=26000f)return (short)Math.round(v);
            float limited=26000f+6767f*(float)Math.tanh((abs-26000f)/14000f);
            return (short)Math.round(v<0f?-limited:limited);
        }
        void mixBlock(short[] stereo,int frames,int sampleRate,double frameStartMs,
                      List<Event> events,int offsetMs,float hitGain,SampleProvider provider){
            mixBlock(stereo,frames,sampleRate,frameStartMs,events,offsetMs,1f,hitGain,provider);
        }
        // Mixes `frames` stereo interleaved samples starting at song time `frameStartMs`.
        // `offsetMs > 0` plays hitsounds earlier; `offsetMs < 0` plays hitsounds later.
        void mixBlock(short[] stereo,int frames,int sampleRate,double frameStartMs,
                      List<Event> events,int offsetMs,float musicGain,float hitGain,SampleProvider provider){
            if(frames<=0)return;
            double msPerFrame=1000.0/sampleRate;
            double frameEndMs=frameStartMs+frames*msPerFrame;
            double triggerEnd=frameEndMs+offsetMs;
            if(events!=null&&provider!=null){
                while(cursor<events.size()){
                    Event ev=events.get(cursor);
                    if(ev.timeMs>=triggerEnd)break;
                    cursor++;
                    double adjusted=ev.timeMs-offsetMs;
                    int sampleOffset=(int)Math.round((adjusted-frameStartMs)*sampleRate/1000.0);
                    if(sampleOffset<-Math.round(0.02*sampleRate))continue;
                    if(sampleOffset<0)sampleOffset=0;
                    if(sampleOffset>=frames)sampleOffset=frames-1;
                    float level=ev.volume*0.01f;
                    for(int key:ev.soundIndices){
                        short[] data=provider.get(key);
                        if(data==null||data.length==0)continue;
                        Voice v=voices[nextVoice++%voices.length];
                        v.data=data;
                        v.offset=-sampleOffset;
                        v.level=level;
                    }
                }
            }
            float[] sum=new float[frames];
            for(Voice v:voices){
                if(v.data==null)continue;
                int start=Math.max(0,-v.offset);
                int stop=Math.min(frames,v.data.length-v.offset);
                for(int i=start;i<stop;i++)sum[i]+=v.level*v.data[i+v.offset];
                v.offset+=frames;
                if(v.offset>=v.data.length)v.data=null;
            }
            for(int i=0;i<frames;i++){
                float add=sum[i]*hitGain;
                stereo[2*i]=softClip(stereo[2*i]*musicGain+add);
                stereo[2*i+1]=softClip(stereo[2*i+1]*musicGain+add);
            }
        }
    }

    private static final class Clock {
        final double ms;
        final float speed;
        final long nanos;
        final boolean stalled;
        final boolean anchored;
        Clock(double ms,float speed,long nanos,boolean stalled,boolean anchored){
            this.ms=ms;this.speed=speed;this.nanos=nanos;this.stalled=stalled;this.anchored=anchored;
        }
        double now(long nowNano){return ms+(nowNano-nanos)*speed/1e6;}
    }
    HitPlayer(Player player,String hash){
        this.player=player;this.hash=hash;
        prefs=player.getSharedPreferences("wave",0);
        File dir=player.getDir("music",0);
        file=new File(dir,hash+".hits");samples=new File(dir,hash+".samples");
        volume(prefs.getFloat("hitsVolume",.5f));
        offsetMs(savedOffsetMs(prefs,hash));
    }
    static String offsetKey(String hash){
        return hash==null||hash.isEmpty()?"":"hitsOffsetMs/"+hash;
    }
    static int savedOffsetMs(SharedPreferences prefs,String hash){
        String key=offsetKey(hash);
        if(key.isEmpty())return 0;
        return Math.max(-500,Math.min(500,prefs.getInt(key,0)));
    }
    static void saveOffsetMs(SharedPreferences prefs,String hash,int ms){
        String key=offsetKey(hash);
        if(key.isEmpty())return;
        int clamped=Math.max(-500,Math.min(500,ms));
        if(clamped==0)prefs.edit().remove(key).apply();
        else prefs.edit().putInt(key,clamped).apply();
    }
    static int selected(List<Chart> charts,SharedPreferences prefs,String hash){
        String[] saved=prefs.getString("hitChart/"+hash,"").split("\n",2);
        return selectDefaultIndex(charts,Maps.number(saved[0]),saved.length==2?saved[1]:"");
    }
    void volume(float value){volume=Math.max(0,Math.min(2f,value));}
    void offsetMs(int ms){offsetMs=Math.max(-500,Math.min(500,ms));}
    private final Runnable tick=new Runnable(){
        public void run(){
            if(current==null)return;
            try{
                int position=player.position();
                long nowElapsed=SystemClock.elapsedRealtime();
                long nowNano=System.nanoTime();
                MediaTimestamp mt=player.mediaTimestamp();
                double anchorMs=position;
                long anchorNano=nowNano;
                float rate=player.speed;
                boolean anchored=false;
                if(mt!=null&&mt.getMediaClockRate()>0f&&mt.getAnchorSytemNanoTime()>0L){
                    double mediaMs=mt.getAnchorMediaTimeUs()/1000.0;
                    if(Math.abs(nowNano-mt.getAnchorSytemNanoTime())<2_000_000_000L&&mediaMs>=0){
                        anchorMs=mediaMs;
                        anchorNano=mt.getAnchorSytemNanoTime();
                        rate=mt.getMediaClockRate();
                        anchored=true;
                    }
                }
                if(clock==null||Math.abs(clock.ms-anchorMs)>=0.5||(clock.anchored&&!anchored))lastAdvance=nowElapsed;
                clock=new Clock(anchorMs,rate,anchorNano,nowElapsed-lastAdvance>600,anchored);
            }
            catch(IllegalStateException e){stop();return;}
            main.postDelayed(this,20);
        }
    };
    void stop(){
        Session old=current;current=null;
        main.removeCallbacks(tick);
        if(old!=null){old.thread.interrupt();old.decoder.shutdownNow();}
    }
    void refresh(){
        stop();
        if(!player.ready||!player.playing||player.guest!=null||!prefs.getBoolean("hitsEnabled",true)||!file.isFile())return;
        Session next=new Session();
        lastAdvance=SystemClock.elapsedRealtime();current=next;tick.run();next.thread.start();
    }
    private final class Session implements Runnable {
        final Thread thread=new Thread(this,"hits-mixer");
        final ExecutorService decoder=Executors.newSingleThreadExecutor(r->new Thread(r,"hits-decoder"));
        final boolean only=prefs.getBoolean("hitsSkinOnly",false);
        final String id=prefs.getString("hitsSkin",HitSkins.CLASSIC);
        final File skin=HitSkins.resolveSkinDir(player,id);
        final Map<String,short[]> builtins=new HashMap<>();
        final Mixer mixer=new Mixer();
        Chart chart;
        File[] files;
        short[][] fallback;
        final Set<File> pending=new HashSet<>(),failed=new HashSet<>();
        synchronized short[] lookup(File f){
            if(f==null||failed.contains(f))return null;
            short[] data=getCached(f,RATE);
            if(data==null&&pending.add(f)&&current==this){
                decoder.execute(()->{
                    short[] decoded=null;
                    try{decoded=decodeSample(f,RATE);}
                    catch(Exception ignored){}
                    synchronized(Session.this){
                        if(decoded==null)failed.add(f);
                        else if(current==Session.this)putCached(f,RATE,decoded);
                        pending.remove(f);
                    }
                });
            }
            return data;
        }
        File resolve(Sound s){
            return resolveSample(samples,skin,only,s);
        }
        public void run(){
            AudioTrack out=null;
            try{
                int index=selected(readMeta(file),prefs,hash);
                if(index<0||current!=this)return;
                chart=read(file,index).get(index);
                int count=chart.sounds.size();
                files=new File[count];fallback=new short[count][];
                boolean audible=false;
                for(int i=0;i<count;i++){
                    if(current!=this)return;
                    Sound s=chart.sounds.get(i);
                    files[i]=resolve(s);
                    if(files[i]!=null){
                        audible=true;
                        if(getCached(files[i],RATE)==null&&files[i].getName().toLowerCase(Locale.ROOT).endsWith(".wav")){
                            try{putCached(files[i],RATE,decodeWav(files[i],RATE).mono);}
                            catch(Exception ignored){failed.add(files[i]);}
                        }
                    }
                    if(!only)fallback[i]=builtins.computeIfAbsent(s.stem(),k->voice(s,RATE));
                }
                if(only&&!audible)return;
                if(current!=this)return;
                int channels=AudioFormat.CHANNEL_OUT_STEREO,pcm=AudioFormat.ENCODING_PCM_16BIT;
                int bufBytes=Math.max(BLOCK*16,AudioTrack.getMinBufferSize(RATE,channels,pcm));
                out=new AudioTrack.Builder().setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setAudioFormat(new AudioFormat.Builder().setSampleRate(RATE).setChannelMask(channels).setEncoding(pcm).build())
                    .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_NONE)
                    .setTransferMode(AudioTrack.MODE_STREAM)
                    .setBufferSizeInBytes(bufBytes).build();
                android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_AUDIO);
                mix(out,bufBytes/4);
            }catch(IOException|RuntimeException ignored){
            }finally{
                if(out!=null){
                    try{out.pause();out.flush();}catch(IllegalStateException ignored){}
                    out.release();
                }
                decoder.shutdownNow();
                main.post(()->{if(current==this)stop();});
            }
        }
        void mix(AudioTrack out,int bufferFrames){
            short[] buffer=new short[BLOCK*2];
            AudioTimestamp ts=new AudioTimestamp();
            int ahead=0;
            long written=0;
            double start=Double.NaN;
            out.play();
            while(current==this){
                Clock c=clock;
                if(c.stalled){
                    out.pause();out.flush();
                    while(current==this&&clock.stalled)SystemClock.sleep(10);
                    if(current!=this)return;
                    start=Double.NaN;written=0;out.play();
                    continue;
                }
                long nowNano=System.nanoTime();
                double step=1000.0*c.speed/RATE;
                double latencyFrames;
                if(out.getTimestamp(ts)&&ts.nanoTime>0&&Math.abs(nowNano-ts.nanoTime)<2_000_000_000L){
                    double presented=ts.framePosition+(nowNano-ts.nanoTime)*(RATE/1e9);
                    latencyFrames=Math.max(0.0,Math.min(bufferFrames+RATE/2.0,written-presented));
                }else{
                    latencyFrames=Math.max(0.0,Math.min(bufferFrames,written-Integer.toUnsignedLong(out.getPlaybackHeadPosition())))+bufferFrames*0.5;
                }
                double target=c.now(nowNano)+latencyFrames*step+offsetMs;
                if(Double.isNaN(start)||Math.abs(target-start)>180){
                    if(written>0){out.pause();out.flush();out.play();written=0;}
                    start=target;
                    mixer.reset(chart.events,start,0);
                    ahead=mixer.cursor();
                }else start+=Math.max(-2.5,Math.min(2.5,(target-start)*0.12));
                double end=start+BLOCK*step;
                while(ahead<chart.events.size()&&chart.events.get(ahead).timeMs<end+2000*c.speed){
                    for(int key:chart.events.get(ahead++).soundIndices)lookup(files[key]);
                }
                Arrays.fill(buffer,(short)0);
                mixer.mixBlock(buffer,BLOCK,(int)Math.round(RATE/Math.max(.25,c.speed)),start,chart.events,0,volume,key->{
                    short[] data=lookup(files[key]);
                    return data!=null?data:fallback[key];
                });
                for(int off=0;off<buffer.length&&current==this;){
                    int n=out.write(buffer,off,buffer.length-off,AudioTrack.WRITE_BLOCKING);
                    if(n<=0)return;
                    off+=n;
                }
                written+=BLOCK;start=end;
            }
        }
    }

    static File resolveSample(File mapSamples,File skinDir,boolean skinOnly,Sound s){
        if(!skinOnly){
            if(!s.filename.isEmpty()){
                File custom=new File(mapSamples,s.filename);
                if(custom.isFile())return custom;
            }
            if(s.index>0){
                File map=HitSkins.sample(mapSamples,s.stem()+(s.index>1?String.valueOf(s.index):""));
                if(map!=null)return map;
            }
        }
        return HitSkins.resolve(skinDir,s.bank,s.kind,s.index);
    }

    private static final Cache CACHE=new Cache();
    private static class Cache {
        final LinkedHashMap<String,short[]> map=new LinkedHashMap<>(48,.75f,true);
        int bytes;
        synchronized short[] get(String key){return map.get(key);}
        synchronized void put(String key,short[] data){
            short[] old=map.put(key,data);
            bytes+=2*(data.length-(old==null?0:old.length));
            while(bytes>24*Maps.MB)bytes-=2*map.remove(map.keySet().iterator().next()).length;
        }
    }
    static short[] getCached(File file,int rate){
        return file==null?null:CACHE.get(file.getPath()+"@"+rate);
    }
    static void putCached(File file,int rate,short[] data){
        if(file!=null&&data!=null)CACHE.put(file.getPath()+"@"+rate,data);
    }
    static short[] decodeSample(File f,int targetRate)throws IOException{
        return f.getName().toLowerCase(Locale.ROOT).endsWith(".wav")
            ?decodeWav(f,targetRate).mono:compressed(f,targetRate);
    }
    static short[] voice(Sound s){return voice(s,RATE);}
    static short[] voice(Sound s,int rate){
        int k=Arrays.asList(KIND).indexOf(s.kind);
        if(k<0)k=0;
        double hz=new double[]{1060,420,1720,2460}[k]*(s.bank.equals("drum")?.34:s.bank.equals("soft")?.78:1);
        double duration=new double[]{.055,.08,.15,.35}[k],noise=new double[]{.14,.9,.04,.82}[k];
        short[] data=new short[(int)Math.ceil(duration*rate)];
        Random random=new Random(s.stem().hashCode());
        for(int i=0;i<data.length;i++){
            double t=i/(double)rate;
            double tone=Math.sin(2*Math.PI*hz*t*(1+.25*Math.exp(-150*t)));
            data[i]=(short)(26000*Math.min(1,t*4000)*Math.exp(-5*t/duration)*
                (tone*(1-noise)+noise*(random.nextDouble()*2-1)));
        }
        return data;
    }
    static void playPreviewTap(Context c,String skinId,float vol){
        final float gain=Math.max(0,Math.min(2f,vol));
        new Thread(()->{
            AudioTrack out=null;
            try{
                short[] mono=null;
                File skin=HitSkins.resolveSkinDir(c,skinId);
                File f=HitSkins.resolve(skin,"normal","normal",0);
                if(f!=null){
                    try{mono=decodeSample(f,RATE);}
                    catch(Exception ignored){}
                }
                if(mono==null)mono=voice(new Sound("normal","normal",0,""),RATE);
                int len=Math.min(mono.length,RATE);
                short[] stereo=new short[len*2];
                for(int i=0;i<len;i++){
                    short s=Mixer.softClip(mono[i]*gain);
                    stereo[2*i]=stereo[2*i+1]=s;
                }
                int channels=AudioFormat.CHANNEL_OUT_STEREO,pcm=AudioFormat.ENCODING_PCM_16BIT;
                out=new AudioTrack.Builder().setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setAudioFormat(new AudioFormat.Builder().setSampleRate(RATE).setChannelMask(channels).setEncoding(pcm).build())
                    .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_NONE)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .setBufferSizeInBytes(Math.max(4,stereo.length*2)).build();
                out.write(stereo,0,stereo.length);
                out.play();
                SystemClock.sleep(Math.min(600,len*1000L/RATE+80));
            }catch(RuntimeException ignored){}
            finally{
                if(out!=null){try{out.stop();}catch(IllegalStateException ignored){}out.release();}
            }
        },"hits-test").start();
    }
    static short[] compressed(File file,int targetRate)throws IOException{
        MediaExtractor extractor=new MediaExtractor();
        MediaCodec codec=null;
        try{
            extractor.setDataSource(file.getAbsolutePath());
            MediaFormat format=null;
            for(int i=0;i<extractor.getTrackCount();i++){
                MediaFormat candidate=extractor.getTrackFormat(i);
                String mime=candidate.getString(MediaFormat.KEY_MIME);
                if(mime!=null&&mime.startsWith("audio/")){
                    extractor.selectTrack(i);format=candidate;
                    codec=MediaCodec.createDecoderByType(mime);break;
                }
            }
            if(codec==null)throw new IOException();
            codec.configure(format,null,null,0);codec.start();
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            boolean eos=false;
            int rate=0,channels=0,n=0;
            short[] data=null;
            long deadline=SystemClock.elapsedRealtime()+5000;
            while(!Thread.currentThread().isInterrupted()&&SystemClock.elapsedRealtime()<deadline){
                if(!eos){
                    int input=codec.dequeueInputBuffer(5000);
                    if(input>=0){
                        ByteBuffer buf=codec.getInputBuffer(input);
                        int size=extractor.readSampleData(buf,0);
                        eos=size<0;
                        codec.queueInputBuffer(input,0,Math.max(size,0),eos?0:extractor.getSampleTime(),
                            eos?MediaCodec.BUFFER_FLAG_END_OF_STREAM:0);
                        if(!eos)extractor.advance();
                    }
                }
                int output=codec.dequeueOutputBuffer(info,5000);
                if(output<0)continue;
                if(info.size>0){
                    if(data==null){
                        MediaFormat f=codec.getOutputFormat();
                        rate=f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                        channels=f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                        if(rate<=0||rate>192000||channels<1||channels>8||
                            f.containsKey(MediaFormat.KEY_PCM_ENCODING)&&f.getInteger(MediaFormat.KEY_PCM_ENCODING)!=AudioFormat.ENCODING_PCM_16BIT)
                            throw new IOException();
                        data=new short[rate*10];
                    }
                    ByteBuffer buf=codec.getOutputBuffer(output).order(ByteOrder.nativeOrder());
                    buf.position(info.offset);buf.limit(info.offset+info.size);
                    while(buf.remaining()>=channels*2&&n<data.length){
                        int sum=0;
                        for(int j=0;j<channels;j++)sum+=buf.getShort();
                        data[n++]=(short)(sum/channels);
                    }
                }
                codec.releaseOutputBuffer(output,false);
                if((info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0||data!=null&&n==data.length)break;
            }
            if(n==0)throw new IOException();
            return resample(data,n,rate,targetRate);
        }finally{
            try{if(codec!=null)codec.release();}finally{extractor.release();}
        }
    }
}
