package com.tohrumeow.osuwave.preview;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.*;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import java.io.*;
import java.nio.*;
import java.util.*;
import java.util.concurrent.*;
import static com.tohrumeow.osuwave.preview.Hitsounds.*;

// Unified single-stream PCM player: mixes decoded music + hitsounds sample-for-sample
// into ONE AudioTrack so relative latency is always 0.00 ms on speaker, wired and Bluetooth.
final class HitMixPlayer {
    interface Callbacks {
        void onPrepared(int durationMs);
        void onSeekComplete();
        void onCompletion();
        void onError();
    }

    private static final int SUB_BLOCK=512;

    private static final class HitsState {
        final boolean enabled;
        final Chart chart;
        final File[] files,skinFiles;
        final short[][] fallback;
        HitsState(boolean enabled,Chart chart,File[] files,File[] skinFiles,short[][] fallback){
            this.enabled=enabled;
            this.chart=chart;
            this.files=files;
            this.skinFiles=skinFiles;
            this.fallback=fallback;
        }
    }

    private final Context context;
    private final SharedPreferences prefs;
    private final File audioFile;
    private final String trackHash;
    private final File hitsFile,samplesDir;
    private final AudioAttributes attrs;
    private final Callbacks callbacks;
    private final Handler main=new Handler(Looper.getMainLooper());
    private final Object stateLock=new Object();

    private volatile boolean released;
    private volatile boolean prepared;
    private volatile boolean playing;
    private volatile int durationMs;
    private volatile int sampleRate=44100;
    private volatile float musicVolume=1f;
    private volatile float hitVolume;
    private volatile int offsetMs;
    private volatile float speed=1f;
    private volatile boolean preservePitch=true;
    private volatile int pendingSeekMs=-1;
    private volatile boolean pendingResetCursor;
    private volatile boolean pendingReload;
    private volatile HitsState hitsState;

    private volatile AudioTrack track;
    private volatile double anchorMs;
    private volatile long anchorHead;
    private volatile long framesWritten;
    private volatile double lastPosMs;

    private Thread worker;
    private ExecutorService decoderPool;
    private PowerManager.WakeLock wakeLock;
    private final Set<File> pendingSamples=Collections.synchronizedSet(new HashSet<File>());
    private final Set<File> failedSamples=Collections.synchronizedSet(new HashSet<File>());

    // Streaming music decoder interface (WAV direct, frame-exact MP3, OR MediaExtractor+MediaCodec)
    private interface MusicSource extends Closeable {
        int sampleRate();
        int durationMs();
        int readStereo(short[] dst,int maxFrames) throws IOException;
        // Returns the exact actual start time in ms of the first frame readStereo() will next return.
        double seekTo(int ms) throws IOException;
        boolean ended();
    }

    // Shared stereo PCM carry buffer with PTS-aware pre-roll discard and sample-exact seek trim.
    private static final class PcmCarry {
        short[] data=new short[8192];
        int pos,len;
        boolean seeking;
        private long targetUs,fallbackSample,decodedFrames;
        private int preRollFlag;
        private boolean sawNonZeroPts;
        double actualMs;

        void clear(){pos=len=0;}
        int available(){return (len-pos)/2;}
        void beginSeek(long targetUs,double defaultActualMs,long fallbackSample,int preRollIdx){
            clear();
            this.seeking=true;
            this.targetUs=Math.max(0L,targetUs);
            this.actualMs=defaultActualMs;
            this.fallbackSample=Math.max(0L,fallbackSample);
            this.preRollFlag=preRollIdx;
            this.decodedFrames=0L;
            this.sawNonZeroPts=false;
        }
        int drain(short[] dst,int maxFrames){
            int avail=available();
            if(avail<=0)return 0;
            int count=Math.min(maxFrames,avail);
            System.arraycopy(data,pos,dst,0,count*2);
            pos+=count*2;
            if(pos>=len)pos=len=0;
            return count;
        }
        void append(ByteBuffer buf,int offset,int size,int channels,int pcmEncoding,int rate,long ptsUs){
            buf.position(offset);
            buf.limit(offset+size);
            buf.order(ByteOrder.nativeOrder());
            int frameBytes=channels*(pcmEncoding==AudioFormat.ENCODING_PCM_FLOAT?4:2);
            if(frameBytes<=0||size<frameBytes)return;
            int bufFrames=size/frameBytes;
            int skipFrames=0;
            if(seeking){
                long bufDurUs=bufFrames*1_000_000L/Math.max(1,rate);
                if(ptsUs>0L)sawNonZeroPts=true;
                long effPtsUs=(preRollFlag==0||sawNonZeroPts||ptsUs>0L)
                    ?ptsUs
                    :(fallbackSample+decodedFrames)*1_000_000L/Math.max(1,rate);
                decodedFrames+=bufFrames;
                if(effPtsUs+bufDurUs<=targetUs)return;
                long skipUs=Math.max(0L,targetUs-effPtsUs);
                skipFrames=(int)Math.min(bufFrames,Math.round(skipUs*(double)rate/1_000_000.0));
                actualMs=(effPtsUs+skipFrames*1_000_000.0/Math.max(1,rate))/1000.0;
                seeking=false;
                if(skipFrames>=bufFrames)return;
            }
            int keep=bufFrames-skipFrames;
            if(pos>=len)pos=len=0;
            int need=len+keep*2;
            if(data.length<need){
                int compact=len-pos;
                short[] next=new short[Math.max(data.length*2,compact+keep*2)];
                if(compact>0)System.arraycopy(data,pos,next,0,compact);
                data=next;pos=0;len=compact;
            }
            if(skipFrames>0)buf.position(offset+skipFrames*frameBytes);
            for(int i=0;i<keep;i++){
                short l,r;
                if(pcmEncoding==AudioFormat.ENCODING_PCM_FLOAT){
                    float lf=buf.getFloat();
                    float rf=channels>=2?buf.getFloat():lf;
                    for(int c=2;c<channels;c++)buf.getFloat();
                    l=(short)Math.round(Math.max(-1f,Math.min(1f,Float.isFinite(lf)?lf:0f))*32767f);
                    r=(short)Math.round(Math.max(-1f,Math.min(1f,Float.isFinite(rf)?rf:0f))*32767f);
                }else{
                    l=buf.getShort();
                    r=channels>=2?buf.getShort():l;
                    for(int c=2;c<channels;c++)buf.getShort();
                }
                data[len++]=l;
                data[len++]=r;
            }
        }
    }

    // Pure-Java exact MPEG Layer III frame index (bypasses quantized Xing/Info TOCs and ID3 art skew).
    static final class Mp3Index {
        private static final int[] BR_MPEG1={0,32,40,48,56,64,80,96,112,128,160,192,224,256,320,0};
        private static final int[] BR_MPEG2={0,8,16,24,32,40,48,56,64,80,96,112,128,144,160,0};
        private static final int[] SR_MPEG1={44100,48000,32000};
        private static final int[] SR_MPEG2={22050,24000,16000};
        private static final int[] SR_MPEG25={11025,12000,8000};

        final int sampleRate,channels,maxFrameSize;
        final long totalSamples;
        final long[] offsets,sampleStarts;
        final int[] sizes;

        private Mp3Index(int sampleRate,int channels,int maxFrameSize,long totalSamples,
                         long[] offsets,long[] sampleStarts,int[] sizes){
            this.sampleRate=sampleRate;
            this.channels=channels;
            this.maxFrameSize=maxFrameSize;
            this.totalSamples=totalSamples;
            this.offsets=offsets;
            this.sampleStarts=sampleStarts;
            this.sizes=sizes;
        }

        int frameForSample(long targetSample){
            if(offsets.length==0)return 0;
            if(targetSample<=0)return 0;
            if(targetSample>=totalSamples)return offsets.length-1;
            int lo=0,hi=offsets.length-1;
            while(lo<hi){
                int mid=(lo+hi+1)>>>1;
                if(sampleStarts[mid]<=targetSample)lo=mid;
                else hi=mid-1;
            }
            return lo;
        }

        int durationMs(){
            return (int)Math.min(Integer.MAX_VALUE,totalSamples*1000L/Math.max(1,sampleRate));
        }

        // Returns null if not valid MPEG Layer III header; otherwise {frameSize, sampleRate, samplesPerFrame, channels, versionBits, srIdx, sideInfo}.
        private static int[] parseHeader(int h){
            if((h&0xffe00000)!=0xffe00000)return null;
            int ver=(h>>>19)&3;
            int lay=(h>>>17)&3;
            int brIdx=(h>>>12)&15;
            int srIdx=(h>>>10)&3;
            int pad=(h>>>9)&1;
            int chMode=(h>>>6)&3;
            if(ver==1||lay!=1||brIdx==0||brIdx==15||srIdx==3)return null;
            int br=(ver==3?BR_MPEG1[brIdx]:BR_MPEG2[brIdx])*1000;
            int sr=ver==3?SR_MPEG1[srIdx]:ver==2?SR_MPEG2[srIdx]:SR_MPEG25[srIdx];
            int spf=ver==3?1152:576;
            int size=(spf/8)*br/sr+pad;
            if(size<24)return null;
            int ch=chMode==3?1:2;
            int side=ver==3?(chMode==3?17:32):(chMode==3?9:17);
            return new int[]{size,sr,spf,ch,ver,srIdx,side};
        }

        private static int be32(byte[] b,int off){
            return ((b[off]&0xff)<<24)|((b[off+1]&0xff)<<16)|((b[off+2]&0xff)<<8)|(b[off+3]&0xff);
        }

        private static boolean tag4(byte[] b,int off,char c0,char c1,char c2,char c3){
            return b[off]==(byte)c0&&b[off+1]==(byte)c1&&b[off+2]==(byte)c2&&b[off+3]==(byte)c3;
        }

        static Mp3Index scan(File file) throws IOException {
            if(file==null||!file.isFile())return null;
            long fileLen=file.length();
            if(fileLen<128)return null;
            try(RandomAccessFile raf=new RandomAccessFile(file,"r")){
                long startPos=0;
                byte[] id3=new byte[10];
                while(startPos+10<=fileLen){
                    raf.seek(startPos);
                    if(raf.read(id3,0,10)<10)break;
                    if(id3[0]=='I'&&id3[1]=='D'&&id3[2]=='3'){
                        int flags=id3[5]&0xff;
                        long sz=((long)(id3[6]&0x7f)<<21)|((long)(id3[7]&0x7f)<<14)
                            |((long)(id3[8]&0x7f)<<7)|(long)(id3[9]&0x7f);
                        startPos+=10+sz+((flags&0x10)!=0?10:0);
                    }else{
                        break;
                    }
                }
                if(startPos>=fileLen)return null;
                raf.seek(startPos);

                byte[] buf=new byte[65536];
                long bufBase=startPos;
                int bp=0,bl=0;
                int cap=4096,count=0;
                long[] offsets=new long[cap];
                long[] sampleStarts=new long[cap];
                int[] sizes=new int[cap];
                long samples=0;
                int sr=0,ch=0,firstVer=-1,firstSrIdx=-1,maxSize=0;
                boolean checkedXing=false;
                int junk=0;

                while(true){
                    int avail=bl-bp;
                    if(avail<4096&&bufBase+bl<fileLen){
                        if(bp>0){
                            System.arraycopy(buf,bp,buf,0,avail);
                            bufBase+=bp;bp=0;bl=avail;
                        }
                        while(bl<buf.length){
                            int n=raf.read(buf,bl,buf.length-bl);
                            if(n<=0)break;
                            bl+=n;
                        }
                        avail=bl-bp;
                    }
                    if(avail<4)break;
                    if(firstVer>=0&&buf[bp]=='T'&&buf[bp+1]=='A'&&buf[bp+2]=='G'&&bufBase+bp+128>=fileLen)break;

                    int[] info=parseHeader(be32(buf,bp));
                    if(info!=null){
                        int size=info[0];
                        if(bufBase+bp+size>fileLen){
                            break;
                        }
                        if(firstVer<0){
                            if(bp+size+4>bl&&bufBase+bl<fileLen){
                                System.arraycopy(buf,bp,buf,0,avail);
                                bufBase+=bp;bp=0;bl=avail;
                                while(bl<buf.length){
                                    int n=raf.read(buf,bl,buf.length-bl);
                                    if(n<=0)break;
                                    bl+=n;
                                }
                                avail=bl-bp;
                            }
                            if(bp+size+4<=bl){
                                int[] next=parseHeader(be32(buf,bp+size));
                                if(next==null||next[4]!=info[4]||next[5]!=info[5]){
                                    bp++;
                                    if(++junk>65536)return null;
                                    continue;
                                }
                            }else{
                                return null;
                            }
                            firstVer=info[4];
                            firstSrIdx=info[5];
                            sr=info[1];
                            ch=info[3];
                        }else if(info[4]!=firstVer||info[5]!=firstSrIdx){
                            bp++;
                            if(++junk>65536)break;
                            continue;
                        }
                        junk=0;
                        if(!checkedXing){
                            checkedXing=true;
                            int xOff=bp+4+info[6];
                            boolean isXing=(4+info[6]+4<=size&&xOff+4<=bl
                                &&(tag4(buf,xOff,'X','i','n','g')||tag4(buf,xOff,'I','n','f','o')));
                            boolean isVbri=(40<=size&&bp+40<=bl&&tag4(buf,bp+36,'V','B','R','I'));
                            if(isXing||isVbri){
                                bp+=size;
                                continue;
                            }
                        }
                        if(count==cap){
                            cap*=2;
                            offsets=Arrays.copyOf(offsets,cap);
                            sampleStarts=Arrays.copyOf(sampleStarts,cap);
                            sizes=Arrays.copyOf(sizes,cap);
                        }
                        offsets[count]=bufBase+bp;
                        sampleStarts[count]=samples;
                        sizes[count]=size;
                        if(size>maxSize)maxSize=size;
                        samples+=info[2];
                        count++;
                        bp+=size;
                    }else{
                        bp++;
                        if(++junk>65536){
                            if(count<2)return null;
                            break;
                        }
                    }
                }
                if(count<2||sr<=0)return null;
                return new Mp3Index(sr,ch,maxSize,samples,
                    Arrays.copyOf(offsets,count),
                    Arrays.copyOf(sampleStarts,count),
                    Arrays.copyOf(sizes,count));
            }
        }
    }

    // Frame-exact MP3 decoder: feeds indexed raw MPEG frames directly into MediaCodec
    // with 8-frame (~209 ms) pre-roll on seek for sample-accurate hitsound alignment.
    private static final class Mp3Source implements MusicSource {
        private final RandomAccessFile raf;
        private final Mp3Index index;
        private final MediaCodec codec;
        private final MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
        private final PcmCarry carry=new PcmCarry();
        private int rate,channels,pcmEncoding=AudioFormat.ENCODING_PCM_16BIT;
        private int nextFrame;
        private boolean inputEos,outputEos;
        private byte[] frameBuf;

        static Mp3Source tryOpen(File file){
            try{
                Mp3Index idx=Mp3Index.scan(file);
                if(idx==null)return null;
                return new Mp3Source(file,idx);
            }catch(IOException|RuntimeException e){
                return null;
            }
        }

        private Mp3Source(File file,Mp3Index index) throws IOException {
            this.index=index;
            this.rate=index.sampleRate;
            this.channels=index.channels;
            this.frameBuf=new byte[Math.max(4096,index.maxFrameSize+64)];
            RandomAccessFile r=null;
            MediaCodec c=null;
            try{
                r=new RandomAccessFile(file,"r");
                MediaFormat fmt=MediaFormat.createAudioFormat("audio/mpeg",index.sampleRate,index.channels);
                fmt.setInteger(MediaFormat.KEY_MAX_INPUT_SIZE,frameBuf.length);
                c=MediaCodec.createDecoderByType("audio/mpeg");
                c.configure(fmt,null,null,0);
                c.start();
                raf=r;codec=c;
                for(int tries=0;tries<100&&carry.available()==0&&!outputEos;tries++)pump();
                if(rate<=0||rate>192000||channels<1||channels>8)throw new IOException("bad mp3 format");
            }catch(IOException|RuntimeException e){
                try{if(c!=null)c.release();}catch(RuntimeException ignored){}
                try{if(r!=null)r.close();}catch(IOException ignored){}
                throw e;
            }
        }

        public int sampleRate(){return rate;}
        public int durationMs(){return index.durationMs();}
        public boolean ended(){return outputEos&&carry.available()<=0;}

        public double seekTo(int ms) throws IOException {
            long targetSample=Math.max(0L,Math.min(index.totalSamples,Math.round(ms*(double)index.sampleRate/1000.0)));
            long targetUs=targetSample*1_000_000L/Math.max(1,index.sampleRate);
            if(targetSample>=index.totalSamples){
                inputEos=outputEos=true;
                carry.clear();
                return index.totalSamples*1000.0/Math.max(1,index.sampleRate);
            }
            int targetIdx=index.frameForSample(targetSample);
            int preRollIdx=Math.max(0,targetIdx-8);
            codec.flush();
            nextFrame=preRollIdx;
            inputEos=false;
            outputEos=false;
            long fallbackSample=index.sampleStarts[preRollIdx]*rate/Math.max(1,index.sampleRate);
            carry.beginSeek(targetUs,targetSample*1000.0/Math.max(1,index.sampleRate),fallbackSample,preRollIdx);
            for(int tries=0;tries<300&&carry.seeking&&!outputEos;tries++){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                pump();
            }
            carry.seeking=false;
            return carry.actualMs;
        }

        private void pump() throws IOException {
            if(!inputEos){
                int inIdx=codec.dequeueInputBuffer(4000);
                if(inIdx>=0){
                    if(nextFrame>=index.offsets.length){
                        inputEos=true;
                        codec.queueInputBuffer(inIdx,0,0,0,MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                    }else{
                        ByteBuffer inBuf=codec.getInputBuffer(inIdx);
                        int sz=index.sizes[nextFrame];
                        if(sz>frameBuf.length)frameBuf=new byte[sz+64];
                        raf.seek(index.offsets[nextFrame]);
                        raf.readFully(frameBuf,0,sz);
                        inBuf.clear();
                        inBuf.put(frameBuf,0,sz);
                        long ptsUs=index.sampleStarts[nextFrame]*1_000_000L/Math.max(1,index.sampleRate);
                        codec.queueInputBuffer(inIdx,0,sz,ptsUs,0);
                        nextFrame++;
                    }
                }
            }
            int outIdx=codec.dequeueOutputBuffer(info,4000);
            if(outIdx==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){
                MediaFormat f=codec.getOutputFormat();
                if(f.containsKey(MediaFormat.KEY_SAMPLE_RATE))rate=f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                if(f.containsKey(MediaFormat.KEY_CHANNEL_COUNT))channels=f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                if(f.containsKey(MediaFormat.KEY_PCM_ENCODING))pcmEncoding=f.getInteger(MediaFormat.KEY_PCM_ENCODING);
                return;
            }
            if(outIdx>=0){
                if(info.size>0){
                    ByteBuffer outBuf=codec.getOutputBuffer(outIdx);
                    if(outBuf!=null)carry.append(outBuf,info.offset,info.size,channels,pcmEncoding,rate,info.presentationTimeUs);
                }
                codec.releaseOutputBuffer(outIdx,false);
                if((info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0)outputEos=true;
            }
        }

        public int readStereo(short[] dst,int maxFrames) throws IOException {
            while(carry.available()<=0&&!outputEos){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                pump();
            }
            return carry.drain(dst,maxFrames);
        }

        public void close(){
            try{codec.release();}catch(RuntimeException ignored){}
            try{raf.close();}catch(IOException ignored){}
        }
    }

    // Direct streaming WAV reader (handles native .wav and VorbisAudio-decoded temp .wav)
    private static final class WavSource implements MusicSource {
        private final RandomAccessFile raf;
        private final int format,channels,bits,blockAlign,rate,durMs;
        private final long dataOffset,dataSize,totalFrames;
        private long posFrame;
        private boolean eof;
        private byte[] rawBuf=new byte[0];

        static boolean isWav(File file){
            if(!file.isFile()||file.length()<44)return false;
            try(RandomAccessFile r=new RandomAccessFile(file,"r")){
                byte[] h=new byte[12];
                r.readFully(h);
                return h[0]=='R'&&h[1]=='I'&&h[2]=='F'&&h[3]=='F'
                    &&h[8]=='W'&&h[9]=='A'&&h[10]=='V'&&h[11]=='E';
            }catch(IOException e){return false;}
        }

        WavSource(File file) throws IOException {
            raf=new RandomAccessFile(file,"r");
            try{
                long len=raf.length();
                if(len<44)throw new IOException("short wav");
                byte[] hdr=new byte[12];
                raf.readFully(hdr);
                int fmt=0,ch=0,sr=0,bps=0,align=0;
                long dOff=-1,dSize=0;
                long pos=12;
                byte[] chHdr=new byte[8];
                while(pos+8<=len){
                    raf.seek(pos);
                    raf.readFully(chHdr);
                    ByteBuffer b=ByteBuffer.wrap(chHdr).order(ByteOrder.LITTLE_ENDIAN);
                    int id=b.getInt();
                    long sz=Integer.toUnsignedLong(b.getInt());
                    pos+=8;
                    if(pos+sz>len)sz=len-pos;
                    if(id==0x20746d66){ // "fmt "
                        if(sz<16)throw new IOException("bad fmt");
                        byte[] fb=new byte[(int)Math.min(40,sz)];
                        raf.readFully(fb);
                        ByteBuffer fbb=ByteBuffer.wrap(fb).order(ByteOrder.LITTLE_ENDIAN);
                        fmt=fbb.getShort()&0xffff;
                        ch=fbb.getShort()&0xffff;
                        sr=fbb.getInt();
                        fbb.getInt(); // byteRate
                        align=fbb.getShort()&0xffff;
                        bps=fbb.getShort()&0xffff;
                        if(fmt==0xfffe&&fb.length>=40){
                            fmt=fbb.getShort(24)&0xffff;
                        }
                    }else if(id==0x61746164){ // "data"
                        dOff=pos;
                        dSize=sz;
                        break;
                    }
                    pos+=sz+(sz&1);
                }
                if(dOff<0||sr<=0||sr>192000||ch<1||ch>8||align<=0)throw new IOException("unsupported wav");
                if(!((fmt==1&&(bps==8||bps==16||bps==24||bps==32))||(fmt==3&&bps==32)))
                    throw new IOException("unsupported wav format");
                format=fmt;channels=ch;bits=bps;blockAlign=align;rate=sr;
                dataOffset=dOff;dataSize=dSize;
                totalFrames=dataSize/blockAlign;
                durMs=(int)Math.min(Integer.MAX_VALUE,totalFrames*1000L/rate);
                raf.seek(dataOffset);
            }catch(IOException|RuntimeException e){
                raf.close();
                throw e;
            }
        }

        public int sampleRate(){return rate;}
        public int durationMs(){return durMs;}
        public boolean ended(){return eof;}
        public double seekTo(int ms) throws IOException {
            long frame=Math.max(0,Math.min(totalFrames,Math.round(ms*(double)rate/1000.0)));
            posFrame=frame;
            eof=frame>=totalFrames;
            raf.seek(dataOffset+frame*blockAlign);
            return frame*1000.0/Math.max(1,rate);
        }
        private int sample(ByteBuffer bb){
            if(format==3){
                float f=bb.getFloat();
                if(!Float.isFinite(f))return 0;
                return Math.round(Math.max(-1f,Math.min(1f,f))*32767f);
            }
            switch(bits){
                case 8:return ((bb.get()&0xff)-128)<<8;
                case 16:return bb.getShort();
                case 24:{
                    int b0=bb.get()&0xff,b1=bb.get()&0xff,b2=bb.get();
                    return ((b2<<16)|(b1<<8)|b0)>>8;
                }
                case 32:return bb.getInt()>>16;
                default:return 0;
            }
        }
        public int readStereo(short[] dst,int maxFrames) throws IOException {
            if(eof)return 0;
            long left=totalFrames-posFrame;
            if(left<=0){eof=true;return 0;}
            int want=(int)Math.min(maxFrames,left);
            int bytesNeed=want*blockAlign;
            if(rawBuf.length<bytesNeed)rawBuf=new byte[bytesNeed];
            int got=0;
            while(got<bytesNeed){
                int n=raf.read(rawBuf,got,bytesNeed-got);
                if(n<=0){eof=true;break;}
                got+=n;
            }
            int frames=got/blockAlign;
            if(frames<=0){eof=true;return 0;}
            ByteBuffer bb=ByteBuffer.wrap(rawBuf,0,frames*blockAlign).order(ByteOrder.LITTLE_ENDIAN);
            int stepBytes=bits/8;
            for(int i=0;i<frames;i++){
                int base=i*blockAlign;
                bb.position(base);
                int l=sample(bb),r=l;
                if(channels>=2){
                    bb.position(base+stepBytes);
                    r=sample(bb);
                }
                dst[2*i]=(short)(l>32767?32767:l<-32768?-32768:l);
                dst[2*i+1]=(short)(r>32767?32767:r<-32768?-32768:r);
            }
            posFrame+=frames;
            if(posFrame>=totalFrames)eof=true;
            return frames;
        }
        public void close() throws IOException {raf.close();}
    }

    // Streaming MediaExtractor + MediaCodec decoder (M4A, FLAC, AAC, OGG, Opus fallback)
    private static final class CodecSource implements MusicSource {
        private final MediaExtractor extractor=new MediaExtractor();
        private MediaCodec codec;
        private final MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
        private final PcmCarry carry=new PcmCarry();
        private int rate=44100,channels=2,pcmEncoding=AudioFormat.ENCODING_PCM_16BIT,durMs;
        private boolean inputEos,outputEos;

        CodecSource(File file) throws IOException {
            try{
                extractor.setDataSource(file.getAbsolutePath());
                MediaFormat format=null;
                for(int i=0;i<extractor.getTrackCount();i++){
                    MediaFormat f=extractor.getTrackFormat(i);
                    String mime=f.getString(MediaFormat.KEY_MIME);
                    if(mime!=null&&mime.startsWith("audio/")){
                        extractor.selectTrack(i);
                        format=f;
                        if(f.containsKey(MediaFormat.KEY_SAMPLE_RATE))rate=f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                        if(f.containsKey(MediaFormat.KEY_CHANNEL_COUNT))channels=f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                        if(f.containsKey(MediaFormat.KEY_DURATION))durMs=(int)Math.min(Integer.MAX_VALUE,f.getLong(MediaFormat.KEY_DURATION)/1000L);
                        codec=MediaCodec.createDecoderByType(mime);
                        break;
                    }
                }
                if(codec==null)throw new IOException("no audio track");
                codec.configure(format,null,null,0);
                codec.start();
                // Decode until we have the true output format and initial PCM chunk.
                for(int tries=0;tries<100&&carry.available()==0&&!outputEos;tries++){
                    pump();
                }
                if(rate<=0||rate>192000||channels<1||channels>8)throw new IOException("bad format");
            }catch(IOException|RuntimeException e){
                close();
                throw e;
            }
        }
        public int sampleRate(){return rate;}
        public int durationMs(){return durMs;}
        public boolean ended(){return outputEos&&carry.available()<=0;}
        public double seekTo(int ms) throws IOException {
            long targetUs=Math.max(0L,ms*1000L);
            long preRollUs=Math.max(0L,targetUs-250_000L);
            extractor.seekTo(preRollUs,MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
            codec.flush();
            inputEos=false;
            outputEos=false;
            long sampleUs=Math.max(0L,extractor.getSampleTime());
            long fallbackSample=sampleUs*rate/1_000_000L;
            carry.beginSeek(targetUs,targetUs/1000.0,fallbackSample,targetUs==0L?0:1);
            for(int tries=0;tries<300&&carry.seeking&&!outputEos;tries++){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                pump();
            }
            carry.seeking=false;
            return carry.actualMs;
        }
        private void pump(){
            if(!inputEos){
                int inIdx=codec.dequeueInputBuffer(4000);
                if(inIdx>=0){
                    ByteBuffer inBuf=codec.getInputBuffer(inIdx);
                    int n=extractor.readSampleData(inBuf,0);
                    if(n<0){
                        inputEos=true;
                        codec.queueInputBuffer(inIdx,0,0,0,MediaCodec.BUFFER_FLAG_END_OF_STREAM);
                    }else{
                        codec.queueInputBuffer(inIdx,0,n,Math.max(0,extractor.getSampleTime()),0);
                        extractor.advance();
                    }
                }
            }
            int outIdx=codec.dequeueOutputBuffer(info,4000);
            if(outIdx==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){
                MediaFormat f=codec.getOutputFormat();
                if(f.containsKey(MediaFormat.KEY_SAMPLE_RATE))rate=f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                if(f.containsKey(MediaFormat.KEY_CHANNEL_COUNT))channels=f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                if(f.containsKey(MediaFormat.KEY_PCM_ENCODING))pcmEncoding=f.getInteger(MediaFormat.KEY_PCM_ENCODING);
                return;
            }
            if(outIdx>=0){
                if(info.size>0){
                    ByteBuffer outBuf=codec.getOutputBuffer(outIdx);
                    if(outBuf!=null)carry.append(outBuf,info.offset,info.size,channels,pcmEncoding,rate,info.presentationTimeUs);
                }
                codec.releaseOutputBuffer(outIdx,false);
                if((info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0)outputEos=true;
            }
        }
        public int readStereo(short[] dst,int maxFrames) throws IOException {
            while(carry.available()<=0&&!outputEos){
                if(Thread.currentThread().isInterrupted())throw new InterruptedIOException();
                pump();
            }
            return carry.drain(dst,maxFrames);
        }
        public void close(){
            try{if(codec!=null)codec.release();}catch(RuntimeException ignored){}
            codec=null;
            try{extractor.release();}catch(RuntimeException ignored){}
        }
    }

    HitMixPlayer(Context context,File audioFile,String trackHash,AudioAttributes attrs,Callbacks callbacks){
        this.context=context.getApplicationContext();
        this.prefs=this.context.getSharedPreferences("wave",0);
        this.audioFile=audioFile;
        this.trackHash=trackHash;
        File dir=this.context.getDir("music",0);
        this.hitsFile=new File(dir,trackHash+".hits");
        this.samplesDir=new File(dir,trackHash+".samples");
        this.attrs=attrs;
        this.callbacks=callbacks;
        setMusicVolume(prefs.getFloat("gain",1f));
        setHitsVolume(prefs.getFloat("hitsVolume",.5f));
        setOffsetMs(HitPlayer.savedOffsetMs(prefs,trackHash));
    }

    void setMusicVolume(float vol){musicVolume=Math.max(0f,Math.min(1f,vol));}
    void setHitsVolume(float vol){hitVolume=Math.max(0f,Math.min(2f,vol));}
    void setOffsetMs(int ms){offsetMs=Math.max(-500,Math.min(500,ms));}
    void reloadHits(){
        pendingReload=true;
        synchronized(stateLock){stateLock.notifyAll();}
    }
    AudioTrack audioTrack(){return track;}
    int getDuration(){return durationMs;}
    int getCurrentPosition(){
        AudioTrack t=track;
        if(!prepared||t==null)return (int)Math.max(0,Math.min(durationMs,Math.round(lastPosMs)));
        if(pendingSeekMs>=0)return Math.max(0,Math.min(durationMs,pendingSeekMs));
        try{
            if(!playing)return (int)Math.max(0,Math.min(durationMs,Math.round(lastPosMs)));
            long head=Integer.toUnsignedLong(t.getPlaybackHeadPosition());
            long base=anchorHead;
            if(head<base){anchorHead=0;base=0;}
            double delta=(head-base)*1000.0/Math.max(1,sampleRate);
            double pos=anchorMs+delta;
            return (int)Math.max(0,Math.min(durationMs,Math.round(pos)));
        }catch(IllegalStateException e){
            return (int)Math.max(0,Math.min(durationMs,Math.round(lastPosMs)));
        }
    }

    void prepareAsync(){
        worker=new Thread(this::run,"hit-mix-player");
        worker.start();
    }

    void start(){
        synchronized(stateLock){
            if(released)return;
            playing=true;
            AudioTrack t=track;
            if(prepared&&t!=null){
                try{t.play();}catch(IllegalStateException ignored){}
            }
            acquireWake();
            stateLock.notifyAll();
        }
    }

    void pause(){
        synchronized(stateLock){
            if(released)return;
            if(playing){
                lastPosMs=getCurrentPosition();
                playing=false;
                AudioTrack t=track;
                if(prepared&&t!=null){
                    try{t.pause();}catch(IllegalStateException ignored){}
                }
            }
            releaseWake();
            stateLock.notifyAll();
        }
    }

    void seekTo(int ms){
        synchronized(stateLock){
            if(released)return;
            int clamped=Math.max(0,Math.min(durationMs,ms));
            pendingSeekMs=clamped;
            lastPosMs=clamped;
            stateLock.notifyAll();
        }
    }

    void setPlaybackParams(float nextSpeed,boolean keepPitch){
        speed=Math.max(.25f,Math.min(2f,nextSpeed));
        preservePitch=keepPitch;
        AudioTrack t=track;
        if(!prepared||t==null)return;
        try{
            long head=Integer.toUnsignedLong(t.getPlaybackHeadPosition());
            double current=getCurrentPosition();
            anchorMs=current;
            anchorHead=head;
            lastPosMs=current;
            t.setPlaybackParams(t.getPlaybackParams().setSpeed(speed).setPitch(preservePitch?1f:speed));
        }catch(IllegalStateException|IllegalArgumentException ignored){}
    }

    void release(){
        synchronized(stateLock){
            released=true;
            playing=false;
            stateLock.notifyAll();
        }
        Thread w=worker;
        if(w!=null)w.interrupt();
        ExecutorService pool=decoderPool;
        if(pool!=null)pool.shutdownNow();
        releaseWake();
    }

    private void acquireWake(){
        try{
            if(wakeLock==null){
                PowerManager pm=(PowerManager)context.getSystemService(Context.POWER_SERVICE);
                if(pm!=null)wakeLock=pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK,"osuwave:hitmix");
            }
            if(wakeLock!=null&&!wakeLock.isHeld())wakeLock.acquire(10*60*1000L);
        }catch(RuntimeException ignored){}
    }
    private void releaseWake(){
        try{if(wakeLock!=null&&wakeLock.isHeld())wakeLock.release();}catch(RuntimeException ignored){}
    }

    private HitsState loadHitsState(int rate){
        boolean enabled=prefs.getBoolean("hitsEnabled",true);
        if(!enabled||!hitsFile.isFile())return new HitsState(false,null,null,null,null);
        try{
            int idx=HitPlayer.selected(readMeta(hitsFile),prefs,trackHash);
            if(idx<0)return new HitsState(false,null,null,null,null);
            Chart chart=read(hitsFile,idx).get(idx);
            boolean only=prefs.getBoolean("hitsSkinOnly",false);
            String skinId=prefs.getString("hitsSkin",HitSkins.CLASSIC);
            File skinDir=HitSkins.resolveSkinDir(context,skinId);
            int count=chart.sounds.size();
            if(count==0)return new HitsState(false,null,null,null,null);
            failedSamples.clear();
            File[] files=new File[count];
            File[] skinFiles=new File[count];
            short[][] fallback=new short[count][];
            Map<String,short[]> synth=new HashMap<>();
            for(int i=0;i<count;i++){
                Sound s=chart.sounds.get(i);
                File f=HitPlayer.resolveSample(samplesDir,skinDir,only,s);
                File mapFile=only?null:HitPlayer.resolveMapSample(samplesDir,s);
                File sf=mapFile!=null?HitSkins.resolve(skinDir,s.bank,s.kind,s.index):null;
                if(sf!=null&&sf.equals(f))sf=null;
                files[i]=f;
                skinFiles[i]=sf;
                fallback[i]=synth.computeIfAbsent(s.stem(),k->HitPlayer.voice(s,rate));
                if(f!=null&&HitPlayer.getCached(f,rate)==null&&f.getName().toLowerCase(Locale.ROOT).endsWith(".wav")){
                    try{HitPlayer.putCached(f,rate,HitPlayer.decodeSample(context,f,rate));}
                    catch(Exception ignored){failedSamples.add(f);}
                }
                if(sf!=null&&HitPlayer.getCached(sf,rate)==null&&sf.getName().toLowerCase(Locale.ROOT).endsWith(".wav")){
                    try{HitPlayer.putCached(sf,rate,HitPlayer.decodeSample(context,sf,rate));}
                    catch(Exception ignored){failedSamples.add(sf);}
                }
            }
            Set<File> nonWav=new LinkedHashSet<>();
            for(Event ev:chart.events){
                for(int key:ev.soundIndices){
                    if(key<0||key>=count)continue;
                    File f=files[key];
                    if(f!=null&&!f.getName().toLowerCase(Locale.ROOT).endsWith(".wav")&&HitPlayer.getCached(f,rate)==null)
                        nonWav.add(f);
                }
            }
            for(File f:files){
                if(f!=null&&!f.getName().toLowerCase(Locale.ROOT).endsWith(".wav")&&HitPlayer.getCached(f,rate)==null)
                    nonWav.add(f);
            }
            int syncCount=0;
            long deadline=android.os.SystemClock.elapsedRealtime()+400L;
            for(File f:nonWav){
                if(released)break;
                if(syncCount<16&&android.os.SystemClock.elapsedRealtime()<deadline){
                    try{HitPlayer.putCached(f,rate,HitPlayer.decodeSample(context,f,rate));}
                    catch(Exception ignored){failedSamples.add(f);}
                    syncCount++;
                }else{
                    lookupAsync(f,rate);
                }
            }
            return new HitsState(true,chart,files,skinFiles,fallback);
        }catch(IOException|RuntimeException e){
            return new HitsState(false,null,null,null,null);
        }
    }

    private short[] lookupAsync(File f,int rate){
        if(f==null||failedSamples.contains(f))return null;
        short[] cached=HitPlayer.getCached(f,rate);
        if(cached!=null)return cached;
        ExecutorService pool=decoderPool;
        if(pool!=null&&!pool.isShutdown()&&pendingSamples.add(f)){
            pool.execute(()->{
                short[] data=null;
                try{data=HitPlayer.decodeSample(context,f,rate);}
                catch(Exception ignored){}
                if(data==null)failedSamples.add(f);
                else HitPlayer.putCached(f,rate,data);
                pendingSamples.remove(f);
            });
        }
        return null;
    }

    private void run(){
        MusicSource source=null;
        AudioTrack out=null;
        try{
            if(WavSource.isWav(audioFile)){
                source=new WavSource(audioFile);
            }else{
                Mp3Source mp3=Mp3Source.tryOpen(audioFile);
                source=mp3!=null?mp3:new CodecSource(audioFile);
            }
            sampleRate=source.sampleRate();
            durationMs=source.durationMs();
            decoderPool=Executors.newSingleThreadExecutor(r->new Thread(r,"hit-mix-decoder"));
            hitsState=loadHitsState(sampleRate);

            int channels=AudioFormat.CHANNEL_OUT_STEREO,pcm=AudioFormat.ENCODING_PCM_16BIT;
            int minBuf=AudioTrack.getMinBufferSize(sampleRate,channels,pcm);
            int bufBytes=Math.max(SUB_BLOCK*16,minBuf*2);
            out=new AudioTrack.Builder()
                .setAudioAttributes(attrs)
                .setAudioFormat(new AudioFormat.Builder().setSampleRate(sampleRate).setChannelMask(channels).setEncoding(pcm).build())
                .setPerformanceMode(AudioTrack.PERFORMANCE_MODE_NONE)
                .setTransferMode(AudioTrack.MODE_STREAM)
                .setBufferSizeInBytes(bufBytes)
                .build();
            track=out;
            anchorMs=0;anchorHead=0;framesWritten=0;lastPosMs=0;
            prepared=true;
            if(released)return;

            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_AUDIO);
            main.post(()->{if(!released)callbacks.onPrepared(durationMs);});

            HitPlayer.Mixer mixer=new HitPlayer.Mixer();
            HitsState hs=hitsState;
            if(hs!=null&&hs.chart!=null)mixer.reset(hs.chart.events,0,offsetMs);
            short[] pcmBlock=new short[SUB_BLOCK*2];
            double playTimeMs=0;
            int ahead=mixer.cursor();
            int tailFramesLeft=0;
            boolean musicDone=false;

            while(!released){
                // Handle pause / reload / seek while idle
                int doSeek=-1;
                boolean doReload=false;
                synchronized(stateLock){
                    while(!released&&!playing&&pendingSeekMs<0&&!pendingReload){
                        try{stateLock.wait();}catch(InterruptedException e){break;}
                    }
                    if(released)break;
                    if(pendingReload){pendingReload=false;doReload=true;}
                    if(pendingSeekMs>=0){doSeek=pendingSeekMs;pendingSeekMs=-1;}
                }
                if(doReload){
                    offsetMs=HitPlayer.savedOffsetMs(prefs,trackHash);
                    HitsState next=loadHitsState(sampleRate);
                    hitsState=next;hs=next;
                    if(hs.enabled&&hs.chart!=null){
                        mixer.reset(hs.chart.events,playTimeMs,offsetMs);
                        ahead=mixer.cursor();
                    }
                    pendingResetCursor=false;
                }
                if(doSeek>=0){
                    try{out.pause();out.flush();}catch(IllegalStateException ignored){}
                    double actualMs=source.seekTo(doSeek);
                    long headAfterFlush=0;
                    try{headAfterFlush=Integer.toUnsignedLong(out.getPlaybackHeadPosition());}catch(IllegalStateException ignored){}
                    playTimeMs=actualMs;
                    anchorMs=actualMs;
                    anchorHead=headAfterFlush;
                    framesWritten=0;
                    lastPosMs=actualMs;
                    musicDone=false;
                    tailFramesLeft=0;
                    if(hs!=null&&hs.enabled&&hs.chart!=null){
                        mixer.reset(hs.chart.events,playTimeMs,offsetMs);
                        ahead=mixer.cursor();
                    }
                    if(playing){
                        try{out.play();}catch(IllegalStateException ignored){}
                    }
                    main.post(()->{if(!released)callbacks.onSeekComplete();});
                    continue;
                }
                if(!playing)continue;

                if(pendingResetCursor){
                    pendingResetCursor=false;
                    if(hs!=null&&hs.enabled&&hs.chart!=null){
                        mixer.reset(hs.chart.events,playTimeMs,offsetMs);
                        ahead=mixer.cursor();
                    }
                }

                int frames;
                if(!musicDone){
                    frames=source.readStereo(pcmBlock,SUB_BLOCK);
                    if(frames<=0){
                        musicDone=true;
                        tailFramesLeft=(hs!=null&&hs.enabled&&mixer.hasActiveVoices())?(int)(sampleRate*0.6):0;
                        continue;
                    }
                }else if(tailFramesLeft>0&&hs!=null&&hs.enabled&&mixer.hasActiveVoices()){
                    frames=Math.min(SUB_BLOCK,tailFramesLeft);
                    Arrays.fill(pcmBlock,0,frames*2,(short)0);
                    tailFramesLeft-=frames;
                }else{
                    // Music & ringing hitsound tails finished cleanly!
                    playing=false;
                    releaseWake();
                    main.post(()->{if(!released)callbacks.onCompletion();});
                    // Wait for repeat/stop/seek
                    synchronized(stateLock){
                        while(!released&&!playing&&pendingSeekMs<0){
                            try{stateLock.wait();}catch(InterruptedException e){break;}
                        }
                    }
                    continue;
                }

                if(hs!=null&&hs.enabled&&hs.chart!=null){
                    final HitsState cur=hs;
                    final int sr=sampleRate;
                    double endMs=playTimeMs+frames*1000.0/sr;
                    double preloadEnd=endMs+offsetMs+2000;
                    while(ahead<cur.chart.events.size()&&cur.chart.events.get(ahead).timeMs<preloadEnd){
                        for(int key:cur.chart.events.get(ahead++).soundIndices)lookupAsync(cur.files[key],sr);
                    }
                    mixer.mixBlock(pcmBlock,frames,sr,playTimeMs,cur.chart.events,offsetMs,musicVolume,hitVolume,key->{
                        short[] data=lookupAsync(cur.files[key],sr);
                        if(data!=null)return data;
                        if(cur.skinFiles[key]!=null){
                            short[] sk=HitPlayer.getCached(cur.skinFiles[key],sr);
                            if(sk!=null)return sk;
                            lookupAsync(cur.skinFiles[key],sr);
                        }
                        return cur.fallback[key];
                    });
                }else{
                    float mg=musicVolume;
                    if(mg<0.999f){
                        int shorts=frames*2;
                        for(int i=0;i<shorts;i++)pcmBlock[i]=(short)Math.round(pcmBlock[i]*mg);
                    }
                }

                int shorts=frames*2;
                for(int off=0;off<shorts&&!released;){
                    int n=out.write(pcmBlock,off,shorts-off,AudioTrack.WRITE_BLOCKING);
                    if(n<=0)break;
                    off+=n;
                }
                framesWritten+=frames;
                playTimeMs+=frames*1000.0/sampleRate;
                lastPosMs=playTimeMs;
            }
        }catch(IOException|RuntimeException err){
            if(!released)main.post(()->{if(!released)callbacks.onError();});
        }finally{
            released=true;
            releaseWake();
            ExecutorService pool=decoderPool;
            if(pool!=null)pool.shutdownNow();
            if(out!=null){
                try{out.pause();out.flush();}catch(IllegalStateException ignored){}
                out.release();
            }
            track=null;
            if(source!=null){
                try{source.close();}catch(IOException ignored){}
            }
        }
    }
}
