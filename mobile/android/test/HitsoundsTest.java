package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.nio.*;
import java.nio.file.*;
import java.util.*;
import java.util.zip.*;
import static com.tohrumeow.osuwave.preview.Hitsounds.*;

public final class HitsoundsTest {
    static final String EASY="[General]\nAudioFilename:a.mp3\nSampleSet:Soft\n[Metadata]\nVersion:Easy\nBeatmapID:11\nBeatmapSetID:42\n"+
        "[Difficulty]\nOverallDifficulty:2\n[HitObjects]\n1,2,100,1,0,0:0:0:0:Tap.WAV\n";
    static final String HARD=EASY.replace("Easy","Expert").replace("11","12").replace("Difficulty:2","Difficulty:9")
        .replace("[HitObjects]","SliderMultiplier:1\n[TimingPoints]\n500,-50,4,3,2,75,0\n0,500,4,2,1,90,1\n[HitObjects]")+
        "1,2,1000,2,0,B|1:2,2,100,0|2|8,1:0|2:3|3:2,0:0:0:0:\n"+
        "1,2,1700,8,4,2000,0:0:0:0:\n1,2,2200,128,0,2500:1:0:3:65:../bad.wav\n";
    static Sound sound(Chart c,int event,int key){return c.sounds.get(c.events.get(event).soundIndices[key]);}
    static byte[] archive(boolean unsafe)throws IOException{
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(ZipOutputStream zip=new ZipOutputStream(bytes)){
            for(String[] item:new String[][]{{"pack/a.mp3","audio"},{"pack/a.osu",EASY},{"pack/b.osu",HARD},
                {"pack/Tap.WAV","custom"},{"pack/DRUM-hitwhistle2.ogg","whistle"},{"pack/unused.wav","unused"},
                {"../normal-hitclap.wav","bad"},{"skin/normal-hitfinish.mp3","finish"}}){
                if(!unsafe&&item[0].startsWith(".."))continue;
                zip.putNextEntry(new ZipEntry(item[0]));zip.write(item[1].getBytes("UTF-8"));zip.closeEntry();
            }
        }
        return bytes.toByteArray();
    }
    public static void main(String[] args)throws Exception{
        Chart a=parse(EASY),b=parse(HARD);
        assert a.events.size()==1&&sound(a,0,0).bank.equals("soft")&&sound(a,0,0).filename.equals("tap.wav");
        assert b.events.size()==6&&b.events.get(2).timeMs==1250&&b.events.get(3).timeMs==1500;
        assert sound(b,2,0).bank.equals("soft")&&sound(b,2,1).bank.equals("drum")&&sound(b,2,1).kind.equals("whistle");
        assert sound(b,3,1).kind.equals("clap")&&b.events.get(3).volume==75;
        assert b.events.get(4).timeMs==2000&&sound(b,4,1).kind.equals("finish");
        assert b.events.get(5).timeMs==2200&&b.events.get(5).volume==65&&sound(b,5,0).filename.isEmpty();
        Chart mania=parse("[General]\nMode:3\n[HitObjects]\n1,2,100,128,8,300:1:2:0:90:\n");
        assert mania.events.get(0).soundIndices.length==1&&sound(mania,0,0).kind.equals("clap");
        assert b.difficultyScore>a.difficultyScore;
        List<Chart> charts=Arrays.asList(a,b);
        assert selectDefaultIndex(charts,0,"")==1;
        assert selectDefaultIndex(Collections.emptyList(),0,"")==-1;
        a.stars=6.5f;b.stars=4;
        assert selectDefaultIndex(charts,0,"")==0;
        assert selectDefaultIndex(charts,12,"Easy")==1&&selectDefaultIndex(charts,0,"Expert")==1;
        File dir=Files.createTempDirectory("wave-test").toFile();
        try{
            File file=new File(dir,"test.hits");
            write(file,Arrays.asList(b,a));
            assert readMeta(file).get(0).stars==6.5f&&readMeta(file).get(0).events.isEmpty();
            Chart copy=read(file).get(1);
            assert copy.mapId==12&&copy.events.size()==6&&copy.difficultyScore==b.difficultyScore;
            assert sound(copy,2,1).kind.equals("whistle")&&copy.events.get(2).timeMs==1250;
            File wav=new File(dir,"test.wav");
            ByteBuffer buf=ByteBuffer.allocate(48).order(ByteOrder.LITTLE_ENDIAN);
            buf.putInt(0x46464952).putInt(40).putInt(0x45564157).putInt(0x20746d66).putInt(16)
                .putShort((short)1).putShort((short)1).putInt(22050).putInt(44100).putShort((short)2).putShort((short)16)
                .putInt(0x61746164).putInt(4).putShort((short)-1000).putShort((short)1000);
            Files.write(wav.toPath(),buf.array());
            Pcm pcm=decodeWav(wav,44100);
            assert pcm.sampleRate==44100&&Arrays.equals(pcm.mono,new short[]{-1000,0,1000,1000});
            // One stereo frame, left = 0.5 and right = 0, mixed to 0.25.
            for(int bits:new int[]{8,16,24,32,-32}){
                int width=Math.abs(bits)/8;
                ByteBuffer stereo=ByteBuffer.allocate(44+2*width).order(ByteOrder.LITTLE_ENDIAN);
                stereo.put(buf.array(),0,44);
                stereo.putInt(4,36+2*width);stereo.putShort(20,(short)(bits<0?3:1));
                stereo.putShort(22,(short)2);stereo.putInt(28,44100*width);
                stereo.putShort(32,(short)(width*2));stereo.putShort(34,(short)Math.abs(bits));
                stereo.putInt(40,2*width);
                if(bits<0)stereo.putFloat(.5f).putFloat(0);
                else if(bits==8)stereo.put((byte)192).put((byte)128);
                else stereo.put(43+width,(byte)64);
                Files.write(wav.toPath(),stereo.array());
                assert decodeWav(wav,22050).mono[0]==8192:bits;
            }
            byte[] zip=archive(true);
            Maps.ImportReport report=new Maps.ImportReport();
            String hash=Maps.archive(()->new ByteArrayInputStream(zip),dir,dir,null,report).get(0).file;
            File data=new File(dir,hash+".hits"),samples=new File(dir,hash+".samples");
            assert readMeta(data).get(0).mapId==12&&samples.list().length==2;
            assert new File(samples,"tap.wav").isFile()&&new File(samples,"drum-hitwhistle2.ogg").isFile();
            report.starRatings=Collections.singletonMap(11,7.1f);
            Maps.archive(()->new ByteArrayInputStream(zip),dir,dir,null,report);
            assert readMeta(data).get(0).mapId==11;
            File osz=new File(dir,"restore.osz");Files.write(osz.toPath(),archive(false));
            Maps.clearHits(dir,hash);
            Maps.restore(osz,dir,42,11,hash);
            assert read(data).size()==2&&samples.list().length==2;
            assert Maps.updateRatings(data,report.starRatings);
            assert !Maps.updateRatings(data,report.starRatings);
            assert read(data).get(0).mapId==11;
            Map<String,Maps.Source> partial=new HashMap<>();
            partial.put("a.mp3",()->new ByteArrayInputStream("audio".getBytes("UTF-8")));
            partial.put("hard.osu",()->new ByteArrayInputStream(HARD.getBytes("UTF-8")));
            Maps.charts(partial,dir,null,new Maps.ImportReport());
            assert read(data).size()==2&&readMeta(data).get(0).stars==7.1f;
            for(int i=0;i<66;i++){
                String chart=EASY.replace("BeatmapID:11","BeatmapID:"+(100+i));
                partial.put(i+".osu",()->new ByteArrayInputStream(chart.getBytes("UTF-8")));
            }
            Maps.charts(partial,dir,null,new Maps.ImportReport());
            List<Chart> many=read(data);
            assert many.size()==68&&many.get(0).mapId==11;
            for(Chart c:many)assert c.events.size()==(c.mapId==12?6:1);
            assert dir.list((d,name)->name.endsWith(".tmp")).length==0;
            String id=HitSkins.importOsk(dir,"Example.osk",new ByteArrayInputStream(zip));
            File skin=new File(dir,id);
            assert skin.list().length==3&&HitSkins.resolve(skin,"soft","clap",0)==null;
            assert HitSkins.resolve(skin,"soft","finish",3).getName().equals("normal-hitfinish.mp3");
            assert HitSkins.resolve(skin,"drum","whistle",2).isFile();
            // Verify desktop Phone-*.zip (WaveCompact:1) generates and backfills .hits
            String compact=HARD.replace("AudioFilename:a.mp3","AudioFilename:a.mp3\nWaveCompact:1");
            Map<String,Maps.Source> compactFiles=new HashMap<>();
            compactFiles.put("audio.mp3",()->new ByteArrayInputStream("compact-audio".getBytes("UTF-8")));
            compactFiles.put("map-0.osu",()->new ByteArrayInputStream(compact.replace("a.mp3","audio.mp3").getBytes("UTF-8")));
            Maps.ImportReport compactReport=new Maps.ImportReport();
            String compactHash=Maps.charts(compactFiles,dir,null,compactReport).get(0).file;
            File compactHits=new File(dir,compactHash+".hits");
            assert compactHits.isFile()&&read(compactHits).get(0).events.size()==6;
            Maps.clearHits(dir,compactHash);
            assert !compactHits.isFile();
            Maps.Track existingTrack=new Maps.Track("T","A",compactHash);
            existingTrack.add(42,12);
            Maps.ImportReport backfill=new Maps.ImportReport();
            backfill.existing=new Maps.Index(Collections.singletonMap(compactHash,existingTrack));
            Maps.charts(compactFiles,dir,null,backfill);
            assert backfill.alreadyLocal&&compactHits.isFile()&&read(compactHits).get(0).events.size()==6;
            // Verify all 12 bundled Classic (Legacy) WAV files decode cleanly if present
            File classicDir=new File("../../.mobile-tools/classic-legacy");
            if(classicDir.isDirectory()){
                File[] wavs=classicDir.listFiles((d,n)->n.toLowerCase(Locale.ROOT).endsWith(".wav"));
                assert wavs!=null&&wavs.length==12;
                for(File wf:wavs){Pcm decoded=decodeWav(wf,44100);assert decoded.mono.length>100:wf.getName();}
            }
            // Verify sample-exact single-stream Mixer timing, offset shift, and full tail playback
            short[] impulse=new short[8820]; // 200ms tail at 44100 Hz
            Arrays.fill(impulse,(short)10000);
            List<Event> evs=Collections.singletonList(new Event(100,100,new int[]{0}));
            HitPlayer.Mixer mx=new HitPlayer.Mixer();
            for(int[] tc:new int[][]{{0,4410},{50,2205},{-50,6615}}){
                mx.reset(evs,0,tc[0]);
                short[] full=new short[44100*2];
                for(int f=0;f<44100;f+=512){
                    int cnt=Math.min(512,44100-f);
                    short[] blk=new short[cnt*2];
                    mx.mixBlock(blk,cnt,44100,f*1000.0/44100.0,evs,tc[0],1f,k->impulse);
                    System.arraycopy(blk,0,full,f*2,cnt*2);
                }
                int firstNonZero=-1,lastNonZero=-1;
                for(int f=0;f<44100;f++)if(full[f*2]!=0){if(firstNonZero<0)firstNonZero=f;lastNonZero=f;}
                assert firstNonZero==tc[1]:"offset="+tc[0]+" first="+firstNonZero+" expected="+tc[1];
                assert lastNonZero==tc[1]+8819:"tail cut off: last="+lastNonZero;
            }
            // Verify independent musicGain + boosted hitGain (>100%) + softClip limiting
            short[] mixBuf=new short[128*2];
            for(int i=0;i<128;i++){mixBuf[2*i]=20000;mixBuf[2*i+1]=20000;}
            short[] hitPulse=new short[128];
            Arrays.fill(hitPulse,(short)10000);
            List<Event> zeroEv=Collections.singletonList(new Event(0,100,new int[]{0}));
            mx.reset(zeroEv,0,0);
            mx.mixBlock(mixBuf,128,44100,0,zeroEv,0,0.5f,1.5f,k->hitPulse);
            assert mixBuf[0]==25000&&mixBuf[1]==25000:"independent gain failed: "+mixBuf[0];
            assert HitPlayer.Mixer.softClip(50000)>26000&&HitPlayer.Mixer.softClip(50000)<=32767;
            assert HitPlayer.Mixer.softClip(-50000)==-HitPlayer.Mixer.softClip(50000);
            // Verify pure-Java Mp3Index: skips ID3v2 + LAME Info frame, handles CBR and VBR frame-exact offsets
            File cbrMp3=new File(dir,"cbr.mp3");
            int id3Body=32;
            ByteArrayOutputStream cbrOut=new ByteArrayOutputStream();
            cbrOut.write(new byte[]{'I','D','3',3,0,0,0,0,0,(byte)id3Body});
            cbrOut.write(new byte[id3Body]);
            int infoSize=626; // MPEG1 Layer III, 192kbps, 44100Hz, no padding
            byte[] infoFrame=new byte[infoSize];
            infoFrame[0]=(byte)0xff;infoFrame[1]=(byte)0xfb;infoFrame[2]=(byte)0xb0;infoFrame[3]=0x00;
            infoFrame[36]='I';infoFrame[37]='n';infoFrame[38]='f';infoFrame[39]='o';
            cbrOut.write(infoFrame);
            long expectedFirstAudio=cbrOut.size();
            for(int i=0;i<10;i++){
                byte[] fr=new byte[infoSize];
                fr[0]=(byte)0xff;fr[1]=(byte)0xfb;fr[2]=(byte)0xb0;fr[3]=0x00;
                cbrOut.write(fr);
            }
            byte[] id3v1=new byte[128];id3v1[0]='T';id3v1[1]='A';id3v1[2]='G';
            cbrOut.write(id3v1);
            Files.write(cbrMp3.toPath(),cbrOut.toByteArray());
            HitMixPlayer.Mp3Index cbrIdx=HitMixPlayer.Mp3Index.scan(cbrMp3);
            assert cbrIdx!=null&&cbrIdx.sampleRate==44100&&cbrIdx.channels==2;
            assert cbrIdx.offsets.length==10:"expected 10 CBR frames, got "+(cbrIdx==null?-1:cbrIdx.offsets.length);
            assert cbrIdx.totalSamples==11520L;
            for(int i=0;i<10;i++){
                assert cbrIdx.offsets[i]==expectedFirstAudio+(long)i*infoSize;
                assert cbrIdx.sampleStarts[i]==i*1152L;
            }
            assert cbrIdx.frameForSample(0)==0&&cbrIdx.frameForSample(1151)==0&&cbrIdx.frameForSample(1152)==1;
            assert cbrIdx.frameForSample(10000)==8&&cbrIdx.frameForSample(11520)==9;

            // VBR alternating bitrates (128, 192, 256, 320 kbps at 44100 Hz)
            File vbrMp3=new File(dir,"vbr.mp3");
            int[] brIdxArr={9,11,13,14,9,11,13,14};
            int[] brSizeArr={417,626,835,1044,417,626,835,1044};
            ByteArrayOutputStream vbrOut=new ByteArrayOutputStream();
            long[] vbrOffs=new long[brIdxArr.length];
            for(int i=0;i<brIdxArr.length;i++){
                vbrOffs[i]=vbrOut.size();
                byte[] fr=new byte[brSizeArr[i]];
                fr[0]=(byte)0xff;fr[1]=(byte)0xfb;fr[2]=(byte)((brIdxArr[i]<<4)|0x00);fr[3]=0x00;
                vbrOut.write(fr);
            }
            Files.write(vbrMp3.toPath(),vbrOut.toByteArray());
            HitMixPlayer.Mp3Index vbrIdx=HitMixPlayer.Mp3Index.scan(vbrMp3);
            assert vbrIdx!=null&&vbrIdx.offsets.length==8&&vbrIdx.totalSamples==8*1152L;
            for(int i=0;i<8;i++){
                assert vbrIdx.offsets[i]==vbrOffs[i]&&vbrIdx.sizes[i]==brSizeArr[i]&&vbrIdx.sampleStarts[i]==i*1152L;
            }
            // Verify per-song hitsound offset keys are distinct and ignore empty hashes
            assert HitPlayer.offsetKey("aaa").equals("hitsOffsetMs/aaa");
            assert HitPlayer.offsetKey("bbb").equals("hitsOffsetMs/bbb");
            assert !HitPlayer.offsetKey("aaa").equals(HitPlayer.offsetKey("bbb"));
            assert HitPlayer.offsetKey("").isEmpty()&&HitPlayer.offsetKey(null).isEmpty();
            // Verify PlayHistory sanitize, dedup, order, serialize/parse round-trip, and MAX_ENTRIES cap
            List<PlayHistory.Entry> hist=new ArrayList<>();
            hist=PlayHistory.insert(hist,"f1","Title\t1","Artist\nA",1000L);
            hist=PlayHistory.insert(hist,"f2","Title 2","Artist B",2000L);
            hist=PlayHistory.insert(hist,"f1","Title 1 New","Artist A",3000L);
            assert hist.size()==2&&hist.get(0).file.equals("f1")&&hist.get(0).playedAt==3000L&&hist.get(0).title.equals("Title 1 New");
            assert hist.get(1).file.equals("f2");
            List<PlayHistory.Entry> parsed=PlayHistory.parse(PlayHistory.serialize(hist));
            assert parsed.size()==2&&parsed.get(0).file.equals("f1")&&parsed.get(0).title.equals("Title 1 New")
                &&parsed.get(1).file.equals("f2")&&parsed.get(1).artist.equals("Artist B");
            List<PlayHistory.Entry> removed=PlayHistory.remove(parsed,"f1");
            assert removed.size()==1&&removed.get(0).file.equals("f2");
            assert PlayHistory.remove(parsed,"missing").size()==2;
            for(int i=0;i<PlayHistory.MAX_ENTRIES+15;i++){
                hist=PlayHistory.insert(hist,"h"+i,"T"+i,"A"+i,10000L+i);
            }
            assert hist.size()==PlayHistory.MAX_ENTRIES&&hist.get(0).file.equals("h"+(PlayHistory.MAX_ENTRIES+14));
            assert PlayHistory.parse(PlayHistory.serialize(hist)).size()==PlayHistory.MAX_ENTRIES;
            // Verify 44-byte silent WAV decodes to empty PCM (not exception) and WAVE_FORMAT_EXTENSIBLE (0xfffe) decodes cleanly
            File silentWav=new File(dir,"silent.wav");
            ByteBuffer sbuf=ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN);
            sbuf.putInt(0x46464952).putInt(36).putInt(0x45564157).putInt(0x20746d66).putInt(16)
                .putShort((short)1).putShort((short)1).putInt(44100).putInt(88200).putShort((short)2).putShort((short)16)
                .putInt(0x61746164).putInt(0);
            Files.write(silentWav.toPath(),sbuf.array());
            Pcm silentPcm=decodeWav(silentWav,44100);
            assert silentPcm.mono.length==0;
            File extWav=new File(dir,"ext.wav");
            ByteBuffer ebuf=ByteBuffer.allocate(72).order(ByteOrder.LITTLE_ENDIAN);
            ebuf.putInt(0x46464952).putInt(64).putInt(0x45564157).putInt(0x20746d66).putInt(40)
                .putShort((short)0xfffe).putShort((short)1).putInt(44100).putInt(88200).putShort((short)2).putShort((short)16)
                .putShort((short)22).putShort((short)16).putInt(4)
                .putShort((short)1).putShort((short)0).putInt(0).putInt(0).putInt(0)
                .putInt(0x61746164).putInt(4).putShort((short)1234).putShort((short)-1234);
            Files.write(extWav.toPath(),ebuf.array());
            Pcm extPcm=decodeWav(extWav,44100);
            assert extPcm.mono.length==2&&extPcm.mono[0]==1234&&extPcm.mono[1]==-1234;
            // Verify sampleIndex=0 map-priority extraction, subfolder & extensionless custom samples, fallback, and WaveCompact backfill
            String mapOsu="[General]\nAudioFilename:song.mp3\nSampleSet:Soft\n[Metadata]\nVersion:MapHS\nBeatmapID:777\nBeatmapSetID:888\n"+
                "[HitObjects]\n1,2,100,1,0,0:0:0:0:hs/Kick.WAV\n1,2,200,1,8,0:0:0:0:snare\n1,2,300,1,0,0:0:0:0:\n";
            Chart mapChart=parse(mapOsu);
            assert mapChart.sounds.get(0).filename.equals("hs/kick.wav");
            assert mapChart.sounds.get(1).filename.equals("snare");
            ByteArrayOutputStream mapZip=new ByteArrayOutputStream();
            try(ZipOutputStream z=new ZipOutputStream(mapZip)){
                String[][] items={
                    {"song.mp3","main-audio"},
                    {"map.osu",mapOsu},
                    {"normal-hitnormal.wav","map-normal"},
                    {"soft-hitnormal.wav","map-soft-normal"},
                    {"soft-hitclap.wav","map-soft-clap"},
                    {"hs/kick.wav","sub-kick"},
                    {"snare.ogg","extless-snare"},
                    {"unused.wav","skip-me"}
                };
                for(String[] it:items){
                    z.putNextEntry(new ZipEntry(it[0]));z.write(it[1].getBytes("UTF-8"));z.closeEntry();
                }
            }
            byte[] mapZipBytes=mapZip.toByteArray();
            String mapHash=Maps.archive(()->new ByteArrayInputStream(mapZipBytes),dir,dir,null,new Maps.ImportReport()).get(0).file;
            File mapSamples=new File(dir,mapHash+".samples");
            assert HitPlayer.countMapSamples(mapSamples)==5:"expected 5 extracted samples, got "+HitPlayer.countMapSamples(mapSamples);
            assert new File(mapSamples,"hs/kick.wav").isFile();
            assert new File(mapSamples,"snare.ogg").isFile();
            assert new File(mapSamples,"soft-hitnormal.wav").isFile();
            assert new File(mapSamples,"soft-hitclap.wav").isFile();
            assert !new File(mapSamples,"unused.wav").exists();
            File globalSkin=new File(dir,"global-skin");globalSkin.mkdirs();
            Files.write(new File(globalSkin,"soft-hitnormal.wav").toPath(),"skin-soft".getBytes("UTF-8"));
            Files.write(new File(globalSkin,"normal-hitwhistle.wav").toPath(),"skin-whistle".getBytes("UTF-8"));
            Sound idx0Soft=new Sound("soft","normal",0,"");
            Sound idx0CustomSub=new Sound("soft","normal",0,"hs/kick.wav");
            Sound idx0CustomNoExt=new Sound("soft","normal",0,"snare");
            Sound idx0Missing=new Sound("soft","whistle",0,"");
            assert HitPlayer.resolveSample(mapSamples,globalSkin,false,idx0Soft).equals(new File(mapSamples,"soft-hitnormal.wav"));
            assert HitPlayer.resolveSample(mapSamples,globalSkin,true,idx0Soft).equals(new File(globalSkin,"soft-hitnormal.wav"));
            assert HitPlayer.resolveSample(mapSamples,globalSkin,false,idx0CustomSub).equals(new File(mapSamples,"hs/kick.wav"));
            assert HitPlayer.resolveSample(mapSamples,globalSkin,false,idx0CustomNoExt).equals(new File(mapSamples,"snare.ogg"));
            assert HitPlayer.resolveSample(mapSamples,globalSkin,false,idx0Missing).equals(new File(globalSkin,"normal-hitwhistle.wav"));
            // WaveCompact alreadyLocal backfill restores .samples even when .hits already exists
            Maps.Track existingMap=new Maps.Track("T","A",mapHash);existingMap.add(888,777);
            File mapHits=new File(dir,mapHash+".hits");
            byte[] savedHits=Files.readAllBytes(mapHits.toPath());
            Maps.clearHits(dir,mapHash);
            assert !mapSamples.exists()&&!mapHits.exists();
            Files.write(mapHits.toPath(),savedHits);
            String compactMap=mapOsu.replace("AudioFilename:song.mp3","AudioFilename:audio.mp3\nWaveCompact:1");
            Map<String,Maps.Source> compactMapFiles=new HashMap<>();
            compactMapFiles.put("audio.mp3",()->new ByteArrayInputStream("main-audio".getBytes("UTF-8")));
            compactMapFiles.put("map-0.osu",()->new ByteArrayInputStream(compactMap.getBytes("UTF-8")));
            compactMapFiles.put("soft-hitnormal.wav",()->new ByteArrayInputStream("backfilled".getBytes("UTF-8")));
            compactMapFiles.put("hs/kick.wav",()->new ByteArrayInputStream("backfilled-kick".getBytes("UTF-8")));
            Maps.ImportReport sampleBackfill=new Maps.ImportReport();
            sampleBackfill.existing=new Maps.Index(Collections.singletonMap(mapHash,existingMap));
            Maps.charts(compactMapFiles,dir,null,sampleBackfill);
            assert sampleBackfill.alreadyLocal&&new File(mapSamples,"soft-hitnormal.wav").isFile()&&new File(mapSamples,"hs/kick.wav").isFile();
            Maps.clearHits(dir,mapHash);
            assert !mapSamples.exists()&&!mapHits.exists();
            // Verify playback mode persistence helpers (shuffle / repeatAll / repeatOne / none, null safety, unknown values, precedence)
            assert Player.readPlaybackMode(null).equals(Player.MODE_NONE);
            Player.writePlaybackMode(null,true,false,false);
            Map<String,String> modeStore=new HashMap<>();
            android.content.SharedPreferences.Editor[] editorRef=new android.content.SharedPreferences.Editor[1];
            editorRef[0]=(android.content.SharedPreferences.Editor)java.lang.reflect.Proxy.newProxyInstance(
                android.content.SharedPreferences.Editor.class.getClassLoader(),
                new Class<?>[]{android.content.SharedPreferences.Editor.class},
                (proxy,method,argv)->{
                    String name=method.getName();
                    if("putString".equals(name)){modeStore.put((String)argv[0],(String)argv[1]);return editorRef[0];}
                    if("apply".equals(name))return null;
                    if("commit".equals(name))return Boolean.TRUE;
                    throw new UnsupportedOperationException(name);
                });
            android.content.SharedPreferences modePrefs=(android.content.SharedPreferences)java.lang.reflect.Proxy.newProxyInstance(
                android.content.SharedPreferences.class.getClassLoader(),
                new Class<?>[]{android.content.SharedPreferences.class},
                (proxy,method,argv)->{
                    String name=method.getName();
                    if("getString".equals(name)){
                        String key=(String)argv[0],def=(String)argv[1];
                        return modeStore.containsKey(key)?modeStore.get(key):def;
                    }
                    if("edit".equals(name))return editorRef[0];
                    throw new UnsupportedOperationException(name);
                });
            assert Player.readPlaybackMode(modePrefs).equals(Player.MODE_NONE);
            modeStore.put(Player.PREF_PLAYBACK_MODE,"corrupt");
            assert Player.readPlaybackMode(modePrefs).equals(Player.MODE_NONE);
            Player.writePlaybackMode(modePrefs,true,false,false);
            assert Player.readPlaybackMode(modePrefs).equals(Player.MODE_SHUFFLE);
            Player.writePlaybackMode(modePrefs,false,true,false);
            assert Player.readPlaybackMode(modePrefs).equals(Player.MODE_REPEAT_ALL);
            Player.writePlaybackMode(modePrefs,false,false,true);
            assert Player.readPlaybackMode(modePrefs).equals(Player.MODE_REPEAT_ONE);
            Player.writePlaybackMode(modePrefs,false,false,false);
            assert Player.readPlaybackMode(modePrefs).equals(Player.MODE_NONE);
            Player.writePlaybackMode(modePrefs,true,true,true);
            assert Player.readPlaybackMode(modePrefs).equals(Player.MODE_SHUFFLE);
            Player.writePlaybackMode(modePrefs,false,true,true);
            assert Player.readPlaybackMode(modePrefs).equals(Player.MODE_REPEAT_ONE);
            assert Player.audioFocusAction(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT,true,false)==Player.FOCUS_PAUSE_TRANSIENT;
            assert Player.audioFocusAction(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT_CAN_DUCK,true,false)==Player.FOCUS_PAUSE_TRANSIENT;
            assert Player.audioFocusAction(android.media.AudioManager.AUDIOFOCUS_GAIN,false,true)==Player.FOCUS_RESUME;
            assert Player.audioFocusAction(android.media.AudioManager.AUDIOFOCUS_GAIN,false,false)==Player.FOCUS_IGNORE;
            assert Player.audioFocusAction(android.media.AudioManager.AUDIOFOCUS_LOSS_TRANSIENT,false,false)==Player.FOCUS_IGNORE;
            assert Player.audioFocusAction(android.media.AudioManager.AUDIOFOCUS_LOSS,true,false)==Player.FOCUS_PAUSE_PERMANENT;
            List<Maps.Track> deck=new ArrayList<>();
            for(int i=0;i<6;i++)deck.add(new Maps.Track("Song "+i,"Artist "+i,"f"+i));
            List<Maps.Track> shuffled=Player.buildShuffleQueue(deck,2,new Random(42));
            assert shuffled.size()==deck.size()&&shuffled.get(0)==deck.get(2);
            assert new HashSet<>(shuffled).size()==deck.size();
            assert shuffled.containsAll(deck)&&!shuffled.equals(Arrays.asList(deck.get(2),deck.get(0),deck.get(1),deck.get(3),deck.get(4),deck.get(5)));
            int pos=0;
            Maps.Track first=shuffled.get(pos);
            pos=(pos+shuffled.size()+1)%shuffled.size();
            Maps.Track second=shuffled.get(pos);
            pos=(pos+shuffled.size()-1)%shuffled.size();
            assert second!=first&&shuffled.get(pos)==first;
            Maps.Track lastSong=shuffled.get(shuffled.size()-1);
            for(int seed=0;seed<20;seed++){
                List<Maps.Track> nextRound=Player.reshuffleNextRound(deck,lastSong,new Random(seed));
                assert nextRound.size()==deck.size()&&nextRound.containsAll(deck)&&nextRound.get(0)!=lastSong;
                List<Maps.Track> byHash=Player.reshuffleNextRound(deck,new Maps.Track("Copy","Copy",lastSong.file),new Random(seed));
                assert byHash.size()==deck.size()&&byHash.containsAll(deck)&&!byHash.get(0).file.equals(lastSong.file);
            }
            List<Maps.Track> dupes=Arrays.asList(new Maps.Track("A","X","same"),new Maps.Track("B","Y","same"));
            List<Maps.Track> duped=Player.reshuffleNextRound(dupes,new Maps.Track("C","Z","same"),new Random(1));
            assert duped.size()==2&&duped.containsAll(dupes);
            Set<Maps.Track> firsts=new HashSet<>();
            for(int seed=0;seed<20;seed++){
                List<Maps.Track> open=Player.reshuffleNextRound(deck,null,new Random(seed));
                assert open.size()==deck.size()&&open.containsAll(deck);
                firsts.add(open.get(0));
            }
            assert firsts.size()>1;
            List<Maps.Track> solo=Collections.singletonList(deck.get(0));
            assert Player.buildShuffleQueue(solo,0,new Random(1)).equals(solo);
            assert Player.reshuffleNextRound(solo,deck.get(0),new Random(1)).equals(solo);
            System.out.println("OK: HitsoundsTest - timing, difficulty, binary, PCM, import, restore, skins, compact, classic, mixer, mp3index, history, map-priority, silent/ext wav, backfill, playback-mode, audio-focus, shuffle-queue");
        }finally{
            try(java.util.stream.Stream<Path> paths=Files.walk(dir.toPath())){
                paths.sorted(Comparator.reverseOrder()).forEach(path->path.toFile().delete());
            }
        }
    }
}
