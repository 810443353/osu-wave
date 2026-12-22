package com.tohrumeow.osuwave.preview;

import android.graphics.Canvas;
import android.graphics.Paint;
import android.media.*;
import android.os.SystemClock;
import android.view.View;
import java.io.File;
import java.nio.*;
import java.util.Arrays;

// Read the current PCM window independently of MediaPlayer. No microphone or system mix.
final class Spectrum extends View {
    private final Library app;
    private final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final float[] height=new float[120];
    private volatile float[] fresh;
    private volatile int position;
    private long last,received;
    private float[] previous;
    static float smooth(int i,float old,float target,long ms){
        double bass=Math.max(0,1-i/44.0);
        double tau=target>old?35+55*bass:170+140*bass;
        return (float)(old+(target-old)*(1-Math.exp(-Math.min(100,ms)/tau)));
    }
    private volatile Thread decoder;
    private Maps.Track song;
    private WaveConnect.Audio stream;
    private File decoded;

    private boolean island,screenOff;
    private static final int[] SHAPE={4,8,13,7,5,11,16,9,5,8,4,6,9,5,3};
    private int motion;
    private int islandIdle=0xffeceaf0,islandPlayed=0xffff86af;
    void islandPalette(boolean darkInk,boolean mono){
        islandIdle=mono?0x60ffffff:darkInk?0xff59525d:0xffeceaf0;
        islandPlayed=mono?0xffffffff:darkInk?0xffa5124c:0xffff86af;
    }
    private android.os.PowerManager power;
    Spectrum(android.content.Context context,int motion){
        super(context);
        app=(Library)context.getApplicationContext();
        island=true;this.motion=motion;
        power=context.getSystemService(android.os.PowerManager.class);
    }
    @Override public void onScreenStateChanged(int state){
        super.onScreenStateChanged(state);
        if(!island)return;
        screenOff=state==SCREEN_STATE_OFF;
        if(screenOff)stop();else invalidate();
    }
    private void drawIsland(Canvas c,float progress,float[] frame,long dt,boolean live,boolean running){
        float step=getWidth()/15f,mid=getHeight()*.5f,w=step*.56f;
        for(int i=0;i<15;i++){
            float v=SHAPE[i]/16f;
            if(live){
                float target=0;
                if(frame!=null)for(int j=i*8;j<i*8+8;j++)target=Math.max(target,frame[j]);
                height[i]=smooth(i*8,height[i],target,dt);
                v=Math.min(1,.1f+height[i]*1.45f);
            }
            float half=Math.max(1,mid*v),x=i*step;
            ink.setColor(islandIdle);
            c.drawRoundRect(x,mid-half,x+w,mid+half,w/2,w/2,ink);
            float filled=motion==0?7.5f-i:progress*15-i;
            if(filled>0){
                if(filled<1){c.save();c.clipRect(x,0,x+w*filled,getHeight());}
                ink.setColor(islandPlayed);
                c.drawRoundRect(x,mid-half,x+w,mid+half,w/2,w/2,ink);
                if(filled<1)c.restore();
            }
        }
        if(running&&motion!=0&&isShown()){
            int interval=live?140:Math.max(800,Math.min(2500,app.player.duration()/45));
            postInvalidateDelayed(interval);
        }
    }
    Spectrum(Home home){
        super(home);
        app=(Library)home.getApplication();
        setContentDescription(Words.t(R.string.spectrum_mode));
    }
    private void stop(){
        if(decoder!=null)decoder.interrupt();
        decoder=null;song=null;stream=null;decoded=null;fresh=previous=null;received=last=0;
        Arrays.fill(height,0);
    }
    @Override protected void onDetachedFromWindow(){stop();super.onDetachedFromWindow();}
    @Override protected void onVisibilityChanged(View view,int visibility){
        super.onVisibilityChanged(view,visibility);
        if(visibility!=VISIBLE&&height!=null)stop();
    }
    @Override protected void onWindowVisibilityChanged(int visibility){
        super.onWindowVisibilityChanged(visibility);
        if(visibility!=VISIBLE)stop();else invalidate();
    }
    @Override protected void onDraw(Canvas canvas){
        if(island&&(screenOff||!power.isInteractive()||getWindowVisibility()!=VISIBLE)){if(decoder!=null)stop();return;}
        Player p=app.player;
        boolean active=p!=null&&p.ready&&p.playing&&p.track!=null&&p.track.file!=null;
        float progress=0;
        boolean incoming=active&&p.guest!=null&&p.track.remote;
        if(incoming&&(!island||motion==2&&!power.isPowerSaveMode())){
            if(decoder!=null)stop();
            float[] bins=p.guest.levels();
            progress=p.position()/(float)Math.max(1,p.duration());
            long now=SystemClock.elapsedRealtime(),dt=last==0?32:now-last;last=now;
            if(island)drawIsland(canvas,progress,bins,dt,bins!=null,true);
            else drawBars(canvas,progress,bins,dt,true);
            return;
        }
        if(island&&(motion!=2||!active||power.isPowerSaveMode()||p.track.remote||p.guest!=null)){
            if(decoder!=null)stop();
            if(motion!=0&&p!=null&&p.ready&&p.duration()>0)progress=p.position()/(float)p.duration();
            else if(p==null)progress=.48f;
            drawIsland(canvas,progress,null,0,false,active);
            return;
        }
        if(p!=null&&p.ready){
            position=Math.max(0,p.position());progress=position/(float)Math.max(1,p.duration());
        }
        if(!active||song!=p.track||stream!=p.source||decoded!=p.analysisFile()){
            stop();
            if(active){
                song=p.track;stream=p.source;
                decoded=p.analysisFile();
                File file=decoded!=null?decoded:song.remote?null:new File(app.getDir("music",0),song.file);
                MediaDataSource channel=stream!=null?stream:p.analysisStream();
                decoder=new Thread(()->read(file,channel),"wave-spectrum");decoder.start();
            }
        }
        long now=SystemClock.elapsedRealtime();
        long dt=last==0?32:now-last;last=now;
        // Decoding and display ticks are asynchronous. Reuse the most recent
        // sample during normal jitter, then smoothly release if input stalls.
        float[] frame=fresh;
        if(frame!=previous){previous=frame;received=now;}
        if(now-received>(island?260:120))frame=null;
        if(island){
            drawIsland(canvas,progress,frame,dt,decoder!=null&&decoder.isAlive(),active);
            return;
        }
        drawBars(canvas,progress,frame,dt,active);
    }
    private void drawBars(Canvas canvas,float progress,float[] frame,long dt,boolean active){
        float step=getWidth()/(float)height.length,mid=getHeight()*.5f;
        for(int i=0;i<height.length;i++){
            float level=height[i]=smooth(i,height[i],frame==null?0:frame[i],dt);
            float half=Math.max(1.5f,mid*.97f*level);
            ink.setColor(i/(float)height.length<=progress?0xffff8fb7:0xfffff4fc);
            ink.setAlpha(Math.round(117+level*130));
            canvas.drawRect(i*step,mid-half,(i+.57f)*step,mid+half,ink);
        }
        // Check for resumes at a low rate when the player is paused.
        if(isShown()){
            if(active)postInvalidateOnAnimation();else postInvalidateDelayed(200);
        }
    }

    private void read(File file,MediaDataSource channel){
        android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
        MediaExtractor input=new MediaExtractor();
        MediaCodec codec=null;
        try{
            if(file!=null)input.setDataSource(file.getPath());
            else if(channel!=null)input.setDataSource(channel);
            else return;
            for(int i=0;i<input.getTrackCount();i++){
                MediaFormat f=input.getTrackFormat(i);
                String mime=f.getString(MediaFormat.KEY_MIME);
                if(mime==null||!mime.startsWith("audio/"))continue;
                input.selectTrack(i);
                codec=MediaCodec.createDecoderByType(mime);
                codec.configure(f,null,null,0);codec.start();break;
            }
            if(codec==null)return;
            Analyzer meter=new Analyzer();
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            int rate=44100,channels=1,encoding=2,lastRequest=-1;
            boolean end=false,done=false;
            long through=-1;
            int analyzed=-1;
            while(!Thread.currentThread().isInterrupted()){
                int now=position;
                if(lastRequest<0||now<lastRequest-80||now>lastRequest+350){
                    input.seekTo(Math.max(0,now-105)*1000L,MediaExtractor.SEEK_TO_PREVIOUS_SYNC);
                    if(lastRequest>=0)codec.flush();
                    through=-1;end=done=false;meter.clear();
                }
                lastRequest=now;
                if(done||through>=now+12){Thread.sleep(island?50:8);continue;}
                if(!end){
                    int slot=codec.dequeueInputBuffer(3000);
                    if(slot>=0){
                        int n=input.readSampleData(codec.getInputBuffer(slot),0);
                        end=n<0;
                        codec.queueInputBuffer(slot,0,Math.max(0,n),Math.max(0,input.getSampleTime()),end?MediaCodec.BUFFER_FLAG_END_OF_STREAM:0);
                        if(!end)input.advance();
                    }
                }
                int out=codec.dequeueOutputBuffer(info,3000);
                if(out==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){
                    MediaFormat format=codec.getOutputFormat();
                    rate=format.getInteger(MediaFormat.KEY_SAMPLE_RATE);channels=format.getInteger(MediaFormat.KEY_CHANNEL_COUNT);
                    if(format.containsKey(MediaFormat.KEY_PCM_ENCODING))encoding=format.getInteger(MediaFormat.KEY_PCM_ENCODING);
                    if(rate<1||channels<1||channels>32||(encoding!=2&&encoding!=4))return;
                }
                if(out<0)continue;
                try{
                    done=(info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0;
                    if(info.size==0)continue;
                    ByteBuffer data=codec.getOutputBuffer(out).order(ByteOrder.nativeOrder());
                    data.limit(info.offset+info.size).position(info.offset);
                    int frames=info.size/((encoding==4?4:2)*channels);
                    for(int i=0;i<frames;i++){
                        double mono=0;
                        for(int c=0;c<channels;c++)mono+=encoding==4?data.getFloat():data.getShort()/32768.0;
                        meter.add(mono/channels);
                        if((i&511)==511||i==frames-1){
                            through=info.presentationTimeUs/1000+(i+1)*1000L/rate;
                            while(through>position+24&&through-position<360&&position>=lastRequest-80)Thread.sleep(island?32:8);
                            if(through>position+360||position<lastRequest-80)break;
                            if(through>=position-16&&(!island||position!=analyzed)&&!Thread.currentThread().isInterrupted()){
                                analyzed=position;
                                float[] bins=meter.analyze(rate);
                                if(Thread.currentThread()==decoder)fresh=bins;
                            }
                        }
                    }
                }finally{codec.releaseOutputBuffer(out,false);}
            }
        }catch(InterruptedException stopped){Thread.currentThread().interrupt();}
        catch(Exception unsupported){/* Keep playback independent of the optional analyzer. */}
        finally{input.release();if(codec!=null)codec.release();}
    }

    // Same 4096-sample Blackman window and logarithmic bands as the desktop analyser.
    static final class Analyzer {
        final double[] pcm=new double[4096],re=new double[4096],im=new double[4096],window=new double[4096];
        int cursor;
        Analyzer(){
            for(int i=0;i<4096;i++){
                double a=i*Math.PI/2048;
                window[i]=.42-.5*Math.cos(a)+.08*Math.cos(2*a);
            }
        }
        void add(double v){pcm[cursor++ & 4095]=v;}
        void clear(){cursor=0;Arrays.fill(pcm,0);}
        double power(int i){return re[i]*re[i]+im[i]*im[i];}
        float[] analyze(int rate){
            for(int i=0;i<4096;i++)re[Integer.reverse(i)>>>20]=pcm[(cursor+i)&4095]*window[i];
            Arrays.fill(im,0);
            for(int span=2;span<=4096;span*=2){
                double cr=Math.cos(-2*Math.PI/span),ci=Math.sin(-2*Math.PI/span);
                for(int start=0;start<4096;start+=span){
                    double wr=1,wi=0;
                    for(int a=start;a<start+span/2;a++){
                        int b=a+span/2;
                        double r=wr*re[b]-wi*im[b],z=wi*re[b]+wr*im[b];
                        re[b]=re[a]-r;im[b]=im[a]-z;
                        re[a]+=r;im[a]+=z;
                        double tmp=wr*cr-wi*ci;wi=wi*cr+wr*ci;wr=tmp;
                    }
                }
            }
            float[] levels=new float[120];
            double lo=163840.0/rate;
            for(int i=0;i<120;i++){
                double hi=Math.min(2047,Math.max(1,163840.0/rate*Math.pow(400,(i+1)/120.0)));
                lo=Math.min(2047,Math.max(1,lo));
                double center=(lo+hi)*.5;
                int k=Math.min(2046,(int)center);
                double energy=power(k)+(power(k+1)-power(k))*(center-k);
                if(hi-lo>1)for(int j=(int)Math.ceil(lo);j<hi;j++)energy=Math.max(energy,power(j));
                double db=10*Math.log10(Math.max(1e-12,energy/16777216));
                double value=Math.min(1,Math.max(0,(db+87-6*Math.max(0,1-i/44.0))/71));
                levels[i]=(float)(value*value);lo=hi;
            }
            return levels;
        }
    }
}
