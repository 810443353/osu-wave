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
    static final int PINK=0xffff80ab, WHITE=0xfffaf8fa, MUTED=0xffb1acbb, PANEL=0xff202024;
    private static final int FULL=-1, WRAP=-2;
    private Library app;
    WaveConnect connect;
    Appearance appearance;
    Room room;
    private LinearLayout top;
    MobileDesign design;
    private FrameLayout frame;
    private TextView pairing;
    private ImageView profile;
    private TextView profileName;
    private boolean accountLogin;
    private Track pendingSong;
    private LinearLayout tabs,summary;
    private boolean frequent,downloaded,modesOpen,receiving,openingSaved;
    private LinearLayout modeStrip;
    private int mode;
    private ProgressBar librarySpinner;
    private TextView catalogStatus;
    private void loadingState(){
        if(librarySpinner==null)return;
        boolean active=app.busy||receiving||openingSaved;
        librarySpinner.setVisibility(active?View.VISIBLE:View.GONE);
        catalogStatus.setVisibility(active?View.VISIBLE:View.GONE);
        catalogStatus.setText(receiving?t(R.string.from_pc)+" · "+t(R.string.loading):
            openingSaved?t(R.string.pc_index):app.progress.isEmpty()?t(R.string.reading):app.progress);
    }
    void catalogLoading(boolean value){
        receiving=value;
        loadingState();
    }
    private void buildModes(LinearLayout content){
        modeStrip=line(this,false);
        int[] bits={0,1,8,4,2};
        String[] names={t(R.string.all_tab),"osu!","osu!mania","osu!catch","osu!taiko"};
        for(int i=0;i<bits.length;i++){
            int bit=bits[i];
            ImageButton icon=new ImageButton(this);
            icon.setTag(bit);icon.setContentDescription(names[i]);icon.setScaleType(ImageView.ScaleType.CENTER);
            icon.setOnClickListener(v->{mode=bit;filter();});
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,dp(this,44),1);
            if(i>0)lp.leftMargin=dp(this,5);lp.bottomMargin=dp(this,6);
            modeStrip.addView(icon,lp);
        }
        modeStrip.setVisibility(View.GONE);
        content.addView(modeStrip,FULL,WRAP);
    }
    private void showModes(){
        modeStrip.setVisibility(modesOpen&&app.selected<=0?View.VISIBLE:View.GONE);
        for(int i=0;i<modeStrip.getChildCount();i++){
            ImageButton button=(ImageButton)modeStrip.getChildAt(i);
            int bit=(Integer)button.getTag();
            boolean on=mode==bit;
            button.setSelected(on);
            button.setBackground(bg(this,on?0x24ff80ab:0x0dffffff,10));
            button.setImageDrawable(new ModeIcon(bit,on?PINK:design.muted(),dp(this,23)));
        }
    }
    private int order;
    private PlaylistGrid gallery;
    private long artworkId;
    private LinearLayout navigation;
    private boolean wide;
    TabletPlayer tablet;
    private void sortSongs(){
        WaveUI.options(this,t(R.string.wave_order),Arrays.asList(t(R.string.wave_all),"A → Z","Z → A",t(R.string.cloud_top)),i->{order=i;filter();},0,order,
            new int[]{R.drawable.glyph_library,R.drawable.glyph_sort,R.drawable.glyph_sort,R.drawable.glyph_bars});
    }
    @Override public void onBackPressed(){
        if(design.skip())return;
        if(room!=null&&room.connected()&&moveTaskToBack(true))return;
        super.onBackPressed();
    }
    void resetFilters(){mode=0;modesOpen=false;order=0;frequent=downloaded=false;missingList=0;search.setText("");}
    private void library(int tab){
        frequent=tab==3;downloaded=tab==2;
        if(!search.getText().toString().isEmpty()&&app.selected>0)search.setText("");
        if(tab==0)order=0;
        app.select(tab==1?-1:0);
    }

    boolean paired;
    private RestorePC.Catalog savedPC;
    private int catalogRequest;
    void refreshPairing(){
        paired=connect.paired();
        int request=++catalogRequest;
        openingSaved=paired&&app.connectedPC==null&&RestorePC.available(app);
        loadingState();
        savedPC=null;
        if(!paired||app.connectedPC!=null||!RestorePC.available(app))return;
        new Thread(()->{
            RestorePC.Catalog result=RestorePC.catalog(app);
            runOnUiThread(()->{
                if(request!=catalogRequest||app.home!=this||app.connectedPC!=null||!paired||isDestroyed())return;
                openingSaved=false;loadingState();
                savedPC=result;
                refresh();
            });
        },"saved-pc-library").start();
    }
    private RestorePC.Song downloadable(Track row){
        return app.connectedPC==null&&paired&&savedPC!=null?savedPC.find(row):null;
    }
    private void download(Track row){
        RestorePC.Song song=downloadable(row);
        if(song==null||app.playable(row)!=null){refresh();return;}
        if(app.busy){toast(t(R.string.loading));return;}
        RestorePC.Catalog source=savedPC;
        String size=song.bytes>0?" · "+Words.size(song.bytes,false):"";
        new AlertDialog.Builder(this).setTitle(song.track.title+size)
            .setMessage(t(R.string.pc_notice)).setNegativeButton(t(R.string.cancel),null)
            .setPositiveButton(t(R.string.pc_saveone),(d,w)->{
                if(app.busy){toast(t(R.string.loading));return;}
                if(source==savedPC&&downloadable(row)==song&&app.playable(row)==null)
                    app.restoreSongs(source.ticket,Collections.singletonList(song),app.selected);
            }).show();
    }
    Sleeve sleeve;
    private TextView roomCaption,streamBar;
    private LinearLayout roomBanner;
    void streaming(Maps.Track song,boolean playing){
        if(streamBar==null)return;
        streamBar.setVisibility(song==null?View.GONE:View.VISIBLE);
        if(song!=null)streamBar.setText((playing?"Ⅱ  ":"▶  ")+song.title+"   ·   "+t(R.string.from_pc));
    }
    private LinearLayout updateBar;

    void showUpdate() {
        MobileUpdate item = app.update;
        updateBar.removeAllViews();
        updateBar.setVisibility(item == null ? View.GONE : View.VISIBLE);
        if (item == null) return;
        TextView star = text(this,"✦",22,PINK);
        star.setGravity(Gravity.CENTER);
        updateBar.addView(star,dp(this,40),WRAP);
        LinearLayout info = line(this,true);
        TextView title = text(this,t(R.string.new_version),14,WHITE);
        title.setTypeface(face(this,true));
        info.addView(title);
        info.addView(text(this,"v"+item.version+" · "+item.build,12,MUTED));
        updateBar.addView(info,stretch());
        Runnable open = () -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://github.com/tohrumeow/osu-wave/releases/tag/"+item.tag)));
            } catch (ActivityNotFoundException e) { toast(t(R.string.no_browser)); }
        };
        info.setOnClickListener(v -> open.run());
        updateBar.addView(button(t(R.string.view_release),open),dp(this,82),WRAP);
        TextView close = button("×",() -> {
            getSharedPreferences("wave",0).edit().putInt("hiddenBuild",item.build).apply();
            app.update = null;
            showUpdate();
        });
        close.setTextSize(21);
        close.setTextColor(MUTED);
        close.setContentDescription(t(R.string.hide_version));
        updateBar.addView(close,dp(this,48),WRAP);
    }
    private boolean openOnStart;
    private TextView heading, count, empty, overlay, time;
    private TextView missingFilter;
    private long missingList = 0;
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
    private static Typeface regular,bold;
    static Typeface face(Context c,boolean heavy){
        if(regular==null){
            regular=new Typeface.Builder(c.getAssets(),"manrope.ttf").setFontVariationSettings("'wght' 550").build();
            bold=new Typeface.Builder(c.getAssets(),"manrope.ttf").setFontVariationSettings("'wght' 780").build();
        }
        return heavy?bold:regular;
    }
    static TextView text(Context c,String label,int size,int color) {
        TextView t = new TextView(c);
        t.setTypeface(face(c,false));t.setText(label);t.setIncludeFontPadding(false);t.setLetterSpacing(-.25f/size);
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
        t.setTypeface(face(this,true));
        if(action!=null)t.setOnClickListener(v -> action.run());
        return t;
    }
    private void socialButton(LinearLayout header,int icon,String label,String url){
        ImageButton button=WaveUI.icon(this,icon,19,0xffc3becb,label,()->{
            try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}
            catch(ActivityNotFoundException e){toast(t(R.string.no_browser));}
        });
        button.setTooltipText(label);
        header.addView(button,dp(this,44),dp(this,44));
    }
    private TextView headerButton(String title,int icon,Runnable task,boolean outlined){
        TextView item=button(title,task);item.setTextSize(13);item.setMinHeight(0);
        item.setTextColor(outlined?WHITE:0xffc0bfc4);
        item.setCompoundDrawables(WaveUI.glyph(this,icon,18,outlined?PINK:0xffc0bfc4),null,null,null);
        item.setCompoundDrawablePadding(dp(this,7));item.setPadding(dp(this,11),0,dp(this,11),0);
        item.setMaxWidth(dp(this,143));
        if(outlined){
            GradientDrawable bg=bg(this,0x12ff80ab,6);bg.setStroke(dp(this,1),0x40ff80ab);
            item.setBackground(bg);
        }
        return item;
    }
    static LinearLayout.LayoutParams stretch() { return new LinearLayout.LayoutParams(0,WRAP,1); }
    static LinearLayout labels(Context c,String a,String b) {
        LinearLayout title = line(c,true);
        title.setPadding(dp(c,12),0,dp(c,6),0);
        TextView first = text(c,a,15,WHITE);
        first.setTypeface(face(c,true));
        title.addView(first);
        TextView sub=text(c,b,13,MUTED);sub.setTextSize(12.5f);sub.setPadding(0,dp(c,3),0,0);title.addView(sub);
        return title;
    }
    Capsule.Options options;
    void settings() {
        options = new Capsule.Options(this,app.player);
        options.show();
    }

    @Override public void onCreate(Bundle saved) {
        super.onCreate(saved);Words.init(this);WaveUI.edge(getWindow());
        app = (Library)getApplication();
        requesting = saved != null && saved.getBoolean("request");
        android.content.res.Configuration config=getResources().getConfiguration();
        wide=config.screenWidthDp>=760&&config.screenHeightDp>=510;
        boolean large=wide;
        int rail=Math.min(672,config.screenWidthDp*52/100);
        LinearLayout root=line(this,true);
        LinearLayout controls=root,content=wide?line(this,true):root;
        LinearLayout panes=line(this,false);
        if(wide){
            content.setGravity(Gravity.TOP);
            content.setPadding(dp(this,23),0,dp(this,23),0);
            content.setBackgroundColor(Color.TRANSPARENT);
            panes.setGravity(Gravity.TOP);
        }
        design=new MobileDesign(this,app,this::imports);
        appearance=new Appearance(this,root);
        root.setGravity(Gravity.TOP | Gravity.CENTER_HORIZONTAL);
        // Some system decor themes consume all insets before they reach our view.
        int sidePadding = wide?0:Math.max(dp(this,21),(getResources().getDisplayMetrics().widthPixels-dp(this,660))/2);
        root.setPadding(sidePadding,dp(this,12),sidePadding,dp(this,6));
        root.setOnApplyWindowInsetsListener((v,i) -> {
            v.setPadding(sidePadding+i.getSystemWindowInsetLeft(),wide?i.getSystemWindowInsetTop():Math.max(dp(this,8),i.getSystemWindowInsetTop()+dp(this,6)),
                sidePadding+i.getSystemWindowInsetRight(),Math.max(dp(this,wide?0:6),WaveUI.bottom(this,i)));
            return i;
        });
        root.setClipToPadding(false);content.setClipToPadding(false);root.setFocusableInTouchMode(true);
        top = line(this,true);top.setClipChildren(false);top.setClipToPadding(false);
        roomBanner=line(this,false);
        roomBanner.setGravity(Gravity.CENTER);
        roomBanner.setOnClickListener(v->openRoom());
        roomBanner.setPadding(dp(this,10),0,dp(this,10),0);
        roomCaption=button(t(R.string.room),null);
        roomCaption.setMinHeight(0);
        roomCaption.setTextSize(13);
        roomCaption.setSingleLine(true);
        roomCaption.setEllipsize(android.text.TextUtils.TruncateAt.END);
        roomCaption.setCompoundDrawablePadding(dp(this,9));
        roomCaption.setCompoundDrawables(WaveUI.glyph(this,R.drawable.glyph_headphones,17,PINK),null,
            WaveUI.glyph(this,R.drawable.glyph_right,13,PINK),null);
        roomBanner.addView(roomCaption,WRAP,dp(this,40));
        roomBanner.setTag("roomBanner");
        roomBanner.setBackground(bg(this,wide?0xf0281e27:0xdd372433,wide?0:14));
        roomBanner.setVisibility(View.GONE);
        int edge=dp(this,47);
        sleeve=new Sleeve(this,app,edge);
        LinearLayout.LayoutParams sleeveParams=new LinearLayout.LayoutParams(edge*145/100,edge);
        sleeveParams.gravity=Gravity.CENTER_HORIZONTAL;
        sleeveParams.setMargins(0,dp(this,8),0,dp(this,8));

        LinearLayout header = line(this,false);
        TextView brand=WaveUI.brand(this);
        if(wide)header.addView(brand,WRAP,dp(this,46));
        else{
            // TextView autosizing may ellipsize the wordmark next to its compound drawable.
            if(config.screenWidthDp<360){
                brand.getCompoundDrawables()[0].setBounds(0,0,dp(this,26),dp(this,26));
                brand.setCompoundDrawables(brand.getCompoundDrawables()[0],null,null,null);
                brand.setCompoundDrawablePadding(dp(this,6));
            }
            int available=config.screenWidthDp-2*sidePadding/Math.max(1,dp(this,1))-220;
            brand.setTextSize(android.util.TypedValue.COMPLEX_UNIT_DIP,Math.max(13,Math.min(24,(available-42)/5)));
            if(config.screenWidthDp<339)brand.setText("");
            header.addView(brand,new LinearLayout.LayoutParams(0,dp(this,46),1));
        }
        Object retained=getLastNonConfigurationInstance();
        if(retained instanceof WaveConnect){
            connect=(WaveConnect)retained;connect.attach(this);
        }else connect=new WaveConnect(this,app);
        streamBar=button("",()->connect.open(""));
        streamBar.setBackground(bg(this,0x24ff80ab,16));streamBar.setVisibility(View.GONE);

        if(wide){
            // The desktop header shares the grain of the library, including the status bar.
            header.setPadding(dp(this,24),0,dp(this,18),0);
            View rule=new View(this);rule.setBackgroundColor(0x22ffffff);
            LinearLayout.LayoutParams ruleSize=new LinearLayout.LayoutParams(dp(this,1),dp(this,19));
            ruleSize.leftMargin=dp(this,14);ruleSize.rightMargin=dp(this,4);header.addView(rule,ruleSize);
        }
        socialButton(header,R.drawable.glyph_telegram,"Telegram · @osuwave","https://t.me/osuwave");
        socialButton(header,R.drawable.glyph_tiktok,"TikTok · @osuwaveuwu","https://www.tiktok.com/@osuwaveuwu");
        if(wide){
            header.addView(WaveUI.icon(this,R.drawable.glyph_folder,19,MUTED,t(R.string.import_files),this::imports),dp(this,45),dp(this,46));
            TextView pair=headerButton("Connect",R.drawable.glyph_phone,()->connect.open(""),true);
            pair.setTextColor(PINK);header.addView(pair,WRAP,dp(this,36));
            header.addView(new Space(this),stretch());
        }
        profile=new ImageView(this);
        profile.setOnClickListener(v->account());
        View listen=wide&&config.screenWidthDp>=1100
            ?headerButton(t(R.string.room),R.drawable.glyph_headphones,this::openRoom,false)
            :WaveUI.icon(this,R.drawable.glyph_headphones,20,WHITE,t(R.string.room),this::openRoom);
        listen.setTag("openRoom");listen.setTooltipText(t(R.string.room));
        header.addView(listen,listen instanceof TextView?WRAP:dp(this,44),dp(this,44));
        brand.setOnClickListener(v->imports());brand.setContentDescription(t(R.string.intro_import));
        if(wide){
            profileName=button("",this::account);
            profileName.setMaxWidth(dp(this,Math.min(164,config.screenWidthDp/7)));
            profileName.setPadding(dp(this,8),0,dp(this,2),0);
            profileName.setTextColor(WHITE);profileName.setTextSize(13);
            profileName.setCompoundDrawables(null,null,WaveUI.glyph(this,R.drawable.glyph_chevron,13,MUTED),null);
            profileName.setCompoundDrawablePadding(dp(this,6));

            TextView settings=headerButton(t(R.string.app_settings),R.drawable.glyph_gear,design::settings,true);
            settings.setTag("settingsHome");
            LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(WRAP,dp(this,36));
            slot.leftMargin=dp(this,13);slot.rightMargin=dp(this,4);header.addView(settings,slot);
            if(config.screenWidthDp>=1100)
                header.addView(headerButton(t(R.string.themes),R.drawable.glyph_palette,appearance::show,false),WRAP,dp(this,44));
            else header.addView(WaveUI.icon(this,R.drawable.glyph_palette,19,MUTED,t(R.string.themes),appearance::show),dp(this,44),dp(this,44));
            if(config.screenWidthDp>=1000)header.addView(profileName,WRAP,dp(this,44));
            LinearLayout.LayoutParams portrait=new LinearLayout.LayoutParams(dp(this,32),dp(this,32));
            portrait.leftMargin=dp(this,9);header.addView(profile,portrait);
            controls.addView(header,FULL,dp(this,59));
            View border=new View(this);border.setBackgroundColor(0x16ffffff);
            controls.addView(border,FULL,dp(this,1));
        }else{
            ImageButton settings=WaveUI.icon(this,R.drawable.glyph_gear,21,WHITE,t(R.string.app_settings),design::settings);
            settings.setTag("settingsHome");
            GradientDrawable disk=bg(this,0x0bffffff,21);disk.setStroke(dp(this,1),0x15ffffff);settings.setBackground(disk);
            LinearLayout.LayoutParams gear=new LinearLayout.LayoutParams(dp(this,39),dp(this,39));gear.leftMargin=dp(this,3);
            header.addView(settings,gear);
            LinearLayout.LayoutParams portrait=new LinearLayout.LayoutParams(dp(this,36),dp(this,36));
            portrait.leftMargin=dp(this,10);header.addView(profile,portrait);controls.addView(header,FULL,dp(this,54));
        }
        if(!large){
            LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(FULL,dp(this,40));
            slot.setMargins(0,dp(this,5),0,dp(this,5));controls.addView(roomBanner,slot);
        }
        controls.addView(streamBar,FULL,WRAP);
        updateBar = line(this,false);
        updateBar.setBackground(bg(this,0xf0352434,16));
        updateBar.setVisibility(View.GONE);
        controls.addView(updateBar,FULL,WRAP);

        LinearLayout footer = navigation = line(this,false);
        footer.addView(button(t(R.string.library_title),()->library(0)),stretch());
        footer.addView(button(t(R.string.playlists),this::chooseList),stretch());
        overlay = button("",this::settings);
        footer.addView(button(t(R.string.from_pc),()->connect.open("")),stretch());
        footer.setPadding(0,wide?0:dp(this,5),0,0);
        int[] navIcons={R.drawable.glyph_library,R.drawable.glyph_playlists,R.drawable.glyph_pc};
        for(int i=0;i<navIcons.length;i++){
            TextView link=(TextView)footer.getChildAt(i);
            android.graphics.drawable.Drawable icon=getDrawable(navIcons[i]).mutate();
            icon.setTint(i==0?PINK:MUTED);link.setTextColor(i==0?PINK:MUTED);icon.setBounds(0,0,dp(this,21),dp(this,21));
            link.setTextSize(11);link.setAutoSizeTextTypeUniformWithConfiguration(9,11,1,android.util.TypedValue.COMPLEX_UNIT_SP);link.setCompoundDrawables(null,icon,null,null);
            link.setCompoundDrawablePadding(dp(this,6));link.setMinHeight(dp(this,58));
            if(wide){
                link.setMinHeight(dp(this,52));link.setCompoundDrawablePadding(dp(this,5));
                link.setAutoSizeTextTypeUniformWithConfiguration(9,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
                if(config.screenWidthDp>=980){
                    icon.setBounds(0,0,dp(this,16),dp(this,16));link.setCompoundDrawables(icon,null,null,null);
                }else link.setCompoundDrawables(null,null,null,null);
                link.setPadding(dp(this,4),0,dp(this,4),0);
            }
        }
        if(wide){
            controls.addView(roomBanner,FULL,WRAP);
            content.addView(footer,FULL,WRAP);
            tablet=new TabletPlayer(this,app,rail,config.screenHeightDp);
            panes.addView(tablet,new LinearLayout.LayoutParams(0,FULL,1.08333f));
            View line=new View(this);line.setBackgroundColor(0x16ffffff);panes.addView(line,dp(this,1),FULL);
            panes.addView(content,new LinearLayout.LayoutParams(0,FULL,1));
            root.addView(panes,new LinearLayout.LayoutParams(FULL,0,1));
        }
        heading = button("",this::sortSongs);
        heading.setGravity(Gravity.CENTER_VERTICAL);
        heading.setCompoundDrawables(null,null,WaveUI.glyph(this,R.drawable.glyph_sort,21,MUTED),null);heading.setLetterSpacing(-.04f);heading.setMinHeight(dp(this,33));heading.setTextSize(28);heading.setTextColor(WHITE);
        LinearLayout.LayoutParams headline=new LinearLayout.LayoutParams(-1,-2);headline.topMargin=dp(this,16);content.addView(heading,headline);
        pairing=text(this,t(R.string.linked_pc),12,0xffbdb9c6);
        GradientDrawable dot=bg(this,0xff7fe3b3,3);dot.setBounds(0,0,dp(this,6),dp(this,6));
        pairing.setCompoundDrawables(dot,null,null,null);pairing.setCompoundDrawablePadding(dp(this,6));
        pairing.setPadding(0,dp(this,6),0,0);
        pairing.setOnClickListener(v->connect.open(""));
        content.addView(pairing,FULL,dp(this,21));
        search = new EditText(this);
        search.setHint(t(R.string.search));
        search.setHintTextColor(MUTED);
        search.setTextSize(15);
        search.setSingleLine();
        search.setPadding(dp(this,16),0,dp(this,12),0);

        search.addTextChangedListener(new TextWatcher() {
            public void beforeTextChanged(CharSequence s,int a,int b,int c) {}
            public void onTextChanged(CharSequence s,int a,int b,int c) { filter(); }
            public void afterTextChanged(Editable s) {}
        });
        content.addView(WaveUI.field(this,search,this::chooseList));
        count = text(this,"",13,MUTED);
        tabs=line(this,false);
        String[] names={t(R.string.all_tab),t(R.string.favorites),t(R.string.wave_downloaded),t(R.string.cloud_top)};
        HorizontalScrollView filters=new HorizontalScrollView(this);
        filters.setHorizontalScrollBarEnabled(false);filters.setFillViewport(true);
        for(int n=0;n<names.length;n++){
            final int index=n;
            TextView tab=button(names[n],()->{
                if(index==0){
                    modesOpen=app.selected!=0||frequent||downloaded||!modesOpen;
                    if(app.selected==0&&!frequent&&!downloaded){filter();return;}
                }
                library(index);
            });
            tab.setTag("filter-"+n);tab.setSingleLine(true);tab.setTextSize(wide?13:12);tab.setMinHeight(0);
            tab.setGravity(Gravity.CENTER);tab.setPadding(dp(this,wide?12:4),0,dp(this,wide?12:4),0);
            if(!wide){
                tab.setHorizontallyScrolling(false);
                tab.setAutoSizeTextTypeUniformWithConfiguration(9,12,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            }
            LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(WRAP,dp(this,40),1);
            if(!wide){params.width=0;params.weight=new float[]{.61f,1.13f,1.13f,1.38f}[n];}
            if(n>0)params.leftMargin=dp(this,wide?5:3);tabs.addView(tab,params);
        }
        tabs.setPadding(0,0,0,dp(this,5));if(wide){filters.addView(tabs,WRAP,WRAP);content.addView(filters,FULL,WRAP);}else content.addView(tabs,FULL,WRAP);
        buildModes(content);
        LinearLayout loading=line(this,false);
        loading.setGravity(Gravity.CENTER_VERTICAL);
        librarySpinner=new ProgressBar(this,null,android.R.attr.progressBarStyleSmall);
        librarySpinner.setIndeterminateTintList(ColorStateList.valueOf(PINK));
        loading.addView(librarySpinner,dp(this,18),dp(this,18));
        catalogStatus=text(this,"",12,MUTED);catalogStatus.setSingleLine(true);
        catalogStatus.setPadding(dp(this,8),0,0,0);
        loading.addView(catalogStatus,FULL,dp(this,32));
        content.addView(loading,FULL,WRAP);
        loadingState();
        summary = line(this,false);
        count.setOnClickListener(v->{if(app.restoring)app.restoring=false;});
        summary.addView(count,stretch());
        missingFilter = button("",() -> {
            missingList = missingList == app.selected ? 0 : app.selected;
            filter();
        });
        missingFilter.setTag("missingFilter");
        missingFilter.setPadding(dp(this,8),0,dp(this,8),0);
        summary.addView(missingFilter,WRAP,FULL);
        content.addView(summary,FULL,dp(this,36));
        empty = text(this,"",16,MUTED);
        empty.setSingleLine(false);
        empty.setGravity(Gravity.CENTER);
        ScrollView start=new ScrollView(this);
        start.setFillViewport(true);
        LinearLayout welcome=line(this,true);
        welcome.setGravity(Gravity.CENTER);
        start.addView(welcome);
        welcome.addView(empty,FULL,WRAP);

        content.addView(start,new LinearLayout.LayoutParams(FULL,0,1));
        songs = new ListView(this);
        songs.setId(android.R.id.list);
        songs.setDivider(null);songs.setVerticalScrollBarEnabled(false);
        songs.setAdapter(rows);
        songs.setEmptyView(start);
        songs.setOnItemClickListener((v,item,pos,id) -> play(pos));
        songs.setOnItemLongClickListener((v,item,pos,id) -> {
            if (pos < 0 || pos >= shown.size()) return false;
            edit(shown.get(pos));
            return true;
        });
        LinearLayout.LayoutParams listParams=new LinearLayout.LayoutParams(FULL,0,1);
        listParams.leftMargin=listParams.rightMargin=-dp(this,10);content.addView(songs,listParams);
        if (!large) {
            LinearLayout strip=line(this,false);
            strip.setTag("miniPlayer");strip.setClipToPadding(false);
            sleeveParams.width=edge;
            sleeve.getChildAt(0).setVisibility(View.GONE);
            sleeveParams.gravity=Gravity.CENTER_VERTICAL;sleeveParams.setMargins(0,0,0,dp(this,2));
            strip.addView(sleeve,sleeveParams);
            strip.addView(top,stretch());
            LinearLayout.LayoutParams miniParams=new LinearLayout.LayoutParams(FULL,WRAP);
            miniParams.leftMargin=miniParams.rightMargin=-dp(this,7);controls.addView(strip,miniParams);
            LinearLayout.LayoutParams dock=new LinearLayout.LayoutParams(FULL,dp(this,63));
            dock.leftMargin=dock.rightMargin=-dp(this,10);
            dock.topMargin=dp(this,6);controls.addView(footer,dock);
            songs.setVerticalFadingEdgeEnabled(true);songs.setFadingEdgeLength(dp(this,18));
            songs.setPadding(0,0,0,dp(this,6));
        }
        frame=new FrameLayout(this);frame.addView(root,-1,-1);setContentView(frame);
        if(saved==null)handleReturn(getIntent());
        else{
            mode=saved.getInt("mode");modesOpen=saved.getBoolean("modesOpen");
            order=saved.getInt("order");frequent=saved.getBoolean("frequent");downloaded=saved.getBoolean("downloaded");artworkId=saved.getLong("artwork");
            search.setText(saved.getString("query",""));
            root.post(()->{if(!isFinishing()&&app.home==this){
                if(saved.getBoolean("theater")&&tablet!=null)tablet.expand();
                else if(saved.getBoolean("player")||saved.getBoolean("theater"))sleeve.expand();
                else if(saved.getBoolean("gallery"))chooseList();
            }});
        }
    }
    @Override protected void onNewIntent(Intent intent){
        super.onNewIntent(intent);
        handleReturn(intent);
    }
    void roomCaption(boolean live,boolean waiting){
        String label=(live?t(R.string.together):waiting?t(R.string.room):t(R.string.connecting))
            +(live?"   ·   2/2":waiting?"   ·   1/2":"…");
        if(!label.contentEquals(roomCaption.getText()))roomCaption.setText(label);
    }
    void openRoom(){
        if(room==null)room=new Room(this,app);
        room.show();
    }
    static List<Uri> sharedFiles(Intent intent){
        Set<Uri> files=new LinkedHashSet<>();
        if(Intent.ACTION_VIEW.equals(intent.getAction()))files.add(intent.getData());
        ClipData clips=intent.getClipData();
        if(clips!=null)for(int i=0;i<clips.getItemCount();i++)files.add(clips.getItemAt(i).getUri());
        if(Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())){
            ArrayList<Uri> streams=intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM);
            if(streams!=null)files.addAll(streams);
        }else{
            Uri stream=intent.getParcelableExtra(Intent.EXTRA_STREAM);
            if(stream!=null)files.add(stream);
        }
        files.removeIf(u->u==null||!"content".equals(u.getScheme())||u.getAuthority()==null);
        return new ArrayList<>(files);
    }
    private void handleReturn(Intent intent){
        if(intent!=null && Intent.ACTION_VIEW.equals(intent.getAction()) && intent.getData()!=null
                && "connect".equals(intent.getData().getHost())){
            setIntent(new Intent(this,Home.class));
            connect.open(intent.getDataString());
            return;
        }
        if(intent!=null&&(Intent.ACTION_SEND.equals(intent.getAction())||Intent.ACTION_SEND_MULTIPLE.equals(intent.getAction())||
            Intent.ACTION_VIEW.equals(intent.getAction())&&"content".equals(intent.getScheme()))){
            setIntent(new Intent(this,Home.class));
            List<Uri> files;
            try { files=sharedFiles(intent); }
            catch(RuntimeException invalid){ toast(t(R.string.import_files)); return; }
            if(files.isEmpty()){ toast(t(R.string.import_files)); return; }
            new AlertDialog.Builder(this).setTitle(t(R.string.import_action)+" · "+files.size())
                .setMessage(t(R.string.import_files))
                .setNegativeButton(t(R.string.cancel),null)
                .setPositiveButton(t(R.string.import_action),(dialog,which)->app.importFiles(files,false)).show();
            return;
        }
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
    void account(){
        org.json.JSONObject user=app.login.profile();
        if(user==null){accountLogin=true;app.login.start();return;}
        int id=user.optInt("id");
        WaveUI.account(this,user.optString("username"),id,i->{
                if(i==0){
                    try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://osu.ppy.sh/users/"+id)));}
                    catch(ActivityNotFoundException e){toast(t(R.string.no_browser));}
                }else if(i==1)new ProfileMusic(this,app).open(id);
                else if(app.activeRoom!=null)toast(t(R.string.leave));
                else new AlertDialog.Builder(this).setTitle(t(R.string.sign_out)).setMessage(user.optString("username"))
                    .setNegativeButton(t(R.string.cancel),null).setPositiveButton(t(R.string.sign_out),(d,w)->{
                        app.login.logout();refreshPairing();refresh();
                    }).show();
            });
    }
    void loginStatus(String message){
        refreshPairing();
        refresh();
        if(accountLogin){accountLogin=false;if(app.login.profile()!=null)account();else toast(message);return;}
        if(connect!=null&&connect.signingIn){connect.signedIn(message);return;}
        if(room==null)room=new Room(this,app);
        room.signedIn(message);
    }

    @Override protected void onStart() {
        super.onStart();
        app.visible = true;
        app.home = this;
        refreshPairing();
        showUpdate();
        app.checkUpdates();
        app.resumeFolder();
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
    @Override protected void onSaveInstanceState(Bundle b) { b.putBoolean("request",requesting);
        b.putInt("mode",mode);b.putBoolean("modesOpen",modesOpen);
        b.putString("query",search.getText().toString());b.putBoolean("frequent",frequent);b.putBoolean("downloaded",downloaded);b.putInt("order",order);
        b.putLong("artwork",artworkId);b.putBoolean("gallery",gallery!=null&&gallery.isShowing());
        b.putBoolean("theater",tablet!=null&&tablet.full!=null);b.putBoolean("player",sleeve.dialog!=null);super.onSaveInstanceState(b); }
    private boolean retaining;
    @Override public Object onRetainNonConfigurationInstance(){
        if(connect==null||connect.live()==null||connect.live().peer!=null)return null;
        retaining=true;
        connect.rotate();
        return connect;
    }
    @Override protected void onDestroy() {
        if(tablet!=null)tablet.destroy();
        if(gallery!=null)gallery.dismiss();
        if(connect!=null&&!retaining)connect.close();
        if(design.panel!=null)design.panel.dismiss();
        if(design.page!=null)design.page.dismiss();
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
        if(tablet!=null)tablet.pause();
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
    void toast(String message) { Toast.makeText(this,message,Toast.LENGTH_SHORT).show(); }
    void syncPosition(){
        clock.removeCallbacks(tick);
        if(tablet!=null)tablet.sync();
        if(app.home==this&&sleeve.dialog==null&&seek!=null&&seek.isAttachedToWindow())tick.run();
        if(app.home==this&&sleeve.dialog!=null&&app.player!=null&&app.player.ready)sleeve.update(app.player);
    }
    private void miniControl(LinearLayout parent,int icon,int label,Runnable task,int ink){
        ImageButton b=WaveUI.icon(this,icon,icon==R.drawable.glyph_next?21:icon==R.drawable.glyph_pause||icon==R.drawable.glyph_play?23:20,ink,t(label),task);
        b.setBackground(null);b.setContentDescription(t(label));b.setOnClickListener(v->task.run());
        parent.addView(b,dp(this,34),dp(this,46));
    }
    void now() {
        if(app.home!=this||!app.visible)return;
        top.removeAllViews();
        clock.removeCallbacks(tick);
        rows.notifyDataSetChanged();
        Player p = app.player;
        Capsule style = new Capsule(this);
        roomBanner.setVisibility(app.activeRoom!=null?View.VISIBLE:View.GONE);
        if(!wide){
            boolean wall=design.wallpaper();
            android.graphics.drawable.GradientDrawable dock=bg(this,wall?0xe51b1922:0x10000000,17);
            dock.setStroke(dp(this,1),wall?0x29ffffff:0x12ffffff);
            navigation.setBackground(dock);
        }
        sleeve.update(p);
        if(tablet!=null){tablet.sync();return;}
        if("miniPlayer".equals(((View)sleeve.getParent()).getTag())){
            View strip=(View)sleeve.getParent();
            strip.setVisibility(p==null||p.track==null||style.hidden?View.GONE:View.VISIBLE);
            GradientDrawable mini=design.vinyl()?bg(this,0xff30292f,17):new GradientDrawable(
                GradientDrawable.Orientation.LEFT_RIGHT,new int[]{0xff352943,0xff242129});
            mini.setCornerRadius(dp(this,17));mini.setStroke(dp(this,1),0x1affffff);
            strip.setForeground(null);strip.setBackground(mini);strip.setClipToOutline(true);strip.setMinimumHeight(dp(this,69));
            strip.setPadding(dp(this,12),0,dp(this,9),0);
        }
        if (p == null || p.track == null) return;
        if (style.hidden) return;
        if(style.theme!=0||style.size!=1||style.position!=50||style.opacity!=100){
            top.addView(style.rail(this,p,false),FULL,dp(this,style.height(p)));
        }else{
            LinearLayout mini=line(this,false);
            LinearLayout name=labels(this,p.track.title,p.track.artist);
            ((TextView)name.getChildAt(0)).setTextSize(14);
            name.setOnClickListener(v->{if(p.inRoom())openRoom();else sleeve.expand();});
            if(!p.inRoom())name.setOnLongClickListener(v->{p.stopSelf();return true;});
            mini.addView(name,stretch());
            if(p.inRoom()||getResources().getConfiguration().screenWidthDp>=600)
                miniControl(mini,R.drawable.previous,R.string.back,()->p.move(-1),WHITE);
            if(!p.inRoom())miniControl(mini,p.liked()?R.drawable.glyph_liked:R.drawable.glyph_heart,p.liked()?R.string.unlike:R.string.like,p::favorite,p.liked()?PINK:WHITE);
            miniControl(mini,p.playing?R.drawable.glyph_pause:R.drawable.glyph_play,p.playing?R.string.pause:R.string.play,p::toggle,WHITE);
            miniControl(mini,R.drawable.glyph_next,R.string.next_song,()->p.move(1),WHITE);
            if(getResources().getConfiguration().screenWidthDp>=600)mini.setBackground(bg(this,0x14ffffff,design.vinyl()?9:16));
            top.addView(mini,FULL,dp(this,66));
        }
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
                if(sleeve.getParent() instanceof View)((View)sleeve.getParent()).invalidate();
                if (user) time.setText(stamp(n)+" / "+stamp(p.duration()));
            }
        });
        progress.addView(seek,stretch());
        if("miniPlayer".equals(((View)sleeve.getParent()).getTag())){
            View strip=(View)sleeve.getParent();
            strip.setForeground(new android.graphics.drawable.Drawable(){
                final Paint ink=new Paint();
                public void draw(Canvas c){
                    if(seek==null)return;
                    Rect bounds=getBounds();int y=bounds.bottom-dp(Home.this,3);
                    ink.setColor(0x19ffffff);c.drawRect(0,y,bounds.right,bounds.bottom,ink);
                    ink.setColor(PINK);c.drawRect(0,y,bounds.right*(seek.getProgress()/(float)Math.max(1,seek.getMax())),bounds.bottom,ink);
                }
                public void setAlpha(int a){}
                public void setColorFilter(ColorFilter f){}
                public int getOpacity(){return PixelFormat.TRANSLUCENT;}
            });
            seek.setThumb(null);seek.setAlpha(0);
            seek.setPadding(0,0,0,0);
            LinearLayout.LayoutParams progressParams=new LinearLayout.LayoutParams(-1,dp(this,3));
            progressParams.leftMargin=-dp(this,59);progressParams.rightMargin=-dp(this,9);
            top.addView(progress,progressParams);
        }else{
            progress.addView(time);
            top.addView(progress,FULL,dp(this,40));
        }
        tick.run();
    }
    void refresh() {
        for(int i=0;i<navigation.getChildCount();i++){
            TextView link=(TextView)navigation.getChildAt(i);
            boolean on=i==(app.selected>0?1:0);
            link.setSelected(on);link.setTextColor(on?PINK:MUTED);
            for(android.graphics.drawable.Drawable icon:link.getCompoundDrawables())if(icon!=null)icon.setTint(on?PINK:MUTED);
            if(wide)WaveUI.tab(this,link,on,true);
        }
        heading.setText(app.selected<=0?t(R.string.library_title):app.listName(app.selected));

        org.json.JSONObject user=app.login.profile();
        MapArt.avatar(profile,user);
        if(profileName!=null){
            profileName.setText(user==null?"":user.optString("username",""));
            profileName.setVisibility(user==null?View.GONE:View.VISIBLE);
        }
        filter();
        now();
    }
    private void filter() {
        String q = search.getText().toString().trim().toLowerCase(Locale.ROOT);
        shown.clear();
        if (missingList != app.selected) missingList = 0;
        int available = 0, missing = 0;
        boolean live=app.connectedPC!=null;
        List<Collection<Track>> sections=new ArrayList<>();
        if(app.selected!=0&&!app.busy)frequent=downloaded=false;
        sections.add(app.rows);
        if(!downloaded&&live&&app.selected<=0)sections.add(app.connectedPC.entries());
        if(!downloaded&&!live&&paired&&savedPC!=null&&app.selected<=0)sections.add(savedPC.index.tracks.values());
        for(Collection<Track> section:sections)for(Track row:section){
            Track match=app.playable(row);
            if(downloaded&&(row.remote||match==null||match.remote||match.file==null))continue;
            if(row.remote){
                if(live&&(match==null||!match.remote))continue;
                if(!live&&(app.index.recording(row)!=null||app.tracks.containsKey(savedPC.songs.get(row.file).hash)))continue;
            }
            if(app.selected<=0&&mode!=0){
                int mask=row.modes|(match==null?0:match.modes);
                if(!row.remote){
                    Track remote=live?app.connectedPC.match(row):savedPC==null?null:savedPC.index.recording(row);
                    if(remote!=null)mask|=remote.modes;
                }
                if((mask&mode)==0)continue;
            }
            if(app.selected==-1&&!app.liked(match==null?row:match))continue;
            if(match==null)missing++;
            if(!q.isEmpty()&&!(row.title+" "+row.artist).toLowerCase(Locale.ROOT).contains(q))continue;
            if(match!=null)available++;
            if(missingList==0||match==null)shown.add(row);
        }
        if (missing==0 && missingList!=0) { missingList=0; filter(); return; }
        missingFilter.setVisibility(!app.busy && app.selected>0 && missing>0 ? View.VISIBLE : View.GONE);
        missingFilter.setText(missingList!=0 ? t(R.string.show_all_songs) : t(R.string.missing_only)+missing);
        if (app.busy) showProgress();
        else if (missingList!=0) count.setText(t(R.string.missing_only)+shown.size());
        else count.setText(t(R.string.available)+available+t(R.string.of_total)+shown.size()+"     "+app.status);
        boolean first=q.isEmpty()&&app.selected==0&&app.tracks.isEmpty()&&!app.busy;

        if(frequent||order==3){
            android.content.SharedPreferences plays=getSharedPreferences("plays",0);
            if(frequent)shown.removeIf(row->row.file==null||plays.getInt(row.file,0)==0);
            shown.sort((a,b)->Integer.compare(b.file==null?0:plays.getInt(b.file,0),a.file==null?0:plays.getInt(a.file,0)));
        }
        if(!frequent&&(order==1||order==2))shown.sort((a,b)->(order==1?1:-1)*a.title.compareToIgnoreCase(b.title));
        showModes();loadingState();
        tabs.setVisibility(app.selected<=0?View.VISIBLE:View.GONE);
        summary.setVisibility(app.busy||app.selected>0||app.restoring||!app.status.isEmpty()?View.VISIBLE:View.GONE);
        for(int n=0;n<tabs.getChildCount();n++){
            TextView tab=(TextView)tabs.getChildAt(n);
            boolean on=n==(frequent?3:downloaded?2:app.selected==-1?1:0);
            tab.setSelected(on);
            if(n==0){
                tab.setText((!wide&&mode!=0?"":t(R.string.all_tab))+(modesOpen?"  ⌃":"  ⌄"));
                tab.setCompoundDrawablesWithIntrinsicBounds(mode==0?null:new ModeIcon(mode,on?PINK:design.muted(),dp(this,15)),null,null,null);
                tab.setCompoundDrawablePadding(dp(this,4));
            }
            if(n==1&&(wide||getResources().getConfiguration().screenWidthDp>=400)){
                SpannableString label=new SpannableString("\ufffc  "+t(R.string.favorites));
                label.setSpan(new android.text.style.ImageSpan(WaveUI.glyph(this,R.drawable.glyph_heart,
                    wide?15:12,on?PINK:design.muted())),0,1,0);
                tab.setText(label);
            }
            tab.setSelected(on);tab.setTextColor(on?PINK:design.muted());
            tab.setBackground(bg(this,on?0x24ff80ab:0x08ffffff,10));
        }
        pairing.setVisibility(paired||live?View.VISIBLE:View.GONE);
        pairing.setText(live?t(R.string.wave_connected)+" · osu!wave Connect":t(R.string.linked_pc));
        pairing.getCompoundDrawables()[0].setTint(live?0xff7fe3b3:MUTED);
        design.welcome(frame,first&&!paired&&!live&&app.activeRoom==null);
        empty.setVisibility(View.VISIBLE);
        empty.setText(app.busy||receiving||openingSaved?t(R.string.loading):(!q.isEmpty()||mode!=0&&app.selected<=0) ? t(R.string.no_matches) : app.selected==-1 ? t(R.string.no_hearts) : app.selected!=0 ? t(R.string.empty_list) :
            t(R.string.pc_empty));
        if(wide&&app.selected<=0){
            String name=t(R.string.library_title);
            android.text.SpannableString label=new android.text.SpannableString(name+"   "+String.format(Words.locale(),"%,d",shown.size()));
            label.setSpan(new android.text.style.RelativeSizeSpan(.51f),name.length(),label.length(),0);
            label.setSpan(new android.text.style.ForegroundColorSpan(MUTED),name.length(),label.length(),0);
            heading.setText(label);
        }
        rows.notifyDataSetChanged();
    }
    void showProgress() {
        loadingState();
        if(count!=null)count.setText(app.restoring?t(R.string.cancel):Words.tracks(shown.size()));
    }

    void imports() {
        if (app.busy) return;
        resetFilters();
        WaveUI.options(this,t(R.string.copy_music),Arrays.asList(t(R.string.import_files),t(R.string.import_dir)),i -> {
                Intent intent = new Intent(i == 1 ? Intent.ACTION_OPEN_DOCUMENT_TREE : Intent.ACTION_OPEN_DOCUMENT);
                if (i==0) intent.setType("*/*").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
                try { startActivityForResult(intent,i+1); }
                catch (ActivityNotFoundException e) { toast(t(R.string.no_picker)); }
            },0,-1,new int[]{R.drawable.glyph_import,R.drawable.glyph_folder});
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==75){
            if(result==RESULT_OK&&data!=null&&data.getData()!=null)appearance.custom(data.getData());
            return;
        }
        if(request==74){
            if(result==RESULT_OK&&data!=null&&data.getData()!=null&&app.lists.containsKey(artworkId))
                app.artwork(artworkId,data.getData(),()->{if(gallery!=null)gallery.reload();});
            return;
        }
        if(request==42){
            String invite=result==RESULT_OK&&data!=null?data.getStringExtra("SCAN_RESULT"):null;
            if(invite!=null&&invite.startsWith("osuwave://connect/"))connect.scanned(invite);
            else if(result==ConnectScanner.MANUAL)connect.manual();
            return;
        }
        if (result != RESULT_OK || data == null || (request != 1 && request != 2)) return;
        List<Uri> uris = new ArrayList<>();
        ClipData clips = data.getClipData();
        if (clips != null) for (int i=0;i<clips.getItemCount();i++) uris.add(clips.getItemAt(i).getUri());
        else if (data.getData()!=null) uris.add(data.getData());
        app.importFiles(uris,request==2);
    }
    void catalogReady(boolean initial){
        if(initial)missingList=0;
        refresh();
        if(!initial)return;
        Track requested=pendingSong;pendingSong=null;
        int position=shown.indexOf(requested);
        if(position>=0&&app.playable(requested)!=null)play(position);
        else if(requested!=null)toast(t(R.string.need_map));
        else if(requested==null&&!app.busy)library(0);
    }
    Track firstPlayable(){
        for(Track song:shown){Track match=app.playable(song);if(match!=null)return match;}
        return null;
    }
    void playFirst(){
        for(int i=0;i<shown.size();i++)if(app.playable(shown.get(i))!=null){play(i);return;}
        imports();
    }
    private void play(int pos) {
        if (app.home != this || pos < 0 || pos >= shown.size()) return;
        Track row = shown.get(pos);
        if(app.activeRoom!=null&&app.activeRoom.guest()){app.activeRoom.pick(row);return;}
        if (app.playable(row)==null) {
            if(downloadable(row)!=null){download(row);return;}
            if(paired&&app.connectedPC==null){
                List<String> options=new ArrayList<>();
                options.add(t(R.string.stream_pc));
                if(RestorePC.available(app))options.add(t(R.string.pc_restore));
                options.add(t(R.string.import_action));
                WaveUI.choices(this,row.title,options,i->{
                    if(i==0){pendingSong=row;connect.listen();}
                    else if(i==options.size()-1)imports();
                    else RestorePC.open(this,app);
                });
                return;
            }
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
        playTracks(shown,pos);
    }
    void playTracks(List<Track> selection,int pos){
        if(app.home!=this||pos<0||pos>=selection.size()||app.playable(selection.get(pos))==null)return;
        if(app.activeRoom!=null&&app.activeRoom.guest()){app.activeRoom.pick(selection.get(pos));return;}
        if(app.stream!=null)app.stream.endPlayback();
        app.queue = new ArrayList<>();
        for(int i=0;i<selection.size();i++){
            Track t=app.playable(selection.get(i));
            if(i==pos)app.start=app.queue.size();
            if (t!=null) app.queue.add(t);
        }
        startForegroundService(new Intent(this,Player.class).setAction("play"));
    }
    void pickArtwork(long id){
        artworkId=id;
        try{startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE),74);}
        catch(ActivityNotFoundException e){toast(t(R.string.no_picker));}
    }
    private void chooseList() {
        if(app.busy||gallery!=null&&gallery.isShowing())return;
        gallery=new PlaylistGrid(this,app,id->{
            frequent=downloaded=false;order=0;search.setText("");app.select(id);
        },this::imports);
        gallery.setOnDismissListener(d->gallery=null);
        gallery.show();
    }
    private void edit(Track row) {
        if (app.busy) return;
        Track song = app.playable(row);
        if(song==null&&downloadable(row)!=null){
            WaveUI.choices(this,row.title,Arrays.asList(t(R.string.mirror_download),t(R.string.edit_list)),i->{
                if(i==0)download(row);else editList(row,app.playable(row));
            });
            return;
        }
        if(song!=null&&song.remote){
            WaveUI.choices(this,row.title,Arrays.asList(t(R.string.pc_saveone),t(R.string.edit_list)),i->{
                if(i==0)connect.save(song);else editList(row,song);
            });
        }else editList(row,song);
    }
    private void editList(Track row,Track song){
        List<Long> ids = new ArrayList<>(app.lists.keySet());
        List<String> options = app.listNames();
        options.add(0,t(R.string.add_list));
        if (app.selected>0) options.add(t(R.string.remove_current));
        WaveUI.choices(this,t(R.string.add_to),options,i -> {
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
        });
    }
    void thumbnail(ImageView image,Track track,String title){rows.bind(image,track,title);}
    private final class Rows extends BaseAdapter {
        private void bind(ImageView view,Track track,String title){MapArt.bind(view,track);}
        public int getCount() { return shown.size(); }
        public Track getItem(int i) { return shown.get(i); }
        public long getItemId(int i) { return i; }
        public View getView(int i,View recycled,ViewGroup parent) {
            LinearLayout row = (LinearLayout)recycled;
            if (row==null) {
                row = line(Home.this,false);
                row.setMinimumHeight(dp(Home.this,62));row.setPadding(dp(Home.this,10),0,dp(Home.this,5),0);
                ImageView cover=new ImageView(Home.this);
                cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
                cover.setBackground(bg(Home.this,PANEL,9));cover.setClipToOutline(true);
                int side=dp(Home.this,47);
                LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(side,side);
                lp.setMargins(0,0,0,0);row.addView(cover,lp);
                row.addView(labels(Home.this,"",""),stretch());
                row.addView(text(Home.this,"",12,0xffb9b6c0));
                ImageButton heart=WaveUI.icon(Home.this,R.drawable.glyph_heart,19,MUTED,"",()->{});
                heart.setBackground(null);
                heart.setFocusable(false);
                heart.setTag("heart");
                row.addView(heart,dp(Home.this,36),dp(Home.this,48));
                ImageButton more=WaveUI.icon(Home.this,R.drawable.glyph_dots,21,MUTED,t(R.string.edit_list),()->{});
                more.setFocusable(false);row.addView(more,dp(Home.this,30),dp(Home.this,48));
            }
            Track t = shown.get(i), match = app.playable(t);
            boolean active = match!=null && app.player!=null && app.player.track!=null && match.file.equals(app.player.track.file);
            bind((ImageView)row.getChildAt(0),match==null?t:match,t.title);
            LinearLayout title = (LinearLayout)row.getChildAt(1);
            TextView first = (TextView)title.getChildAt(0);
            row.setBackground(active?bg(Home.this,0x11ff80ab,13):null);
            first.setText(t.title);
            MapArt.duration((TextView)row.getChildAt(2),match);
            boolean mirror=match==null&&downloadable(t)!=null;
            first.setTextColor(active ? PINK : match==null&&!mirror ? MUTED : WHITE);
            ((TextView)title.getChildAt(1)).setText((mirror?"":match==null?t(R.string.no_map):match.remote?t(R.string.from_pc)+" · ":"")+t.artist);
            ImageButton heart=(ImageButton)row.getChildAt(3);
            boolean liked=app.liked(match);
            heart.setImageResource(mirror?R.drawable.glyph_import:liked?R.drawable.glyph_liked:R.drawable.glyph_heart);
            heart.setColorFilter(liked||mirror?PINK:MUTED);
            heart.setContentDescription(mirror?t(R.string.mirror_download)+" · "+t.title:t(liked?R.string.unlike:R.string.like));
            heart.setVisibility(match==null&&!mirror?View.INVISIBLE:View.VISIBLE);
            heart.setOnClickListener(v->{if(mirror)download(t);else app.toggleHeart(match);});
            row.getChildAt(4).setOnClickListener(v -> edit(t));
            return row;
        }
    }
}
