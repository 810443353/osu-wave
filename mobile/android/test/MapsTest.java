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
    private static void searchAndOrder(){
        Track local=new Track("夜に駆ける","ヨアソビ","audio");
        local.titleRoman="Yoru ni Kakeru";
        local.artistRoman="YOASOBI";
        Track row=new Track("Playlist title","Artist",null);
        for(String q:new String[]{" ","夜に","Yoru ni Kakeru","yorunikakeru","YOru yoasobi","playlist Kakeru"})
            assert TrackSearch.matches(row,local,q):q;
        assert !TrackSearch.matches(row,local,"yoru missing");
        assert TrackSearch.matches(new Track("Senbonzakura","",null),null,"senbon-zakura");
        for(String[] pair:new String[][]{{"アイドル","aidoru"},{"うっせぇわ","usseewa"},{"しんじゅく","shinjuku"},
                {"スーパー","suupaa"},{"東京シャツ","東京shatsu"}}){
            assert TrackSearch.kanaToRomaji(pair[0]).equals(pair[1]);
            assert TrackSearch.matches(new Track(pair[0],"",null),null,pair[1]);
        }
        assert TrackSearch.matches(new Track("しんじゅく","",null),null,"sinzyuku");
        assert TrackSearch.matches(new Track("Shinjuku","",null),null,"sinzyuku");
        assert TrackSearch.foldRomaji("SHA chu jo shi chi tsu fu ji ou oo uu nn").equals("sya tyu zyo si ti tu hu zi o o u n");
        row.addedAt=20;local.addedAt=10;
        assert compareByAdded(row,local,true)<0&&compareByAdded(row,local,false)>0;
        row.addedAt=10;row.addedOrder=1;local.addedOrder=2;
        assert compareByAdded(row,local,true)>0&&compareByAdded(row,local,false)<0;
        row.addedOrder=2;
        assert compareByAdded(row,local,true)<0&&compareByAdded(row,local,false)<0;
    }

    public static void main(String[] args) throws Exception {
        searchAndOrder();
        {
            Track remote=new Track("Sky","xi","pc-42-11");
            remote.remote=true;remote.add(42,11);remote.add(42,12);
            Index pc=new Index(Collections.singletonMap(remote.file,remote));
            Track ref=new Track("Sky","xi",null);ref.add(42,12);
            assert pc.recording(ref)==remote;
            Track local=new Track("Sky","xi","audio");local.add(42,12);
            Index phone=new Index(Collections.singletonMap(local.file,local));
            assert phone.recording(remote)==local;
            Track other=new Track("Alternate","xi",null);other.add(42,99);
            assert pc.recording(other)==null;
            Track different=new Track("Sky","xi",null);different.add(43,11);
            assert pc.recording(different)==null;
            Track second=new Track("Sky","xi","pc-42-22");second.add(42,22);pc.add(second);
            Track ambiguous=new Track("Sky","xi",null);ambiguous.add(42,0);
            assert pc.recording(ambiguous)==null;
            assert pc.recording(ref)==remote;
            System.out.println("PASS PC playlist, local priority, aliases, ambiguity, distinct sets");
        }
        class Row implements RestoreSelection.Row {
            final String name;
            Row(String name){this.name=name;}
            public boolean popular(){return name.startsWith("A");}
            public String label(){return name;}
        }
        RestoreSelection<Row> selection=new RestoreSelection<>();
        Row a=new Row("Alpha"),b=new Row("Beta"),local=new Row("Already here");
        List<Row> songs=Arrays.asList(a,b,local);
        selection.local.add(local);
        selection.filter(songs,"");
        assert selection.shown.equals(songs);
        selection.toggleAll();
        assert selection.selected.equals(new HashSet<>(Arrays.asList(a,b)));
        selection.frequent=true;
        selection.filter(songs,"");
        assert selection.shown.equals(Arrays.asList(a,local));
        selection.toggleAll();
        assert selection.selected.equals(Collections.singleton(b));
        selection.filter(songs,"  BETA ");
        assert selection.shown.isEmpty();
        selection.frequent=false;
        selection.filter(songs,"  BETA ");
        assert selection.all() && selection.shown.equals(Collections.singletonList(b));
        System.out.println("PASS library tabs, local exclusions, selection and scoped search");
        Mirror mirrors=new Mirror(3);
        List<String> attempts=new ArrayList<>();
        for(int i=0;i<2;i++)assert mirrors.choose(42,()->true,url->{
            attempts.add(url);
            if(url.contains("hinamizawa"))throw new java.net.SocketTimeoutException();
            return "verified";
        }).equals("verified");
        assert attempts.equals(Arrays.asList("https://mirror.hinamizawa.ai/api/v1/hinai/d/42n",
            "https://catboy.best/d/42n","https://catboy.best/d/42n"));
        try{
            mirrors.choose(42,()->true,url->{attempts.add(url);throw new Mirror.Pause();});
            throw new AssertionError();
        }catch(Mirror.Pause expected){}
        assert attempts.size()==4;
        try{
            new Mirror(3).choose(42,()->attempts.size()==4,url->{attempts.add(url);throw new IOException();});
            throw new AssertionError();
        }catch(Mirror.Pause expected){}
        assert attempts.size()==5;
        for(int mask=0;mask<=3;mask++){
            List<String> seen=new ArrayList<>();
            try{
                new Mirror(mask).choose(42,()->true,url->{seen.add(url);throw new IOException();});
                throw new AssertionError();
            }catch(IOException expected){}
            assert seen.size()==Integer.bitCount(mask);
            assert seen.toString().contains("hinamizawa.ai")==((mask&1)!=0);
            assert seen.toString().contains("catboy.best")==((mask&2)!=0);
        }
        File cacheDir=Files.createTempDirectory("wave-source").toFile();
        File targetDir=Files.createTempDirectory("wave-library").toFile();
        try{
            String digest=save(()->new ByteArrayInputStream(new byte[]{1,2,3}),cacheDir);
            assert digest.equals(cachedAudio(cacheDir,targetDir,digest));
            assert new File(targetDir,digest).delete();
            Files.write(new File(cacheDir,digest).toPath(),new byte[]{2});
            assert cachedAudio(cacheDir,targetDir,digest)==null;
            assert cachedAudio(cacheDir,targetDir,"../bad")==null;
            assert targetDir.list().length==0;
        }finally{
            for(File folder:new File[]{cacheDir,targetDir}){
                for(File file:folder.listFiles())file.delete();
                folder.delete();
            }
        }
        System.out.println("PASS mirror permissions, offline cache promotion and corrupt cache rejection");
        List<String> old=Arrays.asList("A","B","C");
        assert CloudPatch.merge(old,Arrays.asList("D"),new int[]{3,1,0,1,1,1},3).equals(Arrays.asList("C","D","A"));
        assert CloudPatch.merge(old,Collections.emptyList(),new int[]{},0).isEmpty();
        for(int[] bad:new int[][]{{1},{1,4},{0,1},{-1,1},{Integer.MAX_VALUE,2},{2,0}}){
            try{CloudPatch.merge(old,Collections.emptyList(),bad,1);throw new AssertionError();}
            catch(IOException expected){}
        }
        System.out.println("PASS cloud delta merge, empty, malformed and out of bounds");
        if (args.length>0) {
            File output = Files.createTempDirectory("wave-compact").toFile();
            try {
                Map<String,Track> savedFiles = new HashMap<>();
                for (String archive : args) {
                    ImportReport check = new ImportReport();
                    check.includePlaylists = true;
                    check.existing = new Index(savedFiles);
                    List<Track> incoming = archive(() -> new FileInputStream(archive),output,output,(img,dest)->1,check);
                    if (new File(archive).getName().equals("Phone-0001.zip")) {
                        assert check.catalog != null && new String(check.catalog,"UTF-8").contains("osu!wave-library");
                    }
                    if (savedFiles.isEmpty()) {
                        assert incoming.size()==1;
                        Track song = incoming.get(0);
                        assert song.ids.get(73).containsAll(Arrays.asList(74,75)) && song.tint==1;
                        savedFiles.put(song.file,song);
                    } else assert incoming.isEmpty() && check.alreadyLocal;
                    assert output.list().length==1 && check.skipped==0;
                }
                System.out.println("Compact ZIP round trip OK");
            } finally {
                for (File file : output.listFiles()) file.delete();
                output.delete();
            }
        }
        FolderSize folder = new FolderSize();
        folder.add(4*MB,true);
        folder.add(7*MB,true);
        folder.add(2*MB,false);
        assert folder.estimate()==RESERVE+20L*MB;
        folder.add(0,true);
        assert folder.estimate()==0;
        assert MobileUpdate.newer("osu-wave-android-v2.1-preview7-50.apk","v2.1-preview7",49).build==50;
        MobileUpdate hotfix=MobileUpdate.newer("osu-wave-android-v2.1.0-94.apk","v2.1",93);
        assert hotfix!=null && hotfix.build==94 && hotfix.tag.equals("v2.1") && hotfix.version.equals("2.1.0");
        assert MobileUpdate.newer("osu-wave-android-v2.1.0-94.apk","v2.1",94)==null;
        assert MobileUpdate.newer("osu-wave-android-v2-43.apk","v2.0",43)==null;
        assert MobileUpdate.newer("osu-wave-android-v2.1-50.apk","../bad",49)==null;
        assert MobileUpdate.newer("osu-wave-ios-v2.1-51-unsigned.ipa","v2.1",49)==null;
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
            File mirror=new File(dir,"test.osz");
            try(ZipOutputStream zip=new ZipOutputStream(new FileOutputStream(mirror))){
                entry(zip,"set/1.osu",chart(0,"song.mp3")+"\nVersion: Hard\n[TimingPoints]\n0,-100,4,0,0,100,0,0\n0,400,4,0,0,100,1,0\n[Events]\n0,0,\"art.jpg\",0,0");
                entry(zip,"set/art.jpg","authentic");
                entry(zip,"set/song.mp3","abc");
                entry(zip,"set/unrelated.mp3","unrelated");
            }
            String signed="/d/42?fs=42%20Test.osz&fd=42.osz&ts=123&cs=abc&nv=0";
            assert OfficialMap.accepts("https://osu.ppy.sh/beatmapsets/42",false);
            assert OfficialMap.accepts("https://beatmapsets.ppy.sh"+signed,true);
            for(String host:Arrays.asList("https://evil.example","https://osu.ppy.sh.evil.example","http://osu.ppy.sh","https://evil@osu.ppy.sh","https://osu.ppy.sh:8443")){
                assert !OfficialMap.accepts(host+signed,true)&&!OfficialMap.accepts(host,false);
            }
            assert !OfficialMap.accepts("https://osu.ppy.sh/d/42",true);
            assert officialPage(42).equals("https://osu.ppy.sh/beatmapsets/42");
            assert officialPage(0).equals("https://osu.ppy.sh/beatmapsets");
            assert officialPage(-1).equals(officialPage(0));
            File importedDir=Files.createTempDirectory("wave-osz").toFile();
            try{
                List<Track> imported=archive(()->new FileInputStream(mirror),dir,importedDir,(source,dest)->{
                    try(InputStream in=source.open()){Files.copy(in,dest.toPath());}catch(IOException ex){throw new AssertionError(ex);}
                    return 1;
                });
                assert imported.size()==1;
                Track item=imported.get(0);
                assert item.artist.equals("xi")&&item.ids.get(42).contains(11);
                assert Arrays.equals(Files.readAllBytes(new File(importedDir,item.file).toPath()),"abc".getBytes());
                assert Arrays.equals(Files.readAllBytes(new File(importedDir,item.file+".jpg").toPath()),"authentic".getBytes());
                System.out.println("PASS official map URLs, OSZ import, original MP3 and cover");
            }finally{
                for(File file:importedDir.listFiles())file.delete();
                importedDir.delete();
            }
            String sha="ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";
            for(int kind=0;kind<3;kind++){
                try{
                    restore(mirror,dir,kind==0?43:42,kind==1?12:11,kind==2?"0"+sha.substring(1):sha);
                    throw new AssertionError("Mismatched recording accepted");
                }catch(IOException expected){}
            }
            assert dir.list().length==1;
            assert restore(mirror,dir,42,11,sha,(source,dest)->{
                try {assert text(source,128).equals("authentic");assert dest.getName().equals(sha+".jpg");}
                catch(IOException e){throw new AssertionError(e);}
                return 1;
            }).equals(sha);
            File info=new File(dir,sha+".chart");
            try(DataInputStream data=new DataInputStream(new FileInputStream(info))){
                assert data.readInt()==11 && data.readUTF().equals("Hard") && data.readUTF().equals("150");
            }
            Files.delete(info.toPath());
            assert dir.list().length==2;
            Files.delete(new File(dir,sha).toPath());
            Files.delete(mirror.toPath());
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
                entry(zip,"Songs/broken.osz","invalid");
                zip.putNextEntry(new ZipEntry("Songs/one.osz"));
                zip.write(buf.toByteArray());
                zip.closeEntry();
                entry(zip,"ignore.apk","unrelated");
                entry(zip,"catalog.waveindex","catalog");
                entry(zip,"Room.osuwave","not audio");
                entry(zip,"__MACOSX/._Room.osuwave","metadata");
                entry(zip,"Lists/._Room.osuwave","metadata");
            }
            ImportReport report=new ImportReport();
            long[] estimate = {0};
            report.estimate = bytes -> estimate[0] = bytes;
            java.util.List<String> steps = new java.util.ArrayList<>();
            report.progress = (n,total) -> steps.add(n+"/"+total);
            assert archive(()->new ByteArrayInputStream(bundle.toByteArray()),dir,dir,(img,dest)->123,report).size()==2;
            assert steps.equals(java.util.Arrays.asList("1/2","2/2")) : steps;
            assert estimate[0]==RESERVE+bundle.size()+2L*buf.size()+7;
            String saved = archiveStamp("tree:map",128,1000);
            assert saved.equals(archiveStamp("tree:map",128,1000));
            assert !saved.equals(archiveStamp("tree:map",129,1000));
            assert !saved.equals(archiveStamp("tree:map",128,1001));
            assert !saved.equals(archiveStamp("tree:other",128,1000));
            assert archiveStamp("tree:map",128,0)==null && archiveStamp("tree:map",0,1000)==null;
            assert report.skipped==1;
            assert report.playlists.isEmpty() && report.catalog==null;
            ImportReport transfer = new ImportReport();
            transfer.includePlaylists = true;
            assert archive(()->new ByteArrayInputStream(bundle.toByteArray()),dir,dir,(img,dest)->123,transfer).size()==2;
            assert new String(transfer.catalog,"UTF-8").equals("catalog");
            assert transfer.playlists.size()==1 && new String(transfer.playlists.get(0),"UTF-8").equals("not audio");
            ByteArrayOutputStream lists=new ByteArrayOutputStream();
            try(ZipOutputStream zip=new ZipOutputStream(lists)){
                zip.putNextEntry(new ZipEntry("embedded.osz"));
                zip.write(bundle.toByteArray());
                zip.closeEntry();
                for(int i=0;i<65;i++)entry(zip,"Playlists/"+i+".OSUWAVE","list "+i);
            }
            transfer = new ImportReport();
            transfer.includePlaylists = true;
            archive(()->new ByteArrayInputStream(lists.toByteArray()),dir,dir,(img,dest)->0,transfer);
            assert transfer.playlists.size()==64 && transfer.skipped==2;
            assert new String(transfer.playlists.get(63),"UTF-8").equals("list 63");
            ByteArrayOutputStream mixed=new ByteArrayOutputStream();
            try(ZipOutputStream zip=new ZipOutputStream(mixed)){
                entry(zip,"direct.osu","[General]\nAudioFilename: test.mp3\n[Metadata]\nTitle: Direct");
                entry(zip,"test.mp3","one");
                zip.putNextEntry(new ZipEntry("nested.OSZ"));
                zip.write(buf.toByteArray());
                zip.closeEntry();
                zip.putNextEntry(new ZipEntry("too-deep.osz"));
                zip.write(bundle.toByteArray());
                zip.closeEntry();
            }
            report=new ImportReport();
            assert archive(()->new ByteArrayInputStream(mixed.toByteArray()),dir,dir,(img,dest)->123,report).size()==3;
            assert report.skipped==1;
            ByteArrayOutputStream excess=new ByteArrayOutputStream();
            try(ZipOutputStream zip=new ZipOutputStream(excess)){
                for(int i=0;i<65;i++)entry(zip,i+".osz","bad");
            }
            try { archive(()->new ByteArrayInputStream(excess.toByteArray()),dir,dir,(img,dest)->0); throw new AssertionError(); }
            catch(IOException expected){ assert "Bundle limit".equals(expected.getMessage()); }
            assert tracks.get(0).tint==123 && tracks.get(1).tint==123;
            assert tracks.size()==2 && dir.list().length==2;
            assert covers.size()==2;
            assert "first".equals(covers.get(tracks.get(0).file+".jpg"));
            assert "second".equals(covers.get(tracks.get(1).file+".jpg"));
            assert tracks.get(0).ids.get(42).size()==3;
            assert tracks.get(0).title.equals("空");
            assert tracks.get(0).titleRoman.equals("Sky")&&tracks.get(0).artistRoman.equals("xi");
            assert tracks.get(0).file.equals(save(() -> new ByteArrayInputStream("one".getBytes()),dir));
            Map<String,Track> all = new HashMap<>();
            for (Track t : tracks) all.put(t.file,t);
            Index index = new Index(all);
            ImportReport compact = new ImportReport();
            compact.existing = index;
            Map<String,Source> sources = new HashMap<>();
            sources.put("audio.m4a",()->{ throw new AssertionError("Duplicate recording copied"); });
            sources.put("map.osu",()->new ByteArrayInputStream((chart(0,"audio.m4a")+"\nWaveCompact:1").getBytes("UTF-8")));
            assert charts(sources,dir,(img,dest)->0,compact).isEmpty() && compact.alreadyLocal;
            assert Arrays.equals(compact.romanUpdates.get(tracks.get(0).file),new String[]{"Sky","xi"});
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
            ByteArrayOutputStream limited = new ByteArrayOutputStream();
            try { copy(new ByteArrayInputStream(new byte[4]),limited,8,RESERVE+3); throw new AssertionError(); }
            catch (LowSpace expected) { assert limited.size()==0; }
            assert copy(new ByteArrayInputStream(new byte[4]),limited,8,RESERVE+4)==4;
            Map<String,Source> partial = new LinkedHashMap<>();
            partial.put("a.osu", () -> new ByteArrayInputStream(chart(0,"a.mp3").getBytes("UTF-8")));
            partial.put("a.mp3", () -> new ByteArrayInputStream("one".getBytes("UTF-8")));
            partial.put("b.osu", () -> new ByteArrayInputStream(chart(1,"b.mp3").getBytes("UTF-8")));
            partial.put("b.mp3", () -> { throw new LowSpace(); });
            ImportReport stopped = new ImportReport();
            assert charts(partial,dir,(img,dest)->0,stopped).size()==1;
            assert stopped.lowSpace && stopped.skipped==0 && dir.list().length==2;
            File stale = File.createTempFile("wave-", ".part", dir);
            File cached = File.createTempFile("wave-", ".zip", dir);
            File discoverTmp = new File(dir,"discover-42-12345.osz");
            assert discoverTmp.createNewFile();
            File other = new File(dir,"wave-other.part");
            assert other.createNewFile();
            cleanParts(dir,false);
            assert !stale.exists() && cached.exists() && discoverTmp.exists();
            cleanParts(dir,true);
            assert !cached.exists() && !discoverTmp.exists() && other.exists() && dir.list().length==3;
            File delDir = Files.createTempDirectory("wave-del").toFile();
            File delCache = Files.createTempDirectory("wave-del-cache").toFile();
            try {
                String delHash = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";
                for (String suffix : new String[]{"",".jpg",".chart",".hits",".bg.png"})
                    assert new File(delDir, delHash + suffix).createNewFile();
                File sampleSub = new File(delDir, delHash + ".samples/sub");
                assert sampleSub.mkdirs() && new File(sampleSub, "a.wav").createNewFile();
                File peaks = new File(delCache, "peaks2-" + delHash);
                assert peaks.createNewFile();
                File keep = new File(delDir, "keep-me");
                assert keep.createNewFile();
                deleteTrackFiles(delDir, delCache, "../bad");
                assert keep.exists() && new File(delDir, delHash).exists();
                deleteTrackFiles(delDir, delCache, delHash);
                assert keep.exists() && delDir.list().length == 1 && !peaks.exists();
            } finally {
                for (File f : delDir.listFiles()) f.delete();
                delDir.delete();
                for (File f : delCache.listFiles()) f.delete();
                delCache.delete();
            }
            System.out.println("OK: 4 modes, 2 recordings, deduplication, Unicode, ambiguous and missing IDs, paths, limits, corrupt archive");
        } finally {
            for (File file : dir.listFiles()) file.delete();
            dir.delete();
        }
    }
}
