package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.nio.file.Files;
import java.util.*;
import static com.tohrumeow.osuwave.preview.OnlineSearch.*;

public final class OnlineSearchTest {
    private static Map<String,Object> fields(Object... pairs){
        Map<String,Object> result=new HashMap<>();
        for(int i=0;i<pairs.length;i+=2)result.put((String)pairs[i],pairs[i+1]);
        return result;
    }
    private static void sayoSorts()throws IOException{
        Params p=new Params();
        p.mirror="sayobot";p.mode="0";p.status="1";p.amount=5;
        List<?> rows=Arrays.asList(
            fields("sid",2,"modes",3,"approved",1,"play_count",20,"favourite_count",2,"lastupdate",100,"bpm",180),
            fields("sid",3,"modes",1,"approved",1,"play_count",10,"favourite_count",3,"lastupdate",90,"bpm",120),
            fields("sid",1,"modes",1,"approved",1,"play_count",30,"favourite_count",2,"lastupdate",80,"bpm",0),
            fields("sid",4,"modes",8,"approved",1),fields("sid",5,"modes",1,"approved",2));
        int[][] expected={{1,2,3},{3,1,2},{2,3,1},{3,2,1},{2,3,1},{3,2,1}};
        for(int i=0;i<SORT.length;i++){
            p.sort=SORT[i];
            boolean hot=i<2;
            String body=buildSayoPostBody(p,5,0);
            if(hot)assert body.contains("\"type\":\"hot\"")&&!body.contains("\"mode\"")&&!body.contains("\"class\"");
            else assert body.contains("\"type\":\"search\"")&&body.contains("\"mode\":1")&&body.contains("\"class\":1");
            ResultSet result=search(p,url->{
                assert hot?url.endsWith("&2=1"):url.endsWith("&2=4&3=&4=1&5=1");
                return fields("data",rows);
            });
            assert result.hasMore&&result.items.size()==3;
            for(int j=0;j<3;j++)assert result.items.get(j).setId==expected[i][j]:p.sort;
        }
        p.mode="3";p.sort="play_count:desc";
        assert buildSayoPostBody(p,5,0).contains("\"type\":\"search\"");
        p.mode="0";p.bpmFrom=120f;
        assert buildSayoPostBody(p,5,0).contains("\"type\":\"search\"");
        p.mode=p.status="";p.bpmFrom=null;p.sort="ranked_date:desc";
        assert buildSayoPostBody(p,5,0).contains("\"type\":\"new\"");
        search(p,url->{assert url.endsWith("&2=2");return fields("data",rows);});
        ResultSet withEnd=search(p,url->fields("data",rows,"endid",90));
        assert withEnd.hasMore&&withEnd.nextOffset==90;
        ResultSet endZero=search(p,url->fields("data",rows,"endid",0));
        assert !endZero.hasMore&&endZero.nextOffset==5;
        SearchCancel cancelled=new SearchCancel();
        cancelled.cancel();
        File tmp=File.createTempFile("discover-cancel-test-",".osz");
        try{
            downloadOsz(39804,true,"sayobot",tmp,null,cancelled);
            throw new AssertionError("Expected InterruptedIOException");
        }catch(InterruptedIOException stop){}
        assert !tmp.exists();
    }

    public static void main(String[] args)throws Exception{
        sayoSorts();
        for(String s:new String[]{"39804"," #39804 ","https://osu.ppy.sh/beatmapsets/39804",
            "https://osu.ppy.sh/beatmapsets/39804#osu/129891","https://osu.ppy.sh/s/39804"})assert parseSetId(s)==39804;
        for(String s:new String[]{null,"","0","-1","##2","1.0","4294967296","https://evil.org/s/1",
            "https://osu.ppy.sh/s/1/2","https://osu.ppy.sh/beatmaps/1"})assert parseSetId(s)==0;

        Params p=new Params();
        p.query=" Blue sky ";
        assert buildOsuDirectQuery(p).equals("Blue sky");
        p.genre="3";p.language="14";p.bpmFrom=180f;p.starsTo=6.45f;
        assert buildOsuDirectQuery(p).equals("[genre_id = 3 AND language_id = 14 AND bpm >= 180 AND beatmaps.difficulty_rating <= 6.45] Blue sky");
        p.genre="1 OR 2";p.language="15";p.bpmFrom=Float.NaN;p.bpmTo=-1f;p.starsTo=Float.POSITIVE_INFINITY;
        p.query="[Blue]\nsky";
        assert buildOsuDirectQuery(p).equals("Blue sky");
        Map<String,Object> raw=fields("id",39804,"title","Blue Sky","title_unicode","蓝天","artist","ABC","creator","XYZ",
            "bpm","180.5","ranked",1,"genre_id",3,"language",fields("id",14),"play_count",120,
            "covers",fields("card","https://assets.ppy.sh/card.jpg"),"preview_url","//b.ppy.sh/preview/39804.mp3",
            "beatmaps",Arrays.asList(fields("id",1,"mode","osu","difficulty_rating",2.1,"total_length",90),
                fields("id",2,"mode_int",3,"difficulty_rating",6.45,"total_length",135)));
        BeatmapSet s=normalizeSet(raw);
        assert s.setId==39804&&s.title.equals("Blue Sky")&&s.titleUnicode.equals("蓝天")&&s.bpm==180.5f;
        assert s.modes==9&&s.lengthSeconds==135&&s.starsMin==2.1f&&s.starsMax==6.45f;
        assert s.beatmapStars.size()==2&&s.beatmapStars.get(2)==6.45f&&s.beatmapStars.get(1)==2.1f;
        assert s.coverUrl.equals("https://assets.ppy.sh/card.jpg")&&s.previewUrl.equals("https://b.ppy.sh/preview/39804.mp3");
        raw.put("covers",fields("card","https://assets.ppy.sh@localhost/a","list","http://assets.ppy.sh/b"));
        raw.put("preview_url","https://b.ppy.sh/preview/99.mp3");
        assert normalizeSet(raw).coverUrl.isEmpty()&&normalizeSet(raw).previewUrl.isEmpty();
        Params f=new Params();
        f.query="sky xyz";f.status="1";f.mode="3";f.genre="3";f.language="14";f.starsFrom=6f;f.bpmTo=181f;
        assert matchesFilters(s,f);
        f.mode="0";assert !matchesFilters(s,f);
        f.mode="1";assert !matchesFilters(s,f);
        f.mode="3";f.status="4";assert !matchesFilters(s,f);
        f.status="1";f.bpmTo=180f;assert !matchesFilters(s,f);
        f.bpmTo=null;f.query="other";assert !matchesFilters(s,f);
        f.query="#39804";
        assert search(f,url->{assert url.endsWith("/s/39804");return raw;}).items.size()==1;
        f.query="sky";f.amount=3;
        Map<String,Object> popular=new HashMap<>(raw);
        popular.put("id",4);popular.put("play_count",200);
        ResultSet result=search(f,url->{
            if(url.startsWith("https://osu.direct/"))throw new IOException("429");
            assert url.startsWith("https://catboy.best/")&&url.contains("limit=3");
            return fields("beatmapsets",Arrays.asList(raw,fields("id",5),popular));
        });
        assert result.fallback&&result.hasMore&&result.items.size()==2&&result.items.get(0).setId==4;
        assert search(f,url->fields("hits",Collections.singletonList(raw))).items.size()==1;
        // SayoBot normalization, empty status=-1, POST body, and fallback chain
        Map<String,Object> sayoRow=fields("sid",873811,"title","quaver","titleU","quaver ?","artist","dj TAKA",
            "artistU","","creator","Sotarks","approved",1,"modes",3,"play_count",106604577,"favourite_count",17044);
        BeatmapSet sayo=normalizeSayoSet(sayoRow);
        assert sayo!=null&&sayo.setId==873811&&sayo.title.equals("quaver")&&sayo.status.equals("ranked")&&sayo.modes==3;
        assert sayo.playCount==106604577L&&sayo.favouriteCount==17044L;
        assert sayo.coverUrl.equals("https://cdn.sayobot.cn:25225/beatmaps/873811/covers/cover.jpg");
        assert sayo.previewUrl.equals("https://cdn.sayobot.cn:25225/preview/873811.mp3");
        Map<String,Object> sayoInfo=fields("sid",39804,"title","FREEDOM DiVE","artist","xi","creator","Nakagawa-Kanon",
            "approved",2,"bpm",222.2,"favourite_count",10473,"genre",2,"language",5,"tags","xi",
            "bid_data",Arrays.asList(
                fields("bid",126645,"mode",0,"star",7.018,"length",258,"playcount",11220007),
                fields("bid",126646,"mode",0,"star",5.12,"length",240,"playcount",500)));
        BeatmapSet info=normalizeSayoInfo(sayoInfo);
        assert info!=null&&info.setId==39804&&info.bpm==222.2f&&info.lengthSeconds==258;
        assert info.playCount==11220507L&&info.starsMin==5.12f&&info.starsMax==7.018f&&info.beatmapStars.size()==2;
        String hotBody=buildSayoPostBody(new Params(),20,0);
        assert hotBody.contains("\"type\":\"hot\"")&&hotBody.contains("\"limit\":20");
        Params sp=new Params();sp.mirror="sayobot";sp.query="freedom \"dive\"";sp.mode="0";sp.status="1";
        String searchBody=buildSayoPostBody(sp,20,0);
        assert searchBody.contains("\"type\":\"search\"")&&searchBody.contains("\\\"dive\\\"")
            &&searchBody.contains("\"mode\":1")&&searchBody.contains("\"class\":1");
        ResultSet sayoEmpty=search(sp,url->fields("status",-1));
        assert sayoEmpty.mirrorUsed.equals("sayobot")&&!sayoEmpty.fallback&&sayoEmpty.items.isEmpty();
        ResultSet sayoOk=search(sp,url->fields("data",Collections.singletonList(sayoRow)));
        assert sayoOk.mirrorUsed.equals("sayobot")&&!sayoOk.fallback&&sayoOk.items.size()==1&&sayoOk.items.get(0).setId==873811;
        Params chain=new Params();chain.mirror="osudirect";chain.query="quaver";chain.amount=5;
        ResultSet third=search(chain,url->{
            if(url.startsWith("https://osu.direct/"))throw new IOException("timeout");
            if(url.startsWith("https://catboy.best/"))throw new IOException("HTTP 403");
            assert url.startsWith("https://api.sayobot.cn/");
            return fields("data",Collections.singletonList(sayoRow));
        });
        assert third.mirrorUsed.equals("sayobot")&&third.fallback&&third.items.size()==1;
        // Download mirror chain and redirect host allowlist
        List<String[]> mirrors=buildMirrorUrls(39804,true,"osudirect");
        assert mirrors.size()==5&&mirrors.get(0)[0].equals("osudirect")&&mirrors.get(0)[1].contains("?noVideo=1");
        assert mirrors.get(1)[0].equals("hinamizawa")&&mirrors.get(1)[1].endsWith("/39804n");
        assert mirrors.get(2)[0].equals("nerinyan")&&mirrors.get(2)[1].contains("?nv=1");
        assert mirrors.get(3)[0].equals("catboy")&&mirrors.get(3)[1].endsWith("/39804n");
        assert mirrors.get(4)[0].equals("sayobot")&&mirrors.get(4)[1].endsWith("/novideo/39804");
        List<String[]> fullMirrors=buildMirrorUrls(39804,false,"catboy");
        assert fullMirrors.size()==5&&fullMirrors.get(0)[0].equals("catboy")&&fullMirrors.get(0)[1].endsWith("/39804");
        assert fullMirrors.get(1)[0].equals("osudirect")&&!fullMirrors.get(1)[1].contains("noVideo");
        assert fullMirrors.get(4)[0].equals("sayobot")&&fullMirrors.get(4)[1].endsWith("/full/39804");
        List<String[]> sayoMirrors=buildMirrorUrls(39804,true,"sayobot");
        assert sayoMirrors.size()==5&&sayoMirrors.get(0)[0].equals("sayobot")&&sayoMirrors.get(0)[1].endsWith("/novideo/39804");
        assert allowedFetchHost("osu.direct")&&allowedFetchHost("catboy.best")&&allowedFetchHost("api.sayobot.cn")&&allowedFetchHost("cdn.sayobot.cn")&&allowedFetchHost("assets.ppy.sh");
        assert !allowedFetchHost("evil.com")&&!allowedFetchHost("not.sayobot.cn.evil.com");
        assert allowedDownloadHost("osu.direct")&&allowedDownloadHost("storage.osu.direct");
        assert allowedDownloadHost("mirror.hinamizawa.ai")&&allowedDownloadHost("api.nerinyan.moe");
        assert allowedDownloadHost("dl.nerinyan.moe")&&allowedDownloadHost("catboy.best");
        assert allowedDownloadHost("dl.sayobot.cn")&&allowedDownloadHost("txy1.sayobot.cn")&&allowedDownloadHost("tc1.sayobot.cn")&&allowedDownloadHost("cdn.sayobot.cn");
        assert !allowedDownloadHost("evil.com")&&!allowedDownloadHost("127.0.0.1")&&!allowedDownloadHost("notosu.direct");
        byte[] zip=HitsoundsTest.archive(false);
        File dir=Files.createTempDirectory("discover-test").toFile();
        try{
            Maps.ImportReport report=new Maps.ImportReport();
            report.expectedSetId=39804;
            assert Maps.archive(()->new ByteArrayInputStream(zip),dir,dir,null,report).isEmpty();
            assert dir.list().length==0;
            report.expectedSetId=42;
            report.starRatings=normalizeSet(fields("id",42,"beatmaps",Arrays.asList(
                fields("id",11,"difficulty_rating",7.125),fields("id",12,"difficulty_rating",5.2)))).beatmapStars;
            Maps.Track song=Maps.archive(()->new ByteArrayInputStream(zip),dir,dir,null,report).get(0);
            File hits=new File(dir,song.file+".hits");
            List<Hitsounds.Chart> charts=Hitsounds.read(hits,-2);
            assert charts.size()==2&&charts.get(0).mapId==11&&charts.get(0).stars==7.125f;
            assert charts.get(1).events.size()==6;
            report.starRatings.put(12,8.25f);
            assert Maps.archive(()->new ByteArrayInputStream(zip),dir,dir,null,report).get(0).file.equals(song.file);
            assert Hitsounds.readMeta(hits).get(0).mapId==12;
        }finally{
            for(File file:dir.listFiles())file.delete();
            dir.delete();
        }
        System.out.println("OnlineSearchTest passed");
    }
}
