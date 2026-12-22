package com.tohrumeow.osuwave.preview;

import java.io.DataInputStream;
import java.io.File;
import java.nio.file.Files;
import java.security.MessageDigest;

// Opt-in network test. Pin the audio independently of the server response.
public final class LiveMirrorTest {
    public static void main(String[] args) throws Exception {
        File root=Files.createTempDirectory("wave-live-").toFile();
        String hash="803069ccb748986cca6a00296dcb0eeabcdad1e9e37a39d4968d93bd294f9b30";
        try {
            Mirror mirrors=new Mirror(3);
            try {
                mirrors.fetch(root,root,320118,713689,hash,()->false);
                throw new AssertionError("Missing permission check");
            } catch(Mirror.Pause expected) {}
            boolean backup=args.length==1 && args[0].equals("--backup");
            if(backup)mirrors.choose(320118,()->true,url->{
                if(url.contains("hinamizawa"))throw new Mirror.Unavailable();
                return "backup";
            });
            String name=args.length==0 || backup ? mirrors.fetch(root,root,320118,713689,hash,()->true)
                : Maps.restore(new File(args[0]),root,320118,713689,hash);
            File result=new File(root,name);
            File chart=new File(root,hash+".chart");
            if(!name.equals(hash)||result.length()!=2201200||!chart.isFile()||root.list().length!=2)
                throw new AssertionError("Expected only the verified audio and its chart metadata");
            try(DataInputStream metadata=new DataInputStream(Files.newInputStream(chart.toPath()))){
                if(metadata.readInt()!=713689||metadata.readUTF().isEmpty()||Integer.parseInt(metadata.readUTF())<=0||metadata.read()!=-1)
                    throw new AssertionError("Unexpected beatmap ID, difficulty or BPM");
            }
            StringBuilder digest=new StringBuilder();
            for(byte b:MessageDigest.getInstance("SHA-256").digest(Files.readAllBytes(result.toPath())))
                digest.append(String.format("%02x",b&255));
            if(!hash.contentEquals(digest))throw new AssertionError("Audio mismatch");
            System.out.println("PASS "+(backup?"Mino HTTPS":args.length==0?"live HTTPS":"fixture")+" 320118/713689, audio "+result.length()+" bytes, SHA-256 and chart metadata verified, no extra files");
        } finally {
            for(File f:root.listFiles())Files.delete(f.toPath());
            Files.delete(root.toPath());
        }
    }
}
