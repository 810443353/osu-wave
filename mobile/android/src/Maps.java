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
    interface Source { InputStream open() throws IOException; }
    interface ColorReader { int read(Source source, File dest); }
    private static final java.util.regex.Pattern COVER = java.util.regex.Pattern.compile(
        "^(?:0|Background),\\s*0,\\s*\"([^\"]+\\.(?:png|jpe?g|webp))\"",java.util.regex.Pattern.CASE_INSENSITIVE);

    static final class Track {
        String title, artist, file;
        int tint;
        final Map<Integer, Set<Integer>> ids = new LinkedHashMap<>();
        Track(String title, String artist, String file) {
            this.title = title;
            this.artist = artist;
            this.file = file;
        }
        void add(int set, int map) {
            if (set > 0) ids.computeIfAbsent(set, k -> new HashSet<>()).add(Math.max(0, map));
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
        byte[] buffer = new byte[32768];
        long count = 0;
        for (int n; (n = input.read(buffer)) != -1;) {
            if ((count += n) > limit) throw new IOException("Size limit");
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
        boolean reading = false, events = false;
        int size=0;
        for (String line; (line = lines.readLine()) != null;) {
            if((size+=line.length()+1)>8*MB)throw new IOException("Metadata limit");
            String s = line.trim();
            if (s.startsWith("[")) {
                reading = s.equals("[General]") || s.equals("[Metadata]");
                events = s.equals("[Events]");
                if (s.equals("[HitObjects]")) break;
            }
            if (events && s.length() <= 1024 && !fields.containsKey("cover")) {
                java.util.regex.Matcher m = COVER.matcher(s);
                if (m.find()) fields.put("cover",key(m.group(1)));
            }
            int split = s.indexOf(':');
            if (!reading || split <= 0 || s.length() > 1024) continue;
            String name = s.substring(0, split).trim();
            if (Arrays.asList("AudioFilename","Title","Artist","TitleUnicode","ArtistUnicode",
                    "BeatmapID","BeatmapSetID").contains(name))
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
    static List<Track> charts(Map<String,Source> files, File dir, ColorReader colors) throws IOException {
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
            Track track = found.get(audio);
            if (track == null) {
                String stored = save(source, dir);
                track = new Track(label(data,"Title"), label(data,"Artist"), stored);
                found.put(audio, track);
            }
            String image = data.get("cover");
            if (image != null && !image.isEmpty() && files.containsKey(prefix+image) && attempted.add(track.file)) {
                track.tint = colors.read(files.get(prefix+image),new File(dir,track.file+".jpg"));
            }
            track.add(number(data.get("BeatmapSetID")), number(data.get("BeatmapID")));
        }
        return new ArrayList<>(found.values());
    }

    static String save(Source source, File dir) throws IOException {
        MessageDigest sha;
        try { sha = MessageDigest.getInstance("SHA-256"); }
        catch (NoSuchAlgorithmException e) { throw new AssertionError(e); }
        File part = File.createTempFile("wave-", ".part", dir);
        try {
            try (InputStream in = source.open(); OutputStream out = new DigestOutputStream(new FileOutputStream(part),sha)) {
                if (copy(in,out,128*MB) == 0) throw new IOException("Empty audio");
            }
            StringBuilder name = new StringBuilder();
            for (byte b : sha.digest()) name.append(Integer.toHexString((b & 255)+256).substring(1));
            File to = new File(dir,name.toString());
            if (!to.isFile()) Files.move(part.toPath(),to.toPath());
            return to.getName();
        } finally { part.delete(); }
    }

    static List<Track> archive(Source source, File cache, File dir, ColorReader colors) throws IOException {
        return archive(source,cache,dir,colors,true);
    }
    private static List<Track> archive(Source source, File cache, File dir, ColorReader colors,boolean bundle) throws IOException {
        File tmp = File.createTempFile("wave-", ".zip", cache);
        try {
            try (InputStream in = source.open(); OutputStream out = new FileOutputStream(tmp)) {
                copy(in,out,256*MB);
            }
            try (ZipFile zip = new ZipFile(tmp)) {
                if (zip.size() > 4096) throw new IOException("Entry count");
                Map<String,Source> entries = new LinkedHashMap<>();
                long remaining = 384*MB;
                Enumeration<? extends ZipEntry> list = zip.entries();
                while (list.hasMoreElements()) {
                    ZipEntry e = list.nextElement();
                    String name = key(e.getName());
                    if (e.isDirectory() || name.isEmpty()) continue;
                    if (e.getSize() < 0 || (remaining -= e.getSize()) < 0 || entries.containsKey(name))
                        throw new IOException("Invalid archive");
                    entries.put(name, () -> zip.getInputStream(e));
                }
                List<Track> songs=charts(entries,dir,colors);
                if(bundle&&songs.isEmpty()){
                    // A shared ZIP can contain .osz maps, a playlist and an APK.
                    // Only read one layer of maps. Never install or extract other entries.
                    long total=0;
                    int count=0;
                    for(ZipEntry e:Collections.list(zip.entries())){
                        String name=key(e.getName());
                        if(!name.endsWith(".osz")||e.isDirectory())continue;
                        if(++count>64||(total+=e.getSize())>256L*MB)throw new IOException("Bundle limit");
                        songs.addAll(archive(entries.get(name),cache,dir,colors,false));
                    }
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
            for (Track t : tracks.values()) {
                put(keyFor(t), t);
                t.ids.forEach((set,maps) -> {
                    put("s"+set,t);
                    for (int map : maps) if (map > 0) put(set+"/"+map,t);
                });
            }
        }
        private void put(String key, Track track) {
            if (lookup.containsKey(key) && lookup.get(key) != track) lookup.put(key,null);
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
    }
}
