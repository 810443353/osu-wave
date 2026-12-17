package com.tohrumeow.osuwave.preview;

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
    private LinearLayout top;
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
            if (p == null) return;
            if (!seeking) {
                seek.setMax(p.duration());
                seek.setProgress(p.position());
                time.setText(stamp(p.position())+" / "+stamp(p.duration()));
            }
            if (p.playing && app.visible) clock.postDelayed(this,750);
        }
    };
    static int dp(Context c,int units) { return Math.round(c.getResources().getDisplayMetrics().density*units); }
    private static String stamp(int ms) { return String.format(Locale.ROOT,"%d:%02d",ms/60000,ms/1000%60); }
    private static GradientDrawable bg(Context c,int color,int radius) {
        GradientDrawable shape = new GradientDrawable();
        shape.setColor(color);
        shape.setCornerRadius(dp(c,radius));
        return shape;
    }
    private static LinearLayout line(Context c,boolean stack) {
        LinearLayout l = new LinearLayout(c);
        l.setOrientation(stack ? LinearLayout.VERTICAL : LinearLayout.HORIZONTAL);
        l.setGravity(Gravity.CENTER_VERTICAL);
        return l;
    }
    private static TextView text(Context c,String label,int size,int color) {
        TextView t = new TextView(c);
        t.setText(label);
        t.setSingleLine();
        t.setEllipsize(TextUtils.TruncateAt.END);
        t.setTextSize(size);
        t.setTextColor(color);
        t.setGravity(Gravity.CENTER_VERTICAL);
        return t;
    }
    private TextView button(String title, Runnable action) {
        TextView t = text(this,title,14,PINK);
        t.setGravity(Gravity.CENTER);
        t.setMinHeight(dp(this,48));
        t.setTypeface(Typeface.DEFAULT_BOLD);
        t.setOnClickListener(v -> action.run());
        return t;
    }
    private static LinearLayout.LayoutParams stretch() { return new LinearLayout.LayoutParams(0,WRAP,1); }
    private static LinearLayout labels(Context c,String a,String b) {
        LinearLayout title = line(c,true);
        title.setPadding(dp(c,10),0,dp(c,6),0);
        TextView first = text(c,a,15,WHITE);
        first.setTypeface(Typeface.DEFAULT_BOLD);
        title.addView(first);
        title.addView(text(c,b,13,MUTED));
        return title;
    }
    private static void icon(LinearLayout bar,int res,String name,Runnable action,boolean primary) {
        Context c = bar.getContext();
        ImageButton b = new ImageButton(c);
        b.setImageResource(res);
        b.setContentDescription(name);
        b.setBackground(primary ? bg(c,PINK,24) : null);
        b.setColorFilter(primary ? 0xff19191d : WHITE);
        b.setOnClickListener(v -> action.run());
        bar.addView(b,dp(c,44),dp(c,44));
    }
    static View capsule(Context c,Player p,boolean floating) {
        LinearLayout bar = line(c,false);
        bar.setBackground(bg(c,0xff29272f,32));
        bar.setPadding(dp(c,6),0,dp(c,6),0);
        icon(bar,R.drawable.previous,"Назад",() -> p.move(-1),false);
        bar.addView(labels(c,p.track.title,p.track.artist),stretch());
        icon(bar,p.playing ? R.drawable.pause : R.drawable.play,
             p.playing ? "Пауза" : "Играть",p::toggle,true);
        icon(bar,R.drawable.next,"Дальше",() -> p.move(1),false);
        if (floating) icon(bar,R.drawable.close,"Скрыть капсулу",() -> {
            c.getSharedPreferences("wave",0).edit().remove("overlay").apply();
            p.overlay();
        },false);
        else icon(bar,R.drawable.close,"Остановить",p::stopSelf,false);
        return bar;
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);
        app = (Library)getApplication();
        requesting = saved != null && saved.getBoolean("request");
        boolean wide = getResources().getConfiguration().screenWidthDp >= 600 &&
            getResources().getConfiguration().screenWidthDp > getResources().getConfiguration().screenHeightDp;
        LinearLayout root = line(this,!wide);
        LinearLayout controls = wide ? line(this,true) : root;
        LinearLayout content = wide ? line(this,true) : root;
        if (wide) {
            controls.setGravity(Gravity.TOP);
            content.setGravity(Gravity.TOP);
            controls.setPadding(0,0,dp(this,16),0);
            root.addView(controls,dp(this,304),FULL);
            root.addView(content,new LinearLayout.LayoutParams(0,FULL,1));
        }
        root.setBackgroundColor(0xff101012);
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
        controls.addView(top,FULL,WRAP);
        LinearLayout header = line(this,false);
        ImageView vinyl = new ImageView(this);
        vinyl.setImageResource(R.drawable.vinyl);
        header.addView(vinyl,dp(this,40),dp(this,40));
        TextView brand = text(this,"  osu!wave",22,WHITE);
        brand.setTypeface(Typeface.DEFAULT_BOLD);
        header.addView(brand,stretch());
        TextView add = button("＋  Импорт",this::imports);
        add.setTextColor(0xff1a151a);
        add.setBackground(bg(this,PINK,25));
        header.addView(add,dp(this,112),dp(this,48));
        controls.addView(header,FULL,dp(this,68));
        heading = button("",this::chooseList);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setTextSize(20);
        content.addView(heading,FULL,WRAP);
        search = new EditText(this);
        search.setHint("Поиск по названию или артисту");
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
        LinearLayout footer = line(this,false);
        footer.addView(button("Плейлисты",this::chooseList),stretch());
        overlay = button("",this::toggleOverlay);
        footer.addView(overlay,stretch());
        controls.addView(footer,FULL,WRAP);
        setContentView(root);
    }

    @Override protected void onStart() {
        super.onStart();
        app.visible = true;
        app.home = this;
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
    @Override protected void onStop() {
        clock.removeCallbacks(tick);
        if (app.home == this) {
            app.visible = false;
            app.home = null;
            if (app.player != null) app.player.overlay();
        }
        super.onStop();
    }
    private void overlayLabel() {
        boolean on = getSharedPreferences("wave",0).getBoolean("overlay",false) && Settings.canDrawOverlays(this);
        overlay.setText(on ? "Капсула · вкл" : "Капсула · выкл");
    }
    private void toggleOverlay() {
        SharedPreferences prefs = getSharedPreferences("wave",0);
        if (Settings.canDrawOverlays(this)) {
            prefs.edit().putBoolean("overlay",!prefs.getBoolean("overlay",false)).apply();
            overlayLabel();
        } else new AlertDialog.Builder(this).setTitle("Капсула поверх приложений")
            .setMessage("Разреши показ поверх других окон для osu!wave. После сворачивания плеера сверху появятся кнопки управления музыкой.")
            .setNegativeButton("Отмена",null).setPositiveButton("Открыть настройки",(d,i) -> {
                try {
                    requesting = true;
                    startActivity(new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION,Uri.parse("package:"+getPackageName())));
                } catch (ActivityNotFoundException e) { requesting = false; toast("Недоступно на этом устройстве"); }
            }).show();
    }
    private void toast(String message) { Toast.makeText(this,message,Toast.LENGTH_SHORT).show(); }
    void now() {
        top.removeAllViews();
        clock.removeCallbacks(tick);
        rows.notifyDataSetChanged();
        Player p = app.player;
        if (p == null || p.track == null) return;
        top.addView(capsule(this,p,false),FULL,dp(this,60));
        LinearLayout progress = line(this,false);
        time = text(this,"",12,MUTED);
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
        heading.setText(app.lists.getOrDefault(app.selected,"Вся музыка")+"  ▾");
        filter();
        now();
    }
    private void filter() {
        String q = search.getText().toString().trim().toLowerCase(Locale.ROOT);
        shown.clear();
        int available = 0;
        for (Track t : app.rows) if (q.isEmpty() || (t.title+" "+t.artist).toLowerCase(Locale.ROOT).contains(q)) {
            shown.add(t);
            if (app.index.match(t) != null) available++;
        }
        count.setText(app.busy ? "Чтение файлов…" : "Доступно "+available+" из "+shown.size()+"     "+app.status);
        empty.setText(!q.isEmpty() ? "Нет совпадений" : app.selected!=0 ? "Плейлист пуст" :
            "Музыка с твоих карт\n\nВыбери папку Songs из osu!droid или экспортированные .osz из lazer через «Импорт».\n\nДля плейлиста с ПК добавь .osuwave и сами карты.");
        rows.notifyDataSetChanged();
    }
    private void imports() {
        if (app.busy) return;
        new AlertDialog.Builder(this).setTitle("Скопировать музыку на устройство")
            .setItems(new String[]{"Карты .osz или плейлист .osuwave","Папка с картами .osu и аудио"},(d,i) -> {
                Intent intent = new Intent(i == 1 ? Intent.ACTION_OPEN_DOCUMENT_TREE : Intent.ACTION_OPEN_DOCUMENT);
                if (i==0) intent.setType("*/*").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
                try { startActivityForResult(intent,i+1); }
                catch (ActivityNotFoundException e) { toast("Нет приложения для выбора файлов"); }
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
                .setMessage("Нужна соответствующая карта. Добавь её через «Импорт».")
                .setPositiveButton("Импорт",(d,i) -> imports());
            if (!row.ids.isEmpty()) missing.setNeutralButton("На osu!",(d,i) -> {
                try { startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://osu.ppy.sh/beatmapsets/"+row.ids.keySet().iterator().next()))); }
                catch (ActivityNotFoundException e) { toast("Браузер недоступен"); }
            });
            missing.show();
            return;
        }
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
        options.add(0,"Вся музыка");
        if (app.selected!=0) options.add("Удалить текущий плейлист…");
        new AlertDialog.Builder(this).setTitle("Плейлисты").setItems(options.toArray(new String[0]),(d,i) -> {
            if (i>ids.size()) new AlertDialog.Builder(this).setTitle("Удалить плейлист?").setMessage("Музыка останется в библиотеке.")
                .setNegativeButton("Отмена",null).setPositiveButton("Удалить",(dialog,k) -> app.deleteList()).show();
            else { search.setText(""); app.select(i==0 ? 0 : ids.get(i-1)); }
        }).show();
    }
    private void edit(Track row) {
        if (app.busy) return;
        Track song = app.index.match(row);
        List<Long> ids = new ArrayList<>(app.lists.keySet());
        List<String> options = new ArrayList<>(app.lists.values());
        options.add(0,"＋  Новый плейлист");
        if (app.selected!=0) options.add("Убрать из текущего");
        new AlertDialog.Builder(this).setTitle("Добавить в плейлист").setItems(options.toArray(new String[0]),(d,i) -> {
            if (i>ids.size()) app.remove(app.rows.indexOf(row));
            else if (song==null) toast("Сначала импортируй карту");
            else if (i!=0) app.add(ids.get(i-1),"",song);
            else {
                EditText name = new EditText(this);
                name.setSingleLine();
                name.setHint("Название");
                name.setFilters(new InputFilter[]{new InputFilter.LengthFilter(54)});
                new AlertDialog.Builder(this).setTitle("Новый плейлист").setView(name).setPositiveButton("Добавить",(dialog,k) -> {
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
                TextView more = button("•••",() -> {});
                more.setFocusable(false);
                more.setContentDescription("Изменить плейлист");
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
            ((TextView)title.getChildAt(1)).setText((match==null ? "Нет карты · " : "")+t.artist);
            row.getChildAt(2).setOnClickListener(v -> edit(t));
            return row;
        }
    }
}
