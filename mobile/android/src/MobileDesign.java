package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

final class MobileDesign {
    private final Home h;
    private final Library app;
    private final Runnable importFiles;
    private ScrollView intro;
    private TextView account,scan,hint;
    private boolean preview;
    Dialog panel;
    MobileDesign(Home home,Library library,Runnable files){
        h=home;app=library;importFiles=files;
    }
    boolean vinyl(){return h.getSharedPreferences("wave",0).getBoolean("vinylStyle",false);}
    boolean desktop(){
        android.content.SharedPreferences prefs=h.getSharedPreferences("wave",0);
        return prefs.getBoolean("desktopStyle",!prefs.contains("vinylStyle")&&prefs.getInt("background",0)==0);
    }
    int px(int d){return dp(h,d);}
    int muted(){return vinyl()?0xffbfb9c4:MUTED;}
    Drawable texture(){return surface();}
    Drawable tintVariant(Drawable base,int variant){
        if(variant==0)return base;
        Drawable overlay=variant==1?new ColorDrawable(0x4c000000):
            new GradientDrawable(GradientDrawable.Orientation.TL_BR,new int[]{0x38ff80ab,0x1f9864df,0x00191920});
        return new LayerDrawable(new Drawable[]{base,overlay});
    }
    Drawable surface(){
        BitmapDrawable paper=(BitmapDrawable)h.getDrawable(desktop()?R.drawable.pc_paper:
            vinyl()?R.drawable.vinyl_paper:R.drawable.classic_paper).mutate();
        paper.setTileModeXY(Shader.TileMode.REPEAT,Shader.TileMode.REPEAT);
        return tintVariant(paper,variant());
    }
    boolean wallpaper(){
        return !desktop()&&!vinyl()&&h.getSharedPreferences("wave",0).getInt("background",0)!=0;
    }
    // Preserve the portrait halftone aspect on split screens. Draw the grain at native density.
    Drawable hero(boolean vinyl,int variant){
        Bitmap img=((BitmapDrawable)h.getDrawable(vinyl?R.drawable.vinyl_hero:R.drawable.classic_hero)).getBitmap();
        Drawable base=new Drawable(){
            final Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
            final RectF target=new RectF();
            public void draw(Canvas canvas){
                Rect b=getBounds();
                float s=Math.max(b.width()/(float)img.getWidth(),b.height()/(float)img.getHeight());
                float w=s*img.getWidth(),x=b.exactCenterX()-w/2;
                target.set(x,b.top,x+w,b.top+s*img.getHeight());
                canvas.save();canvas.clipRect(b);canvas.drawBitmap(img,null,target,paint);canvas.restore();
            }
            public void setAlpha(int a){paint.setAlpha(a);}
            public void setColorFilter(ColorFilter f){paint.setColorFilter(f);}
            public int getOpacity(){return PixelFormat.OPAQUE;}
        };
        return tintVariant(base,variant);
    }
    Drawable desktopStage(){
        android.content.res.Configuration c=h.getResources().getConfiguration();
        return h.getDrawable(c.screenHeightDp>c.screenWidthDp?R.drawable.pc_mobile:R.drawable.pc_stage);
    }
    private TextView title(String label,int size){
        TextView v=text(h,label,size,WHITE);v.setSingleLine(false);
        v.setGravity(Gravity.CENTER);v.setTypeface(face(h,true));return v;
    }
    int variant(){return vinyl()?h.getSharedPreferences("wave",0).getInt("introStyle",0):0;}
    private TextView action(LinearLayout parent,String name,Runnable tap,boolean qr){
        boolean badge=qr&&vinyl()&&variant()!=1,outline=qr&&variant()==1;
        int radius=vinyl()&&variant()!=2?9:15;
        LinearLayout row=line(h,false);row.setGravity(Gravity.CENTER);
        row.setMinimumHeight(px(qr&&vinyl()?63:54));
        row.setPadding(px(12),px(6),px(12),px(6));
        GradientDrawable g=bg(h,qr?(outline?0x09ff80ab:PINK):vinyl()?0x08ffffff:0x0dffffff,radius);
        g.setStroke(px(1),badge?0x94ff80ab:outline?PINK:qr?0:0x15ffffff);
        row.setBackground(g);row.setClipToOutline(true);
        TextView v=title(name,qr&&vinyl()?16:15);
        if(badge){
            row.setBackgroundResource(R.drawable.scan_texture);
            row.setOutlineProvider(new ViewOutlineProvider(){
                public void getOutline(View view,Outline o){o.setRoundRect(0,0,view.getWidth(),view.getHeight(),px(radius));}
            });
            g.setColor(0);row.setForeground(g);row.setElevation(px(4));
            ImageView scan=new ImageView(h);scan.setImageResource(R.drawable.glyph_qr);scan.setColorFilter(0xff28151e);
            scan.setPadding(px(6),px(6),px(6),px(6));scan.setBackground(bg(h,PINK,7));
            row.addView(scan,px(39),px(39));v.setGravity(Gravity.CENTER_VERTICAL);v.setPadding(px(14),0,px(4),0);
            row.addView(v,stretch());
            ImageView arrow=new ImageView(h);arrow.setImageResource(R.drawable.glyph_right);arrow.setColorFilter(PINK);
            row.addView(arrow,px(19),px(19));
        }else{
            if(qr){
                int ink=outline?PINK:0xff25151e;v.setTextColor(ink);
                v.setCompoundDrawables(WaveUI.glyph(h,R.drawable.glyph_qr,outline?26:21,ink),null,null,null);
                v.setCompoundDrawablePadding(px(10));
            }
            row.addView(v,-2,-2);
        }
        row.setOnClickListener(x->tap.run());
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.topMargin=px(qr?15:11);
        parent.addView(row,lp);return v;
    }
    private void introIcon(TextView button,int id){
        button.setCompoundDrawables(WaveUI.glyph(h,id,21,WHITE),null,null,null);
        button.setCompoundDrawablePadding(px(10));
    }
    boolean skip(){
        if(intro==null)return false;
        if(!preview)h.getSharedPreferences("wave",0).edit().putBoolean("skipWelcome",true).apply();
        preview=false;h.refresh();return true;
    }
    void resetIntro(){if(intro!=null){((ViewGroup)intro.getParent()).removeView(intro);intro=null;}}
    void showIntro(){preview=true;h.refresh();}
    private ScrollView intro(){
        boolean square=vinyl()&&variant()!=2;
        ScrollView scroll=new ScrollView(h);scroll.setVerticalScrollBarEnabled(false);scroll.setFillViewport(true);
        scroll.setBackground(hero(square,variant()));
        scroll.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),Math.max(px(44),i.getSystemWindowInsetTop()),
                i.getSystemWindowInsetRight(),Math.max(px(38),WaveUI.bottom(h,i)+px(5)));return i;
        });
        android.content.res.Configuration config=h.getResources().getConfiguration();
        boolean split=config.screenWidthDp>=720&&config.screenWidthDp>config.screenHeightDp;
        int width=Math.min(460,config.screenWidthDp/(split?2:1));
        LinearLayout columns=line(h,!split);columns.setGravity(split?Gravity.CENTER:Gravity.CENTER_HORIZONTAL);
        scroll.addView(columns);
        LinearLayout body=line(h,true);body.setGravity(Gravity.CENTER_HORIZONTAL);body.setClipChildren(false);
        columns.addView(body,px(width),-2);
        body.setPadding(0,px(8),0,0);
        TextView logo=WaveUI.brand(h);logo.setOnClickListener(v->skip());logo.setContentDescription("osu!wave · "+t(R.string.done));
        body.addView(logo,-2,px(34));
        android.util.DisplayMetrics metrics=new android.util.DisplayMetrics();
        h.getWindowManager().getDefaultDisplay().getRealMetrics(metrics);
        int height=h.isInMultiWindowMode()?config.screenHeightDp:Math.round(metrics.heightPixels/metrics.density);
        boolean compact=height<730;
        int available=split?height-220:height-(square?535:526)+(compact?9:0)-(RestorePC.available(app)?65:0);
        float scale=Math.min(1f,Math.min(width/394f,Math.max(98,available)/(square?310f:302f)));
        int side=Math.round(px(246)*scale*(square?.965f:.83f));
        ImageView art=new ImageView(h);art.setImageResource(vinyl()?R.drawable.absolute:R.drawable.jacket0);
        FrameLayout hero=new FrameLayout(h);hero.setClipChildren(false);
        FrameLayout deck=WaveUI.deck(h,art,side);deck.setRotation(square||desktop()?0:-9);
        hero.addView(deck,new FrameLayout.LayoutParams(WaveUI.deckWidth(h,side),side,Gravity.CENTER));
        if(!square&&!desktop()){
            ImageView stars=new ImageView(h);stars.setImageResource(R.drawable.sky_stars);stars.setScaleType(ImageView.ScaleType.FIT_XY);
            stars.setTranslationY(-px(34)*scale);hero.addView(stars,-1,-1);
        }
        int heroHeight=Math.round(px(square?310:302)*scale);
        body.addView(hero,-1,heroHeight);
        TextView headline=title(t(R.string.welcome_title),width<350?26:square?29:30);headline.setLetterSpacing(-.044f);
        headline.setPadding(px(10),0,px(10),0);body.addView(headline,-1,-2);
        TextView detail=text(h,t(R.string.welcome_detail),compact?14:15,0xffc3becb);
        detail.setSingleLine(false);detail.setGravity(Gravity.CENTER);detail.setLineSpacing(px(2),1);
        detail.setPadding(px(10),px(6),px(10),0);body.addView(detail,-1,-2);
        if(!split)columns.addView(new Space(h),new LinearLayout.LayoutParams(1,0,1));
        LinearLayout bottom=line(h,true);bottom.setPadding(px(width<350?15:21),0,px(width<350?15:21),0);
        columns.addView(bottom,px(width),-2);
        account=action(bottom,"",h.connect::cloud,false);introIcon(account,R.drawable.glyph_user);
        introIcon(action(bottom,t(R.string.intro_import),importFiles,false),R.drawable.glyph_folder);
        if(RestorePC.available(app))action(bottom,t(R.string.pc_restore),()->RestorePC.open(h,app),false);
        View divider=new View(h);divider.setBackgroundColor(0x15ffffff);
        LinearLayout.LayoutParams rule=new LinearLayout.LayoutParams(-1,px(1));rule.topMargin=px(compact?12:23);bottom.addView(divider,rule);
        TextView info=h.button("osu!wave Connect",this::guide);
        info.setCompoundDrawables(null,null,WaveUI.glyph(h,R.drawable.glyph_info,16,muted()),null);
        info.setCompoundDrawablePadding(px(6));info.setMinHeight(px(compact?36:44));info.setPadding(0,px(compact?5:13),0,0);info.setTextColor(WHITE);
        LinearLayout.LayoutParams center=new LinearLayout.LayoutParams(-2,-2);center.gravity=Gravity.CENTER_HORIZONTAL;bottom.addView(info,center);
        hint=text(h,t(R.string.wave_guide),width<345?12:13,0xffc3becb);hint.setSingleLine(false);hint.setMinHeight(px(39));
        hint.setGravity(Gravity.CENTER);hint.setLineSpacing(px(2),1);bottom.addView(hint,-1,-2);
        scan=action(bottom,t(R.string.scan_code),h.connect::qr,true);
        // Keep the QR action above the navigation bar when localized labels wrap.
        if(!split)columns.addOnLayoutChangeListener((view,l,t,r,b,ol,ot,or,ob)->{
            int viewport=scroll.getHeight()-scroll.getPaddingTop()-scroll.getPaddingBottom();
            int fixed=body.getHeight()-hero.getHeight()+bottom.getHeight();
            int fit=Math.min(heroHeight,Math.max(px(98),viewport-fixed));
            if(viewport<=0||hero.getHeight()==fit)return;
            ViewGroup.LayoutParams params=hero.getLayoutParams();
            params.height=fit;
            hero.setLayoutParams(params);
            float ratio=(float)fit/heroHeight;
            deck.setScaleX(ratio);deck.setScaleY(ratio);
        });
        return scroll;
    }
    void welcome(FrameLayout frame,boolean first){
        if(app.busy||app.activeRoom!=null||app.connectedPC!=null)preview=false;
        boolean show=preview||first&&!h.getSharedPreferences("wave",0).getBoolean("skipWelcome",false);
        if(show&&intro==null){intro=intro();frame.addView(intro,-1,-1);intro.requestApplyInsets();}
        if(show){
            ((View)scan.getParent()).setVisibility(h.paired?View.GONE:View.VISIBLE);
            hint.setText(t(h.paired?R.string.linked_pc:R.string.wave_guide));
        }
        if(show)account.setText(t(app.login.profile()==null?R.string.sign_in:R.string.cloud_music));
        if(!show&&intro!=null){frame.removeView(intro);intro=null;account=scan=hint=null;}
        frame.getChildAt(0).setVisibility(show?View.GONE:View.VISIBLE);
    }
    private void sound(){
        android.content.SharedPreferences prefs=h.getSharedPreferences("wave",0);
        LinearLayout body=page(t(R.string.wave_sound));
        SeekBar volume=new SeekBar(h);volume.setMax(100);
        volume.setProgress(Math.round((app.player==null?prefs.getFloat("gain",1):app.player.gain)*100));
        TextView value=title(t(R.string.wave_mix)+" · "+volume.getProgress()+"%",15);
        body.addView(value,-1,px(48));body.addView(volume,-1,px(48));
        volume.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){}
            public void onStopTrackingTouch(SeekBar s){}
            public void onProgressChanged(SeekBar s,int n,boolean user){
                if(!user)return;
                value.setText(t(R.string.wave_mix)+" · "+n+"%");
                prefs.edit().putFloat("gain",n/100f).apply();
                if(app.player!=null)app.player.volume(n/100f);
            }
        });
    }
    private void performance(){
        LinearLayout body=page(t(R.string.wave_performance));
        android.content.SharedPreferences prefs=h.getSharedPreferences("wave",0);
        Switch load=new Switch(h);load.setText(t(R.string.wave_data));load.setTypeface(face(h,false));
        load.setChecked(prefs.getBoolean("onlineArt",true));
        load.setOnCheckedChangeListener((v,on)->{prefs.edit().putBoolean("onlineArt",on).apply();h.refresh();});
        body.addView(load,-1,px(64));
    }
    private void musicCache(){
        java.io.File dir=Player.musicCache(h);
        new Thread(()->{
            SongStream.cleanup(dir);
            long used=SongStream.trim(dir,Player.cacheLimit(h));
            h.runOnUiThread(()->{
                if(h.isFinishing()||h.isDestroyed())return;
                int[] limits={0,250,500,1000,2000,4000,8000};
                String[] names=new String[limits.length];
                int selected=0;
                for(int i=0;i<limits.length;i++){
                    long bytes=limits[i]*1000000L;
                    names[i]=Words.size(bytes,limits[i]>=1000);
                    if(bytes==Player.cacheLimit(h))selected=i;
                }
                new AlertDialog.Builder(h).setTitle(t(R.string.cache_music)+" · "+Words.size(used,used>=1000000000L))
                    .setSingleChoiceItems(names,selected,(dialog,i)->{
                        h.getSharedPreferences("wave",0).edit().putInt("streamCacheMB",limits[i]).apply();
                        dialog.dismiss();
                        new Thread(()->{SongStream.trim(dir,Player.cacheLimit(h));h.runOnUiThread(h::updateCache);},"cache-trim").start();
                    }).setNeutralButton(t(R.string.cache_clear),(dialog,i)->new Thread(()->{
                        SongStream.trim(dir,0);
                        h.runOnUiThread(()->{if(!h.isDestroyed()){h.updateCache();musicCache();}});
                    },"cache-clear").start()).setNegativeButton(t(R.string.cancel),null).show();
            });
        },"cache-size").start();
    }
    void support(){
        String lang=Words.locale().getLanguage();
        String prefix=lang.equals("ru")||lang.equals("ja")?lang+"/":"";
        try{h.startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,
            android.net.Uri.parse("https://tohrumeow.github.io/osu-wave/"+prefix+"support/")));}
        catch(android.content.ActivityNotFoundException missing){h.toast(t(R.string.link_error));}
    }
    private LinearLayout applicationGroup(LinearLayout column){
        LinearLayout system=group(column,R.string.wave_app);
        if(h.tablet==null)entry(system,t(R.string.support_author),this::support,"support",R.drawable.glyph_liked,"");
        entry(system,t(R.string.language),()->Words.choose(h),"language",R.drawable.glyph_globe,Words.language());
        String version="";
        try{version=h.getPackageManager().getPackageInfo(h.getPackageName(),0).versionName.replace("-preview"," Preview ");}catch(Exception ignored){}
        entry(system,t(R.string.wave_updates),()->h.startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,
            android.net.Uri.parse("https://github.com/810443353/osu-wave/releases"))),"updates",R.drawable.glyph_refresh,version);
        entry(system,t(R.string.wave_help),this::guide,"guide",R.drawable.glyph_help,"");
        return system;
    }
    void settings(){
        if(panel!=null)return;
        panel=new Dialog(h,android.R.style.Theme_Material_NoActionBar);
        ScrollView sc=new ScrollView(h);sc.setBackground(surface());
        boolean wide=h.getResources().getConfiguration().screenWidthDp>=720;
        LinearLayout body=line(h,true);sc.addView(body);
        LinearLayout header=WaveUI.header(h,panel,t(R.string.app_settings));
        EditText query=new EditText(h);query.setHint(t(R.string.search));query.setSingleLine();WaveUI.search(h,query);
        query.setVisibility(View.GONE);
        ImageButton find=WaveUI.icon(h,R.drawable.glyph_search,21,muted(),t(R.string.search),()->{
            boolean open=query.getVisibility()!=View.VISIBLE;
            query.setText("");query.setVisibility(open?View.VISIBLE:View.GONE);
            if(open){query.requestFocus();h.getSystemService(android.view.inputmethod.InputMethodManager.class).showSoftInput(query,0);}
        });
        LinearLayout.LayoutParams end=new LinearLayout.LayoutParams(px(44),px(44));end.rightMargin=-px(11);
        header.addView(find,end);body.addView(header,-1,-2);body.addView(query,-1,px(45));
        String user=app.login.profile()==null?t(R.string.sign_in):app.login.profile().optString("username");
        LinearLayout card=line(h,false);styleGroup(card);card.setPadding(px(15),px(15),px(15),px(15));
        ImageView avatar=new ImageView(h){
            private final Path mask=new Path();
            @Override protected void onSizeChanged(int w,int height,int oldW,int oldH){
                super.onSizeChanged(w,height,oldW,oldH);mask.reset();
                mask.addCircle(w/2f,height/2f,Math.min(w,height)/2f,Path.Direction.CW);
            }
            @Override public void draw(Canvas canvas){
                int saved=canvas.save();canvas.clipPath(mask);super.draw(canvas);canvas.restoreToCount(saved);
            }
        };
        MapArt.avatar(avatar,app.login.profile());
        card.addView(avatar,px(47),px(47));LinearLayout name=labels(h,user,t(R.string.wave_profile));
        TextView username=(TextView)name.getChildAt(0);username.setTextSize(19);username.setLetterSpacing(-.037f);
        card.addView(name,stretch());card.addView(image(R.drawable.glyph_right,muted()),px(16),px(16));
        card.setOnClickListener(v->{panel.dismiss();h.account();});
        LinearLayout.LayoutParams profile=new LinearLayout.LayoutParams(-1,-2);profile.topMargin=px(10);body.addView(card,profile);
        if(app.login.profile()!=null)new Thread(()->{
            String token=app.login.cloud();
            if(token.isEmpty())return;
            java.net.HttpURLConnection c=null;
            try{
                c=(java.net.HttpURLConnection)new java.net.URL("https://connect.osuwave.app/api/support").openConnection();
                c.setInstanceFollowRedirects(false);c.setConnectTimeout(5000);c.setReadTimeout(8000);
                c.setRequestProperty("Authorization","Bearer "+token);
                if(c.getResponseCode()!=200)return;
                try(java.io.BufferedReader reader=new java.io.BufferedReader(new java.io.InputStreamReader(c.getInputStream(),"UTF-8"))){
                    if(new org.json.JSONObject(reader.readLine()).optBoolean("supporter")&&token.equals(app.login.cloud()))
                        username.post(()->{if(username.isAttachedToWindow()){
                            TextView badge=(TextView)name.getChildAt(1);
                            badge.setText("♥  osu!wave Supporter");badge.setTextColor(PINK);
                        }});
                }
            }catch(Exception offline){ /* Keep the usual profile label. */ }
            finally{if(c!=null)c.disconnect();}
        }).start();
        LinearLayout left=body,right=body;
        if(wide){
            LinearLayout columns=line(h,false);columns.setGravity(Gravity.TOP);
            left=line(h,true);right=line(h,true);
            columns.addView(left,stretch());columns.addView(new Space(h),px(22),1);columns.addView(right,stretch());
            body.addView(columns,-1,-2);
        }
        LinearLayout phoneApp=wide?null:applicationGroup(right);
        LinearLayout links=group(right,R.string.wave_links);
        entry(links,"osu!wave Connect",()->h.connect.open(""),"pc",R.drawable.glyph_phone,app.connectedPC!=null?t(R.string.wave_connected):"");
        entry(links,"Last.fm",()->app.listening.settings(h,false),"lastfm",R.drawable.glyph_headphones,h.getSharedPreferences("listening",0).contains("session")?"●":"");
        LinearLayout player=group(left,R.string.wave_player);
        entry(player,t(R.string.wave_library),importFiles,"files",R.drawable.glyph_library,"");
        entry(player,t(R.string.wave_sound),this::sound,"sound",R.drawable.glyph_sliders,"");
        entry(player,t(R.string.hits_title),()->HitDialog.show(h),"hitsounds",R.drawable.wave_disc,"");
        entry(player,t(R.string.design),h.appearance::show,"themes",R.drawable.glyph_palette,desktop()?"Desktop":vinyl()?"Vinyl":"Classic");
        entry(player,t(R.string.capsule),h::settings,"capsule",R.drawable.glyph_bars,"");
        entry(player,t(R.string.download_sources),()->h.chooseMirrors(null),"download-sources",R.drawable.glyph_import,"hinai / Mino");
        entry(player,t(R.string.cache_music),this::musicCache,"stream-cache",R.drawable.glyph_drive,Words.size(Player.cacheLimit(h),Player.cacheLimit(h)>=1000000000L));
        entry(player,t(R.string.wave_storage),()->h.startActivity(new android.content.Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
            android.net.Uri.parse("package:"+h.getPackageName()))),"storage",R.drawable.glyph_drive,Words.size(h.getFilesDir().getUsableSpace(),true)+" "+t(R.string.link_free).toLowerCase());
        entry(player,t(R.string.wave_performance),this::performance,"performance",R.drawable.glyph_bars,"");
        LinearLayout system=wide?applicationGroup(right):phoneApp;
        LinearLayout extra=group(right,R.string.pc_more);
        if(!app.busy&&app.activeRoom==null)entry(extra,t(R.string.start_screen),this::showIntro,"showIntro",R.drawable.glyph_play,"");
        entry(extra,"Discord",()->app.listening.settings(h,true),"discord",R.drawable.glyph_user,h.getSharedPreferences("listening",0).getBoolean("discord",false)?"●":"");
        entry(extra,t(R.string.room),h::openRoom,"room",R.drawable.glyph_headphones,"");

        query.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(android.text.Editable s){
                String q=s.toString().trim().toLowerCase(java.util.Locale.ROOT);
                for(LinearLayout group:new LinearLayout[]{links,player,system,extra}){
                    boolean any=false;
                    for(int i=0;i<group.getChildCount();i++){
                        View row=group.getChildAt(i);
                        boolean match=row.getContentDescription().toString().toLowerCase(java.util.Locale.ROOT).contains(q);
                        row.setVisibility(match?View.VISIBLE:View.GONE);any|=match;
                    }
                    group.setVisibility(any?View.VISIBLE:View.GONE);
                    LinearLayout column=(LinearLayout)group.getParent();
                    column.getChildAt(column.indexOfChild(group)-1).setVisibility(group.getVisibility());
                }
            }
        });
        sc.setVerticalScrollBarEnabled(false);WaveUI.edge(panel.getWindow());WaveUI.insets(h,sc,wide?1040:570,18);panel.setContentView(sc);panel.setOnDismissListener(d->panel=null);panel.show();
    }
    Dialog page;
    LinearLayout page(String title){
        page=new Dialog(h,android.R.style.Theme_Material_NoActionBar);
        ScrollView scroll=new ScrollView(h);scroll.setVerticalScrollBarEnabled(false);scroll.setBackground(surface());WaveUI.insets(h,scroll,640,20);
        LinearLayout body=line(h,true);body.setGravity(Gravity.TOP);scroll.addView(body);
        body.addView(WaveUI.header(h,page,title),-1,-2);
        page.setContentView(scroll);page.show();return body;
    }
    void paragraph(LinearLayout body,String value){
        TextView txt=text(h,value,14,0xffd0cbd5);txt.setSingleLine(false);
        txt.setPadding(px(15),px(13),px(15),px(13));txt.setLineSpacing(px(4),1);body.addView(txt,-1,-2);
    }
    void guide(){
        LinearLayout body=page(t(R.string.guide));
        LinearLayout start=group(body,R.string.stream_pc);
        paragraph(start,t(R.string.pc_guide));paragraph(start,t(R.string.stream_hint));
        action(body,t(R.string.stream_pc),()->{page.dismiss();h.connect.listen();},false);
        LinearLayout cloud=group(body,R.string.cloud_music);
        paragraph(cloud,t(R.string.cloud_terms));
        LinearLayout files=group(body,R.string.intro_import);
        for(String section:t(R.string.guide_text).split("\\n\\n"))paragraph(files,section);
        action(body,t(R.string.intro_import),()->{page.dismiss();importFiles.run();},false);
    }
    private LinearLayout group(LinearLayout body,int key){
        TextView label=text(h,t(key),12,muted());label.setTypeface(face(h,true));label.setLetterSpacing(.017f);
        label.setPadding(px(5),px(17),0,px(9));body.addView(label,-1,-2);
        LinearLayout group=line(h,true);styleGroup(group);
        group.setShowDividers(LinearLayout.SHOW_DIVIDER_MIDDLE);
        GradientDrawable divider=bg(h,0x0fffffff,0);divider.setSize(1,px(1));
        group.setDividerDrawable(divider);group.setDividerPadding(px(14));
        body.addView(group,-1,-2);return group;
    }
    private void styleGroup(View group){
        WaveUI.rounded(group,WaveUI.panel(h,17));
    }
    private ImageView image(int id,int ink){
        ImageView v=new ImageView(h);v.setImageResource(id);v.setColorFilter(ink);return v;
    }
    private void entry(LinearLayout body,String name,Runnable task,String tag,int icon,String note){
        LinearLayout row=line(h,false);row.setPadding(px(16),px(5),px(15),px(5));row.setMinimumHeight(px(48));
        row.setTag(tag);row.setContentDescription(name+" "+note);row.setOnClickListener(v->{panel.dismiss();task.run();});
        ImageView glyph=image(icon,PINK);
        glyph.setBackground(bg(h,0x14ff80ab,10));glyph.setPadding(px(7),px(7),px(7),px(7));
        row.addView(glyph,px(33),px(33));
        row.setMinimumHeight(px(55));
        row.setBackground(new RippleDrawable(android.content.res.ColorStateList.valueOf(0x20ff80ab),null,bg(h,WHITE,15)));
        TextView label=text(h,name,15,"support".equals(tag)?PINK:WHITE);label.setTextSize(14.5f);label.setTypeface(face(h,true));
        label.setSingleLine(false);label.setPadding(px(13),0,px(5),0);row.addView(label,stretch());
        if(!note.isEmpty()){
            TextView detail=text(h,note,12,muted());detail.setMaxWidth(px(116));
            if(tag.equals("pc")){GradientDrawable dot=bg(h,0xff7fe3b3,3);dot.setBounds(0,0,px(6),px(6));detail.setCompoundDrawables(dot,null,null,null);detail.setCompoundDrawablePadding(px(6));}
            detail.setPadding(0,0,px(12),0);row.addView(detail,-2,-2);
        }
        row.addView(image(R.drawable.glyph_right,muted()),px(15),px(15));body.addView(row,-1,-2);
    }
}
