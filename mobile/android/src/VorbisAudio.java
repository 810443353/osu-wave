package com.tohrumeow.osuwave.preview;

import java.nio.channels.FileChannel;
import java.io.*;
import java.nio.*;

// Some Android Ogg extractors reject valid maps before exposing an audio track.
// Decode locally with the bundled libvorbis fallback only after a playback error.
final class VorbisAudio {
    private static final int LIMIT=256*Maps.MB;
    private static native long open(ByteBuffer data,int[] format);
    private static native int read(long handle,ByteBuffer data,byte[] block);
    private static native void close(long handle,ByteBuffer data);

    static void decode(File src,File wav)throws IOException{
        try{System.loadLibrary("wavevorbis");}
        catch(UnsatisfiedLinkError unavailable){throw new IOException(unavailable);}
        try(FileInputStream in=new FileInputStream(src);
            RandomAccessFile out=new RandomAccessFile(wav,"rw")){
            long size=in.getChannel().size();
            if(size<58||size>128L*Maps.MB)throw new IOException();
            ByteBuffer data=in.getChannel().map(FileChannel.MapMode.READ_ONLY,0,size);
            int[] format=new int[2];
            long handle=open(data,format);
            if(handle==0)throw new IOException();
            try{
                int channels=format[0],hz=format[1];
                if(channels<1||channels>2||hz<8000||hz>96000)throw new IOException();
                out.seek(44);
                byte[] block=new byte[32768];
                int length=0;
                long deadline=android.os.SystemClock.elapsedRealtime()+90000;
                while(true){
                    if(Thread.currentThread().isInterrupted()||android.os.SystemClock.elapsedRealtime()>deadline)throw new InterruptedIOException();
                    int bytes=read(handle,data,block);
                    if(bytes==0)break;
                    if(bytes<0||length>LIMIT-bytes)throw new IOException();
                    if((length>>20)!=((length+bytes)>>20)||length==0)
                        if(wav.getUsableSpace()<Maps.RESERVE+Maps.MB)throw new Maps.LowSpace();
                    out.write(block,0,bytes);
                    length+=bytes;
                }
                if(length==0)throw new IOException();
                ByteBuffer hdr=ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
                hdr.putInt(0x46464952).putInt(length+36).putInt(0x45564157).putInt(0x20746d66).putInt(16)
                   .putShort((short)1).putShort((short)channels).putInt(hz).putInt(hz*channels*2)
                   .putShort((short)(channels*2)).putShort((short)16).putInt(0x61746164).putInt(length);
                out.seek(0);out.write(hdr.array());out.setLength(length+44L);
            }finally{close(handle,data);}
        }
    }
}