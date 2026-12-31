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
    DiscoverDialog discover;
    DiscoverDialog.State discoverState;
    HistoryDialog history;
    private void discover(){
        if(discover==null)discover=new DiscoverDialog(this);
    }
    private void history(){
        if(history==null)history=new HistoryDialog(this);
    }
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
    private String pendingBackground;
    java.io.File backgroundFor(Track song){
        if(song==null||song.remote)return null;
        return Library.background(getDir("music",0),song.file);
    }
    void saveBackground(Track song){
        java.io.File file=backgroundFor(song);
        if(file==null){toast(t(R.string.bg_missing));return;}
        String ext=file.getName().substring(file.getName().lastIndexOf('.')+1);
        String label=(song.artist+" - "+song.title).replaceAll("[^\\p{L}\\p{N} ._-]","_");
        pendingBackground=song.file;
        Intent picker=new Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE)
            .setType("image/"+(ext.equals("jpg")?"jpeg":ext))
            .putExtra(Intent.EXTRA_TITLE,label.substring(0,Math.min(label.length(),120))+" - BG."+ext);
        try{startActivityForResult(picker,76);}
        catch(ActivityNotFoundException e){pendingBackground=null;toast(t(R.string.no_picker));}
    }
    private LinearLayout tabs,summary;
    private boolean cacheOnly,pcOnly,frequent,downloaded,modesOpen,receiving,openingSaved;
    private LinearLayout modeStrip;
    private int mode;
    private ProgressBar librarySpinner;
    private TextView catalogStatus;
    private String catalogStep="",snapshotStep="";
    void snapshotStep(String value){
        snapshotStep=value;
        loadingState();
    }
    void catalogStep(int count,int total){
        if(!receiving)return;
        catalogStep=count+" / "+total;
        loadingState();
    }
    private void loadingState(){
        if(librarySpinner==null)return;
        boolean active=app.busy||receiving||openingSaved&&app.connectedPC==null;
        librarySpinner.setVisibility(active?View.VISIBLE:View.GONE);
        boolean savingList=!active&&pcOnly&&app.connectedPC!=null&&!snapshotStep.isEmpty();
        catalogStatus.setVisibility(active||savingList?View.VISIBLE:View.GONE);
        catalogStatus.setText(savingList?snapshotStep:receiving?t(R.string.pc_reading)+(catalogStep.isEmpty()?"…":" · "+catalogStep):
            openingSaved&&app.connectedPC==null?t(R.string.pc_saved):app.progress.isEmpty()?t(R.string.reading):app.progress);
    }
    void catalogLoading(boolean value){
        receiving=value;catalogStep="";
        loadingState();
    }
    private void buildModes(LinearLayout content){
        modeStrip=line(this,false);
        modeStrip.setGravity(Gravity.TOP);
        modeStrip.setPadding(0,dp(this,4),0,0);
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
            WaveUI.rounded(button,WaveUI.choice(this,on,10));
            button.setImageDrawable(new ModeIcon(bit,on?WHITE:design.muted(),dp(this,23)));
        }
    }
    private int order;
    private PlaylistGrid gallery;
    private long artworkId;
    private LinearLayout navigation;
    private boolean wide;
    TabletPlayer tablet;
    private void sortSongs(){
        WaveUI.options(this,t(R.string.wave_order),Arrays.asList(t(R.string.wave_all),"A → Z","Z → A",t(R.string.cloud_top),
            t(R.string.sort_added_desc),t(R.string.sort_added_asc)),i->{
                order=i;
                getSharedPreferences("wave",0).edit().putInt("libraryOrder",order).apply();
                filter();
            },0,order,
            new int[]{R.drawable.glyph_library,R.drawable.glyph_sort,R.drawable.glyph_sort,R.drawable.glyph_bars,R.drawable.wave_history,R.drawable.wave_history});
    }
    @Override public void onBackPressed(){
        if(design.skip())return;
        if(room!=null&&room.connected()&&moveTaskToBack(true))return;
        super.onBackPressed();
    }
    void resetFilters(){accountList=-1;mode=0;modesOpen=false;pcOnly=frequent=downloaded=cacheOnly=false;missingList=0;search.setText("");}
    private void library(int tab){
        accountList=-1;cacheOnly=tab==5;pcOnly=tab==4;frequent=tab==3;downloaded=tab==2;
        if(!search.getText().toString().isEmpty()&&app.selected>0)search.setText("");
        if(tab!=0){modesOpen=false;mode=0;}
        app.select(tab==1?-1:0);
    }

    RestorePC.Catalog accountPC;
    private int accountList=-1,accountRequest,emptyPolls;
    private final Runnable checkAccount=this::refreshAccount;
    void clearAccountLibrary(){
        accountRequest++;
        clock.removeCallbacks(checkAccount);
        if(gallery!=null)gallery.dismiss();
        accountList=-1;
        accountPC=null;
        refresh();
    }
    private void refreshAccount(){
        clock.removeCallbacks(checkAccount);
        int request=++accountRequest;
        String token=app.login.cloud();
        if(token.isEmpty()){if(accountPC!=null)clearAccountLibrary();return;}
        if(accountPC!=null&&!accountPC.ticket.equals("cloud:"+token)){clearAccountLibrary();refreshAccount();return;}
        new Thread(()->{
            RestorePC.Catalog result=RestorePC.account(app,token);
            runOnUiThread(()->{
                if(request!=accountRequest||app.home!=this||isDestroyed()||!token.equals(app.login.cloud()))return;
                if(result==null||accountPC==null||!result.revision.equals(accountPC.revision)){
                    if(accountList>=0){
                        String name=accountPC.names.get(accountList);
                        accountList=result==null?-1:result.names.indexOf(name);
                    }
                    accountPC=result;
                    refresh();
                }
                emptyPolls=result==null?Math.min(5,emptyPolls+1):0;
                clock.postDelayed(checkAccount,result==null?30000L<<emptyPolls:300000L);
            });
        },"account-library").start();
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
        if(!openingSaved)return;
        new Thread(()->{
            RestorePC.Catalog result=RestorePC.catalog(app);
            runOnUiThread(()->{
                if(request!=catalogRequest||app.home!=this||isDestroyed())return;
                openingSaved=false;loadingState();
                if(app.connectedPC!=null||!paired)return;
                savedPC=result;
                refresh();
            });
        },"saved-pc-library").start();
    }
    private RestorePC.Song downloadable(Track row){
        if(accountPC!=null&&accountPC.find(row)!=null)return accountPC.find(row);
        return app.connectedPC==null&&paired&&savedPC!=null?savedPC.find(row):null;
    }
    private boolean returnFromSite;
    void chooseMirrors(Runnable proceed){
        int mask=app.allowedMirrors();
        boolean[] checked={(mask&1)!=0,(mask&2)!=0};
        TextView notice=new TextView(this);
        int pad=dp(this,20);
        notice.setPadding(pad,pad,pad,0);
        notice.setText(t(R.string.download_notice));
        AlertDialog chooser=new AlertDialog.Builder(this).setCustomTitle(notice)
            .setMultiChoiceItems(new String[]{"hinai · mirror.hinamizawa.ai","Mino · catboy.best"},checked,(d,i,value)->{
                checked[i]=value;
                if(proceed!=null)((AlertDialog)d).getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(checked[0]||checked[1]);
            })
            .setNegativeButton(t(R.string.cancel),null)
            .setPositiveButton(t(R.string.done),(d,i)->{
                int selected=(checked[0]?1:0)|(checked[1]?2:0);
                getSharedPreferences("wave",0).edit().putInt("downloadMirrors",selected).apply();
                if(proceed!=null&&selected!=0)proceed.run();
            }).show();
        if(proceed!=null)chooser.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(mask!=0);
    }
    private Set<String> cachedAudio=Collections.emptySet();
    private int cacheScan;
    void updateCache(){
        int request=++cacheScan;
        java.io.File dir=Player.musicCache(this);
        new Thread(()->{
            SongStream.cleanup(dir);
            String[] names=dir.list();
            Set<String> keys=new HashSet<>();
            if(names!=null)for(String name:names)if(name.matches("[a-f0-9]{64}"))keys.add(name);
            runOnUiThread(()->{
                if(request!=cacheScan||isDestroyed())return;
                cachedAudio=keys;
                if(app.home==this&&rows!=null){if(cacheOnly)filter();else rows.notifyDataSetChanged();}
            });
        },"cache-index").start();
    }
    private boolean cached(Track row){
        RestorePC.Song song=downloadable(row);
        return song!=null&&cachedAudio.contains(song.hash);
    }
    private void sources(Track row,boolean play){
        RestorePC.Song song=downloadable(row);
        if(song==null)return;
        List<String> options=new ArrayList<>();
        if(song.set>0)options.add(t(R.string.official_source));
        options.add(t(cached(row)?R.string.keep_audio:play?R.string.mirror_play:R.string.mirror_download));
        WaveUI.choices(this,row.title,options,i->{
            if(i==0&&song.set>0)officialMap(song.set);
            else download(row,play);
        });
    }
    private void pcSources(Track remote){
        int set=MapArt.set(remote);
        Track ref=accountPC==null?null:accountPC.index.recording(remote);
        if(set<=0&&ref==null){connect.save(remote);return;}
        List<String> options=new ArrayList<>();
        options.add(t(R.string.from_pc));
        if(set>0)options.add(t(R.string.official_source));
        if(ref!=null)options.add(t(cached(ref)?R.string.keep_audio:R.string.mirror_download));
        WaveUI.choices(this,remote.title,options,i->{
            if(i==0)connect.save(remote);
            else if(i==1&&set>0)officialMap(set);
            else if(ref!=null)download(ref);
        });
    }
    private boolean canFetch(Track row,boolean play){
        Track existing=app.playable(row);
        return existing==null||existing.remote&&(!play||cacheOnly&&cached(row));
    }
    private void download(Track row){download(row,false);}
    private void download(Track row,boolean playAfter){
        RestorePC.Song song=downloadable(row);
        if(song==null||!canFetch(row,playAfter)){refresh();return;}
        if(app.busy&&!playAfter){toast(t(R.string.loading));return;}
        RestorePC.Catalog source=accountPC!=null&&accountPC.find(row)==song?accountPC:savedPC;
        Runnable save=()->{
            if(app.busy&&!playAfter){toast(t(R.string.loading));return;}
            if((source==savedPC||source==accountPC)&&downloadable(row)==song&&canFetch(row,playAfter)){
                if(playAfter&&song.bytes>0){
                    Track stream=new Track(row.title,row.artist,row.file==null?"account-"+song.set+"-"+song.hash:row.file);
                    stream.remote=true;stream.mirrorOnline=app.allowedMirrors()!=0;
                    stream.add(song.set,song.map);
                    stream.mirrorHash=song.hash;stream.mirrorSet=song.set;stream.mirrorMap=song.map;stream.mirrorSize=song.bytes;
                    int at=shown.indexOf(row);
                    if(at>=0)playTracks(shown,at,stream);
                    return;
                }
                app.restoreSongs(source.ticket,Collections.singletonList(song),app.selected);
            }
        };
        if(app.allowedMirrors()!=0||new java.io.File(Player.musicCache(this),song.hash).isFile())save.run();
        else chooseMirrors(save);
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
        ApkUpdate install=app.installer;
        boolean busy=install.progress>=0;
        if(busy)title.setText(install.progress+" %");
        String label=install.committed?"…":t(busy?R.string.cancel:R.string.install_update);
        TextView action=button(label,()->install.start(item));
        action.setEnabled(!install.committed);
        updateBar.addView(action,dp(this,102),WRAP);
        if(busy)return;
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
    private TextView heading, count, empty, overlay;
    private TextView missingFilter;
    private LinearLayout shuffleBar;
    private TextView shuffleLabel;
    private long missingList = 0;
    private EditText search;
    private ListView songs;
    private final Rows rows = new Rows();
    private final List<Track> shown = new ArrayList<>();
    private boolean requesting;
    private final Handler clock = new Handler(Looper.getMainLooper());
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
        ImageButton button=WaveUI.icon(this,icon,wide?24:21,0xffc3becb,label,()->{
            try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(url)));}
            catch(ActivityNotFoundException e){toast(t(R.string.no_browser));}
        });
        button.setTooltipText(label);
        header.addView(button,dp(this,wide?44:40),dp(this,44));
    }
    private TextView headerButton(String title,int icon,Runnable task,boolean outlined){
        TextView item=button(title,task);item.setTextSize(13);item.setMinHeight(0);
        item.setTextColor(outlined?WHITE:0xffc0bfc4);
        item.setCompoundDrawables(WaveUI.glyph(this,icon,18,outlined?PINK:0xffc0bfc4),null,null,null);
        item.setCompoundDrawablePadding(dp(this,7));item.setPadding(dp(this,11),0,dp(this,11),0);
        item.setMaxWidth(dp(this,143));
        if(outlined){
            WaveUI.rounded(item,WaveUI.choice(this,false,8));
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
        if(saved==null)order=Math.max(0,Math.min(5,getSharedPreferences("wave",0).getInt("libraryOrder",0)));
        pendingBackground=saved==null?null:saved.getString("pendingBackground");
        returnFromSite=saved!=null&&saved.getBoolean("returnFromSite");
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
            WaveUI.glyph(this,R.drawable.glyph_right,13,MUTED),null);
        roomBanner.addView(roomCaption,WRAP,dp(this,40));
        roomBanner.setTag("roomBanner");
        roomCaption.setBackground(null);roomCaption.setTextColor(WHITE);
        roomBanner.setBackground(WaveUI.panel(this,wide?0:14));
        roomBanner.setVisibility(View.GONE);
        int edge=dp(this,47);
        sleeve=new Sleeve(this,app,edge);
        LinearLayout.LayoutParams sleeveParams=new LinearLayout.LayoutParams(edge*145/100,edge);
        sleeveParams.gravity=Gravity.CENTER_HORIZONTAL;
        sleeveParams.setMargins(0,dp(this,8),0,dp(this,8));

        LinearLayout header = line(this,false);
        TextView brand=WaveUI.brand(this);brand.setTag("home-brand");
        if(wide){
            if(config.screenWidthDp>=960){
                brand.setTextSize(28);
                int size=dp(this,39);
                brand.getCompoundDrawables()[0].setBounds(0,0,size,size);
                brand.setCompoundDrawables(brand.getCompoundDrawables()[0],null,null,null);
            }
            header.addView(brand,WRAP,dp(this,46));
        }
        else{
            // Fit the wordmark to the measured slot after system insets and actions.
            brand.setSingleLine();
            brand.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
                int width=r-l;
                if(width<=0||width==or-ol)return;
                int disc=dp(this,width>=dp(this,150)?39:width>=dp(this,115)?34:27);
                android.graphics.drawable.Drawable logo=brand.getCompoundDrawables()[0];
                logo.setBounds(0,0,disc,disc);
                brand.setCompoundDrawables(logo,null,null,null);
                brand.setCompoundDrawablePadding(dp(this,4));
                int room=width-brand.getCompoundPaddingLeft()-brand.getCompoundPaddingRight()-dp(this,2);
                android.text.TextPaint paint=new android.text.TextPaint(brand.getPaint());
                int size=dp(this,28);
                while(size>dp(this,12)){
                    paint.setTextSize(size);
                    if(paint.measureText("osu!wave")<=room)break;
                    size--;
                }
                brand.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,size);
            });
            header.addView(brand,new LinearLayout.LayoutParams(0,dp(this,46),1));
        }
        Object retained=getLastNonConfigurationInstance();
        if(retained instanceof WaveConnect){
            connect=(WaveConnect)retained;connect.attach(this);
        }else connect=new WaveConnect(this,app);
        streamBar=button("",()->connect.open(""));
        WaveUI.rounded(streamBar,WaveUI.panel(this,16));streamBar.setVisibility(View.GONE);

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
            header.addView(WaveUI.icon(this,R.drawable.glyph_folder,23,MUTED,t(R.string.import_files),this::imports),dp(this,45),dp(this,46));
            TextView pair=headerButton("Connect",R.drawable.glyph_phone,()->connect.open(""),true);
            pair.setTextColor(PINK);header.addView(pair,WRAP,dp(this,36));
            header.addView(new Space(this),stretch());
        }
        profile=new ImageView(this);
        profile.setOnClickListener(v->account());
        if(wide){
            String author=t(R.string.support_author);
            View support;
            if(config.screenWidthDp>=1200){
                TextView label=headerButton(t(R.string.support_short),R.drawable.glyph_liked,design::support,true);
                label.setTextColor(PINK);
                support=label;
            }else support=WaveUI.icon(this,R.drawable.glyph_liked,20,PINK,author,design::support);
            support.setTag("supportHome");support.setTooltipText(author);support.setContentDescription(author);
            header.addView(support,support instanceof TextView?WRAP:dp(this,44),dp(this,support instanceof TextView?36:44));
        }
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
            controls.addView(header,FULL,dp(this,52));
            View border=new View(this);border.setBackgroundColor(0x16ffffff);
            controls.addView(border,FULL,dp(this,1));
        }else{
            ImageButton settings=WaveUI.icon(this,R.drawable.glyph_gear,21,WHITE,t(R.string.app_settings),design::settings);
            settings.setTag("settingsHome");
            GradientDrawable disk=bg(this,0x0bffffff,21);disk.setStroke(dp(this,1),0x15ffffff);settings.setBackground(disk);
            LinearLayout.LayoutParams gear=new LinearLayout.LayoutParams(dp(this,39),dp(this,39));gear.leftMargin=dp(this,3);
            header.addView(settings,gear);
            LinearLayout.LayoutParams portrait=new LinearLayout.LayoutParams(dp(this,36),dp(this,36));
            portrait.leftMargin=dp(this,8);header.addView(profile,portrait);
            LinearLayout.LayoutParams bar=new LinearLayout.LayoutParams(FULL,dp(this,54));
            bar.leftMargin=-dp(this,12);bar.rightMargin=-dp(this,7);
            controls.addView(header,bar);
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
        footer.addView(button(t(R.string.discover),this::discover),stretch());
        footer.addView(button(t(R.string.history_title),this::history),stretch());
        footer.setPadding(0,wide?0:dp(this,5),0,0);
        int[] navIcons={R.drawable.glyph_library,R.drawable.glyph_playlists,R.drawable.glyph_pc,R.drawable.wave_discover,R.drawable.wave_history};
        for(int i=0;i<navIcons.length;i++){
            TextView link=(TextView)footer.getChildAt(i);
            link.setSingleLine(false);
            link.setMaxLines(2);
            link.setEllipsize(null);
            link.setContentDescription(link.getText());
            android.graphics.drawable.Drawable icon=getDrawable(navIcons[i]).mutate();
            icon.setTint(i==0?PINK:MUTED);link.setTextColor(i==0?PINK:MUTED);icon.setBounds(0,0,dp(this,21),dp(this,21));
            link.setTextSize(11);link.setAutoSizeTextTypeUniformWithConfiguration(9,11,1,android.util.TypedValue.COMPLEX_UNIT_SP);link.setCompoundDrawables(null,icon,null,null);
            link.setCompoundDrawablePadding(dp(this,6));link.setMinHeight(dp(this,58));
            if(wide){
                link.setMinHeight(dp(this,52));link.setCompoundDrawablePadding(dp(this,5));
                link.setAutoSizeTextTypeUniformWithConfiguration(9,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
                if(config.screenWidthDp>=980){
                    icon.setBounds(0,0,dp(this,16),dp(this,16));link.setCompoundDrawables(icon,null,null,null);
                }else link.setCompoundDrawables(null,icon,null,null);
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
        LinearLayout.LayoutParams headline=new LinearLayout.LayoutParams(-1,-2);headline.topMargin=dp(this,wide?16:6);LinearLayout libraryBar=line(this,false);
        libraryBar.setGravity(Gravity.CENTER_VERTICAL);
        libraryBar.addView(heading,new LinearLayout.LayoutParams(0,WRAP,1));
        TextView site=mapButton();
        site.setOnClickListener(v->officialMap(0));
        LinearLayout.LayoutParams mapLayout=new LinearLayout.LayoutParams(dp(this,64),dp(this,44));
        mapLayout.setMarginStart(dp(this,12));
        libraryBar.addView(site,mapLayout);
        content.addView(libraryBar,headline);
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
        tabs=line(this,true);
        String[] names={t(R.string.all_tab),t(R.string.favorites),t(R.string.wave_downloaded),t(R.string.cloud_top),t(R.string.on_computer),t(R.string.cache_tab)};
        int[] positions={0,4,1,2,5,3};
        LinearLayout band=null;
        for(int n=0;n<positions.length;n++){
            if(n==0||!wide&&n==3){
                band=line(this,false);band.setBaselineAligned(false);
                tabs.addView(band,FULL,dp(this,wide?44:39));
            }
            final int index=positions[n];
            TextView tab=button(names[index],()->{
                if(index==0){
                    modesOpen=app.selected!=0||frequent||downloaded||cacheOnly||pcOnly||!modesOpen;
                    if(accountList<0&&app.selected==0&&!frequent&&!downloaded&&!cacheOnly&&!pcOnly){filter();return;}
                }
                library(index);
            });
            tab.setTag("filter-"+index);tab.setSingleLine(true);tab.setMinWidth(0);tab.setMinHeight(0);
            tab.setGravity(Gravity.CENTER);tab.setPadding(dp(this,2),0,dp(this,2),0);
            tab.setHorizontallyScrolling(false);
            tab.setAutoSizeTextTypeUniformWithConfiguration(9,wide?13:12,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            float weight=wide?new float[]{.78f,.82f,1.14f,1.3f,.8f,1.4f}[n]:1;
            LinearLayout.LayoutParams params=new LinearLayout.LayoutParams(0,dp(this,wide?40:35),weight);
            if(band.getChildCount()>0)params.leftMargin=dp(this,4);band.addView(tab,params);
        }
        content.addView(tabs,FULL,WRAP);
        buildModes(content);
        LinearLayout loading=line(this,false);
        loading.setGravity(Gravity.CENTER_VERTICAL);
        librarySpinner=new ProgressBar(this,null,android.R.attr.progressBarStyleSmall);
        librarySpinner.setIndeterminateTintList(ColorStateList.valueOf(PINK));
        loading.addView(librarySpinner,dp(this,18),dp(this,18));
        catalogStatus=text(this,"",12,MUTED);catalogStatus.setSingleLine(false);catalogStatus.setMaxLines(2);
        catalogStatus.setPadding(dp(this,8),0,0,0);
        catalogStatus.setMinHeight(dp(this,32));loading.addView(catalogStatus,stretch());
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
        shuffleBar = line(this,false);
        shuffleBar.setGravity(Gravity.CENTER);
        shuffleBar.setClickable(true);
        shuffleBar.setFocusable(true);
        shuffleBar.setTag("shufflePlay");
        shuffleBar.setContentDescription(t(R.string.shuffle_play));
        shuffleBar.setOnClickListener(v -> shufflePlay());
        WaveUI.rounded(shuffleBar, new android.graphics.drawable.RippleDrawable(
            ColorStateList.valueOf(0x28ff80ab),
            WaveUI.graphite(this,12,0xff1d141d,0x44ff80ab), null));
        shuffleLabel = text(this,t(R.string.shuffle_play),14,WHITE);
        shuffleLabel.setTypeface(face(this,true));
        shuffleLabel.setGravity(Gravity.CENTER_VERTICAL);
        shuffleLabel.setCompoundDrawables(WaveUI.glyph(this,R.drawable.glyph_shuffle,17,PINK),null,null,null);
        shuffleLabel.setCompoundDrawablePadding(dp(this,8));
        shuffleBar.addView(shuffleLabel,WRAP,WRAP);
        shuffleBar.setVisibility(View.GONE);
        LinearLayout.LayoutParams shuffleParams = new LinearLayout.LayoutParams(FULL,dp(this,wide?42:40));
        shuffleParams.topMargin = dp(this,4);
        shuffleParams.bottomMargin = dp(this,6);
        content.addView(shuffleBar,shuffleParams);
        empty = text(this,"",16,MUTED);
        empty.setSingleLine(false);
        empty.setGravity(Gravity.CENTER);
        ScrollView start=new ScrollView(this);
        start.setFillViewport(true);start.setVerticalScrollBarEnabled(false);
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
            Track row = shown.get(pos);
            Track song = app.playable(row);
            if (app.selected <= 0 && !pcOnly && !cacheOnly && song != null && !song.remote && song.file != null)
                confirmDeleteSong(song);
            else edit(row);
            return true;
        });
        LinearLayout.LayoutParams listParams=new LinearLayout.LayoutParams(FULL,0,1);
        listParams.leftMargin=listParams.rightMargin=-dp(this,10);content.addView(songs,listParams);
        if (!large) {
            LinearLayout strip=sleeve.miniStrip();
            strip.setBackground(WaveUI.panel(this,17));strip.setTag("miniPlayer");strip.setClipToPadding(false);
            sleeveParams.width=edge;
            sleeve.getChildAt(0).setVisibility(View.GONE);
            sleeveParams.gravity=Gravity.CENTER_VERTICAL;sleeveParams.setMargins(0,0,0,0);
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
            cacheOnly=saved.getBoolean("cacheOnly");pcOnly=saved.getBoolean("pcOnly");order=saved.getInt("order");frequent=saved.getBoolean("frequent");downloaded=saved.getBoolean("downloaded");artworkId=saved.getLong("artwork");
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
            returnFromSite=false;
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
        refreshAccount();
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
        updateCache();
        connect.visible(true);
        refreshPairing();
        if(app.loginMessage==null)refreshAccount();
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
        app.maybeRestorePlayback();
    }
    @Override protected void onResume() {
        super.onResume();
        app.installer.resume();
        if (requesting) {
            requesting = false;
            getSharedPreferences("wave",0).edit().putBoolean("overlay",Settings.canDrawOverlays(this)).apply();
        }
        overlayLabel();
        if(returnFromSite){
            returnFromSite=false;
            new AlertDialog.Builder(this).setTitle("osu! · .osz").setMessage(t(R.string.osz_return))
                .setNegativeButton(t(R.string.cancel),null)
                .setPositiveButton(t(R.string.import_action),(d,i)->pickMaps(false)).show();
        }
    }
    @Override protected void onSaveInstanceState(Bundle b) { b.putString("pendingBackground",pendingBackground);b.putBoolean("request",requesting);b.putBoolean("returnFromSite",returnFromSite);
        b.putInt("mode",mode);b.putBoolean("modesOpen",modesOpen);
        b.putBoolean("cacheOnly",cacheOnly);b.putBoolean("pcOnly",pcOnly);b.putString("query",search.getText().toString());b.putBoolean("frequent",frequent);b.putBoolean("downloaded",downloaded);b.putInt("order",order);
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
        if(discover!=null)discover.dialog.dismiss();
        if(history!=null)history.dialog.dismiss();
        if(mapBrowser!=null)mapBrowser.dismiss();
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
        if(discover!=null)discover.stopSample();

        accountRequest++;clock.removeCallbacks(checkAccount);
        if(connect!=null)connect.visible(false);
        appearance.pause();
        sleeve.clear();
        if(tablet!=null)tablet.pause();
        if (app.home == this) {
            app.visible = false;
            if (room!=null) room.visibility(false);
            app.home = null;
            if (app.player != null) {
                app.player.savePlaybackState();
                app.player.overlay();
            }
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
    void suspendMini(){if(top.getChildCount()>0)top.getChildAt(0).setVisibility(View.INVISIBLE);}
    void syncPosition(){
        if(tablet!=null)tablet.sync();
        if(app.home==this&&sleeve.dialog!=null&&app.player!=null&&app.player.ready)sleeve.update(app.player);
    }
    private void miniControl(LinearLayout parent,int icon,int label,Runnable task,int ink){
        ImageButton b=WaveUI.icon(this,icon,icon==R.drawable.glyph_next?21:icon==R.drawable.glyph_pause||icon==R.drawable.glyph_play?23:20,ink,t(label),task);
        b.setBackground(null);b.setContentDescription(t(label));b.setOnClickListener(v->task.run());
        parent.addView(b,dp(this,getResources().getConfiguration().screenWidthDp>=360?42:38),dp(this,48));
    }
    Runnable syncMini;
    LinearLayout tabletMini(Runnable reveal){
        LinearLayout strip=sleeve.miniStrip();
        strip.setBackground(WaveUI.panel(this,17));
        strip.setPadding(dp(this,10),0,dp(this,9),0);
        ImageView thumb=sleeve.miniImage();
        strip.addView(thumb,dp(this,47),dp(this,47));
        Runnable refresh=()->{
            Player p=app.player;
            boolean show=p!=null&&p.track!=null&&!new Capsule(this).hidden;
            strip.setVisibility(show?View.VISIBLE:View.GONE);
            if(!show)return;
            sleeve.bindMini(thumb);
            if(strip.getChildCount()>1)strip.removeViewAt(1);
            strip.addView(miniRow(p),stretch());
            strip.invalidate();
        };
        strip.setTag("tablet-mini");
        strip.setOnClickListener(v->reveal.run());
        strip.addOnAttachStateChangeListener(new View.OnAttachStateChangeListener(){
            public void onViewAttachedToWindow(View v){syncMini=refresh;refresh.run();}
            public void onViewDetachedFromWindow(View v){if(syncMini==refresh)syncMini=null;}
        });
        return strip;
    }
    void now() {
        if(app.home!=this||!app.visible)return;
        top.removeAllViews();
        rows.notifyDataSetChanged();
        Player p = app.player;
        Capsule style = new Capsule(this);
        roomBanner.setVisibility(app.activeRoom!=null?View.VISIBLE:View.GONE);
        if (shuffleBar != null && app.activeRoom != null && app.activeRoom.guest()) shuffleBar.setVisibility(View.GONE);
        if(!wide){
            boolean wall=design.wallpaper();
            android.graphics.drawable.GradientDrawable dock=bg(this,wall?0xe51b1922:0x10000000,17);
            dock.setStroke(dp(this,1),wall?0x29ffffff:0x12ffffff);
            navigation.setBackground(dock);
        }
        sleeve.update(p);
        boolean show=p!=null&&p.track!=null&&!style.hidden;
        if(tablet!=null){tablet.sync();if(syncMini!=null)syncMini.run();return;}
        View strip=(View)sleeve.getParent();
        strip.setVisibility(show?View.VISIBLE:View.GONE);
        strip.setPadding(dp(this,10),0,dp(this,9),0);
        if(!show)return;
        LinearLayout row=miniRow(p);
        top.addView(row,FULL,WRAP);
        row.setVisibility(sleeve.dialog==null?View.VISIBLE:View.INVISIBLE);
        top.setOnClickListener(v->{if(p.inRoom())openRoom();else sleeve.expand();});
    }
    private LinearLayout miniRow(Player p){
        LinearLayout row=line(this,false);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setMinimumHeight(dp(this,66));
        LinearLayout info=line(this,true);
        info.setTag("mini-info");
        info.setPadding(dp(this,10),0,dp(this,4),0);
        TextView name=text(this,p.track.title,16,WHITE),artist=text(this,p.track.artist,13,0xffc7c3ca);
        name.setTypeface(face(this,true));
        for(TextView label:new TextView[]{name,artist}){
            label.setSingleLine();label.setEllipsize(android.text.TextUtils.TruncateAt.END);
            info.addView(label,FULL,WRAP);
        }
        row.addView(info,new LinearLayout.LayoutParams(0,WRAP,1));
        row.setContentDescription(p.track.title+" · "+p.track.artist);
        if(p.track.file!=null)miniControl(row,p.liked()?R.drawable.glyph_liked:R.drawable.glyph_heart,
            p.liked()?R.string.unlike:R.string.like,p::favorite,p.liked()?PINK:WHITE);
        miniControl(row,p.playing?R.drawable.glyph_pause:R.drawable.glyph_play,p.playing?R.string.pause:R.string.play,p::toggle,WHITE);
        miniControl(row,R.drawable.glyph_next,R.string.next_song,()->p.move(1),WHITE);
        return row;
    }
    void refresh() {
        if(!app.busy&&!app.importedAudio.isEmpty()&&app.home==this&&!isFinishing()){app.importedAudio.clear();updateCache();}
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
    boolean hasSearchQuery(){return search!=null&&!search.getText().toString().trim().isEmpty();}
    void refreshSearch(){if(app.home==this&&!isDestroyed()&&!isFinishing())filter();}

    private void filter() {
        heading.setCompoundDrawables(null,null,WaveUI.glyph(this,R.drawable.glyph_sort,21,order==0?MUTED:PINK),null);
        String q = search.getText().toString().trim().toLowerCase(Locale.ROOT);
        shown.clear();
        if (missingList != app.selected) missingList = 0;
        int available = 0, missing = 0;
        boolean live=app.connectedPC!=null;
        List<Collection<Track>> sections=new ArrayList<>();
        if(app.selected!=0&&!app.busy)pcOnly=frequent=downloaded=cacheOnly=false;
        boolean fromList=accountPC!=null&&accountList>=0&&app.selected==0;
        if(fromList)sections.add(accountPC.lists.get(accountList));
        else{
            if(pcOnly&&live)sections.add(app.connectedPC.entries());
            else if(pcOnly||cacheOnly){
                RestorePC.Catalog source=accountPC!=null?accountPC:savedPC;
                if(source!=null)sections.add(source.index.tracks.values());
            }else sections.add(app.rows);
        }
        if(app.selected==-1)sections.add(app.roomLikes.values());
        for(Collection<Track> section:sections)for(Track row:section){
            Track match=app.playable(row);
            boolean stored=row.remote&&cached(row);
            if(cacheOnly&&(!stored||match!=null&&!match.remote))continue;
            if(downloaded&&(row.remote||match==null||match.remote||match.file==null))continue;
            if(app.selected<=0&&mode!=0){
                int mask=row.modes|(match==null?0:match.modes);
                if(!row.remote){
                    Track remote=live?app.connectedPC.match(row):savedPC==null?null:savedPC.index.recording(row);
                    if(remote!=null)mask|=remote.modes;
                }
                if((mask&mode)==0)continue;
            }
            if(app.selected==-1&&!app.liked(match==null||Library.roomRef(row)?row:match)&&(accountPC==null||!accountPC.liked(row)))continue;
            if(match==null&&!stored)missing++;
            if(!q.isEmpty()&&!TrackSearch.matches(row,match,q))continue;
            if(match!=null||stored)available++;
            if(missingList==0||match==null)shown.add(row);
        }
        if (missing==0 && missingList!=0) { missingList=0; filter(); return; }
        missingFilter.setVisibility(!app.busy && app.selected>0 && missing>0 ? View.VISIBLE : View.GONE);
        missingFilter.setText(missingList!=0 ? t(R.string.show_all_songs) : t(R.string.missing_only)+missing);
        if (app.busy) showProgress();
        else if (missingList!=0) count.setText(t(R.string.missing_only)+shown.size());
        else count.setText(t(R.string.available)+available+t(R.string.of_total)+shown.size()+"     "+app.status);
        boolean first=q.isEmpty()&&app.selected==0&&app.tracks.isEmpty()&&!app.busy;

        if(!pcOnly&&(frequent||order==3)){
            android.content.SharedPreferences plays=getSharedPreferences("plays",0);
            if(frequent)shown.removeIf(row->row.file==null||plays.getInt(row.file,0)==0);
            shown.sort((a,b)->Integer.compare(b.file==null?0:plays.getInt(b.file,0),a.file==null?0:plays.getInt(a.file,0)));
        }
        if(!pcOnly&&!frequent&&(order==1||order==2))shown.sort((a,b)->(order==1?1:-1)*a.title.compareToIgnoreCase(b.title));
        if(!pcOnly&&!frequent&&(order==4||order==5)){
            if(app.selected>0)shown.sort((a,b)->{
                int cmp=Long.compare(a.addedOrder,b.addedOrder);
                return cmp==0?a.title.compareToIgnoreCase(b.title):order==4?-cmp:cmp;
            });
            else shown.sort((a,b)->{
                Track ea=a.addedAt>0?a:app.playable(a);
                Track eb=b.addedAt>0?b:app.playable(b);
                return Maps.compareByAdded(ea==null?a:ea,eb==null?b:eb,order==4);
            });
        }
        int playableCount = 0;
        for (Track row : shown) if (app.playable(row) != null) playableCount++;
        boolean showShuffle = !app.busy && playableCount > 0 && (app.activeRoom == null || !app.activeRoom.guest());
        shuffleBar.setVisibility(showShuffle ? View.VISIBLE : View.GONE);
        if (showShuffle) {
            String labelText = t(R.string.shuffle_play);
            String suffix = "  ·  " + String.format(Words.locale(), "%,d", playableCount);
            SpannableString span = new SpannableString(labelText + suffix);
            span.setSpan(new android.text.style.RelativeSizeSpan(.88f), labelText.length(), span.length(), 0);
            span.setSpan(new android.text.style.ForegroundColorSpan(MUTED), labelText.length(), span.length(), 0);
            shuffleLabel.setText(span);
        }
        showModes();loadingState();
        tabs.setVisibility(app.selected<=0?View.VISIBLE:View.GONE);
        summary.setVisibility(app.busy||app.selected>0||app.restoring||!app.status.isEmpty()?View.VISIBLE:View.GONE);
        for(int n=0;n<6;n++){
            TextView tab=tabs.findViewWithTag("filter-"+n);
            boolean on=n==(cacheOnly?5:pcOnly?4:frequent?3:downloaded?2:app.selected==-1?1:0);
            tab.setSelected(on);
            if(n==0){
                tab.setText((!wide&&mode!=0?"":t(R.string.all_tab))+(modesOpen?"  ⌃":"  ⌄"));
                tab.setCompoundDrawablesWithIntrinsicBounds(mode==0?null:new ModeIcon(mode,on?PINK:design.muted(),dp(this,15)),null,null,null);
                tab.setCompoundDrawablePadding(dp(this,4));
            }
            if(n==1&&!wide&&getResources().getConfiguration().screenWidthDp>=400){
                SpannableString label=new SpannableString("\ufffc  "+t(R.string.favorites));
                label.setSpan(new android.text.style.ImageSpan(WaveUI.glyph(this,R.drawable.glyph_heart,
                    wide?15:12,on?WHITE:design.muted())),0,1,0);
                tab.setText(label);
            }
            WaveUI.select(tab,on,10);
        }
        pairing.setVisibility(paired||live?View.VISIBLE:View.GONE);
        pairing.setText(live?t(R.string.wave_connected)+" · "+app.connectedPC.pcSummary():t(R.string.linked_pc));
        pairing.getCompoundDrawables()[0].setTint(live?0xff7fe3b3:MUTED);
        design.welcome(frame,first&&!downloaded&&!cacheOnly&&accountPC==null&&!pcOnly&&!paired&&!live&&app.activeRoom==null);
        empty.setVisibility(View.VISIBLE);
        empty.setText(pcOnly&&!live&&accountPC==null&&savedPC==null?t(R.string.pc_required):app.busy||receiving||openingSaved?t(R.string.loading):(!q.isEmpty()||mode!=0&&app.selected<=0) ? t(R.string.no_matches) : app.selected==-1 ? t(R.string.no_hearts) : app.selected!=0 ? t(R.string.empty_list) :
            t(cacheOnly?R.string.empty_cache:downloaded?R.string.no_downloads:R.string.pc_empty));
        if(fromList)heading.setText("☁ · "+accountPC.names.get(accountList));
        else if(wide&&app.selected<=0){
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

    TextView mapButton(){
        TextView site=button("osu!",null);
        site.setMinHeight(0);
        site.setSingleLine(true);
        site.setPadding(0,0,0,0);
        site.setIncludeFontPadding(true);
        site.setAutoSizeTextTypeUniformWithConfiguration(10,15,1,android.util.TypedValue.COMPLEX_UNIT_DIP);
        site.setTextColor(WHITE);
        site.setFocusable(false);
        site.setContentDescription(t(R.string.osz_site));
        WaveUI.rounded(site,WaveUI.choice(this,false,12));
        return site;
    }
    private MapBrowser mapBrowser;
    void officialMap(int set){
        if(mapBrowser!=null&&mapBrowser.isShowing())return;
        try{
            mapBrowser=new MapBrowser(this,app,set);
            mapBrowser.show();
        }catch(RuntimeException unavailable){externalMap(set);}
    }
    void externalMap(int set){
        String address=Maps.officialPage(set);
        try{
            returnFromSite=true;
            startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(address)));
        }catch(ActivityNotFoundException e){returnFromSite=false;toast(t(R.string.no_browser));}
    }
    private void pickMaps(boolean tree){
        Intent intent=new Intent(tree?Intent.ACTION_OPEN_DOCUMENT_TREE:Intent.ACTION_OPEN_DOCUMENT);
        if(!tree)intent.setType("*/*").addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE,true);
        try{startActivityForResult(intent,tree?2:1);}
        catch(ActivityNotFoundException e){toast(t(R.string.no_picker));}
    }
    void imports() {
        if(app.busy)return;
        resetFilters();
        WaveUI.options(this,t(R.string.copy_music),Arrays.asList(t(R.string.import_files),t(R.string.import_dir),t(R.string.osz_site),t(R.string.discover_search)),
            i->{if(i==3)discover();else if(i==2)officialMap(0);else pickMaps(i==1);},0,-1,
            new int[]{R.drawable.glyph_import,R.drawable.glyph_folder,R.drawable.glyph_library,R.drawable.wave_discover});
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==DiscoverDialog.PICK){
            if(discover!=null)discover.picked(result==RESULT_OK&&data!=null?data.getData():null);
            return;
        }
        if(request==HitDialog.PICK){
            if(result==RESULT_OK&&data!=null&&data.getData()!=null)HitDialog.install(this,data.getData());
            else HitDialog.show(this);
            return;
        }
        if(request==76){
            String key=pendingBackground;pendingBackground=null;
            if(result!=RESULT_OK||data==null||data.getData()==null)return;
            Uri target=data.getData();
            new Thread(()->{
                try{
                    java.io.File file=Library.background(getDir("music",0),key);
                    if(file==null||!"content".equals(target.getScheme()))throw new java.io.IOException();
                    try(java.io.InputStream in=new java.io.FileInputStream(file);
                        java.io.OutputStream out=getContentResolver().openOutputStream(target,"wt")){
                        if(out==null)throw new java.io.IOException();
                        Maps.copy(in,out,12*Maps.MB);
                    }
                    runOnUiThread(()->toast(t(R.string.bg_saved)));
                }catch(Exception e){runOnUiThread(()->toast(t(R.string.bg_error)));}
            }).start();
            return;
        }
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
        snapshotStep="";catalogRequest++;openingSaved=false;savedPC=null;catalogLoading(false);
        if(initial)missingList=0;
        refresh();
        if(!initial)return;
        Track requested=pendingSong;pendingSong=null;
        int position=shown.indexOf(requested);
        if(position>=0&&app.playable(requested)!=null)play(position);
        else if(requested!=null)toast(t(R.string.need_map));
        else if(requested==null&&!app.busy&&!pcOnly)library(0);
    }
    Track firstPlayable(){
        for(Track song:shown){Track match=app.playable(song);if(match!=null)return match;}
        return null;
    }
    void playFirst(){
        for(int i=0;i<shown.size();i++)if(app.playable(shown.get(i))!=null){play(i);return;}
        imports();
    }
    void shufflePlay() {
        if (app.home != this || app.busy) return;
        if (app.activeRoom != null && app.activeRoom.guest()) return;
        List<Track> playable = new ArrayList<>();
        for (Track row : shown) {
            Track match = app.playable(row);
            if (match != null) playable.add(match);
        }
        if (playable.isEmpty()) return;
        if (app.stream != null) app.stream.endPlayback();
        app.restoredPlayback = true;
        app.queue = playable;
        app.start = 0;
        startForegroundService(new Intent(this, Player.class).setAction("shuffle"));
    }
    private void play(int pos) {
        if (app.home != this || pos < 0 || pos >= shown.size()) return;

        Track row = shown.get(pos);
        if(app.activeRoom!=null&&app.activeRoom.guest()){app.activeRoom.pick(row);return;}
        if (app.playable(row)==null||cacheOnly&&cached(row)) {
            if(downloadable(row)!=null){
                if(app.allowedMirrors()==0&&!cached(row))sources(row,true);else download(row,true);
                return;
            }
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
            if(MapArt.set(row)>0)missing.setNeutralButton(t(R.string.osz_site),(d,i)->officialMap(MapArt.set(row)));
            missing.show();
            return;
        }
        playTracks(shown,pos);
    }
    void playTracks(List<Track> selection,int pos){
        playTracks(selection,pos,null);
    }
    private void playTracks(List<Track> selection,int pos,Track stream){
        if(app.home!=this||pos<0||pos>=selection.size()||(stream==null&&app.playable(selection.get(pos))==null))return;
        if(app.activeRoom!=null&&app.activeRoom.guest()){app.activeRoom.pick(selection.get(pos));return;}
        if(app.stream!=null)app.stream.endPlayback();
        app.queue = new ArrayList<>();
        for(int i=0;i<selection.size();i++){
            Track t=i==pos&&stream!=null?stream:app.playable(selection.get(i));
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
    void newLocalPlaylist(){
        if(app.busy)return;
        EditText name=new EditText(this);
        name.setSingleLine();name.setHint(t(R.string.name));
        name.setFilters(new InputFilter[]{new InputFilter.LengthFilter(54)});
        List<Track> local=new ArrayList<>();
        for(Track song:app.tracks.values())if(!song.remote&&song.file!=null)local.add(song);
        String[] titles=new String[local.size()];
        for(int i=0;i<titles.length;i++)titles[i]=local.get(i).title+" · "+local.get(i).artist;
        Set<Track> selection=new LinkedHashSet<>();
        AlertDialog dialog=new AlertDialog.Builder(this).setTitle(t(R.string.new_list)).setView(name)
            .setMultiChoiceItems(titles,null,(d,i,on)->{
                if(on)selection.add(local.get(i));else selection.remove(local.get(i));
            }).setNegativeButton(t(R.string.cancel),null).setPositiveButton(t(R.string.add),null).create();
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v->{
            String value=name.getText().toString().trim();
            if(value.isEmpty()){name.setError(t(R.string.name));return;}
            if(app.busy){toast(t(R.string.loading));return;}
            dialog.dismiss();resetFilters();
            if(selection.isEmpty())app.newPlaylist(value);
            else app.addImported(0,value,new ArrayList<>(selection));
        });
    }
    private void chooseList() {
        if(app.busy||gallery!=null&&gallery.isShowing())return;
        RestorePC.Catalog snapshot=accountPC;
        gallery=new PlaylistGrid(this,app,id->{
            if(id<=-2&&(accountPC==null||snapshot!=accountPC)){chooseList();return;}
            accountList=id<=-2?(int)(-2-id):-1;
            pcOnly=frequent=downloaded=cacheOnly=false;mode=0;search.setText("");app.select(id<=-2?0:id);
        },this::imports);
        gallery.setOnDismissListener(d->gallery=null);
        gallery.show();
    }
    private void edit(Track row) {
        if (app.busy) return;
        Track song = app.playable(row);
        if((song==null&&downloadable(row)!=null)||(song!=null&&song.remote)){
            int set=song==null?downloadable(row).set:MapArt.set(song);
            List<String> options=new ArrayList<>();
            if(set>0)options.add(t(R.string.osz_site));
            options.add(t(song==null?(cached(row)?R.string.keep_audio:R.string.mirror_download):R.string.from_pc));
            options.add(t(R.string.edit_list));
            WaveUI.choices(this,row.title,options,i->{
                if(set>0&&i==0)officialMap(set);
                else if(i==options.size()-1)editList(row,app.playable(row));
                else if(song==null)download(row);
                else connect.save(song);
            });
        }else editList(row,song);
    }
    private void confirmDeleteSong(Track song){
        if(app.busy){toast(t(R.string.loading));return;}
        if(song==null||song.remote||song.file==null)return;
        new AlertDialog.Builder(this)
            .setTitle(t(R.string.delete_song))
            .setMessage(song.title+" · "+song.artist+"\n\n"+t(R.string.delete_song_help))
            .setNegativeButton(t(R.string.cancel),null)
            .setPositiveButton(t(R.string.delete_action),(d,w)->app.deleteTrack(song))
            .show();
    }
    void editList(Track row,Track song){
        List<Long> ids = new ArrayList<>(app.lists.keySet());
        List<String> options = app.listNames();
        options.add(0,t(R.string.add_list));
        int removeIndex = (app.selected>0&&app.rows.contains(row)) ? options.size() : -1;
        if (removeIndex>=0) options.add(t(R.string.remove_current));
        int deleteIndex = (song!=null&&!song.remote&&song.file!=null) ? options.size() : -1;
        if (deleteIndex>=0) options.add(t(R.string.delete_song_action));
        WaveUI.choices(this,t(R.string.add_to),options,i -> {
            if (i==deleteIndex) confirmDeleteSong(song);
            else if (i==removeIndex) app.remove(app.rows.indexOf(row));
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
                ImageButton save=WaveUI.icon(Home.this,R.drawable.glyph_import,21,PINK,t(R.string.pc_saveone),()->{});
                save.setFocusable(false);row.addView(save,dp(Home.this,40),dp(Home.this,48));
                row.addView(mapButton(),dp(Home.this,44),dp(Home.this,36));
            }
            Track t = shown.get(i), match = app.playable(t);
            boolean active = app.player!=null && app.player.track!=null && app.player.track.file!=null && app.player.track.file.equals(match==null?t.file:match.file);
            bind((ImageView)row.getChildAt(0),match==null?t:match,t.title);
            LinearLayout title = (LinearLayout)row.getChildAt(1);
            TextView first = (TextView)title.getChildAt(0);
            row.setBackground(active?WaveUI.choice(Home.this,true,13):null);
            first.setText(t.title);
            MapArt.duration((TextView)row.getChildAt(2),match);
            RestorePC.Song candidate=match==null?downloadable(t):null;
            boolean mirror=candidate!=null&&!Library.roomRef(t);
            first.setTextColor(active ? WHITE : match==null&&!mirror ? MUTED : WHITE);
            String prefix=mirror?(cachedAudio.contains(candidate.hash)?t(R.string.cached_song)+" · ":"☁ · "):
                match==null?t(R.string.no_map):match.remote?t(R.string.from_pc)+" · ":"";
            if(active&&mirror&&!app.player.ready)prefix=t(R.string.loading)+" · ";
            ((TextView)title.getChildAt(1)).setText(prefix+t.artist);
            ImageButton heart=(ImageButton)row.getChildAt(3);
            Track heartTrack=Library.roomRef(t)?t:match;
            boolean liked=app.liked(heartTrack);
            heart.setImageResource(mirror?R.drawable.glyph_import:liked?R.drawable.glyph_liked:R.drawable.glyph_heart);
            heart.setColorFilter(liked||mirror?PINK:MUTED);
            heart.setContentDescription(mirror?t(R.string.pc_saveone)+" · "+t.title:t(liked?R.string.unlike:R.string.like));
            heart.setVisibility(heartTrack==null&&!mirror?View.INVISIBLE:View.VISIBLE);
            heart.setOnClickListener(v->{if(mirror)sources(t,false);else app.toggleHeart(heartTrack);});
            row.getChildAt(4).setOnClickListener(v -> edit(t));
            View save=row.getChildAt(5);
            save.setVisibility(match!=null&&match.remote&&app.index.recording(match)==null?View.VISIBLE:View.GONE);
            save.setContentDescription(t(R.string.pc_saveone)+" · "+t(R.string.from_pc)+" · "+t.title);
            save.setOnClickListener(v->pcSources(match));
            View site=row.getChildAt(6);
            int set=MapArt.set(t);
            site.setVisibility(set>0&&(match==null&&pcOnly||match!=null&&match.remote)?View.VISIBLE:View.GONE);
            site.setContentDescription(t(R.string.osz_site)+" · "+t.title);
            site.setOnClickListener(v->officialMap(set));
            return row;
        }
    }
}
