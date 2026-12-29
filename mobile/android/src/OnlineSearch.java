package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.math.BigDecimal;
import java.net.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import java.util.regex.*;
import org.json.*;

final class OnlineSearch {
    static final String[] MIRRORS={"sayobot","osudirect","catboy"};
    static final String[] MODES={"osu","taiko","fruits","mania"};
    static final String[] STATUS={"graveyard","wip","pending","ranked","approved","qualified","loved"};
    static final String[] SORT={"play_count:desc","favourite_count:desc","ranked_date:desc","submitted_date:desc","bpm:desc","bpm:asc"};
    private static final String USER_AGENT="osu!wave/2.22 (https://github.com/tohrumeow/osu-wave)";
    private static final Pattern ID=Pattern.compile("(?:#?(\\d+)|https?://osu\\.ppy\\.sh/(?:beatmapsets|s)/(\\d+)/?(?:[?#][^\\s]*)?)",Pattern.CASE_INSENSITIVE);

    static String mirrorLabel(String id){
        if("sayobot".equals(id))return "SayoBot";
        if("catboy".equals(id))return "catboy.best";
        return "osu.direct";
    }

    static final class SearchCancel {
        final AtomicBoolean cancelled=new AtomicBoolean(false);
        private final AtomicReference<HttpURLConnection> active=new AtomicReference<>();
        void attach(HttpURLConnection c){
            active.set(c);
            if(cancelled.get()&&c!=null)disconnectQuiet(c);
        }
        void detach(HttpURLConnection c){active.compareAndSet(c,null);}
        boolean isCancelled(){return cancelled.get()||Thread.currentThread().isInterrupted();}
        void cancel(){
            cancelled.set(true);
            HttpURLConnection c=active.getAndSet(null);
            if(c!=null)disconnectQuiet(c);
        }
        private static void disconnectQuiet(HttpURLConnection c){
            try{c.disconnect();}catch(Throwable ignored){}
        }
    }

    static int parseSetId(String input){
        Matcher m=ID.matcher(input==null?"":input.trim());
        if(!m.matches())return 0;
        try{return Integer.parseInt(m.group(1)==null?m.group(2):m.group(1));}
        catch(NumberFormatException e){return 0;}
    }
    static final class Params implements Cloneable {
        String query="",mirror="osudirect",mode="",status="",sort=SORT[0],genre="",language="";
        Float bpmFrom,bpmTo,starsFrom,starsTo;
        int offset,amount=20;
        Params copy(){
            try{return (Params)clone();}catch(CloneNotSupportedException e){throw new AssertionError(e);}
        }
    }
    private static boolean category(String s){return s!=null&&s.matches("[1-9]|1[0-4]");}
    private static boolean valid(Float n){return n!=null&&Float.isFinite(n)&&n>=0;}
    private static void bound(List<String> out,String op,Float n){
        if(valid(n))out.add(op+new BigDecimal(n.toString()).stripTrailingZeros().toPlainString());
    }
    private static String keyword(Params p){
        return p.query==null?"":p.query.replaceAll("[\\[\\]\\p{Cntrl}]"," ").trim().replaceAll("\\s+"," ");
    }
    static String buildOsuDirectQuery(Params p){
        List<String> c=new ArrayList<>();
        if(category(p.genre))c.add("genre_id = "+p.genre);
        if(category(p.language))c.add("language_id = "+p.language);
        bound(c,"bpm >= ",p.bpmFrom);
        bound(c,"bpm <= ",p.bpmTo);
        bound(c,"beatmaps.difficulty_rating >= ",p.starsFrom);
        bound(c,"beatmaps.difficulty_rating <= ",p.starsTo);
        return ((c.isEmpty()?"":"["+String.join(" AND ",c)+"] ")+keyword(p)).trim();
    }
    static final class BeatmapSet {
        int setId,lengthSeconds,modes,genre,language;
        long playCount,favouriteCount,lastUpdate;
        float bpm,starsMin,starsMax;
        String title,titleUnicode,artist,artistUnicode,creator,status,coverUrl,previewUrl,rankedDate,submittedDate,tags;
        boolean downloadDisabled;
        final Map<Integer,Float> beatmapStars=new LinkedHashMap<>();
        final Map<Integer,Integer> difficultyModes=new HashMap<>();
    }
    // Keep Android JSON decoding at the transport boundary for host-side tests.
    private static Object decode(Object value) throws JSONException {
        if(value instanceof JSONObject){
            JSONObject obj=(JSONObject)value;
            Map<String,Object> out=new HashMap<>();
            for(Iterator<String> keys=obj.keys();keys.hasNext();){
                String k=keys.next();
                out.put(k,decode(obj.get(k)));
            }
            return out;
        }
        if(value instanceof JSONArray){
            JSONArray a=(JSONArray)value;
            List<Object> out=new ArrayList<>();
            for(int i=0;i<a.length();i++)out.add(decode(a.get(i)));
            return out;
        }
        return value==JSONObject.NULL?null:value;
    }
    static BeatmapSet normalizeSet(JSONObject raw){
        try{return normalizeSet(map(decode(raw)));}catch(JSONException e){return null;}
    }
    private static Map<?,?> map(Object o){return o instanceof Map?(Map<?,?>)o:Collections.emptyMap();}
    private static String str(Object o){return o instanceof String?((String)o).trim():"";}
    private static int integer(Object o,int fallback){
        try{return Integer.parseInt(String.valueOf(o));}catch(NumberFormatException e){return fallback;}
    }
    private static long count(Object o){
        try{return Math.max(0,Long.parseLong(String.valueOf(o)));}catch(NumberFormatException e){return 0;}
    }
    private static float decimal(Object o,float fallback){
        try{
            float f=Float.parseFloat(String.valueOf(o));
            return valid(f)?f:fallback;
        }catch(NumberFormatException e){return fallback;}
    }
    private static String media(Object value,int preview){
        String s=str(value);
        if(s.startsWith("//"))s="https:"+s;
        try{
            URI u=new URI(s);
            if(!"https".equalsIgnoreCase(u.getScheme())||u.getUserInfo()!=null)return "";
            String host=u.getHost();
            if(host==null)return "";
            host=host.toLowerCase(Locale.ROOT);
            int port=u.getPort();
            String path=u.getRawPath();
            if(path==null||!path.startsWith("/"))return "";
            if(preview>0){
                boolean validHost=("b.ppy.sh".equals(host)&&port==-1)
                    ||("cdn.sayobot.cn".equals(host)&&(port==-1||port==25225));
                if(validHost&&path.equals("/preview/"+preview+".mp3"))return s;
            }else{
                boolean validHost=("assets.ppy.sh".equals(host)&&port==-1)
                    ||("cdn.sayobot.cn".equals(host)&&(port==-1||port==25225));
                if(validHost)return s;
            }
        }catch(URISyntaxException ignored){}
        return "";
    }
    static BeatmapSet normalizeSet(Map<?,?> r){
        BeatmapSet s=new BeatmapSet();
        s.setId=integer(r.get("id"),0);
        if(s.setId<=0)return null;
        s.title=str(r.get("title"));
        s.titleUnicode=str(r.get("title_unicode"));
        s.artist=str(r.get("artist"));
        s.artistUnicode=str(r.get("artist_unicode"));
        s.creator=str(r.get("creator"));
        s.tags=str(r.get("tags"));
        s.rankedDate=str(r.get("ranked_date"));
        s.submittedDate=str(r.get("submitted_date"));
        int rank=integer(r.get("ranked"),-3);
        s.status=rank>=-2&&rank<=4?STATUS[rank+2]:str(r.get("status")).toLowerCase(Locale.ROOT);
        s.bpm=decimal(r.get("bpm"),0);
        s.genre=integer(r.get("genre_id"),integer(map(r.get("genre")).get("id"),0));
        s.language=integer(r.get("language_id"),integer(map(r.get("language")).get("id"),0));
        s.playCount=count(r.get("play_count"));
        s.favouriteCount=count(r.get("favourite_count"));
        s.downloadDisabled=Boolean.TRUE.equals(map(r.get("availability")).get("download_disabled"));
        s.previewUrl=media(r.get("preview_url"),s.setId);
        s.coverUrl="";
        for(String key:new String[]{"card","list","cover"}){
            s.coverUrl=media(map(r.get("covers")).get(key),0);
            if(!s.coverUrl.isEmpty())break;
        }
        Object maps=r.get("beatmaps");
        if(maps instanceof List)for(Object item:(List<?>)maps){
            Map<?,?> d=map(item);
            int id=integer(d.get("id"),0);
            int mode=integer(d.get("mode_int"),Arrays.asList(MODES).indexOf(d.get("mode")));
            if(mode>=0&&mode<4)s.modes|=1<<mode;
            s.lengthSeconds=Math.max(s.lengthSeconds,integer(d.get("total_length"),0));
            float rating=decimal(d.get("difficulty_rating"),-1);
            if(id<=0||rating<0)continue;
            s.starsMin=s.beatmapStars.isEmpty()?rating:Math.min(s.starsMin,rating);
            s.starsMax=Math.max(s.starsMax,rating);
            s.beatmapStars.put(id,rating);
            s.difficultyModes.put(id,mode);
        }
        return s;
    }
    private static boolean within(float n,Float low,Float high){
        return (!valid(low)||n>=low)&&(!valid(high)||n<=high);
    }
    static boolean matchesFilters(BeatmapSet s,Params p){
        int mode=integer(p.mode,-1),rank=integer(p.status,-3);
        if(s==null||rank>=-2&&rank<=4&&!STATUS[rank+2].equals(s.status)
            ||category(p.genre)&&integer(p.genre,0)!=s.genre||category(p.language)&&integer(p.language,0)!=s.language
            ||!within(s.bpm,p.bpmFrom,p.bpmTo)||mode>=0&&mode<4&&(s.modes&(1<<mode))==0)return false;
        int id=parseSetId(p.query);
        if(id>0){
            if(id!=s.setId)return false;
        }else{
            String haystack=String.join(" ",s.title,s.titleUnicode,s.artist,s.artistUnicode,s.creator,s.tags).toLowerCase(Locale.ROOT);
            for(String word:keyword(p).toLowerCase(Locale.ROOT).split(" "))if(!haystack.contains(word))return false;
        }
        if(!valid(p.starsFrom)&&!valid(p.starsTo))return true;
        for(Map.Entry<Integer,Float> e:s.beatmapStars.entrySet())
            if((mode<0||mode>3||s.difficultyModes.get(e.getKey())==mode)&&within(e.getValue(),p.starsFrom,p.starsTo))return true;
        return false;
    }
    static final class ResultSet {
        final List<BeatmapSet> items=new ArrayList<>();
        String mirrorUsed;
        boolean fallback,hasMore;
        int offset,nextOffset;
    }
    interface Http { Object get(String url) throws IOException; }
    interface Transport {
        Object get(String url) throws IOException;
        Object post(String url,String jsonBody) throws IOException;
    }
    static boolean allowedFetchHost(String host){
        if(host==null||host.isEmpty())return false;
        String lower=host.toLowerCase(Locale.ROOT);
        return Arrays.asList("osu.direct","catboy.best","api.sayobot.cn","cdn.sayobot.cn","assets.ppy.sh").contains(lower);
    }
    static ResultSet search(Params p)throws IOException{
        return search(p,(SearchCancel)null);
    }
    static ResultSet search(Params p,SearchCancel cancel)throws IOException{
        return search(p,new Transport(){
            public Object get(String url)throws IOException{
                return parseJson(fetch(url,4*1024*1024,cancel));
            }
            public Object post(String url,String jsonBody)throws IOException{
                return parseJson(postJson(url,jsonBody,4*1024*1024,cancel));
            }
        },cancel,true);
    }
    private static Object parseJson(byte[] bytes)throws IOException{
        try{return decode(new JSONTokener(new String(bytes,"UTF-8")).nextValue());}
        catch(JSONException e){throw new IOException("JSON error: "+e.getMessage(),e);}
    }
    static byte[] fetch(String url,int limit)throws IOException{
        return fetch(url,limit,null);
    }
    static byte[] fetch(String url,int limit,SearchCancel cancel)throws IOException{
        return requestBytes("GET",url,null,limit,cancel);
    }
    static byte[] postJson(String url,String jsonBody,int limit,SearchCancel cancel)throws IOException{
        return requestBytes("POST",url,jsonBody,limit,cancel);
    }
    private static byte[] requestBytes(String startMethod,String startUrl,String body,int limit,SearchCancel cancel)throws IOException{
        String current=startUrl;
        String method=startMethod;
        for(int hop=0;hop<=3;hop++){
            if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted())throw new InterruptedIOException("cancelled");
            URL target=new URL(current);
            String host=target.getHost();
            if(!"https".equalsIgnoreCase(target.getProtocol())||target.getUserInfo()!=null||!allowedFetchHost(host))
                throw new IOException("blocked host: "+host);
            HttpURLConnection c=(HttpURLConnection)target.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setRequestMethod(method);
            c.setRequestProperty("User-Agent",USER_AGENT);
            c.setRequestProperty("Accept","application/json, */*");
            c.setConnectTimeout(6000);
            c.setReadTimeout(10000);
            if(cancel!=null)cancel.attach(c);
            try{
                if("POST".equals(method)&&body!=null){
                    byte[] payload=body.getBytes("UTF-8");
                    c.setDoOutput(true);
                    c.setRequestProperty("Content-Type","application/json; charset=UTF-8");
                    c.setFixedLengthStreamingMode(payload.length);
                    try(OutputStream os=c.getOutputStream()){os.write(payload);}
                }
                int code=c.getResponseCode();
                if(code==301||code==302||code==303||code==307||code==308){
                    String loc=c.getHeaderField("Location");
                    if(loc==null||loc.isEmpty())throw new IOException("empty redirect");
                    URL next=new URL(target,loc);
                    if(!"https".equalsIgnoreCase(next.getProtocol())||next.getUserInfo()!=null||!allowedFetchHost(next.getHost()))
                        throw new IOException("blocked redirect: "+next.getHost());
                    current=next.toString();
                    if(code==301||code==302||code==303){method="GET";body=null;}
                    continue;
                }
                if(code!=200)throw new IOException("HTTP "+code);
                if(c.getContentLengthLong()>limit)throw new IOException("size limit");
                try(InputStream in=c.getInputStream()){
                    ByteArrayOutputStream out=new ByteArrayOutputStream();
                    byte[] buf=new byte[16384];
                    for(int n;(n=in.read(buf))!=-1;){
                        if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted())throw new InterruptedIOException("cancelled");
                        if(n>limit-out.size())throw new IOException("size limit");
                        out.write(buf,0,n);
                    }
                    return out.toByteArray();
                }
            }finally{
                if(cancel!=null)cancel.detach(c);
                try{c.disconnect();}catch(Throwable ignored){}
            }
        }
        throw new IOException("too many redirects");
    }
    private static String jsonString(String s){
        StringBuilder sb=new StringBuilder("\"");
        if(s!=null)for(int i=0;i<s.length();i++){
            char ch=s.charAt(i);
            switch(ch){
                case '\\':sb.append("\\\\");break;
                case '"':sb.append("\\\"");break;
                case '\b':sb.append("\\b");break;
                case '\f':sb.append("\\f");break;
                case '\n':sb.append("\\n");break;
                case '\r':sb.append("\\r");break;
                case '\t':sb.append("\\t");break;
                default:
                    if(ch<0x20)sb.append(String.format(Locale.ROOT,"\\u%04x",(int)ch));
                    else sb.append(ch);
            }
        }
        return sb.append('"').toString();
    }
    private static int sayoClass(String status){
        if("1".equals(status)||"2".equals(status))return 1;
        if("3".equals(status))return 2;
        if("4".equals(status))return 4;
        if("0".equals(status)||"-1".equals(status))return 8;
        if("-2".equals(status))return 16;
        return 0;
    }
    private static boolean hasExtraFilters(Params p){
        return category(p.genre)||category(p.language)||valid(p.bpmFrom)||valid(p.bpmTo)||valid(p.starsFrom)||valid(p.starsTo);
    }
    private static int sayoType(Params p,String kw,boolean hasMode,boolean hasStatus){
        String sort=Arrays.asList(SORT).contains(p.sort)?p.sort:SORT[0];
        boolean noKw=kw.isEmpty()&&!hasExtraFilters(p);
        boolean hotCompatible=noKw&&(p.mode==null||p.mode.isEmpty()||"0".equals(p.mode))
            &&(p.status==null||p.status.isEmpty()||"1".equals(p.status)||"2".equals(p.status));
        if(hotCompatible&&("play_count:desc".equals(sort)||"favourite_count:desc".equals(sort)))return 1;
        if(noKw&&!hasMode&&!hasStatus&&("ranked_date:desc".equals(sort)||"submitted_date:desc".equals(sort)))return 2;
        return 4;
    }
    static String buildSayoPostBody(Params p,int amount,int offset){
        int id=parseSetId(p.query);
        String kw=id>0?String.valueOf(id):keyword(p);
        boolean hasMode=p.mode!=null&&p.mode.matches("[0-3]");
        boolean hasStatus=p.status!=null&&p.status.matches("-[12]|[0-4]");
        StringBuilder sb=new StringBuilder();
        sb.append("{\"cmd\":\"beatmaplist\",\"limit\":").append(amount).append(",\"offset\":").append(offset);
        int type=sayoType(p,kw,hasMode,hasStatus);
        if(type!=4){
            sb.append(",\"type\":\"").append(type==1?"hot":"new").append("\"");
        }else{
            sb.append(",\"type\":\"search\",\"keyword\":").append(jsonString(kw));
            if(hasMode)sb.append(",\"mode\":").append(1<<Integer.parseInt(p.mode));
            if(hasStatus){
                int cls=sayoClass(p.status);
                if(cls>0)sb.append(",\"class\":").append(cls);
            }
        }
        return sb.append("}").toString();
    }
    private static String buildSayoGetUrl(Params p,int amount,int offset)throws UnsupportedEncodingException{
        int id=parseSetId(p.query);
        String kw=id>0?String.valueOf(id):keyword(p);
        boolean hasMode=p.mode!=null&&p.mode.matches("[0-3]");
        boolean hasStatus=p.status!=null&&p.status.matches("-[12]|[0-4]");
        int type=sayoType(p,kw,hasMode,hasStatus);
        if(type!=4){
            return "https://api.sayobot.cn/beatmaplist?0="+amount+"&1="+offset+"&2="+type;
        }
        StringBuilder url=new StringBuilder("https://api.sayobot.cn/beatmaplist?0=").append(amount)
            .append("&1=").append(offset).append("&2=4&3=").append(URLEncoder.encode(kw,"UTF-8").replace("+","%20"));
        if(hasMode)url.append("&4=").append(1<<Integer.parseInt(p.mode));
        if(hasStatus){
            int cls=sayoClass(p.status);
            if(cls>0)url.append("&5=").append(cls);
        }
        return url.toString();
    }
    static BeatmapSet normalizeSayoSet(Map<?,?> r){
        BeatmapSet s=new BeatmapSet();
        s.setId=integer(r.get("sid"),0);
        if(s.setId<=0)return null;
        s.title=str(r.get("title"));
        s.titleUnicode=str(r.get("titleU"));
        s.artist=str(r.get("artist"));
        s.artistUnicode=str(r.get("artistU"));
        s.creator=str(r.get("creator"));
        s.tags="";
        s.rankedDate="";
        s.submittedDate="";
        int approved=integer(r.get("approved"),-3);
        s.status=approved>=-2&&approved<=4?STATUS[approved+2]:"";
        s.lastUpdate=count(r.get("lastupdate"));
        s.modes=integer(r.get("modes"),0)&15;
        s.bpm=decimal(r.get("bpm"),0);
        s.playCount=count(r.get("play_count"));
        s.favouriteCount=count(r.get("favourite_count"));
        s.coverUrl="https://cdn.sayobot.cn:25225/beatmaps/"+s.setId+"/covers/cover.jpg";
        s.previewUrl="https://cdn.sayobot.cn:25225/preview/"+s.setId+".mp3";
        return s;
    }
    static BeatmapSet lookupSetMeta(int setId,String preferredMirror){
        if(setId<=0)return null;
        boolean sayo="sayobot".equals(preferredMirror);
        for(int i=0;i<2;i++,sayo=!sayo){
            try{
                if(i>0)Thread.sleep(150);
                String url=(sayo?"https://api.sayobot.cn/v2/beatmapinfo?K=":"https://osu.direct/api/v2/s/")+setId;
                Map<?,?> obj=map(parseJson(fetch(url,4*1024*1024,null)));
                BeatmapSet meta=sayo?normalizeSayoInfo(map(obj.get("data"))):normalizeSet(obj);
                if(meta!=null&&meta.setId==setId&&(!meta.title.isEmpty()||!meta.artist.isEmpty()))return meta;
            }catch(InterruptedException ignored){
                Thread.currentThread().interrupt();
                return null;
            }catch(IOException|RuntimeException ignored){}
        }
        return null;
    }
    static BeatmapSet normalizeSayoInfo(Map<?,?> data){
        BeatmapSet s=normalizeSayoSet(data);
        if(s==null)return null;
        s.tags=str(data.get("tags"));
        s.genre=integer(data.get("genre"),0);
        s.language=integer(data.get("language"),0);
        Object bids=data.get("bid_data");
        long totalPlay=0;
        if(bids instanceof List)for(Object item:(List<?>)bids){
            Map<?,?> d=map(item);
            int id=integer(d.get("bid"),0);
            int mode=integer(d.get("mode"),-1);
            if(mode>=0&&mode<4)s.modes|=1<<mode;
            s.lengthSeconds=Math.max(s.lengthSeconds,integer(d.get("length"),0));
            totalPlay+=count(d.get("playcount"));
            float rating=decimal(d.get("star"),-1);
            if(id<=0||rating<0)continue;
            s.starsMin=s.beatmapStars.isEmpty()?rating:Math.min(s.starsMin,rating);
            s.starsMax=Math.max(s.starsMax,rating);
            s.beatmapStars.put(id,rating);
            s.difficultyModes.put(id,mode);
        }
        if(totalPlay>0&&s.playCount==0)s.playCount=totalPlay;
        return s;
    }
    private static String shortError(Throwable e){
        if(e instanceof SocketTimeoutException)return "timeout";
        if(e instanceof UnknownHostException)return "DNS error";
        if(e instanceof InterruptedIOException)return "cancelled";
        String msg=e.getMessage();
        if(msg!=null&&!msg.trim().isEmpty())return msg.trim().length()>80?msg.trim().substring(0,80):msg.trim();
        return e.getClass().getSimpleName();
    }
    static ResultSet search(Params p,Http http)throws IOException{
        return search(p,new Transport(){
            public Object get(String url)throws IOException{return http.get(url);}
            public Object post(String url,String jsonBody)throws IOException{return http.get(url);}
        },null,false);
    }
    private static ResultSet search(Params p,Transport transport,SearchCancel cancel,boolean usePost)throws IOException{
        int id=parseSetId(p.query);
        String preferred=Arrays.asList(MIRRORS).contains(p.mirror)?p.mirror:"osudirect";
        if(id>0&&p.offset<=0){
            String[] lookupOrder="sayobot".equals(preferred)?new String[]{"sayobot","osudirect"}:new String[]{"osudirect","sayobot"};
            for(String src:lookupOrder){
                if(cancel!=null&&cancel.isCancelled())throw new InterruptedIOException("cancelled");
                try{
                    if("sayobot".equals(src)){
                        Map<?,?> obj=map(transport.get("https://api.sayobot.cn/v2/beatmapinfo?K="+id));
                        BeatmapSet s=normalizeSayoInfo(map(obj.get("data")));
                        if(s!=null&&s.setId==id){
                            ResultSet result=new ResultSet();
                            result.mirrorUsed="sayobot";
                            result.fallback=!"sayobot".equals(preferred);
                            result.items.add(s);
                            return result;
                        }
                    }else{
                        BeatmapSet s=normalizeSet(map(transport.get("https://osu.direct/api/v2/s/"+id)));
                        if(s!=null&&s.setId==id){
                            ResultSet result=new ResultSet();
                            result.mirrorUsed="osudirect";
                            result.fallback="sayobot".equals(preferred);
                            result.items.add(s);
                            return result;
                        }
                    }
                }catch(InterruptedIOException stop){throw stop;}
                catch(IOException ignored){}
            }
        }
        String[] order="sayobot".equals(preferred)?new String[]{"sayobot","osudirect","catboy"}:
            "catboy".equals(preferred)?new String[]{"catboy","sayobot","osudirect"}:
            new String[]{"osudirect","catboy","sayobot"};
        StringBuilder errors=new StringBuilder();
        for(String mirror:order){
            if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted())throw new InterruptedIOException("cancelled");
            try{
                if("sayobot".equals(mirror))return pageSayo(p,transport,cancel,usePost,preferred);
                return page(p,transport,cancel,"catboy".equals(mirror),preferred);
            }catch(InterruptedIOException stop){
                throw stop;
            }catch(IOException err){
                if(errors.length()>0)errors.append("; ");
                errors.append(mirrorLabel(mirror)).append(": ").append(shortError(err));
            }
        }
        throw new IOException(errors.length()>0?errors.toString():"all mirrors failed");
    }
    private static ResultSet pageSayo(Params p,Transport transport,SearchCancel cancel,boolean usePost,String preferred)throws IOException{
        if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted())throw new InterruptedIOException("cancelled");
        int amount=Math.min(100,Math.max(1,p.amount)),offset=Math.max(0,p.offset);
        int id=parseSetId(p.query);
        Object body=usePost
            ?transport.post("https://api.sayobot.cn/?post",buildSayoPostBody(p,amount,offset))
            :transport.get(buildSayoGetUrl(p,amount,offset));
        Map<?,?> obj=map(body);
        Object data=obj.get("data");
        if(!(data instanceof List)){
            if(integer(obj.get("status"),0)==-1){
                ResultSet empty=new ResultSet();
                empty.mirrorUsed="sayobot";
                empty.fallback=!"sayobot".equals(preferred);
                empty.offset=offset;
                empty.hasMore=false;
                return empty;
            }
            throw new IOException("invalid response");
        }
        List<?> rows=(List<?>)data;
        ResultSet result=new ResultSet();
        result.mirrorUsed="sayobot";
        result.fallback=!"sayobot".equals(preferred);
        result.offset=offset;
        int endId=integer(obj.get("endid"),-1);
        result.nextOffset=endId>offset?endId:offset+rows.size();
        result.hasMore=(endId>offset||endId<0)&&rows.size()>=amount;
        int reqMode=integer(p.mode,-1),reqRank=integer(p.status,-3);
        for(Object row:rows){
            BeatmapSet s=normalizeSayoSet(map(row));
            if(s==null||id>0&&s.setId!=id)continue;
            if(reqMode>=0&&reqMode<4&&(s.modes&(1<<reqMode))==0)continue;
            if(reqRank>=-2&&reqRank<=4&&!STATUS[reqRank+2].equals(s.status))continue;
            result.items.add(s);
        }
        String sort=Arrays.asList(SORT).contains(p.sort)?p.sort:SORT[0];
        result.items.sort((a,b)->{
            int cmp;
            switch(sort){
                case "favourite_count:desc":
                    cmp=Long.compare(b.favouriteCount,a.favouriteCount);
                    break;
                case "ranked_date:desc":
                    cmp=Long.compare(b.lastUpdate,a.lastUpdate);
                    return cmp!=0?cmp:Integer.compare(b.setId,a.setId);
                case "submitted_date:desc":return Integer.compare(b.setId,a.setId);
                case "bpm:asc":
                    if((a.bpm>0)!=(b.bpm>0))return a.bpm>0?-1:1;
                    cmp=Float.compare(a.bpm,b.bpm);
                    break;
                case "bpm:desc":
                    cmp=Float.compare(b.bpm,a.bpm);
                    break;
                default:
                    cmp=Long.compare(b.playCount,a.playCount);
                    return cmp!=0?cmp:Integer.compare(b.setId,a.setId);
            }
            return cmp!=0?cmp:Long.compare(b.playCount,a.playCount);
        });
        return result;
    }
    private static ResultSet page(Params p,Transport transport,SearchCancel cancel,boolean cat,String preferred)throws IOException{
        if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted())throw new InterruptedIOException("cancelled");
        int amount=Math.min(101,Math.max(1,p.amount)),offset=Math.max(0,p.offset);
        String sort=Arrays.asList(SORT).contains(p.sort)?p.sort:SORT[0];
        String url=cat?"https://catboy.best/api/v2/search?query=":"https://osu.direct/api/v2/search?q=";
        int id=parseSetId(p.query);
        url+=URLEncoder.encode(id>0?""+id:cat?keyword(p):buildOsuDirectQuery(p),"UTF-8")
            +(cat?"&limit=":"&amount=")+amount+"&offset="+offset;
        if(!cat)url+="&sort="+URLEncoder.encode(sort,"UTF-8");
        if(p.mode!=null&&p.mode.matches("[0-3]"))url+="&mode="+p.mode;
        if(p.status!=null&&p.status.matches("-[12]|[0-4]"))url+="&status="+p.status;
        Object body=transport.get(url);
        if(body instanceof Map){
            Map<?,?> obj=map(body);
            body=obj.containsKey("beatmapsets")?obj.get("beatmapsets"):obj.get("hits");
        }
        if(!(body instanceof List))throw new IOException("invalid response");
        List<?> rows=(List<?>)body;
        String used=cat?"catboy":"osudirect";
        ResultSet result=new ResultSet();
        result.mirrorUsed=used;
        result.fallback=!used.equals(preferred);
        result.offset=offset;
        result.nextOffset=offset+rows.size();
        result.hasMore=rows.size()>=amount;
        for(Object row:rows){
            BeatmapSet s=normalizeSet(map(row));
            if(s!=null&&(!cat||matchesFilters(s,p)))result.items.add(s);
        }
        if(cat)result.items.sort((a,b)->{
            switch(sort){
                case "favourite_count:desc":return Long.compare(b.favouriteCount,a.favouriteCount);
                case "ranked_date:desc":return b.rankedDate.compareTo(a.rankedDate);
                case "submitted_date:desc":return b.submittedDate.compareTo(a.submittedDate);
                case "bpm:asc":return Float.compare(a.bpm,b.bpm);
                case "bpm:desc":return Float.compare(b.bpm,a.bpm);
                default:return Long.compare(b.playCount,a.playCount);
            }
        });
        return result;
    }

    static final long MAX_DOWNLOAD_BYTES=256L*1024*1024;
    private static final String[] DOWNLOAD_HOSTS={
        "osu.direct","storage.osu.direct","mirror.hinamizawa.ai",
        "api.nerinyan.moe","dl.nerinyan.moe","catboy.best",
        "dl.sayobot.cn","txy1.sayobot.cn","cdn.sayobot.cn"
    };
    private static final String[] DOWNLOAD_SUFFIXES={
        ".osu.direct",".nerinyan.moe",".catboy.best",".hinamizawa.ai",".sayobot.cn",".ppy.sh"
    };

    interface ProgressListener {
        void onProgress(long bytes,long total,String mirror);
    }

    static boolean allowedDownloadHost(String host){
        if(host==null||host.isEmpty())return false;
        String lower=host.toLowerCase(Locale.ROOT);
        for(String h:DOWNLOAD_HOSTS)if(h.equals(lower))return true;
        for(String suffix:DOWNLOAD_SUFFIXES)if(lower.endsWith(suffix)&&lower.length()>suffix.length())return true;
        return false;
    }

    static List<String[]> buildMirrorUrls(int setId,boolean noVideo,String preferredMirror){
        List<String[]> list=new ArrayList<>();
        if(setId<=0)return list;
        String nvSuffix=noVideo?"n":"";
        String[] sayo=new String[]{"sayobot","https://dl.sayobot.cn/beatmaps/download/"+(noVideo?"novideo/":"full/")+setId};
        String[] osu=new String[]{"osudirect","https://osu.direct/api/d/"+setId+(noVideo?"?noVideo=1":"")};
        String[] hina=new String[]{"hinamizawa","https://mirror.hinamizawa.ai/api/v1/hinai/d/"+setId+nvSuffix};
        String[] neri=new String[]{"nerinyan","https://api.nerinyan.moe/d/"+setId+(noVideo?"?nv=1":"")};
        String[] cat=new String[]{"catboy","https://catboy.best/d/"+setId+nvSuffix};
        if("sayobot".equals(preferredMirror)){
            list.add(sayo);list.add(osu);list.add(hina);list.add(neri);list.add(cat);
        }else if("catboy".equals(preferredMirror)){
            list.add(cat);list.add(osu);list.add(hina);list.add(neri);list.add(sayo);
        }else{
            list.add(osu);list.add(hina);list.add(neri);list.add(cat);list.add(sayo);
        }
        return list;
    }

    private static HttpURLConnection openDownload(String startUrl,SearchCancel cancel)throws IOException{
        String current=startUrl;
        for(int hop=0;hop<=5;hop++){
            if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted())throw new InterruptedIOException("cancelled");
            URL u=new URL(current);
            if(!"https".equalsIgnoreCase(u.getProtocol())||u.getUserInfo()!=null||!allowedDownloadHost(u.getHost()))
                throw new IOException("blocked host: "+u.getHost());
            HttpURLConnection c=(HttpURLConnection)u.openConnection();
            c.setInstanceFollowRedirects(false);
            c.setUseCaches(false);
            c.setRequestProperty("User-Agent","osu!wave/2.22");
            c.setConnectTimeout(10000);
            c.setReadTimeout(25000);
            if(cancel!=null)cancel.attach(c);
            int code;
            try{
                code=c.getResponseCode();
            }catch(IOException err){
                if(cancel!=null)cancel.detach(c);
                try{c.disconnect();}catch(Throwable ignored){}
                throw err;
            }
            if(code==301||code==302||code==303||code==307||code==308){
                String loc=c.getHeaderField("Location");
                if(cancel!=null)cancel.detach(c);
                try{c.disconnect();}catch(Throwable ignored){}
                if(loc==null||loc.isEmpty())throw new IOException("empty redirect");
                URL next=new URL(u,loc);
                if(!"https".equalsIgnoreCase(next.getProtocol())||next.getUserInfo()!=null||!allowedDownloadHost(next.getHost()))
                    throw new IOException("blocked redirect: "+next.getHost());
                current=next.toString();
                continue;
            }
            if(code!=200){
                if(cancel!=null)cancel.detach(c);
                try{c.disconnect();}catch(Throwable ignored){}
                throw new IOException("HTTP "+code);
            }
            long len=c.getContentLengthLong();
            if(len>MAX_DOWNLOAD_BYTES){
                if(cancel!=null)cancel.detach(c);
                try{c.disconnect();}catch(Throwable ignored){}
                throw new IOException("size limit");
            }
            return c;
        }
        throw new IOException("too many redirects");
    }

    static String downloadOsz(int setId,boolean noVideo,String preferredMirror,File tempFile,
                              ProgressListener listener,AtomicBoolean cancelled)throws IOException{
        SearchCancel cancel=null;
        if(cancelled!=null){
            cancel=new SearchCancel();
            if(cancelled.get())cancel.cancel();
        }
        return downloadOsz(setId,noVideo,preferredMirror,tempFile,listener,cancel);
    }

    static String downloadOsz(int setId,boolean noVideo,String preferredMirror,File tempFile,
                              ProgressListener listener,SearchCancel cancel)throws IOException{
        if(setId<=0)throw new IOException("invalid setId");
        IOException last=null;
        for(String[] entry:buildMirrorUrls(setId,noVideo,preferredMirror)){
            if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted()){
                tempFile.delete();
                throw new InterruptedIOException("cancelled");
            }
            String name=entry[0],url=entry[1];
            HttpURLConnection conn=null;
            try{
                conn=openDownload(url,cancel);
                long total=Math.max(0,conn.getContentLengthLong());
                long written=0,lastTick=0;
                if(listener!=null)listener.onProgress(0,total,name);
                try(InputStream in=conn.getInputStream();OutputStream out=new FileOutputStream(tempFile)){
                    byte[] buf=new byte[32768];
                    for(int n;(n=in.read(buf))!=-1;){
                        if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted())throw new InterruptedIOException("cancelled");
                        written+=n;
                        if(written>MAX_DOWNLOAD_BYTES)throw new IOException("size limit");
                        out.write(buf,0,n);
                        long now=System.currentTimeMillis();
                        if(listener!=null&&now-lastTick>=150){
                            lastTick=now;
                            listener.onProgress(written,total,name);
                        }
                    }
                }
                if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted()){
                    tempFile.delete();
                    throw new InterruptedIOException("cancelled");
                }
                if(written<22)throw new IOException("empty archive");
                if(listener!=null)listener.onProgress(written,total>0?total:written,name);
                return name;
            }catch(InterruptedIOException stop){
                tempFile.delete();
                throw stop;
            }catch(IOException err){
                tempFile.delete();
                if(cancel!=null&&cancel.isCancelled()||Thread.currentThread().isInterrupted())throw new InterruptedIOException("cancelled");
                last=err;
            }finally{
                if(cancel!=null)cancel.detach(conn);
                if(conn!=null)try{conn.disconnect();}catch(Throwable ignored){}
            }
        }
        throw last!=null?last:new IOException("all mirrors failed");
    }
}
