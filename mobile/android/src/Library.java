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
    private int visited, skipped;
    Map<String,Track> tracks = new LinkedHashMap<>();
    Map<Long,String> lists = new LinkedHashMap<>();
    List<Track> rows = new ArrayList<>();
    Index index = new Index(tracks);
    long selected;
    Home home;
    BrowserLogin login;
    String loginMessage;
    Player player;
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
    String status = "";

    @Override public void onCreate() {
        super.onCreate();
        Words.init(this);
        hearts.addAll(getSharedPreferences("favorites",0).getStringSet("files",Collections.emptySet()));
        login=new BrowserLogin(this);
        dir = getDir("music", MODE_PRIVATE);
        long last = getSharedPreferences("wave",0).getLong("list",0);
        work(() -> {
            db = openOrCreateDatabase("wave.db",MODE_PRIVATE,null);
            db.execSQL("CREATE TABLE IF NOT EXISTS tracks(file TEXT PRIMARY KEY,title TEXT,artist TEXT)");
            db.execSQL("CREATE TABLE IF NOT EXISTS colors(file TEXT PRIMARY KEY,tint INTEGER)");
            db.execSQL("CREATE TABLE IF NOT EXISTS ids(file TEXT,sid INTEGER,mid INTEGER,PRIMARY KEY(file,sid,mid))");
            db.execSQL("CREATE TABLE IF NOT EXISTS lists(id INTEGER PRIMARY KEY AUTOINCREMENT,name TEXT)");
            db.execSQL("CREATE TABLE IF NOT EXISTS songs(list INTEGER,title TEXT,artist TEXT,sid INTEGER,mid INTEGER,file TEXT)");
            return last;
        });
    }

    interface Job { long run() throws Exception; }
    void work(Job job) {
        if (busy) return;
        busy = true;
        status = "…";
        if (home != null) home.refresh();
        worker.execute(() -> {
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            skipped = visited = 0;
            long target = selected;
            try { target = job.run(); }
            catch (Exception e) { skipped++; }
            try { load(target); }
            catch (Exception e) { main.post(() -> {
                busy = false;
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
        try (Cursor c = db.rawQuery("SELECT * FROM ids",null)) {
            while (c.moveToNext()) all.get(c.getString(0)).add(c.getInt(1),c.getInt(2));
        }
        try (Cursor c = db.rawQuery("SELECT * FROM colors",null)) {
            while (c.moveToNext()) all.get(c.getString(0)).tint = c.getInt(1);
        }
        try (Cursor c = db.rawQuery("SELECT * FROM lists",null)) {
            while (c.moveToNext()) names.put(c.getLong(0),c.getString(1));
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
        main.post(() -> {
            selected = id;
            getSharedPreferences("wave",0).edit().putLong("list",id).apply();
            tracks = all;
            lists = names;
            rows = current;
            index = lookup;
            status = skipped == 0 ? "" : t(R.string.skipped)+skipped;
            busy = false;
            if (home != null) {
                home.sleeve.clear();
                home.refresh();
            }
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
            db.execSQL("INSERT INTO songs VALUES(?,?,?,0,0,?)",new Object[]{list,song.title,song.artist,song.file});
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
                db.execSQL("DELETE FROM lists WHERE id=?",new Object[]{selected});
                db.setTransactionSuccessful();
            } finally { db.endTransaction(); }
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
        JSONObject data = new JSONObject(text(source,4*MB));
        JSONArray songs = data.getJSONArray("songs");
        if (!"osu!wave-playlist".equals(data.getString("format")) || data.getInt("version") != 1
                || songs.length() == 0 || songs.length() > 5000) throw new JSONException("format");
        db.beginTransaction();
        try {
            long list = create(label(data,"name",54));
            for (int i=0; i<songs.length(); i++) {
                JSONObject s = songs.getJSONObject(i);
                int set = id(s,"setId"), map = id(s,"mapId");
                if (set == 0 && map != 0) throw new JSONException("setId");
                String title = label(s,s.has("titleUnicode") ? "titleUnicode" : "title",300);
                String artist = label(s,s.has("artistUnicode") ? "artistUnicode" : "artist",300);
                db.execSQL("INSERT INTO songs VALUES(?,?,?,?,?,NULL)",new Object[]{list,title,artist,set,map});
            }
            db.setTransactionSuccessful();
            return list;
        } finally { db.endTransaction(); }
    }

    void store(List<Track> songs) {
        if (songs.isEmpty()) { skipped++; return; }
        db.beginTransaction();
        try {
            for (Track t : songs) {
                db.execSQL("INSERT OR IGNORE INTO tracks VALUES(?,?,?)",new Object[]{t.file,t.title,t.artist});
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
            while(dim/opts.inSampleSize>960)opts.inSampleSize*=2;
            Bitmap b;
            try(InputStream input=new Limited(image.open(),12*MB)){b=BitmapFactory.decodeStream(input,null,opts);}
            if (b == null) return 0;
            if (!dest.isFile()) {
                File part = File.createTempFile("cover-", ".part", dest.getParentFile());
                try {
                    try(FileOutputStream out=new FileOutputStream(part)){
                        if(!b.compress(Bitmap.CompressFormat.JPEG,87,out))throw new IOException();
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

    private void scan(Uri tree, String parent, int depth) throws Exception {
        if (depth > 8 || ++visited > 30000) throw new IOException();
        Uri children = DocumentsContract.buildChildDocumentsUriUsingTree(tree,parent);
        Map<String,Source> files = new LinkedHashMap<>();
        List<String> dirs = new ArrayList<>();
        String[] columns = {Document.COLUMN_DOCUMENT_ID,Document.COLUMN_DISPLAY_NAME,Document.COLUMN_MIME_TYPE};
        try (Cursor c = getContentResolver().query(children,columns,null,null,null)) {
            if (c == null) throw new IOException();
            while (c.moveToNext()) {
                if (files.size()+dirs.size() >= 50000) throw new IOException();
                String id = c.getString(0);
                if (Document.MIME_TYPE_DIR.equals(c.getString(2))) dirs.add(id);
                else files.put(key(c.getString(1)),open(DocumentsContract.buildDocumentUriUsingTree(tree,id)));
            }
        }
        if (files.keySet().stream().anyMatch(k -> k.endsWith(".osu"))) {
            try { store(charts(files,dir,Library::tint)); } catch (Exception e) { skipped++; }
        }
        for (String k : files.keySet()) if (k.endsWith(".osz")) {
            try { store(archive(files.get(k),getCacheDir(),dir,Library::tint)); } catch (Exception e) { skipped++; }
        }
        for (String id : dirs) {
            if (visited >= 30000) throw new IOException();
            try { scan(tree,id,depth+1); } catch (Exception e) { skipped++; }
        }
    }

    void importFiles(List<Uri> uris, boolean tree) {
        work(() -> {
            long list = selected;
            for (Uri uri : uris) try {
                if (tree) { scan(uri,DocumentsContract.getTreeDocumentId(uri),0); continue; }
                String name;
                try (Cursor c = getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)) {
                    if (c == null || !c.moveToFirst()) throw new IOException();
                    name = key(c.getString(0));
                }
                if (name.endsWith(".osuwave")) list = playlist(open(uri));
                else if (name.endsWith(".osz") || name.endsWith(".zip")) store(archive(open(uri),getCacheDir(),dir,Library::tint));
                else skipped++;
            } catch (Exception e) { skipped++; }
            return list;
        });
    }
}
