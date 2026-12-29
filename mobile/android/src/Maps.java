package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.zip.*;

// Pure Java so the exact same import code runs in the APK and the host tests.
final class Maps {
    static final int MB = 1024 * 1024;
    static final long RESERVE = 8L * MB;
    static final class LowSpace extends IOException {}

    static final class FolderSize {
        long total, largest;
        boolean unknown;
        void add(long size, boolean archive) {
            if (size <= 0 || size > 256L*MB) { unknown = true; return; }
            total += size;
            if (archive) largest = Math.max(largest,size);
        }
        long estimate() { return unknown || total==0 ? 0 : total + largest + RESERVE; }
    }

    static String archiveStamp(String id, long size, long modified) {
        return id == null || size <= 0 || modified <= 0 ? null : modified+":"+size+":"+id;
    }

    static void cleanParts(File folder, boolean cache) {
        File[] parts = folder.listFiles((dir,name) -> name.matches(cache
            ? "(?:wave-[0-9]+[.]zip|discover-[0-9]+-[0-9-]+[.]osz)" : "(wave|cover)-[0-9]+[.]part"));
        if (parts != null) for (File part : parts) if (part.isFile()) part.delete();
    }
    interface Source { InputStream open() throws IOException; }
    interface ColorReader {
        int read(Source source, File dest);
        default int original(Source source,File dest){return read(source,dest);}
    }
    private static final java.util.regex.Pattern COVER = java.util.regex.Pattern.compile(
        "^(?:0|Background),\\s*0,\\s*\"([^\"]+\\.(?:png|jpe?g|webp))\"",java.util.regex.Pattern.CASE_INSENSITIVE);

    static String officialPage(int set){
        return "https://osu.ppy.sh/beatmapsets"+(set>0?"/"+set:"");
    }
    static int compareByAdded(Track a, Track b, boolean newestFirst) {
        int cmp = Long.compare(a.addedAt, b.addedAt);
        if (cmp == 0) cmp = Long.compare(a.addedOrder, b.addedOrder);
        if (cmp != 0) return newestFirst ? -cmp : cmp;
        return a.title.compareToIgnoreCase(b.title);
    }

    static final class Track {
        String title, artist, file;
        String titleRoman = "", artistRoman = "";
        long addedAt, addedOrder;
        // A catalog entry has a stable preference key but never a local audio file.
        boolean remote;
        String mirrorHash;
        boolean mirrorOnline;
        int mirrorSet,mirrorMap,mirrorSize;
        int modes;
        String chartLabel;
        volatile byte[] waveform;
        int tint;
        final Map<Integer, Set<Integer>> ids = new LinkedHashMap<>();
        Track(String title, String artist, String file) {
            this.title = title;
            this.artist = artist;
            this.file = file;
        }
        void add(int set, int map) {
            if (set > 0) ids.computeIfAbsent(set, k -> new LinkedHashSet<>()).add(Math.max(0, map));
        }
    }

    static int number(String value) {
        try { return Integer.parseInt(value); }
        catch (NumberFormatException e) { return 0; }
    }

    static String key(String path) {
        String s = path.trim().replace('\\','/').toLowerCase(Locale.ROOT);
        if (s.length() > 512 || s.contains(":") || s.startsWith("/") || s.indexOf(0) >= 0) return "";
        for (String part : s.split("/")) if (part.equals("..") || part.equals(".")) return "";
        return s;
    }

    static long copy(InputStream input, OutputStream output, int limit) throws IOException {
        return copy(input,output,limit,Long.MAX_VALUE);
    }

    static long copy(InputStream input, OutputStream output, int limit, long usable) throws IOException {
        byte[] buffer = new byte[32768];
        long count = 0;
        for (int n; (n = input.read(buffer)) != -1;) {
            if ((count += n) > limit) throw new IOException("Size limit");
            if (count + RESERVE > usable) throw new LowSpace();
            output.write(buffer, 0, n);
        }
        return count;
    }

    static String text(Source source, int limit) throws IOException {
        try (InputStream input = source.open()) {
            ByteArrayOutputStream data = new ByteArrayOutputStream();
            copy(input, data, limit);
            return new String(data.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    // Never let one long line in a malformed chart allocate the whole archive.
    static final class Limited extends FilterInputStream {
        int left;
        Limited(InputStream input,int limit){super(input);left=limit;}
        public int read(byte[] b,int off,int len)throws IOException{
            int n=super.read(b,off,Math.min(len,left+1));
            if(n>0&&(left-=n)<0)throw new IOException("Size limit");
            return n;
        }
        public int read()throws IOException{
            int n=super.read();
            if(n>=0&&--left<0)throw new IOException("Size limit");
            return n;
        }
    }
    static Map<String,String> metadata(Source source) throws IOException {
        try(InputStream input=source.open();BufferedReader reader=new BufferedReader(
            new InputStreamReader(new Limited(input,8*MB),StandardCharsets.UTF_8))){
            return metadata(reader);
        }
    }
    static Map<String,String> metadata(BufferedReader lines) throws IOException {
        Map<String,String> fields = new HashMap<>();
        boolean reading = false, events = false, timing=false;
        int size=0;
        for (String line; (line = lines.readLine()) != null;) {
            if((size+=line.length()+1)>8*MB)throw new IOException("Metadata limit");
            String s = line.trim();
            if (s.startsWith("[")) {
                reading = s.equals("[General]") || s.equals("[Metadata]");
                events = s.equals("[Events]");timing=s.equals("[TimingPoints]");
                if (s.equals("[HitObjects]")) break;
            }
            if(timing&&!fields.containsKey("BPM")&&s.length()<512){
                String[] parts=s.split(",");
                if(parts.length>=2&&(parts.length<7||parts[6].trim().equals("1")))try{
                    double bpm=60000/Double.parseDouble(parts[1]);
                    if(bpm>=1&&bpm<10000)fields.put("BPM",String.valueOf(Math.round(bpm)));
                }catch(NumberFormatException ignored){}
            }
            if (events && s.length() <= 1024 && !fields.containsKey("cover")) {
                java.util.regex.Matcher m = COVER.matcher(s);
                if (m.find()) fields.put("cover",key(m.group(1)));
            }
            int split = s.indexOf(':');
            if (!reading || split <= 0 || s.length() > 1024) continue;
            String name = s.substring(0, split).trim();
            if (Arrays.asList("AudioFilename","Title","Artist","TitleUnicode","ArtistUnicode",
                    "BeatmapID","BeatmapSetID","WaveCompact","Version","Mode").contains(name))
                fields.put(name, s.substring(split+1).trim());
        }
        return fields;
    }

    private static String label(Map<String,String> data, String key) {
        String value = data.getOrDefault(key+"Unicode", "");
        if (value.isEmpty()) value = data.getOrDefault(key,"");
        return value.isEmpty() ? "?" : value;
    }

    // Only the referenced audio is copied. Archive paths never become device paths.
    static List<Track> charts(Map<String,Source> files, File dir, ColorReader colors, ImportReport report) throws IOException {
        Map<String, Track> found = new LinkedHashMap<>();
        Map<String,List<ChartSource>> grouped=new LinkedHashMap<>();
        Set<String> attempted = new HashSet<>();
        for (Map.Entry<String,Source> entry : files.entrySet()) {
            String path = entry.getKey();
            if (!path.endsWith(".osu")) continue;
            Map<String,String> data;
            try{data=metadata(entry.getValue());}catch(IOException|RuntimeException bad){continue;}
            String name = key(data.getOrDefault("AudioFilename","").replaceAll("^\"|\"$",""));
            if (!name.matches(".+\\.(mp3|ogg|wav|m4a|flac|opus|aac)")) continue;
            String prefix = path.substring(0, path.lastIndexOf('/')+1);
            String audio = prefix + name;
            Source source = files.get(audio);
            if (source == null) continue;
            int set = number(data.get("BeatmapSetID")), map = number(data.get("BeatmapID"));
            if (report.expectedSetId>0 && set!=report.expectedSetId) continue;
            String titleRoman = data.getOrDefault("Title","").trim();
            String artistRoman = data.getOrDefault("Artist","").trim();
            if ("1".equals(data.get("WaveCompact")) && report.existing != null && set>0 && map>0) {
                Track local = report.existing.lookup.get(set+"/"+map);
                if (local!=null && new File(dir,local.file).isFile()) {
                    report.alreadyLocal = true;
                    if (!titleRoman.isEmpty() || !artistRoman.isEmpty()) {
                        String[] names = report.romanUpdates.computeIfAbsent(local.file,k->new String[]{"",""});
                        if (names[0].isEmpty()) names[0]=titleRoman;
                        if (names[1].isEmpty()) names[1]=artistRoman;
                    }
                    if (!new File(dir,local.file+".hits").isFile() || report.starRatings != null
                            || hasCandidateSamples(files,prefix,audio))
                        grouped.computeIfAbsent(local.file,k->new ArrayList<>()).add(new ChartSource(entry.getValue(),prefix,audio));
                    continue;
                }
            }
            Track track = found.get(audio);
            if (track == null) {
                String stored;
                try { stored = save(source, dir); }
                catch (LowSpace full) { report.lowSpace=true; break; }
                track = new Track(label(data,"Title"), label(data,"Artist"), stored);
                found.put(audio, track);
            }
            if (track.titleRoman.isEmpty()) track.titleRoman=titleRoman;
            if (track.artistRoman.isEmpty()) track.artistRoman=artistRoman;
            String image = data.get("cover");
            if (image != null && !image.isEmpty() && files.containsKey(prefix+image) && attempted.add(track.file)) {
                File dest=new File(dir,track.file+".jpg");
                track.tint="1".equals(data.get("WaveCompact"))?colors.read(files.get(prefix+image),dest)
                    :colors.original(files.get(prefix+image),dest);
            }
            String mode=data.getOrDefault("Mode",data.containsKey("WaveCompact")?"":"0");
            if(mode.length()==1&&"0123".contains(mode))track.modes|=1<<(mode.charAt(0)-'0');
            chartData(dir,track.file,data);
            track.add(set,map);
            grouped.computeIfAbsent(track.file,k->new ArrayList<>()).add(new ChartSource(entry.getValue(),prefix,audio));
        }
        grouped.forEach((hash,items)->saveHits(dir,hash,items,files,report.starRatings));
        return new ArrayList<>(found.values());
    }

    private static final class ChartSource {
        final Source source;
        final String prefix,audio;
        ChartSource(Source source,String prefix,String audio){
            this.source=source;this.prefix=prefix;this.audio=audio;
        }
    }

    private static String chartKey(Hitsounds.Chart chart){
        return chart.mapId>0?"id:"+chart.mapId:chart.setId+"/"+chart.mode+"/"+chart.version;
    }
    private static boolean applyRatings(List<Hitsounds.Chart> charts,Map<Integer,Float> ratings){
        boolean changed=false;
        if(ratings!=null)for(Hitsounds.Chart c:charts){
            Float value=ratings.get(c.mapId);
            if(c.mapId>0&&value!=null&&Float.isFinite(value)&&value>0&&value!=c.stars){
                c.stars=value;changed=true;
            }
        }
        return changed;
    }
    static synchronized boolean updateRatings(File file,Map<Integer,Float> ratings)throws IOException{
        if(!file.isFile())return false;
        List<Hitsounds.Chart> charts=Hitsounds.readMeta(file);
        if(!applyRatings(charts,ratings))return false;
        Hitsounds.write(file,charts);
        return true;
    }

    private static synchronized void saveHits(File dir,String hash,List<ChartSource> sources,
                                 Map<String,Source> files,Map<Integer,Float> ratings){
        List<File> parts=new ArrayList<>();
        try{collectHits(dir,hash,sources,files,ratings,parts);}
        catch(IOException|RuntimeException ignored){}
        finally{for(File part:parts)part.delete();}
    }
    private static void collectHits(File dir,String hash,List<ChartSource> sources,
                                    Map<String,Source> files,Map<Integer,Float> ratings,List<File> parts)throws IOException{
        File dest=new File(dir,hash+".hits"),samples=new File(dir,hash+".samples");
        List<Hitsounds.Chart> charts=new ArrayList<>();
        Map<String,Source> wanted=new LinkedHashMap<>();
        Set<String> seen=new HashSet<>();
        int events=0,batchStart=0;
        for(ChartSource item:sources){
            if(charts.size()>=4096)break;
            if(events>=100000||charts.size()-batchStart>=64){
                File part=File.createTempFile("hits-batch-", ".tmp",dir);
                parts.add(part);
                List<Hitsounds.Chart> batch=charts.subList(batchStart,charts.size());
                Hitsounds.write(part,batch);
                batch.clear();
                charts.addAll(Hitsounds.readMeta(part));
                batchStart=charts.size();events=0;
            }
            Hitsounds.Chart c;
            try{c=Hitsounds.parse(text(item.source,8*MB));}
            catch(IOException|RuntimeException ignored){continue;}
            if(c.events.isEmpty())continue;
            if(!seen.add(chartKey(c))&&c.mapId>0)continue;
            events+=c.events.size();
            charts.add(c);
            for(Hitsounds.Sound sound:c.sounds){
                if(!sound.filename.isEmpty()){
                    if(Hitsounds.validSampleFile(sound.filename))want(wanted,files,item,sound.filename);
                    else for(String ext:new String[]{".wav",".ogg",".mp3"})
                        if(want(wanted,files,item,sound.filename+ext))break;
                }
                if(sound.index>1){
                    String stem=sound.stem()+sound.index;
                    for(String ext:new String[]{".wav",".ogg",".mp3"})
                        if(want(wanted,files,item,stem+ext))break;
                }
            }
            for(String path:files.keySet()){
                if(!path.startsWith(item.prefix)||path.equals(item.audio))continue;
                String rel=path.substring(item.prefix.length());
                if(rel.indexOf('/')<0&&HitSkins.HIT.matcher(rel).matches())
                    want(wanted,files,item,rel);
            }
        }
        if(charts.isEmpty())return;
        try{
            Map<Integer,Float> stars=new HashMap<>();
            if(dest.isFile())try{
                List<Hitsounds.Chart> previous=Hitsounds.readMeta(dest);
                for(int i=0;i<previous.size();i++){
                    Hitsounds.Chart old=previous.get(i);
                    if(old.mapId>0&&old.stars>0)stars.put(old.mapId,old.stars);
                    if(!seen.add(chartKey(old))||charts.size()>=4096)continue;
                    charts.add(old);
                }
            }catch(IOException ignored){}
            applyRatings(charts,stars);
            applyRatings(charts,ratings);
            Hitsounds.write(dest,charts);
            if(wanted.isEmpty())return;
            samples.mkdirs();
            Path samplesRoot=samples.toPath().toAbsolutePath().normalize();
            long left=32L*MB-dirSize(samples,0);
            int sampleCount=countFiles(samples,0);
            for(Map.Entry<String,Source> e:wanted.entrySet()){
                if(sampleCount>=512||left<=0)break;
                Path target=samplesRoot.resolve(e.getKey()).normalize();
                if(!target.startsWith(samplesRoot)||target.equals(samplesRoot))continue;
                File file=target.toFile();
                if(file.isFile()&&file.length()>0)continue;
                File parent=file.getParentFile();
                if(parent!=null&&!parent.isDirectory()&&!parent.mkdirs())continue;
                File tmp=File.createTempFile("sample-", ".tmp",parent);
                try{
                    long size;
                    try(InputStream in=e.getValue().open();OutputStream out=new FileOutputStream(tmp)){
                        size=copy(in,out,(int)Math.min(2L*MB,left),dir.getUsableSpace());
                    }
                    if(size>0){
                        Files.move(tmp.toPath(),file.toPath(),StandardCopyOption.REPLACE_EXISTING);
                        left-=size;sampleCount++;
                    }
                }catch(IOException ignored){}finally{tmp.delete();}
            }
        }catch(IOException|RuntimeException ignored){}
    }
    private static boolean hasCandidateSamples(Map<String,Source> files,String prefix,String audio){
        for(String path:files.keySet()){
            if(!path.startsWith(prefix)||path.equals(audio))continue;
            if(path.endsWith(".wav")||path.endsWith(".ogg")||path.endsWith(".mp3"))return true;
        }
        return false;
    }
    private static long dirSize(File f,int depth){
        if(f==null||!f.exists()||depth>4)return 0;
        if(f.isFile())return f.length();
        File[] list=f.listFiles();
        if(list==null)return 0;
        long total=0;
        for(File child:list)total+=dirSize(child,depth+1);
        return total;
    }
    private static int countFiles(File f,int depth){
        if(f==null||!f.exists()||depth>4)return 0;
        if(f.isFile())return 1;
        File[] list=f.listFiles();
        if(list==null)return 0;
        int total=0;
        for(File child:list)total+=countFiles(child,depth+1);
        return total;
    }
    private static void deleteTree(File f){
        if(f==null||!f.exists())return;
        if(f.isDirectory()){
            File[] files=f.listFiles();
            if(files!=null)for(File child:files)deleteTree(child);
        }
        f.delete();
    }
    private static boolean want(Map<String,Source> wanted,Map<String,Source> files,ChartSource item,String name){
        String path=item.prefix+name;
        if(path.equals(item.audio)||!files.containsKey(path)||!Hitsounds.validSampleFile(name))return false;
        wanted.putIfAbsent(name,files.get(path));
        return true;
    }

    static void clearHits(File dir,String hash){
        if(hash==null||!hash.matches("[a-f0-9]{64}"))return;
        new File(dir,hash+".hits").delete();
        deleteTree(new File(dir,hash+".samples"));
    }

    static void deleteTrackFiles(File dir,File cache,String hash){
        if(hash==null||!hash.matches("[a-f0-9]{64}"))return;
        clearHits(dir,hash);
        for(String suffix:new String[]{"",".jpg",".chart",".bg.jpg",".bg.png",".bg.webp"})
            new File(dir,hash+suffix).delete();
        if(cache!=null)new File(cache,"peaks2-"+hash).delete();
    }

    private static void chartData(File dir,String file,Map<String,String> m){
        if(!m.containsKey("Version")&&!m.containsKey("BPM"))return;
        File dest=new File(dir,file+".chart");
        if(dest.exists())return;
        try(DataOutputStream out=new DataOutputStream(new FileOutputStream(dest))){
            out.writeInt(number(m.get("BeatmapID")));
            out.writeUTF(m.getOrDefault("Version",""));
            out.writeUTF(m.getOrDefault("BPM",""));
        }catch(IOException ignored){dest.delete();}
    }
    static String restore(File archive,File dir,int set,int map,String hash)throws IOException{
        return restore(archive,dir,set,map,hash,null);
    }
    // Accept only the verified chart's background, decoded and scaled by the app.
    static String restore(File archive,File dir,int set,int map,String hash,ColorReader colors)throws IOException{
        return restore(archive,dir,set,map,hash,colors,null);
    }
    static String restore(File archive,File dir,int set,int map,String hash,ColorReader colors,Map<Integer,Float> ratings)throws IOException{
        if(set<=0||!hash.matches("[a-f0-9]{64}"))throw new IOException();
        try(ZipFile zip=new ZipFile(archive)){
            if(zip.size()>32768)throw new IOException();
            Map<String,ZipEntry> entries=new LinkedHashMap<>();
            Enumeration<? extends ZipEntry> list=zip.entries();
            long remaining=1024L*MB;
            while(list.hasMoreElements()){
                ZipEntry e=list.nextElement();
                if(e.isDirectory())continue;
                String name=key(e.getName());
                if(e.getSize()<0||(remaining-=e.getSize())<0||name.isEmpty()||entries.put(name,e)!=null)throw new IOException();
            }
            Set<String> tried=new HashSet<>();
            for(Map.Entry<String,ZipEntry> item:entries.entrySet()){
                if(!item.getKey().endsWith(".osu"))continue;
                Map<String,String> m;
                try{m=metadata(()->zip.getInputStream(item.getValue()));}catch(IOException|RuntimeException bad){continue;}
                if(number(m.get("BeatmapSetID"))!=set||map>0&&number(m.get("BeatmapID"))!=map)continue;
                String name=key(m.getOrDefault("AudioFilename","").replaceAll("^\"|\"$",""));
                if(!name.matches(".+\\.(mp3|ogg|wav|m4a|flac|opus|aac)"))continue;
                String audio=item.getKey().substring(0,item.getKey().lastIndexOf('/')+1)+name;
                ZipEntry e=entries.get(audio);
                if(e==null||!tried.add(audio))continue;
                String match=save(()->zip.getInputStream(e),dir,hash);
                if(match!=null){
                    chartData(dir,match,m);
                    if(colors!=null&&m.containsKey("cover")&&!"1".equals(m.get("WaveCompact"))){
                        ZipEntry cover=entries.get(item.getKey().substring(0,item.getKey().lastIndexOf('/')+1)+m.get("cover"));
                        if(cover!=null&&cover.getSize()>0&&cover.getSize()<=12*MB)
                            colors.original(()->zip.getInputStream(cover),new File(dir,match+".jpg"));
                    }
                    Map<String,Source> files=new LinkedHashMap<>();
                    entries.forEach((path,entry)->files.put(path,()->zip.getInputStream(entry)));
                    List<ChartSource> charts=new ArrayList<>();
                    for(Map.Entry<String,Source> row:files.entrySet()){
                        String path=row.getKey();
                        if(!path.endsWith(".osu"))continue;
                        try{
                            Map<String,String> fields=metadata(row.getValue());
                            String prefix=path.substring(0,path.lastIndexOf('/')+1);
                            String ref=key(fields.getOrDefault("AudioFilename","").replaceAll("^\"|\"$",""));
                            if(audio.equals(prefix+ref)&&!"1".equals(fields.get("WaveCompact")))
                                charts.add(new ChartSource(row.getValue(),prefix,audio));
                        }catch(IOException|RuntimeException ignored){}
                    }
                    saveHits(dir,match,charts,files,ratings);
                    return match;
                }
            }
        }
        throw new IOException("No matching PC audio");
    }

    static String cachedAudio(File cache,File dir,String expected)throws IOException{
        if(expected==null||!expected.matches("[a-f0-9]{64}"))return null;
        File audio=new File(cache,expected);
        if(!audio.isFile())return null;
        try{return save(()->new FileInputStream(audio),dir,expected);}
        catch(FileNotFoundException evicted){return null;}
    }
    static String save(Source source, File dir) throws IOException {return save(source,dir,null);}
    static String save(Source source, File dir,String expected) throws IOException {
        MessageDigest sha;
        try { sha = MessageDigest.getInstance("SHA-256"); }
        catch (NoSuchAlgorithmException e) { throw new AssertionError(e); }
        File part = File.createTempFile("wave-", ".part", dir);
        try {
            try (InputStream in = source.open(); OutputStream out = new DigestOutputStream(new FileOutputStream(part),sha)) {
                if (copy(in,out,128*MB,dir.getUsableSpace()) == 0) throw new IOException("Empty audio");
            }
            StringBuilder name = new StringBuilder();
            for (byte b : sha.digest()) name.append(Integer.toHexString((b & 255)+256).substring(1));
            if(expected!=null&&!expected.contentEquals(name))return null;
            File to = new File(dir,name.toString());
            if (!to.isFile()) Files.move(part.toPath(),to.toPath());
            return to.getName();
        } finally { part.delete(); }
    }

    static List<Track> archive(Source source, File cache, File dir, ColorReader colors) throws IOException {
        return archive(source,cache,dir,colors,new ImportReport());
    }
    static final class ImportReport {
        int expectedSetId;
        Map<Integer,Float> starRatings;
        Index existing;
        boolean alreadyLocal;
        final Map<String,String[]> romanUpdates = new LinkedHashMap<>();
        // Only explicitly selected ZIP bundles may carry playlists, never beatmaps.
        boolean includePlaylists;
        byte[] catalog;
        final List<byte[]> playlists = new ArrayList<>();
        interface Progress { void update(int current, int total); }
        Progress progress;
        java.util.function.LongConsumer estimate;
        boolean lowSpace;
        int skipped;
        long remaining = 1024L*MB;
    }
    static List<Track> archive(Source source, File cache, File dir, ColorReader colors, ImportReport report) throws IOException {
        return archive(source,cache,dir,colors,report,true);
    }
    private static List<Track> archive(Source source, File cache, File dir, ColorReader colors,ImportReport report,boolean bundle) throws IOException {
        File tmp = File.createTempFile("wave-", ".zip", cache);
        try {
            try (InputStream in = source.open(); OutputStream out = new FileOutputStream(tmp)) {
                copy(in,out,256*MB,cache.getUsableSpace());
            }
            try (ZipFile zip = new ZipFile(tmp)) {
                if (zip.size() > 32768) throw new IOException("Entry count");
                Map<String,Source> entries = new LinkedHashMap<>();
                long remaining = report.remaining, nestedBytes = 0, audioBytes = 0, largestMap = 0;
                int playlistBytes = 0, playlistCount = 0;
                List<String> nested = new ArrayList<>();
                Enumeration<? extends ZipEntry> list = zip.entries();
                while (list.hasMoreElements()) {
                    ZipEntry e = list.nextElement();
                    String name = key(e.getName());
                    if (e.isDirectory() || name.isEmpty() || name.startsWith("__macosx/") ||
                        name.startsWith("._") || name.contains("/._")) continue;
                    if (e.getSize() < 0 || (remaining -= e.getSize()) < 0 || entries.containsKey(name))
                        throw new IOException("Invalid archive");
                    if(bundle && name.endsWith(".osz")){
                        if(nested.size()>=64 || (nestedBytes+=e.getSize())>256L*MB)throw new IOException("Bundle limit");
                        nested.add(name);
                        largestMap = Math.max(largestMap,e.getSize());
                    }
                    if (name.matches(".+[.](mp3|ogg|wav|m4a|flac|opus|aac)")) audioBytes += e.getSize();
                    boolean catalog = name.equals("catalog.waveindex");
                    if (bundle && report.includePlaylists && (catalog || name.endsWith(".osuwave"))) {
                        if (catalog ? e.getSize() > 24*MB : (++playlistCount > 64 || e.getSize() > 4*MB - playlistBytes)) {
                            report.skipped++;
                            continue;
                        }
                        if (!catalog) playlistBytes += (int)e.getSize();
                        try (InputStream in = zip.getInputStream(e)) {
                            ByteArrayOutputStream data = new ByteArrayOutputStream();
                            if (copy(in,data,(int)e.getSize()) != e.getSize()) throw new IOException("Playlist size");
                            CRC32 crc = new CRC32();
                            byte[] bytes = data.toByteArray();
                            crc.update(bytes);
                            if (crc.getValue()!=e.getCrc()) throw new IOException("Playlist CRC");
                            if (catalog) report.catalog = bytes;
                            else report.playlists.add(bytes);
                        } catch (IOException badPlaylist) { report.skipped++; }
                    }
                    entries.put(name, () -> zip.getInputStream(e));
                }
                // Charge each inner map against one expansion budget for the whole bundle.
                report.remaining=remaining+nestedBytes;
                // Nested archive sizes approximate their audio until each map is opened.
                if (bundle && report.estimate != null)
                    report.estimate.accept(tmp.length()+audioBytes+nestedBytes+largestMap+playlistBytes+(report.catalog==null?0:report.catalog.length)+RESERVE);
                List<Track> songs=charts(entries,dir,colors,report);
                int current = 0;
                for(String name:nested){
                    if (report.lowSpace) break;
                    if (report.progress != null) report.progress.update(++current,nested.size());
                    try {
                        List<Track> tracks=archive(entries.get(name),cache,dir,colors,report,false);
                        if(tracks.isEmpty() && !report.lowSpace)report.skipped++;
                        songs.addAll(tracks);
                    } catch(LowSpace full) {
                        report.lowSpace = true;
                        break;
                    } catch(IOException | IllegalArgumentException badMap) { report.skipped++; }
                }
                return songs;
            }
        } finally { tmp.delete(); }
    }

    static final class Index {
        final Map<String,Track> tracks;
        final Map<String,Track> lookup = new HashMap<>();
        Index(Map<String,Track> tracks) {
            this.tracks = tracks;
            for (Track t : tracks.values()) add(t);
        }
        void add(Track t) {
            put(keyFor(t), t);
            t.ids.forEach((set,maps) -> {
                put("s"+set,t);
                for (int map : maps) if (map > 0) put(set+"/"+map,t);
            });
        }
        private void put(String key, Track track) {
            Track previous = lookup.get(key);
            if (lookup.containsKey(key) && (previous==null || !track.file.equals(previous.file))) lookup.put(key,null);
            else lookup.put(key,track);
        }
        private String keyFor(Track t) {
            return (t.artist+"\n"+t.title).toLowerCase(Locale.ROOT);
        }
        Track match(Track row) {
            if (row.file != null) return tracks.get(row.file);
            for (Map.Entry<Integer,Set<Integer>> group : row.ids.entrySet()) {
                for (int id : group.getValue()) if (id > 0) return lookup.get(group.getKey()+"/"+id);
                return lookup.get("s"+group.getKey());
            }
            return lookup.get(keyFor(row));
        }
        // A downloaded .osz may have newer tags or a different encoder header.
        // Match only the exact difficulty or an unambiguous set, never a title alone.
        Track roomSong(String hash,int set,int map) {
            Track exact=tracks.get(hash);
            if(exact!=null&&!exact.remote)return exact;
            if(set<=0)return null;
            Track row=map>0?lookup.get(set+"/"+map):null;
            return row!=null?row:lookup.get("s"+set);
        }
        // A playlist may refer to another difficulty of the same recording.
        // Fall back only if both set and metadata identify a single track.
        Track recording(Track row) {
            if(row.file!=null&&!row.remote)return tracks.get(row.file);
            for(Map.Entry<Integer,Set<Integer>> group:row.ids.entrySet()){
                for(int id:group.getValue())if(id>0){
                    Track exact=lookup.get(group.getKey()+"/"+id);
                    if(exact!=null)return exact;
                }
                Track only=lookup.get("s"+group.getKey());
                if(only!=null&&(group.getValue().contains(0)||keyFor(only).equals(keyFor(row))))return only;
            }
            return row.ids.isEmpty()?lookup.get(keyFor(row)):null;
        }
    }
}
