package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.util.function.*;

final class LanDownload {
    interface Read {int fetch(String path,OutputStream out,int limit)throws IOException;}
    // The local HTTPS endpoint accepts the entire ZIP. A peer can only serve chunks.
    static void copy(Read read,BooleanSupplier closed,String path,int bytes,boolean local,
                     boolean chunks,OutputStream file,IntConsumer progress)throws Exception{
        class Sink extends OutputStream {
            int offset,percent;
            public void write(int b)throws IOException{write(new byte[]{(byte)b},0,1);}
            public void write(byte[] b,int at,int n)throws IOException{
                if(n>bytes-offset)throw new IOException("Unexpected ZIP length");
                file.write(b,at,n);
                offset+=n;
                int next=(int)(100L*offset/bytes);
                if(next!=percent){percent=next;progress.accept(next);}
            }
        }
        if(bytes<=0)throw new IOException("Empty ZIP");
        Sink out=new Sink();
        if(local){
            try{
                if(read.fetch(path,out,bytes)!=bytes||out.offset!=bytes)throw new EOFException();
                return;
            }catch(IOException e){
                if(!chunks||closed.getAsBoolean()||out.offset==bytes)throw e;
            }
        }
        int attempt=0;
        while(out.offset<bytes){
            if(closed.getAsBoolean())throw new IOException();
            int start=out.offset,n=Math.min(1048576,bytes-start);
            ByteArrayOutputStream part=new ByteArrayOutputStream(n);
            try{
                if(read.fetch(path+"/"+start,part,n)!=n||part.size()!=n)throw new EOFException();
            }catch(IOException e){
                if(closed.getAsBoolean()||++attempt>3)throw e;
                Thread.sleep(600L*attempt);
                continue;
            }
            part.writeTo(out);
            attempt=0;
        }
    }
}
