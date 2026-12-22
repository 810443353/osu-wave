package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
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
            ? "wave-[0-9]+[.]zip" : "(wave|cover)-[0-9]+[.]part"));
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
    static final class Track {
        String title, artist, file;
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
        Set<String> attempted = new HashSet<>();
        for (Map.Entry<String,Source> entry : files.entrySet()) {
            String path = entry.getKey();
            if (!path.endsWith(".osu")) continue;
            Map<String,String> data = metadata(entry.getValue());
            String name = key(data.getOrDefault("AudioFilename","").replaceAll("^\"|\"$",""));
            if (!name.matches(".+\\.(mp3|ogg|wav|m4a|flac|opus|aac)")) continue;
            String prefix = path.substring(0, path.lastIndexOf('/')+1);
            String audio = prefix + name;
            Source source = files.get(audio);
            if (source == null) continue;
            int set = number(data.get("BeatmapSetID")), map = number(data.get("BeatmapID"));
            if ("1".equals(data.get("WaveCompact")) && report.existing != null && set>0 && map>0) {
                Track local = report.existing.lookup.get(set+"/"+map);
                if (local!=null && new File(dir,local.file).isFile()) {
                    report.alreadyLocal = true;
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
        }
        return new ArrayList<>(found.values());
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
        if(set<=0||!hash.matches("[a-f0-9]{64}"))throw new IOException();
        try(ZipFile zip=new ZipFile(archive)){
            if(zip.size()>4096)throw new IOException();
            Map<String,ZipEntry> entries=new LinkedHashMap<>();
            Enumeration<? extends ZipEntry> list=zip.entries();
            long remaining=384L*MB;
            while(list.hasMoreElements()){
                ZipEntry e=list.nextElement();
                if(e.isDirectory())continue;
                String name=key(e.getName());
                if(e.getSize()<0||(remaining-=e.getSize())<0||name.isEmpty()||entries.put(name,e)!=null)throw new IOException();
            }
            Set<String> tried=new HashSet<>();
            for(Map.Entry<String,ZipEntry> item:entries.entrySet()){
                if(!item.getKey().endsWith(".osu"))continue;
                Map<String,String> m=metadata(()->zip.getInputStream(item.getValue()));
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
        Index existing;
        boolean alreadyLocal;
        // Only explicitly selected ZIP bundles may carry playlists, never beatmaps.
        boolean includePlaylists;
        byte[] catalog;
        final List<byte[]> playlists = new ArrayList<>();
        interface Progress { void update(int current, int total); }
        Progress progress;
        java.util.function.LongConsumer estimate;
        boolean lowSpace;
        int skipped;
        long remaining = 384L*MB;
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
                if (zip.size() > 4096) throw new IOException("Entry count");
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
