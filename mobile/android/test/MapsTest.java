package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.util.*;
import java.nio.file.*;
import java.util.zip.*;
import static com.tohrumeow.osuwave.preview.Maps.*;

public final class MapsTest {
    static String chart(int mode, String name) {
        return "osu file format v14\r\n[General]\r\nMode:"+mode+"\r\nAudioFilename: "+name+
            "\r\n[Metadata]\r\nTitle: Sky\r\nTitleUnicode:空\r\nArtist: xi\r\nBeatmapSetID: 42\r\nBeatmapID:"+(mode+11);
    }
    static void entry(ZipOutputStream zip,String name,String text) throws IOException {
        zip.putNextEntry(new ZipEntry(name));
        zip.write(text.getBytes("UTF-8"));
        zip.closeEntry();
    }
    public static void main(String[] args) throws Exception {
        File dir = Files.createTempDirectory("wave").toFile();
        try {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            try (ZipOutputStream zip = new ZipOutputStream(buf)) {
                for (int i=0;i<4;i++) {
                    String background = i==3 ? "art/Other.JPG" : "Bg.png";
                    entry(zip,"set/"+i+".osu",chart(i,i==3?"Other.OGG":"song.mp3")+
                            "\n[Events]\n0,0,\""+background+"\",0,0");
                }
                entry(zip,"set/unrelated.png","unused");
                entry(zip,"set/bg.png","first");
                entry(zip,"set/art/other.jpg","second");
                entry(zip,"set/song.MP3","one");
                entry(zip,"set/other.ogg","two");
                entry(zip,"set/unsafe.osu",chart(4,"../secret.mp3"));
                entry(zip,"secret.mp3","never read");
                entry(zip,"../outside","never extracted");
            }
            // Same title and artist, but two recordings with different backgrounds.
            Map<String,String> covers = new HashMap<>();
            List<Track> tracks = archive(() -> new ByteArrayInputStream(buf.toByteArray()),dir,dir,(img,dest) -> {
                try {
                    String previous = covers.put(dest.getName(),text(img,32));
                    assert previous==null;
                } catch (IOException e) { throw new AssertionError(e); }
                return 123;
            });
            ByteArrayOutputStream bundle=new ByteArrayOutputStream();
            try(ZipOutputStream zip=new ZipOutputStream(bundle)){
                zip.putNextEntry(new ZipEntry("Songs/one.osz"));
                zip.write(buf.toByteArray());
                zip.closeEntry();
                entry(zip,"ignore.apk","unrelated");
                entry(zip,"Room.osuwave","not audio");
            }
            assert archive(()->new ByteArrayInputStream(bundle.toByteArray()),dir,dir,(img,dest)->123).size()==2;
            assert tracks.get(0).tint==123 && tracks.get(1).tint==123;
            assert tracks.size()==2 && dir.list().length==2;
            assert covers.size()==2;
            assert "first".equals(covers.get(tracks.get(0).file+".jpg"));
            assert "second".equals(covers.get(tracks.get(1).file+".jpg"));
            assert tracks.get(0).ids.get(42).size()==3;
            assert tracks.get(0).title.equals("空");
            assert tracks.get(0).file.equals(save(() -> new ByteArrayInputStream("one".getBytes()),dir));
            Map<String,Track> all = new HashMap<>();
            for (Track t : tracks) all.put(t.file,t);
            Index index = new Index(all);
            Track row = new Track("空","xi",null);
            assert index.match(row)==null;
            row.add(42,0);
            assert index.match(row)==null;
            row.add(42,14);
            assert index.match(row)==tracks.get(1);
            Track missing = new Track("空","xi",null);
            missing.add(42,77);
            assert index.match(missing)==null;
            assert key("C:\\foo.mp3").isEmpty() && key("../audio.mp3").isEmpty();
            try { copy(new ByteArrayInputStream(new byte[4]),new ByteArrayOutputStream(),3); throw new AssertionError(); }
            catch (IOException expected) {}
            try { archive(() -> new ByteArrayInputStream(new byte[2]),dir,dir,(img,dest) -> 0); throw new AssertionError(); }
            catch (IOException expected) {}
            assert dir.list().length == 2;
            System.out.println("OK: 4 modes, 2 recordings, deduplication, Unicode, ambiguous and missing IDs, paths, limits, corrupt archive");
        } finally {
            for (File file : dir.listFiles()) file.delete();
            dir.delete();
        }
    }
}
