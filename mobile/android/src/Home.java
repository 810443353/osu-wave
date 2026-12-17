package com.tohrumeow.osuwave.preview;

import static com.tohrumeow.osuwave.preview.Words.t;

import android.app.*;
import android.content.*;
import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.*;
import android.provider.Settings;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.util.*;
import static com.tohrumeow.osuwave.preview.Maps.Track;

public final class Home extends Activity {
    private static final int PINK=0xffff80ab, WHITE=0xfff7f6f7, MUTED=0xffaaa8af, PANEL=0xff202024;
    private static final int FULL=-1, WRAP=-2;
    private Library app;
    Appearance appearance;
    Room room;
    private LinearLayout top;
    Sleeve sleeve;
    private TextView roomBanner;
    private boolean openOnStart;
    private TextView heading, count, empty, overlay, time;
    private SeekBar seek;
    private EditText search;
    private ListView songs;
    private final Rows rows = new Rows();
    private final List<Track> shown = new ArrayList<>();
    private boolean seeking, requesting;
    private final Handler clock = new Handler(Looper.getMainLooper());
    private final Runnable tick = new Runnable() {
        public void run() {
            Player p = app.player;
            if (p == null || sleeve.dialog!=null) return;
            if (!seeking) {
                int position=p.position(),duration=p.duration();
                if(seek.getMax()!=duration)seek.setMax(duration);
                seek.setProgress(position);
                String label=stamp(position)+" / "+stamp(duration);
                if(!label.contentEquals(time.getText()))time.setText(label);
            }
            if (p.playing && app.visible) clock.postDelayed(this,750);
        }
    };
    static int dp(Context c,int units) { return Math.round(c.getResources().getDisplayMetrics().density*units); }
    static String stamp(int ms) { int sec=ms/1000%60; return ms/60000+(sec<10?":0":":")+sec; }
    static GradientDrawable bg(Context c,int color,int radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(c,radius));
        return shape;
    }
    static LinearLayout line(Context c,boolean stack) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(stack ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }
    static TextView text(Context c,String label,int size,int color) {
        TextView t = new TextView(c);
        t.setText(label);
        t.setSingleLine();
        t.setEllipsize(TextUtils.TruncateAt.END);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER_VERTICAL);
        return t;
    }
    TextView button(String title, Runnable action) {
        TextView t = text(this,title,14,PINK);
        t.setGravity(Gravity.CENTER);
        t.setMinHeight(dp(this,48));
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setOnClickListener(v -> action.run());
        return t;
    }
    static LinearLayout.LayoutParams stretch() { return new LinearLayout.LayoutParams(0,WRAP,1); }
    private static LinearLayout labels(Context c,String a,String b) {
        LinearLayout title = line(c,true);
        title.setPadding(dp(c,10),0,dp(c,6),0);
        TextView first = text(c,a,15,WHITE);
        first.setTypeface(Typeface.DEFAULT_BOLD);
        title.addView(first);
        title.addView(text(c,b,13,MUTED));
        return title;
    }
    Capsule.Options options;
    void settings() {
        options = new Capsule.Options(this,app.player);
        options.show();
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        app = (Library)getApplication();
        requesting = saved != null && saved.getBoolean("request");
        boolean large = getResources().getConfiguration().screenWidthDp >= 600;
        boolean wide = large &&
            getResources().getConfiguration().screenWidthDp > getResources().getConfiguration().screenHeightDp;
        LinearLayout root = line(this,!wide);
        LinearLayout controls = wide ? line(this,true) : root;
        LinearLayout content = wide ? line(this,true) : root;
        if (wide) {
            controls.setGravity(Gravity.TOP);
            content.setGravity(Gravity.TOP);
            controls.setPadding(0,0,dp(this,16),0);
            ScrollView left=new ScrollView(this);
            left.addView(controls,FULL,WRAP);
            root.addView(left,dp(this,324),FULL);
            root.addView(content,new LinearLayout.LayoutParams(0,FULL,1));
        }
        appearance=new Appearance(this,root);
        root.setGravity(Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        // Some system decor themes consume all insets before they reach our view.
        int sidePadding = Math.max(dp(this,18),(getResources().getDisplayMetrics().widthPixels-dp(this,wide ? 1000 : 700))/2);
        root.setPadding(sidePadding,dp(this,12),sidePadding,dp(this,6));
        root.setOnApplyWindowInsetsListener((v,i) -> {
            v.setPadding(sidePadding+i.getSystemWindowInsetLeft(),dp(this,12)+i.getSystemWindowInsetTop(),
                sidePadding+i.getSystemWindowInsetRight(),dp(this,6)+i.getSystemWindowInsetBottom());
            return i;
        });
        root.setFocusableInTouchMode(true);
        top = line(this,true);
        roomBanner=button("Listening Room",this::openRoom);
        roomBanner.setTag("roomBanner");
        roomBanner.setBackground(bg(this,0xdd372433,14));
        roomBanner.setVisibility(View.GONE);
        roomBanner.setMinHeight(dp(this,38));
        int edge=dp(this,wide?192:large?142:getResources().getConfiguration().screenHeightDp<640?54:78);
        sleeve=new Sleeve(this,app,edge);
        LinearLayout.LayoutParams sleeveParams=new LinearLayout.LayoutParams(edge*145/100,edge);
        sleeveParams.gravity=Gravity.CENTER_HORIZONTAL;
        sleeveParams.setMargins(0,dp(this,8),0,dp(this,8));
        if (!large) {
            controls.addView(roomBanner,FULL,WRAP);
            controls.addView(sleeve,sleeveParams);
            controls.addView(top,FULL,WRAP);
        }
        LinearLayout header = line(this,false);
        ImageView vinyl = new ImageView(this);
        vinyl.setImageResource(R.drawable.vinyl);
        header.addView(vinyl,dp(this,40),dp(this,40));
        TextView brand = text(this,"  osu!wave",22,WHITE);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        header.addView(brand,stretch());
        TextView add = button(t(R.string.import_btn),this::imports);
        add.setTextColor(0xff1a151a);
        add.setBackground(bg(this,PINK,25));
        header.addView(add,dp(this,112),dp(this,48));
        controls.addView(header,FULL,dp(this,62));
        LinearLayout tools=line(this,false);
        TextView themes=button(t(R.string.themes),appearance::show);
        themes.setTag("themes");
        TextView guide=button(t(R.string.guide),()->new AlertDialog.Builder(this).setTitle(t(R.string.guide))
            .setMessage(t(R.string.guide_text)).setPositiveButton(t(R.string.done),null).show());
        guide.setTag("guide");
        tools.addView(guide,stretch());
        tools.addView(themes,stretch());
        TextView lang=button(t(R.string.languages),()->Words.choose(this));
        lang.setTextSize(13);
        tools.addView(lang,dp(this,124),WRAP);
        controls.addView(tools,FULL,WRAP);
        LinearLayout footer = line(this,false);
        footer.addView(button(t(R.string.playlists),this::chooseList),stretch());
        footer.addView(button(t(R.string.room),this::openRoom),stretch());
        overlay = button("",this::settings);
        footer.addView(overlay,stretch());
        // Keep tablet navigation stationary as the current track appears and disappears.
        if (large) {
            controls.addView(footer,FULL,WRAP);
            controls.addView(roomBanner,FULL,WRAP);
            controls.addView(sleeve,sleeveParams);
            controls.addView(top,FULL,WRAP);
        }
        heading = button("",this::chooseList);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setTextSize(20);
        content.addView(heading,FULL,WRAP);
        search = new EditText(this);
        search.setHint(t(R.string.search));
        search.setHintTextColor(MUTED);
        search.setTextSize(15);
        search.setSingleLine();
        search.setPadding(dp(this,16),0,dp(this,12),0);
        search.setBackground(bg(this,PANEL,16));
        search.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s,int a,int b,int c) {}
            public void onTextChanged(CharSequence s,int a,int b,int c) { filter(); }
            public void afterTextChanged(Editable s) {}
        });
        content.addView(search,FULL,dp(this,48));
        count = text(this,"",13,MUTED);
        content.addView(count,FULL,dp(this,36));
        empty = text(this,"",16,MUTED);
        empty.setSingleLine(false);
        empty.setGravity(Gravity.CENTER);
        content.addView(empty,new LinearLayout.LayoutParams(FULL,0,1));
        songs = new ListView(this);
        songs.setId(android.R.id.list);
        songs.setDivider(null);
        songs.setAdapter(rows);
        songs.setEmptyView(empty);
        songs.setOnItemClickListener((v,item,pos,id) -> play(pos));
        songs.setOnItemLongClickListener((v,item,pos,id) -> {
            if (pos < 0 || pos >= shown.size()) return false;
            edit(shown.get(pos));
            return true;
        });
        content.addView(songs,new LinearLayout.LayoutParams(FULL,0,1));
        if (!large) controls.addView(footer,FULL,WRAP);
        setContentView(root);
        handleReturn(getIntent());
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        handleReturn(intent);
    }
    void openRoom(){
        if(room==null)room=new Room(this,app);
        room.show();
    }
    private void handleReturn(Intent intent){
        if(intent!=null&&"listening-room".equals(intent.getAction())){
            if(app.home==this&&app.activeRoom!=null)openRoom();
            else openOnStart=true;
            setIntent(new Intent(this,Home.class));
        }
        if(intent!=null&&Intent.ACTION_VIEW.equals(intent.getAction())&&BrowserLogin.callback(intent.getData())){
            app.login.finish(intent.getData());
            setIntent(new Intent(this,Home.class));
        }
    }
    void loginStatus(String message){
        if(room==null)room=new Room(this,app);
        room.signedIn(message);
    }

    @Override protected void onStart() {
        super.onStart();
        app.visible = true;
        app.home = this;
        appearance.resume();
        if(room==null&&app.activeRoom!=null){room=app.activeRoom;room.attach(this);}
        if(room!=null)room.visibility(true);
        if(openOnStart&&app.activeRoom!=null)openRoom();
        openOnStart=false;
        if(app.loginMessage!=null){loginStatus(app.loginMessage);app.loginMessage=null;}
        if (app.player != null) app.player.overlay();
        refresh();
    }
    @Override protected void onResume() {
        super.onResume();
        if (requesting) {
            requesting = false;
            getSharedPreferences("wave",0).edit().putBoolean("overlay",Settings.canDrawOverlays(this)).apply();
        }
        overlayLabel();
    }
    @Override protected void onSaveInstanceState(Bundle b) { b.putBoolean("request",requesting); super.onSaveInstanceState(b); }
    @Override protected void onDestroy() {
        appearance.destroy();
        sleeve.destroy();
        if (room!=null) {
            if(isChangingConfigurations()&&room.connected())room.detach();
            else room.destroy();
        }
        if (options!=null) {
            options.setOnDismissListener(null);
            options.dismiss();
            options=null;
        }
        super.onDestroy();
    }
    @Override protected void onStop() {
        appearance.pause();
        sleeve.clear();
        clock.removeCallbacks(tick);
        if (app.home == this) {
            app.visible = false;
            if (room!=null) room.visibility(false);
            app.home = null;
            if (app.player != null) app.player.overlay();
        }
        super.onStop();
    }
    void overlayLabel() {
        boolean on = getSharedPreferences("wave",0).getBoolean("overlay",false) && Settings.canDrawOverlays(this);
        overlay.setText(on ? t(R.string.pill_on) : t(R.string.pill_off));
    }
    void toggleOverlay() {
        SharedPreferences prefs = getSharedPreferences("wave",0);
        if (Settings.canDrawOverlays(this)) {
            prefs.edit().putBoolean("overlay",!prefs.getBoolean("overlay",false)).apply();
            overlayLabel();
        } else new AlertDialog.Builder(this).setTitle(t(R.string.overlay_title))
            .setMessage(t(R.string.overlay_help))
            .setNegativeButton(t(R.string.cancel),null).setPositiveButton(t(R.string.open_settings),(d,i) -> {
                try {
                    requesting = true;
                    startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));
                } catch (ActivityNotFoundException e) { requesting = false; toast(t(R.string.unavailable)); }
            }).show();
    }
    private void toast(String message) { Toast.makeText(this,message,Toast.LENGTH_SHORT).show(); }
    void syncPosition(){
        clock.removeCallbacks(tick);
        if(app.home==this&&sleeve.dialog==null&&seek!=null&&seek.isAttachedToWindow())tick.run();
    }
    void now() {
        if(app.home!=this||!app.visible)return;
        top.removeAllViews();
        clock.removeCallbacks(tick);
        rows.notifyDataSetChanged();
        Player p = app.player;
        Capsule style = new Capsule(this);
        roomBanner.setVisibility(app.activeRoom!=null&&(style.hidden||p==null||p.track==null)?View.VISIBLE:View.GONE);
        sleeve.update(p);
        if (p == null || p.track == null) return;
        if (style.hidden) return;
        top.addView(style.rail(this,p,false),FULL,dp(this,style.height(p)));
        LinearLayout progress = line(this,false);
        time = text(this,"",12,MUTED);
        if(p.guest!=null)return;
        seek = new SeekBar(this);
        seek.setProgressTintList(ColorStateList.valueOf(PINK));
        seek.setThumbTintList(ColorStateList.valueOf(PINK));
        seeking = false;
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener() {
            public void onStartTrackingTouch(SeekBar s) { seeking = true; }
            public void onStopTrackingTouch(SeekBar s) { seeking = false; p.seek(s.getProgress()); }
            public void onProgressChanged(SeekBar s,int n,boolean user) {
                if (user) time.setText(stamp(n)+" / "+stamp(p.duration()));
            }
        });
        progress.addView(seek,stretch());
        progress.addView(time);
        top.addView(progress,FULL,dp(this,40));
        tick.run();
    }
    void refresh() {
        heading.setText((app.selected==-1?t(R.string.favorites):app.lists.getOrDefault(app.selected,t(R.string.all_music)))+"  ▾");
        filter();
        now();
    }
    private void filter() {
        String q = search.getText().toString().trim().toLowerCase(Locale.ROOT);
        shown.clear();
        int available = 0;
        for (Track t : app.rows) if ((app.selected!=-1 || app.liked(t)) && (q.isEmpty() || (t.title+" "+t.artist).toLowerCase(Locale.ROOT).contains(q))) {
            shown.add(t);
            if (app.index.match(t) != null) available++;
        }
        count.setText(app.busy ? t(R.string.reading) : t(R.string.available)+available+t(R.string.of_total)+shown.size()+"     "+app.status);
        empty.setText(!q.isEmpty() ? t(R.string.no_matches) : app.selected==-1 ? t(R.string.no_hearts) : app.selected!=0 ? t(R.string.empty_list) :
            t(R.string.empty_help));
        rows.notifyDataSetChanged();
    }
    private void imports() {
        if (app.busy) return;
        new AlertDialog.Builder(this).setTitle(t(R.string.copy_music))
            .setItems(new String[]{t(R.string.import_files),t(R.string.import_dir)},(d,i) -> {
                Intent intent = new Intent(i == 1 ? Intent.ACTION_OPEN_DOCUMENT_TREE : Intent.ACTION_OPEN_DOCUMENT);
                if (i==0) intent.setType("*/*").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
                try { startActivityForResult(intent,i+1); }
                catch (ActivityNotFoundException e) { toast(t(R.string.no_picker)); }
            }).show();
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if (result != RESULT_OK || data == null || (request != 1 && request != 2)) return;
        List<Uri> uris = new ArrayList<>();
        ClipData clips = data.getClipData();
        if (clips != null) for (int i=0;i<clips.getItemCount();i++) uris.add(clips.getItemAt(i).getUri());
        else if (data.getData()!=null) uris.add(data.getData());
        app.importFiles(uris,request==2);
    }
    private void play(int pos) {
        if (app.home != this || pos < 0 || pos >= shown.size()) return;
        Track row = shown.get(pos);
        if (app.index.match(row)==null) {
            AlertDialog.Builder missing = new AlertDialog.Builder(this).setTitle(row.title)
                .setMessage(t(R.string.need_map))
                .setPositiveButton(t(R.string.import_action),(d,i) -> imports());
            if (!row.ids.isEmpty()) missing.setNeutralButton(t(R.string.visit),(d,i) -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://osu.ppy.sh/beatmapsets/"+row.ids.keySet().iterator().next()))); }
                catch (ActivityNotFoundException e) { toast(t(R.string.no_browser)); }
            });
            missing.show();
            return;
        }
        if(app.activeRoom!=null&&app.activeRoom.guest()){openRoom();return;}
        app.queue = new ArrayList<>();
        for (Track r : shown) {
            Track t = app.index.match(r);
            if (r==row) app.start = app.queue.size();
            if (t!=null) app.queue.add(t);
        }
        startForegroundService(new Intent(this,Player.class).setAction("play"));
    }
    private void chooseList() {
        if (app.busy) return;
        List<Long> ids = new ArrayList<>(app.lists.keySet());
        List<String> options = new ArrayList<>(app.lists.values());
        ids.add(0,-1L);
        options.add(0,t(R.string.favorites));
        options.add(0,t(R.string.all_music));
        if (app.selected>0) options.add(t(R.string.delete_current));
        new AlertDialog.Builder(this).setTitle(t(R.string.playlists)).setItems(options.toArray(new String[0]),(d,i) -> {
            if (i>ids.size()) new AlertDialog.Builder(this).setTitle(t(R.string.delete_list)).setMessage(t(R.string.music_stays))
                .setNegativeButton(t(R.string.cancel),null).setPositiveButton(t(R.string.delete_action),(dialog,k) -> app.deleteList()).show();
            else { search.setText(""); app.select(i==0 ? 0 : ids.get(i-1)); }
        }).show();
    }
    private void edit(Track row) {
        if (app.busy) return;
        Track song = app.index.match(row);
        List<Long> ids = new ArrayList<>(app.lists.keySet());
        List<String> options = new ArrayList<>(app.lists.values());
        options.add(0,t(R.string.add_list));
        if (app.selected>0) options.add(t(R.string.remove_current));
        new AlertDialog.Builder(this).setTitle(t(R.string.add_to)).setItems(options.toArray(new String[0]),(d,i) -> {
            if (i>ids.size()) app.remove(app.rows.indexOf(row));
            else if (song==null) toast(t(R.string.import_first));
            else if (i!=0) app.add(ids.get(i-1),"",song);
            else {
                EditText name = new EditText(this);
                name.setSingleLine();
                name.setHint(t(R.string.name));
                name.setFilters(new InputFilter[]{new InputFilter.LengthFilter(54)});
                new AlertDialog.Builder(this).setTitle(t(R.string.new_list)).setView(name).setPositiveButton(t(R.string.add),(dialog,k) -> {
                    String value = name.getText().toString().trim();
                    if (!value.isEmpty()) app.add(0,value,song);
                }).show();
            }
        }).show();
    }
    private final class Rows extends BaseAdapter {
        public int getCount() { return shown.size(); }
        public Track getItem(int i) { return shown.get(i); }
        public long getItemId(int i) { return i; }
        public View getView(int i,View recycled,ViewGroup parent) {
            LinearLayout row = (LinearLayout)recycled;
            if (row==null) {
                row = line(Home.this,false);
                row.setMinimumHeight(dp(Home.this,64));
                row.addView(text(Home.this,"",13,MUTED),dp(Home.this,36),WRAP);
                row.addView(labels(Home.this,"",""),stretch());
                ImageButton heart=new ImageButton(Home.this);
                heart.setBackground(null);
                heart.setFocusable(false);
                heart.setTag("heart");
                row.addView(heart,dp(Home.this,44),dp(Home.this,48));
                TextView more = button("•••",() -> {});
                more.setFocusable(false);
                more.setContentDescription(t(R.string.edit_list));
                row.addView(more,dp(Home.this,48),WRAP);
            }
            Track t = shown.get(i), match = app.index.match(t);
            boolean active = match!=null && app.player!=null && app.player.track!=null && match.file.equals(app.player.track.file);
            TextView number = (TextView)row.getChildAt(0);
            number.setText(active ? "▶" : ""+(i+1));
            number.setTextColor(active ? PINK : MUTED);
            number.setGravity(Gravity.CENTER);
            LinearLayout title = (LinearLayout)row.getChildAt(1);
            TextView first = (TextView)title.getChildAt(0);
            first.setText(t.title);
            first.setTextColor(active ? PINK : match==null ? MUTED : WHITE);
            ((TextView)title.getChildAt(1)).setText((match==null ? t(R.string.no_map) : "")+t.artist);
            ImageButton heart=(ImageButton)row.getChildAt(2);
            boolean liked=app.liked(match);
            heart.setImageResource(liked?R.drawable.liked:R.drawable.heart);
            heart.setColorFilter(liked?PINK:MUTED);
            heart.setContentDescription(t(liked?R.string.unlike:R.string.like));
            heart.setVisibility(match==null?View.INVISIBLE:View.VISIBLE);
            heart.setOnClickListener(v->app.toggleHeart(match));
            row.getChildAt(3).setOnClickListener(v -> edit(t));
            return row;
        }
    }
}
