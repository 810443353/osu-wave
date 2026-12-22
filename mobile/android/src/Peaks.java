package com.tohrumeow.osuwave.preview;

import android.media.*;
import java.io.*;
import java.nio.*;

// Only the expanded track is decoded. One byte per peak is kept in the evictable cache.
final class Peaks {
    static final int COUNT=1200;
    static void save(File cache,String name,byte[] data){
        if(data.length!=COUNT)return;
        try(FileOutputStream file=new FileOutputStream(new File(cache,"peaks2-"+name))){
            file.write(data);
        }catch(IOException ignored){}
    }
    static byte[] decoded(File wav,String key,File cache)throws IOException{
        double[] energy=new double[COUNT];
        int[] counts=new int[COUNT];
        try(InputStream in=new BufferedInputStream(new FileInputStream(wav))){
            long length=wav.length()-44;
            if(length<2||in.skip(44)!=44)return null;
            byte[] data=new byte[32768];
            long total=0;
            for(int n;(n=in.read(data))>0;total+=n){
                if(Thread.currentThread().isInterrupted())return null;
                for(int i=0;i+1<n;i+=32){
                    int bin=(int)Math.min(COUNT-1,(total+i)*COUNT/length);
                    int value=(data[i]&255)|(data[i+1]<<8);
                    energy[bin]+=(double)value*value;
                    counts[bin]++;
                }
            }
        }
        byte[] peaks=levels(energy,counts);
        save(cache,key,peaks);
        return peaks;
    }
    private static byte[] levels(double[] energy,int[] counts){
        byte[] result=new byte[COUNT];
        double max=1;
        for(int i=0;i<COUNT;i++)if(counts[i]>0)max=Math.max(max,energy[i]/counts[i]);
        for(int i=0;i<COUNT;i++)if(counts[i]>0)
            result[i]=(byte)Math.round(255*Math.pow(energy[i]/counts[i]/max,.85));
        return result;
    }
    static byte[] read(File audio,File cache,int duration,java.util.function.Consumer<byte[]> progress)throws Exception{
        return read(audio,null,cache,duration,progress);
    }
    static byte[] read(File audio,MediaDataSource stream,File cache,int duration,java.util.function.Consumer<byte[]> progress)throws Exception{
        if(duration<=0||duration>6*3600000)return null;
        File saved=new File(cache,"peaks2-"+audio.getName());
        if(saved.length()==COUNT)try(DataInputStream in=new DataInputStream(new FileInputStream(saved))){
            byte[] data=new byte[COUNT];in.readFully(data);return data;
        }
        MediaExtractor input=new MediaExtractor();
        MediaCodec decoder=null;
        try{
            if(stream!=null)input.setDataSource(stream);else input.setDataSource(audio.getAbsolutePath());
            for(int i=0;i<input.getTrackCount();i++){
                MediaFormat f=input.getTrackFormat(i);
                String mime=f.getString(MediaFormat.KEY_MIME);
                if(mime==null||!mime.startsWith("audio/"))continue;
                input.selectTrack(i);
                decoder=MediaCodec.createDecoderByType(mime);
                decoder.configure(f,null,null,0);
                decoder.start();break;
            }
            if(decoder==null)return null;
            boolean eof=false;
            int channels=1,hz=44100,encoding=AudioFormat.ENCODING_PCM_16BIT;
            double[] energy=new double[COUNT];
            int[] counts=new int[COUNT];
            long nextUpdate=android.os.SystemClock.elapsedRealtime()+180;
            MediaCodec.BufferInfo info=new MediaCodec.BufferInfo();
            long deadline=android.os.SystemClock.elapsedRealtime()+90000;
            while(!Thread.currentThread().isInterrupted()&&android.os.SystemClock.elapsedRealtime()<deadline){
                if(!eof){
                    int ix=decoder.dequeueInputBuffer(3000);
                    if(ix>=0){
                        int n=input.readSampleData(decoder.getInputBuffer(ix),0);
                        eof=n<0;
                        decoder.queueInputBuffer(ix,0,Math.max(0,n),Math.max(0,input.getSampleTime()),eof?MediaCodec.BUFFER_FLAG_END_OF_STREAM:0);
                        if(!eof)input.advance();
                    }
                }
                int out=decoder.dequeueOutputBuffer(info,3000);
                if(out==MediaCodec.INFO_OUTPUT_FORMAT_CHANGED){
                    MediaFormat f=decoder.getOutputFormat();
                    channels=f.getInteger(MediaFormat.KEY_CHANNEL_COUNT);hz=f.getInteger(MediaFormat.KEY_SAMPLE_RATE);
                    if(f.containsKey(MediaFormat.KEY_PCM_ENCODING))encoding=f.getInteger(MediaFormat.KEY_PCM_ENCODING);
                    if(hz<1||channels<1||channels>32||(encoding!=2&&encoding!=4))return null;
                }
                if(out<0)continue;
                try{
                    if(info.size>0){
                        ByteBuffer b=decoder.getOutputBuffer(out).order(ByteOrder.nativeOrder());
                        b.limit(info.offset+info.size).position(info.offset);
                        int bytes=(encoding==4?4:2)*channels;
                        int samples=b.remaining()/bytes;
                        // Sample across the whole track. RMS retains dynamics even on
                        // heavily limited tracks where every block hits full scale.
                        int stride=Math.max(1,Math.round(hz*3f/8000));
                        for(int frame=0;frame<samples;frame+=stride){
                            int bin=(int)Math.min(COUNT-1,Math.max(0,info.presentationTimeUs+frame*1000000L/hz)*COUNT/(duration*1000L));
                            b.position(info.offset+frame*bytes);
                            double mono=0;
                            for(int c=0;c<channels;c++)mono+=encoding==4?32767*b.getFloat():b.getShort();
                            mono/=channels;
                            energy[bin]+=mono*mono;counts[bin]++;
                        }
                        long now=android.os.SystemClock.elapsedRealtime();
                        if(now>=nextUpdate){progress.accept(levels(energy,counts));nextUpdate=now+350;}
                    }
                }finally{decoder.releaseOutputBuffer(out,false);}
                if((info.flags&MediaCodec.BUFFER_FLAG_END_OF_STREAM)!=0){
                    byte[] data=levels(energy,counts);
                    save(cache,audio.getName(),data);
                    return data;
                }
            }
            return null;
        }finally{
            input.release();
            if(decoder!=null)decoder.release();
        }
    }
}
