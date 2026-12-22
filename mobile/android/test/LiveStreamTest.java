package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.nio.file.Files;

// Optional smoke test using the same recording as LiveMirrorTest. Keep no audio.
public class LiveStreamTest {
    public static void main(String[] args)throws Exception{
        File root=Files.createTempDirectory("wave-live-stream-").toFile();
        String hash="803069ccb748986cca6a00296dcb0eeabcdad1e9e37a39d4968d93bd294f9b30";
        SongStream s=new SongStream(root,hash,320118,713689,2201200,()->4000000);
        long start=System.nanoTime();
        long[] ready={0};
        try{
            s.run(new SongStream.Events(){
                public void ready(){
                    ready[0]=System.nanoTime();
                    try{
                        if(s.readAt(0,new byte[4096],0,4096)!=4096||new File(root,hash).exists())throw new AssertionError();
                    }catch(IOException e){throw new AssertionError(e);}
                }
                public void failed(){throw new AssertionError("mirror unavailable");}
            });
            if(ready[0]==0||new File(root,hash).length()!=s.size)throw new AssertionError();
            System.out.printf("PASS first read %d ms, complete and verified %d ms%n",(ready[0]-start)/1000000,(System.nanoTime()-start)/1000000);
        }finally{s.close();SongStream.trim(root,0);SongStream.cleanup(root);root.delete();}
    }
}