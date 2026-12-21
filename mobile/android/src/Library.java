package com.tohrumeow.osuwave.preview;

import static com.tohrumeow.osuwave.preview.Words.t;

import android.app.Application;
import android.content.ContentResolver;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.net.Uri;
import android.graphics.*;
import android.os.*;
import android.provider.DocumentsContract;
import android.provider.DocumentsContract.Document;
import android.provider.OpenableColumns;
import org.json.*;
import java.io.*;
import java.util.*;
import java.util.concurrent.*;
import static com.tohrumeow.osuwave.preview.Maps.*;

public final class Library extends Application {
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Handler main = new Handler(Looper.getMainLooper());
    private SQLiteDatabase db;
    private File dir;
    private int visited, skipped, folderItems;
    private boolean lowSpace;
    private boolean checkedResume, lostFolder;
    private final Set<String> completed = new HashSet<>();
    private String folderEstimate = "";
    private Index batchIndex;
    String progress = "";
    Map<String,Track> tracks = new LinkedHashMap<>();
    Map<Long,String> lists = new LinkedHashMap<>();
    private Set<Long> desktopLists = Collections.emptySet();
    String listName(long id){
        return desktopLists.contains(id)?t(R.string.pc_favorites):lists.getOrDefault(id,t(R.string.library_title));
    }
    List<String> listNames(){
        List<String> names=new ArrayList<>(lists.size());
        for(long id:lists.keySet())names.add(listName(id));
        return names;
    }
    Map<Long,List<Track>> previews = Collections.emptyMap();
    Map<Long,Integer> lengths = Collections.emptyMap();
    File artwork(long id){return new File(getFilesDir(),"playlist-"+id+".jpg");}
    void artwork(long id,Uri uri,Runnable done){
        worker.execute(()->{
            File dest=artwork(id),next=new File(getFilesDir(),"playlist-"+id+".tmp");
            boolean ok;
            if(uri==null)ok=!dest.exists()||dest.delete();
            else{
                next.delete();
                tint(open(uri),next);
                ok=next.isFile()&&next.renameTo(dest);
                next.delete();
            }
            main.post(()->{if(!ok&&home!=null)home.toast(t(R.string.load_error));done.run();});
        });
    }
    List<Track> rows = new ArrayList<>();
    Index index = new Index(tracks);
    long selected;
    Home home;
    MobileUpdate update;
    private long nextCheck;

    void checkUpdates() {
        if (SystemClock.elapsedRealtime() < nextCheck) return;
        nextCheck = SystemClock.elapsedRealtime()+6*60*60*1000L;
        new Thread(() -> {
            try {
                int installed = getPackageManager().getPackageInfo(getPackageName(),0).versionCode;
                int hidden = getSharedPreferences("wave",0).getInt("hiddenBuild",0);
                MobileUpdate latest = MobileUpdate.check(Math.max(installed,hidden));
                main.post(() -> {
                    update = latest;
                    if (home!=null) home.showUpdate();
                });
            } catch (Exception offline) { /* Listening offline is normal. */ }
        },"wave-updates").start();
    }
    BrowserLogin login;
    String loginMessage;
    Player player;
    Listening listening;
    WaveConnect stream;
    WaveConnect connectedPC;
    Track playable(Track row){
        if(connectedPC==null)return index.match(row);
        Track local=index.recording(row);
        return local!=null?local:connectedPC.match(row);
    }
    void desktopHearts(Set<String> keys){
        if(keys.isEmpty())return;
        android.content.SharedPreferences prefs=getSharedPreferences("favorites",0);
        Set<String> applied=new HashSet<>(prefs.getStringSet("desktopApplied",Collections.emptySet()));
        keys.removeAll(applied);
        if(keys.isEmpty())return;
        hearts.addAll(keys);applied.addAll(keys);
        prefs.edit().putStringSet("files",new HashSet<>(hearts)).putStringSet("desktopApplied",applied).apply();
    }
    ConnectPlayback streamService;
    Room activeRoom;
    private final Set<String> hearts = new HashSet<>();
    boolean liked(Track song) { return song!=null && hearts.contains(song.file); }
    void toggleHeart(Track song) {
        if (song==null || song.file==null) return;
        if (!hearts.add(song.file)) hearts.remove(song.file);
        getSharedPreferences("favorites",0).edit().putStringSet("files",new HashSet<>(hearts)).apply();
        if (home!=null) home.refresh();
        if (player!=null && !visible) player.overlay();
    }
    List<Track> queue = new ArrayList<>();
    int start;
    boolean visible;
    boolean busy;
    private final ArrayDeque<Runnable> pendingImports = new ArrayDeque<>();
    String status = "";

    @Override public void onConfigurationChanged(android.content.res.Configuration config){
        super.onConfigurationChanged(config);
        Locale previous=Words.locale();
        Words.init(this);
        if(player!=null&&!previous.equals(Words.locale()))player.refreshLanguage();
    }

    @Override public void onCreate() {
        super.onCreate();
        Words.init(this);listening=new Listening(this);
        hearts.addAll(getSharedPreferences("favorites",0).getStringSet("files",Collections.emptySet()));
        login=new BrowserLogin(this);
        dir = getDir("music", MODE_PRIVATE);
        long last = getSharedPreferences("wave",0).getLong("list",0);
        work(() -> {
            cleanParts(dir,false);
            cleanParts(getCacheDir(),true);
            db = openOrCreateDatabase("wave.db",MODE_PRIVATE,null);
            db.execSQL("CREATE TABLE IF NOT EXISTS tracks(file TEXT PRIMARY KEY,title TEXT,artist TEXT)");
            db.execSQL("CREATE TABLE IF NOT EXISTS track_modes(file TEXT PRIMARY KEY,mask INTEGER)");
            db.execSQL("CREATE TABLE IF NOT EXISTS colors(file TEXT PRIMARY KEY,tint INTEGER)");
            db.execSQL("CREATE TABLE IF NOT EXISTS ids(file TEXT,sid INTEGER,mid INTEGER,PRIMARY KEY(file,sid,mid))");
            db.execSQL("CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT)");
            db.execSQL("CREATE TABLE IF NOT EXISTS songs(list INTEGER,title TEXT,artist TEXT,sid INTEGER,mid INTEGER,file TEXT)");
            db.execSQL("CREATE TABLE IF NOT EXISTS imported(tree TEXT,stamp TEXT,PRIMARY KEY(tree,stamp))");
            db.execSQL("CREATE TABLE IF NOT EXISTS desktop_likes(list INTEGER PRIMARY KEY)");
            db.execSQL("CREATE INDEX IF NOT EXISTS songs_by_list ON songs(list)");
            return last;
        });
    }

    interface Job { long run() throws Exception; }
    void work(Job job) {
        if (busy) return;
        busy = true;
        progress = "";
        status = "…";
        if (home != null) home.refresh();
        worker.execute(() -> {
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            skipped = visited = folderItems = 0;
            batchIndex = null;
            lowSpace = false;
            lostFolder = false;
            long target = selected;
            try { target = job.run(); }
            catch (LowSpace | android.database.sqlite.SQLiteFullException full) { lowSpace = true; }
            catch (Exception e) { skipped++; }
            finally { batchIndex = null; }
            try { load(target); }
            catch (Exception e) { main.post(() -> {
                busy = false;
                pendingImports.clear();
                status = t(R.string.library_error);
                if (home != null) home.refresh();
            }); }
        });
    }

    private void load(long target) {
        Map<String,Track> all = new LinkedHashMap<>();
        Map<Long,String> names = new LinkedHashMap<>();
        List<Track> current = new ArrayList<>();
        try (Cursor c = db.rawQuery("SELECT * FROM tracks ORDER BY title COLLATE NOCASE",null)) {
            while (c.moveToNext()) all.put(c.getString(0),new Track(c.getString(1),c.getString(2),c.getString(0)));
        }
        try (Cursor c = db.rawQuery("SELECT file,mask FROM track_modes",null)) {
            while(c.moveToNext()){
                Track row=all.get(c.getString(0));
                if(row!=null)row.modes=c.getInt(1)&15;
            }
        }
        try (Cursor c = db.rawQuery("SELECT * FROM ids",null)) {
            while (c.moveToNext()) all.get(c.getString(0)).add(c.getInt(1),c.getInt(2));
        }
        try (Cursor c = db.rawQuery("SELECT * FROM colors",null)) {
            while (c.moveToNext()) all.get(c.getString(0)).tint = c.getInt(1);
        }
        Set<Long> importedLists = new HashSet<>();
        try (Cursor c = db.rawQuery("SELECT id,name,desktop_likes.list FROM lists LEFT JOIN desktop_likes ON desktop_likes.list=lists.id",null)) {
            while (c.moveToNext()){
                long key=c.getLong(0);
                names.put(key,c.getString(1));
                if(!c.isNull(2))importedLists.add(key);
            }
        }
        // Keep only the first four references per playlist, off the UI thread.
        Map<Long,List<Track>> covers=new HashMap<>();
        Map<Long,Integer> sizes=new HashMap<>();
        try(Cursor c=db.rawQuery("SELECT list,title,artist,sid,mid,file FROM songs ORDER BY rowid",null)){
            while(c.moveToNext()){
                long key=c.getLong(0);
                sizes.put(key,sizes.getOrDefault(key,0)+1);
                List<Track> preview=covers.computeIfAbsent(key,k->new ArrayList<>(4));
                if(preview.size()>=4)continue;
                Track item=new Track(c.getString(1),c.getString(2),c.getString(5));
                item.add(c.getInt(3),c.getInt(4));
                preview.add(item);
            }
        }
        long id = target==-1 || names.containsKey(target) ? target : 0;
        if (id <= 0) current.addAll(all.values());
        else try (Cursor c = db.rawQuery("SELECT * FROM songs WHERE list=? ORDER BY rowid",new String[]{""+id})) {
            while (c.moveToNext()) {
                Track row = new Track(c.getString(1),c.getString(2),c.getString(5));
                row.add(c.getInt(3),c.getInt(4));
                current.add(row);
            }
        }
        Index lookup = new Index(all);
        Set<String> importedLikes = new HashSet<>();
        try (Cursor c = db.rawQuery("SELECT title,artist,sid,mid FROM songs JOIN desktop_likes USING(list) WHERE file IS NULL",null)) {
            while (c.moveToNext()) {
                Track ref = new Track(c.getString(0),c.getString(1),null);
                ref.add(c.getInt(2),c.getInt(3));
                Track local = lookup.match(ref);
                if (local!=null) importedLikes.add(local.file);
            }
        }
        main.post(() -> {
            if(connectedPC!=null)for(Track remote:connectedPC.entries()){
                if(!hearts.contains(remote.file))continue;
                Track local=lookup.recording(remote);
                if(local!=null)importedLikes.add(local.file);
            }
            desktopHearts(importedLikes);
            selected = id;
            getSharedPreferences("wave",0).edit().putLong("list",id).apply();
            tracks = all;
            previews=covers;lengths=sizes;
            lists = names;
            desktopLists = importedLists;
            rows = current;
            index = lookup;
            status = lostFolder ? t(R.string.reselect_folder) : lowSpace ? t(R.string.low_space) : skipped == 0 ? "" : t(R.string.skipped)+skipped;
            busy = false;
            if (home != null) {
                home.sleeve.clear();
                home.refresh();
                if (lowSpace) home.toast(t(R.string.low_space_retry));
            }
            if (!pendingImports.isEmpty()) pendingImports.removeFirst().run();
        });
    }

    void addRoomSong(Room owner,Track track,File stage){
        String hash=track.file;
        if(activeRoom!=owner||tracks.containsKey(hash)){RoomFetch.discard(stage,hash);return;}
        if(busy){pendingImports.addLast(()->addRoomSong(owner,track,stage));return;}
        work(()->{
            try{
                for(String suffix:new String[]{"",".jpg",".chart"}){
                    File src=new File(stage,hash+suffix),dst=new File(dir,hash+suffix);
                    if(src.isFile()&&!dst.exists())java.nio.file.Files.move(src.toPath(),dst.toPath());
                }
                store(Collections.singletonList(track));
                return selected;
            }finally{RoomFetch.discard(stage,hash);}
        });
    }
    void select(long id) { work(() -> id); }
    private long create(String name) {
        db.execSQL("INSERT INTO lists VALUES(NULL,?)",new Object[]{name});
        return android.database.DatabaseUtils.longForQuery(db,"SELECT last_insert_rowid()",null);
    }
    void add(long id, String name, Track song) {
        work(() -> {
            long list = id == 0 ? create(name) : id;
            if(song.remote)db.execSQL("INSERT INTO songs VALUES(?,?,?,?,?,NULL)",
                new Object[]{list,song.title,song.artist,MapArt.set(song),MapArt.map(song)});
            else db.execSQL("INSERT INTO songs VALUES(?,?,?,0,0,?)",new Object[]{list,song.title,song.artist,song.file});
            return selected;
        });
    }
    void remove(int position) {
        work(() -> {
            db.execSQL("DELETE FROM songs WHERE rowid=(SELECT rowid FROM songs WHERE list=? ORDER BY rowid LIMIT 1 OFFSET ?)",
                       new Object[]{selected,position});
            return selected;
        });
    }
    void deleteList() {
        work(() -> {
            db.beginTransaction();
            try {
                db.execSQL("DELETE FROM songs WHERE list=?",new Object[]{selected});
                db.execSQL("DELETE FROM desktop_likes WHERE list=?",new Object[]{selected});
                db.execSQL("DELETE FROM lists WHERE id=?",new Object[]{selected});
                db.setTransactionSuccessful();
            } finally { db.endTransaction(); }
            artwork(selected).delete();
            return 0;
        });
    }

    private String label(JSONObject o, String key, int limit) throws JSONException {
        Object value = o.get(key);
        if (!(value instanceof String)) throw new JSONException(key);
        String s = ((String)value).trim();
        if (s.length() > limit || s.isEmpty()) throw new JSONException(key);
        return s;
    }
    private int id(JSONObject o, String key) throws JSONException {
        if (!o.has(key)) return 0;
        if (!(o.get(key) instanceof Integer) || o.getInt(key) <= 0) throw new JSONException(key);
        return o.getInt(key);
    }
    long playlist(Source source) throws Exception {
        return playlist(new JSONObject(text(source,4*MB)));
    }

    long mobileFile(Source source, boolean backup) throws Exception {
        String payload = text(source,24*MB);
        JSONObject data = new JSONObject(payload);
        if (!backup && "osu!wave-playlist".equals(data.optString("format"))) {
            if (payload.getBytes(java.nio.charset.StandardCharsets.UTF_8).length>4*MB) throw new JSONException("limit");
            return playlist(data);
        }
        String format = backup ? "osu-wave-data" : "osu!wave-library";
        if (!format.equals(data.get("format")) || !Integer.valueOf(1).equals(data.get("version")))
            throw new JSONException("backup");
        return desktopBackup(data);
    }

    private long playlist(JSONObject data) throws Exception {
        JSONArray songs = data.getJSONArray("songs");
        if (!"osu!wave-playlist".equals(data.getString("format")) || data.getInt("version") != 1
                || songs.length() == 0 || songs.length() > 5000) throw new JSONException("format");
        db.beginTransaction();
        try {
            long list = writeList(label(data,"name",54),songs,false,false);
            db.setTransactionSuccessful();
            return list;
        } finally { db.endTransaction(); }
    }

    private long desktopBackup(JSONObject data) throws Exception {
        JSONArray lists = data.getJSONArray("lists"), likes = data.getJSONArray("favorites");
        int total = likes.length();
        if (lists.length()>3000 || total>50000) throw new JSONException("limit");
        long result = selected;
        db.beginTransaction();
        try {
            for (int i=0;i<lists.length();i++) {
                JSONObject entry = lists.getJSONObject(i);
                JSONArray songs = entry.getJSONArray("songs");
                total += songs.length();
                if (total>50000) throw new JSONException("limit");
                if (songs.length()>0) result = writeList(label(entry,"name",90),songs,true,false);
            }
            // Stable storage key for deduplication with existing backups. Display names follow the UI language.
            if (likes.length()>0) result = writeList("♥ · PC",likes,true,true);
            if (total==0) throw new JSONException("empty backup");
            db.setTransactionSuccessful();
            return result;
        } finally { db.endTransaction(); }
    }

    private long writeList(String name, JSONArray songs, boolean backup, boolean likes) throws JSONException {
        long list = create(name);
        for (int i=0; i<songs.length(); i++) {
            JSONObject s = songs.getJSONObject(i);
            int set = id(s,"setId"), map = id(s,"mapId");
            if (set == 0 && map != 0) throw new JSONException("setId");
            String title = backup && set>0 && s.optString("title").trim().isEmpty() ? "osu! #"+set
                : label(s,s.has("titleUnicode") ? "titleUnicode" : "title",300);
            String artist = backup && set>0 && s.optString("artist").trim().isEmpty() ? "—"
                : label(s,s.has("artistUnicode") ? "artistUnicode" : "artist",300);
            db.execSQL("INSERT INTO songs VALUES(?,?,?,?,?,NULL)",new Object[]{list,title,artist,set,map});
        }
        try (Cursor candidates = db.rawQuery("SELECT id FROM lists WHERE name=? AND id<>? AND (id IN (SELECT list FROM desktop_likes))="+(likes?1:0),new String[]{name,""+list})) {
            while (candidates.moveToNext()) {
                long previous = candidates.getLong(0);
                if (samePlaylist(previous,list)) {
                    db.execSQL("DELETE FROM songs WHERE list=?",new Object[]{list});
                    db.execSQL("DELETE FROM lists WHERE id=?",new Object[]{list});
                    return previous;
                }
            }
        }
        if (likes) db.execSQL("INSERT INTO desktop_likes VALUES(?)",new Object[]{list});
        return list;
    }

    private boolean samePlaylist(long first, long second) {
        String query = "SELECT title,artist,sid,mid,file FROM songs WHERE list=? ORDER BY rowid";
        try (Cursor a = db.rawQuery(query,new String[]{""+first});
             Cursor b = db.rawQuery(query,new String[]{""+second})) {
            if (a.getCount()!=b.getCount()) return false;
            while (a.moveToNext()) {
                if (!b.moveToNext()) return false;
                for (int i=0;i<5;i++) if (!Objects.equals(a.getString(i),b.getString(i))) return false;
            }
            return true;
        }
    }

    void store(List<Track> songs) {
        if (songs.isEmpty()) { skipped++; return; }
        db.beginTransaction();
        try {
            for (Track t : songs) {
                db.execSQL("INSERT OR IGNORE INTO tracks VALUES(?,?,?)",new Object[]{t.file,t.title,t.artist});
                if(t.modes!=0)db.execSQL("INSERT OR REPLACE INTO track_modes VALUES(?,? | COALESCE((SELECT mask FROM track_modes WHERE file=?),0))",new Object[]{t.file,t.modes,t.file});
                if (t.tint != 0) db.execSQL("INSERT OR REPLACE INTO colors VALUES(?,?)",new Object[]{t.file,t.tint});
                t.ids.forEach((set,maps) -> {
                    for (int map : maps) db.execSQL("INSERT OR IGNORE INTO ids VALUES(?,?,?)",new Object[]{t.file,set,map});
                });
            }
            db.setTransactionSuccessful();
        } finally { db.endTransaction(); }
    }

    // The archive is open only on the import worker. Cache one bounded JPEG per recording.
    static int tint(Source image, File dest) {
        try {
            BitmapFactory.Options opts = new BitmapFactory.Options();
            opts.inJustDecodeBounds = true;
            try(InputStream input=new Limited(image.open(),12*MB)){BitmapFactory.decodeStream(input,null,opts);}
            int dim = Math.max(opts.outWidth,opts.outHeight);
            if (dim <= 0 || dim > 8192) return 0;
            opts.inJustDecodeBounds = false;
            opts.inSampleSize = 1;
            while(dim/opts.inSampleSize>1920)opts.inSampleSize*=2;
            Bitmap b;
            try(InputStream input=new Limited(image.open(),12*MB)){b=BitmapFactory.decodeStream(input,null,opts);}
            if (b == null) return 0;
            if (!dest.isFile()) {
                File part = File.createTempFile("cover-", ".part", dest.getParentFile());
                try {
                    try(FileOutputStream out=new FileOutputStream(part)){
                        if(!b.compress(Bitmap.CompressFormat.JPEG,92,out))throw new IOException();
                    }
                    part.renameTo(dest);
                } finally { part.delete(); }
            }
            int r=0,g=0,blue=0,n=0;
            int step=Math.max(1,dim/opts.inSampleSize/32);
            for (int y=0;y<b.getHeight();y+=step) for (int x=0;x<b.getWidth();x+=step) {
                int c=b.getPixel(x,y);
                if (Color.alpha(c)<128) continue;
                r+=Color.red(c); g+=Color.green(c); blue+=Color.blue(c); n++;
            }
            b.recycle();
            return n==0 ? 0 : Color.rgb(12+r/n/2,12+g/n/2,12+blue/n/2);
        } catch (IOException | RuntimeException e) { return 0; }
    }

    private Source open(Uri uri) {
        return () -> {
            if (!ContentResolver.SCHEME_CONTENT.equals(uri.getScheme())) throw new IOException();
            InputStream in = getContentResolver().openInputStream(uri);
            if (in == null) throw new IOException();
            return in;
        };
    }

    void resumeFolder() {
        if (checkedResume) return;
        checkedResume = true;
        String saved = getSharedPreferences("wave",0).getString("importTree",null);
        if (saved != null) importFiles(Collections.singletonList(Uri.parse(saved)),true);
    }

    private void releaseTree(Uri tree) {
        getSharedPreferences("wave",0).edit().remove("importTree").commit();
        try { getContentResolver().releasePersistableUriPermission(tree,android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION); }
        catch (RuntimeException ignored) {}
        db.execSQL("DELETE FROM imported");
    }

    private long folderList;
    private void importTree(Uri tree) throws Exception {
        android.content.SharedPreferences prefs = getSharedPreferences("wave",0);
        String saved = prefs.getString("importTree",null);
        if (saved != null && !saved.equals(tree.toString())) releaseTree(Uri.parse(saved));
        try {
            getContentResolver().takePersistableUriPermission(tree,android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION);
            prefs.edit().putString("importTree",tree.toString()).commit();
        } catch (RuntimeException temporaryOnly) { /* Continue with the picker grant. */ }
        completed.clear();
        try (Cursor c = db.rawQuery("SELECT stamp FROM imported WHERE tree=?",new String[]{tree.toString()})) {
            while (c.moveToNext()) completed.add(c.getString(0));
        }
        try {
            FolderSize estimate = new FolderSize();
            String root = DocumentsContract.getTreeDocumentId(tree);
            scan(tree,root,0,estimate);
            visited = 0;
            if (estimate.estimate()>0) {
                folderEstimate = " · ≈"+((estimate.estimate()+MB-1)/MB)+" MiB";
                progress(folderEstimate.substring(3));
            }
            scan(tree,root,0,null);
        } catch (LowSpace | android.database.sqlite.SQLiteFullException full) {
            throw full;
        } catch (Exception unavailable) {
            lostFolder = true;
        } finally { completed.clear(); folderEstimate = ""; }
        releaseTree(tree);
    }

    private void scan(Uri tree, String parent, int depth, FolderSize estimate) throws Exception {
        if (depth > 8 || ++visited > 30000) throw new IOException();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree,parent);
        Map<String,Source> files = new LinkedHashMap<>();
        List<String> dirs = new ArrayList<>();
        Map<String,String> stamps = new HashMap<>();
        String[] columns = {Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,Document.COLUMN_MIME_TYPE,Document.COLUMN_SIZE,Document.COLUMN_LAST_MODIFIED};
        try (Cursor c = getContentResolver().query(children,columns,null,null,null)) {
            if (c == null) throw new IOException();
            int size = c.getColumnIndex(Document.COLUMN_SIZE), date = c.getColumnIndex(Document.COLUMN_LAST_MODIFIED);
            while (c.moveToNext()) {
                if (files.size()+dirs.size() >= 50000) throw new IOException();
                String id = c.getString(0);
                if (Document.MIME_TYPE_DIR.equals(c.getString(2))) dirs.add(id);
                else {
                    String name = key(c.getString(1));
                    if (name.startsWith(".") && name.endsWith(".osuwave")) continue;
                    long bytes = size<0 || c.isNull(size) ? 0 : c.getLong(size);
                    boolean archive = name.endsWith(".zip") || name.endsWith(".osz");
                    if (archive || name.endsWith(".osuwave")) stamps.put(name,archiveStamp(id,bytes,date<0 || c.isNull(date) ? 0 : c.getLong(date)));
                    if (estimate == null) files.put(name,open(DocumentsContract.buildDocumentUriUsingTree(tree,id)));
                    else if (archive && !completed.contains(stamps.get(name))) estimate.add(bytes,true);
                    else if (name.endsWith(".osuwave") && !completed.contains(stamps.get(name))) estimate.add(bytes,false);
                    else if (name.matches(".+[.](mp3|ogg|wav|m4a|flac|opus|aac)")) estimate.add(bytes,false);
                }
            }
        }
        if (files.keySet().stream().anyMatch(k -> k.endsWith(".osu"))) {
            progress(Integer.toString(++folderItems)+folderEstimate);
            try {
                ImportReport report = new ImportReport();
                storeImport(charts(files,dir,Library::tint,report),report);
            }
            catch (LowSpace | android.database.sqlite.SQLiteFullException full) { throw full; }
            catch (Exception e) { skipped++; }
        }
        for (String k : files.keySet()) if (k.endsWith(".osz") || k.endsWith(".zip") || k.endsWith(".osuwave")) {
            String stamp = stamps.get(k);
            if (stamp != null && completed.contains(stamp)) continue;
            try {
                int before = skipped;
                String position = Integer.toString(++folderItems);
                if (k.endsWith(".osuwave")) {
                    progress(position+folderEstimate);
                    folderList = mobileFile(files.get(k),false);
                } else folderList = importArchive(files.get(k),position,k.endsWith(".zip"),folderList);
                if (stamp != null && before==skipped)
                    db.execSQL("INSERT OR IGNORE INTO imported VALUES(?,?)",new Object[]{tree.toString(),stamp});
            }
            catch (LowSpace | android.database.sqlite.SQLiteFullException full) { throw full; }
            catch (Exception e) { skipped++; }
        }
        for (String id : dirs) {
            if (visited >= 30000) throw new IOException();
            try { scan(tree,id,depth+1,estimate); }
            catch (LowSpace | android.database.sqlite.SQLiteFullException full) { throw full; }
            catch (Exception e) { if (estimate==null) skipped++; else estimate.unknown=true; }
        }
    }

    private void progress(String value) {
        main.post(() -> {
            progress = value;
            if (home != null) home.showProgress();
        });
    }

    long importArchive(Source input, String position, boolean zip, long list) throws IOException {
        progress(position);
        ImportReport report = new ImportReport();
        report.includePlaylists = zip;
        if (batchIndex==null) batchIndex = new Index(tracks);
        if (zip) report.existing = batchIndex;
        report.estimate = bytes -> {
            String suffix = folderEstimate.isEmpty() ? " · ≈"+((bytes+MB-1)/MB)+" MiB" : folderEstimate;
            progress(position+suffix);
            report.progress = (n,total) -> progress(position+" · "+n+"/"+total+suffix);
        };
        List<Track> songs = archive(input,getCacheDir(),dir,Library::tint,report);
        storeImport(songs,report);
        for (Track song : songs) batchIndex.add(song);
        if (report.catalog != null) {
            try {
                JSONObject catalog = new JSONObject(new String(report.catalog,java.nio.charset.StandardCharsets.UTF_8));
                if (!"osu!wave-library".equals(catalog.get("format")) || !Integer.valueOf(1).equals(catalog.get("version")))
                    throw new JSONException("catalog");
                list = desktopBackup(catalog);
            }
            catch (android.database.sqlite.SQLiteFullException full) { throw full; }
            catch (Exception badCatalog) { skipped++; }
        }
        for (byte[] bytes : report.playlists) {
            try { list = playlist(() -> new ByteArrayInputStream(bytes)); }
            catch (android.database.sqlite.SQLiteFullException full) { throw full; }
            catch (Exception badPlaylist) { skipped++; }
        }
        return list;
    }

    private void storeImport(List<Track> songs, ImportReport report) throws LowSpace {
        skipped += report.skipped;
        if (!songs.isEmpty() || (!report.alreadyLocal && !report.lowSpace && report.skipped==0 && report.playlists.isEmpty())) store(songs);
        if (report.lowSpace) throw new LowSpace();
    }

    volatile boolean restoring;
    void restoreSongs(String ticket,List<RestorePC.Song> songs){
        restoreSongs(ticket,songs,0);
    }
    void restoreSongs(String ticket,List<RestorePC.Song> songs,long destination){
        if(busy)return;
        restoring=true;
        work(()->{
            try{
                int n=0,errors=0;
                Map<String,String> downloaded=new HashMap<>();
                Mirror mirrors=new Mirror();
                for(RestorePC.Song s:songs){
                    if(!restoring)break;
                    progress("↓ "+(++n)+"/"+songs.size());
                    try{
                        Track track=RestorePC.fetch(this,dir,ticket,s,mirrors);
                        store(Collections.singletonList(track));
                        if(!ticket.startsWith("cloud:")&&s.map>0)
                            downloaded.put("pc-"+s.set+"-"+s.map,track.file);
                        errors=0;
                    }catch(LowSpace | android.database.sqlite.SQLiteFullException full){throw full;}
                    catch(Mirror.Pause pause){skipped+=songs.size()-n+1;break;}
                    catch(Exception failure){
                        skipped++;
                        if(++errors>=3){skipped+=songs.size()-n;break;}
                    }
                }
                if(!downloaded.isEmpty())main.post(()->{
                    Set<String> likedFiles=new HashSet<>();
                    downloaded.forEach((remote,file)->{if(hearts.contains(remote))likedFiles.add(file);});
                    desktopHearts(likedFiles);
                });
                return destination;
            }finally{restoring=false;}
        });
    }

    void receiveTransfer(ConnectLink link,String route,int[] sizes){
        if(busy){pendingImports.addLast(()->receiveTransfer(link,route,sizes));return;}
        work(()->{
            long list=0;
            boolean ok=false;
            try{
                for(int i=0;i<sizes.length;i++){
                    int bytes=sizes[i];
                    String step=(i+1)+"/"+sizes.length;
                    if(getCacheDir().getUsableSpace()<3L*bytes+RESERVE)throw new LowSpace();
                    File zip=File.createTempFile("inbox-",".zip",getCacheDir());
                    try{
                        try(FileOutputStream file=new FileOutputStream(zip)){
                            int offset=0,attempt=0;
                            while(offset<bytes){
                                int size=Math.min(MB,bytes-offset);
                                byte[] part;
                                try{
                                    part=link.read(route+"/"+i+"/"+offset,size);
                                    if(part.length!=size)throw new IOException();
                                }catch(IOException e){
                                    if(link.closed||++attempt>2)throw e;
                                    Thread.sleep(400L*attempt);continue;
                                }
                                file.write(part);offset+=size;attempt=0;
                                progress(step+" · "+(100L*offset/bytes)+"%");
                            }
                        }
                        list=importArchive(()->new FileInputStream(zip),step,true,list);
                    }finally{zip.delete();}
                }
                ok=skipped==0;
                return list;
            }finally{
                String status=ok?"ok":"failed";
                int label=ok?R.string.transfer_done:R.string.transfer_error;
                try{link.read(route+"/"+status,16);}catch(IOException ignored){}
                main.post(()->{if(home!=null){home.resetFilters();home.toast(t(label));}});
            }
        });
    }

    void fromPC(ConnectLink link,List<WaveConnect.Item> songs) {
        if(busy){pendingImports.addLast(()->fromPC(link,songs));return;}
        work(()->{
            long list=selected;
            if(songs.isEmpty()){
                byte[] catalog=link.read("/catalog",24*MB);
                return mobileFile(()->new ByteArrayInputStream(catalog),false);
            }
            int n=0;
            for(WaveConnect.Item song:songs){
                if(link.closed)break;
                String step=(++n)+"/"+songs.size();
                progress(step);
                song.prepare(link);
                if(getCacheDir().getUsableSpace()<3L*song.bytes+RESERVE)throw new LowSpace();
                File zip=File.createTempFile("wave-",".zip",getCacheDir());
                try{
                    try(FileOutputStream file=new FileOutputStream(zip)){
                        if(!song.chunks&&link.peer==null){
                            if(link.fetch("/zip/"+song.id,file,song.bytes)!=song.bytes)throw new IOException();
                        } else {
                            int offset=0,attempt=0;
                            while(offset<song.bytes){
                                int size=Math.min(MB,song.bytes-offset);
                                byte[] part;
                                try{
                                    part=link.read("/zip/"+song.id+"/"+offset,size);
                                    if(part.length!=size)throw new IOException();
                                }catch(IOException error){
                                    if(link.closed||++attempt>3)throw error;
                                    Thread.sleep(600L*attempt);
                                    continue;
                                }
                                file.write(part);
                                offset+=size;
                                attempt=0;
                                progress(step+" · "+(100L*offset/song.bytes)+"%");
                            }
                        }
                    }
                    list=importArchive(()->new FileInputStream(zip),step,true,list);
                    Track imported=batchIndex.recording(song.stream);
                    if(imported!=null&&song.stream.waveform!=null)
                        Peaks.save(getCacheDir(),imported.file,song.stream.waveform);
                } finally {zip.delete();}
            }
            return list;
        });
    }

    void importFiles(List<Uri> uris, boolean tree) {
        if (busy) {
            pendingImports.addLast(() -> importFiles(uris,tree));
            return;
        }
        work(() -> {
            long list = selected;
            int current = 0;
            for (Uri uri : uris) try {
                if (tree) { folderList = list; importTree(uri); list = folderList; continue; }
                String position = (++current)+"/"+uris.size();
                String name;
                try (Cursor c = getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)) {
                    if (c == null || !c.moveToFirst()) throw new IOException();
                    name = key(c.getString(0));
                }
                if (name.endsWith(".osuwave") || name.endsWith(".wavebackup")) {
                    progress(position);
                    list = mobileFile(open(uri),name.endsWith(".wavebackup"));
                }
                else if (name.endsWith(".osz") || name.endsWith(".zip")) list = importArchive(open(uri),position,name.endsWith(".zip"),list);
                else skipped++;
            } catch (LowSpace | android.database.sqlite.SQLiteFullException full) { throw full; }
            catch (Exception e) { skipped++; }
            return list;
        });
    }
}
