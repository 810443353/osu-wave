package com.tohrumeow.osuwave.preview;

import android.app.Dialog;
import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.*;
import android.os.*;
import android.view.*;
import android.widget.*;
import java.io.File;
import java.util.concurrent.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

// A single downsampled, local image serves the sleeve and the expanded player.
final class Sleeve extends FrameLayout {
    private final Home home;
    private final Library app;
    private final ImageView square;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private final Handler timer=new Handler(Looper.getMainLooper());
    private volatile int generation;
    private String key;
    private Bitmap art;
    private ImageView large;
    private LinearLayout stage;
    private TextView title,artist,time,total,modButton;
    private void updateMod(Player p){
        if(modButton==null)return;
        String label=p.guest!=null||p.speed==1?t(R.string.wave_mods):
            !p.preserve&&p.speed==1.5f?"Nightcore":!p.preserve&&p.speed==.75f?"Daycore":
            String.format(java.util.Locale.ROOT,"%.2f×",p.speed);
        modButton.setText(label);
        modButton.setTextColor(p.speed==1||p.guest!=null?MUTED:PINK);
    }
    private ImageButton play,heart;
    private SeekBar seek;
    private boolean dragging;
    private Drawable backdrop;
    private byte[] peaks;
    private TextView chart;
    private java.util.concurrent.Future<?> analysis;
    private final ExecutorService analysisPool=Executors.newSingleThreadExecutor();
    private void analyze(Player p){
        if(analysis!=null)analysis.cancel(true);
        analysis=null;peaks=null;chart.setVisibility(INVISIBLE);
        int id=generation,ms=p.duration();
        String audio=key;Maps.Track track=p.track;
        worker.execute(()->{
            if(id!=generation)return;
            String info=MapArt.details(app,track);
            home.runOnUiThread(()->{
                if(dialog==null||id!=generation)return;
                android.text.SpannableString label=new android.text.SpannableString(info);
                if(info.startsWith("★"))label.setSpan(new android.text.style.ForegroundColorSpan(PINK),0,
                    info.indexOf("  ")<0?info.length():info.indexOf("  "),0);
                int arrow=info.lastIndexOf('\ufffc');
                if(arrow>=0)label.setSpan(new android.text.style.ImageSpan(
                    WaveUI.glyph(home,R.drawable.glyph_chevron,12,home.design.muted())),arrow,arrow+1,0);
                chart.setText(label);chart.setVisibility(info.isEmpty()?INVISIBLE:VISIBLE);
                chart.setClickable(MapArt.map(track)>0);
            });
        });
        if(ms<=0||p.guest!=null)return;
        analysis=analysisPool.submit(()->{
            try{
                android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
                byte[] data=track.remote?track.waveform:Peaks.read(new File(app.getDir("music",0),audio),home.getCacheDir(),ms,
                    partial->home.runOnUiThread(()->{
                        if(id==generation&&dialog!=null){peaks=partial;seek.invalidate();}
                    }));
                home.runOnUiThread(()->{
                    if(id!=generation||dialog==null)return;
                    peaks=data;seek.invalidate();
                });
            }catch(Exception ignored){}
        });
    }
    PlayerDialog dialog;
    private static final int PINK=0xffff80ab;
    Sleeve(Home h, Library a, int side){
        super(h);
        home=h; app=a;
        setTag("sleeve");
        setContentDescription(t(R.string.expand_player));
        setOnClickListener(v->expand());
        addView(record(h),new LayoutParams(side*97/100,side*97/100,Gravity.END|Gravity.CENTER_VERTICAL));
        square=image();
        square.setElevation(dp(h,5));
        addView(square,new LayoutParams(side,side,Gravity.START|Gravity.CENTER_VERTICAL));
        setVisibility(GONE);
    }
    private static View record(Home h){
        return new View(h){
            final Paint paint=new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected void onDraw(Canvas canvas){
                float r=getWidth()/2f;
                canvas.translate(r,r);
                paint.setShader(new SweepGradient(0,0,new int[]{0xff111115,0xff48464a,0xff111115,
                    0xff232129,0xff111115,0xff49464b,0xff0f0f14,0xff17161e,0xff111115},null));
                canvas.drawCircle(0,0,r,paint);
                paint.setShader(null);paint.setStyle(Paint.Style.STROKE);
                paint.setColor(0x20ffffff);
                for(float s=r;s>r*.34f;s-=Math.max(2,r/35))canvas.drawCircle(0,0,s,paint);
                paint.setStyle(Paint.Style.FILL);paint.setColor(PINK);
                canvas.drawCircle(0,0,r*.32f,paint);
                paint.setColor(0xff17151a);canvas.drawCircle(0,0,r*.055f,paint);
            }
        };

    }
    private ImageView image(){
        ImageView v=new ImageView(home);
        v.setScaleType(ImageView.ScaleType.CENTER_CROP);
        v.setBackground(bg(home,0xff211d28,10));
        v.setClipToOutline(true);
        return v;
    }
    private void bind(ImageView v){
        if(art==null)v.setImageResource(WaveUI.jacket(app.player==null||app.player.track==null?"":app.player.track.title));
        else v.setImageBitmap(art);
    }
    // Blur a small copy twice along each axis. The CSS blur is 30/607 of the backdrop.
    Bitmap artwork(){return art;}
    static Bitmap blur(Bitmap cover){
        int n=64;
        Bitmap tiny=Bitmap.createScaledBitmap(cover,n,n,true);
        int[] pixels=new int[n*n],scratch=new int[n*n];
        tiny.getPixels(pixels,0,n,0,0,n,n);
        for(int pass=0;pass<4;pass++){
            for(int y=0;y<n;y++)for(int x=0;x<n;x++){
                int red=0,green=0,blue=0;
                for(int offset=-3;offset<=3;offset++){
                    int rgb=pixels[y*n+Math.max(0,Math.min(n-1,x+offset))];
                    red+=Color.red(rgb);green+=Color.green(rgb);blue+=Color.blue(rgb);
                }
                scratch[x*n+y]=Color.rgb(red/7,green/7,blue/7);
            }
            int[] tmp=pixels;pixels=scratch;scratch=tmp;
        }
        return Bitmap.createBitmap(pixels,n,n,Bitmap.Config.ARGB_8888);
    }
    private void background(){
        if(backdrop!=null)return;
        if(home.design.desktop())backdrop=home.design.desktopStage();
        else if(home.design.vinyl())backdrop=home.design.hero(true,home.design.variant());
        else{
            Bitmap cover=art==null?BitmapFactory.decodeResource(getResources(),WaveUI.jacket(app.player.track.title)):art;
            Bitmap soft=blur(cover);
            backdrop=new Drawable(){
                final Paint p=new Paint(Paint.FILTER_BITMAP_FLAG);
                final Drawable dots=home.getDrawable(R.drawable.player_dots);
                public void draw(Canvas c){
                    Rect r=getBounds();int w=r.width(),h=r.height();
                    c.drawColor(0xff121114);
                    p.setShader(new RadialGradient(w*.6f,h*.19f,h*.52f,0x60473252,0x00473252,Shader.TileMode.CLAMP));
                    c.drawRect(r,p);p.setShader(null);
                    float side=(h+dp(home,80))*.65f,top=-dp(home,40);
                    RectF dst=new RectF((w-side)/2,top,(w+side)/2,top+side);
                    p.setAlpha(133);c.drawBitmap(soft,null,dst,p);
                    p.setAlpha(255);p.setShader(new LinearGradient(0,top,0,top+side,new int[]{0x00121114,0x60121114,0xff121114},new float[]{0,.65f,1},Shader.TileMode.CLAMP));
                    c.drawRect(dst,p);p.setShader(null);dots.setBounds(r);dots.draw(c);
                }
                public void setAlpha(int a){}
                public void setColorFilter(ColorFilter f){}
                public int getOpacity(){return PixelFormat.OPAQUE;}
            };
        }
        stage.setBackground(backdrop);
    }
    void update(Player p){
        if(p==null||p.track==null||p.track.file==null){
            setVisibility(GONE);
            if(dialog!=null)dialog.dismiss();
            clear();
            return;
        }
        setVisibility(VISIBLE);
        String file=p.track.file;
        boolean changed=!file.equals(key);
        if(changed){
            art=null;key=file;
            backdrop=null;
            int id=++generation;
            bind(square);
            Maps.Track coverTrack=p.track;
            worker.execute(()->{
                if(id!=generation)return;
                android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
                Bitmap result=MapArt.cover(app,coverTrack,true);
                home.runOnUiThread(()->{
                    if(id!=generation||!app.visible)return;
                    art=result;backdrop=null;
                    if(home.tablet!=null)home.tablet.sync();
                    bind(square);
                    if(dialog!=null){bind(large);background();}
                });
            });
        }
        if(dialog==null)return;
        if(changed||!file.equals(chart.getTag())||analysis==null&&p.duration()>0){
            chart.setTag(file);analyze(p);
        }
        background();
        bind(large);
        title.setText(p.track.title);
        artist.setText(p.track.artist);
        dialog.playback(p.playing);
        play.setImageResource(p.playing?R.drawable.glyph_pause:R.drawable.glyph_play);
        play.setContentDescription(t(p.playing?R.string.pause:R.string.play));
        heart.setImageResource(p.liked()?R.drawable.glyph_liked:R.drawable.glyph_heart);
        heart.setColorFilter(p.liked()?PINK:Color.WHITE);
        heart.setContentDescription(t(p.liked()?R.string.unlike:R.string.like));
        timer.removeCallbacks(pulse);
        pulse.run();
    }
    private final Runnable pulse=new Runnable(){
        public void run(){
            Player p=app.player;
            if(dialog==null||!app.visible||p==null)return;
            if(analysis==null&&p.ready&&p.duration()>0&&p.guest==null&&key!=null)analyze(p);
            if(!dragging){
                seek.setMax(Math.max(1,p.duration()));
                seek.setProgress(p.position());
                String label=stamp(p.position());
                total.setText(stamp(p.duration()));
                if(!label.contentEquals(time.getText()))time.setText(label);
            }
            if(p.playing)timer.postDelayed(this,500);
        }
    };
    void clear(){
        ++generation;key=null;art=null;backdrop=null;
        square.setImageDrawable(null);
        if(dialog!=null)large.setImageDrawable(null);
        timer.removeCallbacks(pulse);
    }
    void destroy(){
        clear();
        if(dialog!=null)dialog.dismiss();
        worker.shutdownNow();analysisPool.shutdownNow();
    }
    private ImageButton icon(LinearLayout row,int res,int label,Runnable action,int side){
        int size=side==67?30:res==R.drawable.glyph_chevron?26:res==R.drawable.glyph_dots?25:
            res==R.drawable.glyph_next||res==R.drawable.glyph_heart?27:23;
        ImageButton b=WaveUI.icon(home,res,size,WHITE,t(label),action);
        row.addView(b,dp(home,side),dp(home,side));
        return b;
    }
    Dialog speedSheet(Player p){
        Dialog sheet=new Dialog(home);
        sheet.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout body=line(home,true);
        int pad=dp(home,18);
        body.setPadding(pad,pad,pad,pad);body.setBackground(bg(home,0xff211e26,21));
        LinearLayout header=line(home,false);
        TextView heading=text(home,t(R.string.rate_speed),19,WHITE);
        heading.setTypeface(face(home,true));header.addView(heading,stretch());
        TextView reset=home.button("1×",()->p.rate(1));
        header.addView(reset,dp(home,52),dp(home,42));body.addView(header,-1,-2);
        LinearLayout change=line(home,false);
        TextView value=text(home,"",28,PINK);value.setTypeface(face(home,true));value.setGravity(Gravity.CENTER);
        value.setTag("rateValue");
        SeekBar slider=new SeekBar(home);slider.setTag("rateSlider");slider.setMax(175);
        slider.setProgressTintList(ColorStateList.valueOf(PINK));slider.setThumbTintList(ColorStateList.valueOf(WHITE));
        Switch pitch=new Switch(home);pitch.setText(t(R.string.rate_pitch));pitch.setTextColor(WHITE);
        pitch.setThumbTintList(ColorStateList.valueOf(PINK));pitch.setTrackTintList(ColorStateList.valueOf(0x55ff80ab));
        TextView less=home.button("−",()->slider.setProgress(slider.getProgress()-1));
        TextView more=home.button("+",()->slider.setProgress(slider.getProgress()+1));
        for(TextView step:new TextView[]{less,more}){step.setBackground(bg(home,0x14ffffff,12));step.setTextSize(21);}
        change.addView(less,dp(home,48),dp(home,48));change.addView(value,stretch());change.addView(more,dp(home,48),dp(home,48));
        body.addView(change,-1,dp(home,62));body.addView(slider,-1,dp(home,44));body.addView(pitch,-1,dp(home,48));
        float[] rates={.75f,1.5f,.75f,1.5f};
        String[] labels={"Half Time","Double Time","Daycore","Nightcore"};
        TextView[] presets=new TextView[4];
        for(int i=0;i<4;i+=2){
            LinearLayout row=line(home,false);body.addView(row,-1,-2);
            for(int j=i;j<i+2;j++){
                TextView b=presets[j]=home.button(labels[j],null);b.setTag(labels[j]);
                b.setAutoSizeTextTypeUniformWithConfiguration(10,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
                LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,dp(home,46),1);
                int gap=dp(home,3);slot.setMargins(gap,gap,gap,gap);row.addView(b,slot);
            }
        }
        Runnable refresh=()->{
            updateMod(p);
            value.setText(String.format(java.util.Locale.ROOT,"%.2f×",p.speed));
            for(int i=0;i<4;i++){
                boolean on=p.preserve==(i<2)&&Math.abs(p.speed-rates[i])<.001;
                presets[i].setBackground(bg(home,on?0x33ff80ab:0x0effffff,11));
                presets[i].setTextColor(on?PINK:WHITE);
            }
            if(home.tablet!=null)home.tablet.sync();
        };
        boolean[] updating={false};
        Runnable sync=()->{
            updating[0]=true;
            slider.setProgress(Math.round(p.speed*100)-25);pitch.setChecked(p.preserve);
            updating[0]=false;refresh.run();
        };
        for(int i=0;i<4;i++){
            int n=i;
            presets[i].setOnClickListener(v->{p.rate(rates[n],n<2);sync.run();});
        }
        reset.setOnClickListener(v->{p.rate(1);sync.run();});
        pitch.setOnCheckedChangeListener((b,on)->{if(!updating[0]){p.rate(p.speed,on);refresh.run();}});
        slider.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){}
            public void onStopTrackingTouch(SeekBar s){}
            public void onProgressChanged(SeekBar s,int progress,boolean user){
                if(!updating[0]){p.rate((progress+25)/100f,pitch.isChecked());refresh.run();}
            }
        });
        sync.run();
        body.addView(home.button(t(R.string.back),sheet::dismiss),-1,-2);
        ScrollView scroll=new ScrollView(home);scroll.addView(body);sheet.setContentView(scroll);
        sheet.getWindow().setBackgroundDrawable(new ColorDrawable(0));sheet.show();
        sheet.getWindow().setLayout(Math.min(home.getResources().getDisplayMetrics().widthPixels-dp(home,32),dp(home,420)),-2);
        return sheet;
    }
    Dialog mixerSheet(Player p){
        Dialog sheet=new Dialog(home);
        sheet.requestWindowFeature(Window.FEATURE_NO_TITLE);
        LinearLayout body=line(home,true);
        int pad=dp(home,18);
        body.setPadding(pad,pad,pad,pad);
        LinearLayout top=line(home,false);
        TextView title=text(home,t(R.string.wave_mix),21,WHITE);
        title.setTypeface(face(home,true));top.addView(title,stretch());
        TextView percent=text(home,"",15,PINK);
        top.addView(percent);body.addView(top,-1,dp(home,34));
        SeekBar volume=level(t(R.string.wave_mix),100,Math.round(p.gain*100),n->{
            p.volume(n/100f);percent.setText(n+"%");
            if(home.tablet!=null)home.tablet.sync();
        });
        percent.setText(Math.round(p.gain*100)+"%");
        body.addView(volume,-1,dp(home,46));
        View divider=new View(home);divider.setBackgroundColor(0x20ffffff);body.addView(divider,-1,1);
        TextView heading=text(home,t(R.string.eq_title),16,WHITE);
        heading.setTypeface(face(home,true));heading.setGravity(Gravity.CENTER_VERTICAL);body.addView(heading,-1,dp(home,48));
        WaveTone eq=p.tone;
        if(!eq.open()){
            body.addView(text(home,t(R.string.eq_missing),14,MUTED));
        }else{
            TextView[] presets=new TextView[WaveTone.LABELS.length],values=new TextView[eq.hz.length];
            SeekBar[] sliders=new SeekBar[values.length];
            Runnable render=()->{
                for(int i=0;i<presets.length;i++){
                    boolean on=i==eq.preset;
                    TextView b=presets[i];b.setSelected(on);b.setTextColor(on?PINK:WHITE);
                    b.setBackground(bg(home,on?0x33ff80ab:0x10ffffff,11));
                }
                for(int i=0;i<values.length;i++){
                    int db=eq.levels[i];
                    sliders[i].setProgress(db-eq.min);
                    values[i].setText((db>0?"+":"")+db+" dB");
                    values[i].setTextColor(db==0?MUTED:PINK);
                }
            };
            for(int i=0;i<6;i+=2){
                LinearLayout row=line(home,false);
                for(int j=i;j<i+2;j++){
                    int n=j;
                    TextView b=presets[j]=home.button(t(WaveTone.LABELS[n]),()->{
                        if(eq.choose(n))render.run();else home.toast(t(R.string.eq_missing));
                    });
                    b.setTag("eq"+n);b.setSingleLine(true);b.setMinHeight(0);
                    b.setAutoSizeTextTypeUniformWithConfiguration(10,14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
                    int gap=dp(home,3);
                    LinearLayout.LayoutParams slot=new LinearLayout.LayoutParams(0,dp(home,42),1);
                    slot.setMargins(gap,gap,gap,gap);row.addView(b,slot);
                }
                body.addView(row,-1,-2);
            }
            for(int i=0;i<values.length;i++){
                int n=i,f=eq.hz[i];
                LinearLayout row=line(home,false);
                String hz=f<1000?f+" Hz":String.format(java.util.Locale.ROOT,"%.1f kHz",f/1000f);
                row.addView(text(home,hz,12,MUTED),dp(home,64),-2);
                sliders[i]=level(hz,eq.max-eq.min,eq.levels[i]-eq.min,value->{
                    if(eq.edit(n,value+eq.min))render.run();else home.toast(t(R.string.eq_missing));
                });
                row.addView(sliders[i],new LinearLayout.LayoutParams(0,dp(home,46),1));
                values[i]=text(home,"",12,WHITE);values[i].setGravity(Gravity.END);
                row.addView(values[i],dp(home,49),-2);
                body.addView(row,-1,-2);
            }
            render.run();
        }
        body.addView(home.button(t(R.string.done),sheet::dismiss),-1,-2);
        ScrollView scroll=new ScrollView(home);scroll.addView(body);scroll.setBackground(bg(home,0xff211e26,21));
        scroll.setClipToOutline(true);sheet.setContentView(scroll);
        sheet.getWindow().setBackgroundDrawable(new ColorDrawable(0));sheet.show();
        sheet.getWindow().setLayout(Math.min(home.getResources().getDisplayMetrics().widthPixels-dp(home,32),dp(home,440)),-2);
        return sheet;
    }
    private SeekBar level(String name,int max,int value,java.util.function.IntConsumer onChange){
        SeekBar slider=new SeekBar(home);slider.setContentDescription(name);
        slider.setMax(max);slider.setProgress(value);
        slider.setProgressTintList(ColorStateList.valueOf(PINK));slider.setThumbTintList(ColorStateList.valueOf(WHITE));
        slider.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){}
            public void onStopTrackingTouch(SeekBar s){}
            public void onProgressChanged(SeekBar s,int n,boolean user){if(user)onChange.accept(n);}
        });
        return slider;
    }
    void tools(Player p,int which,int label){
        if(p.track==null)return;
        if(which==0){mixerSheet(p);return;}
        if(p.guest!=null)return;
        if(which==3){p.showQueue(home);return;}
        if(which==1){
            speedSheet(p);
            return;
        }
        Dialog sheet=new Dialog(home,android.R.style.Theme_Material_NoActionBar);
        LinearLayout body=line(home,true);body.setGravity(Gravity.TOP);
        body.setBackground(home.design.surface());WaveUI.insets(home,body,560,20);
        body.addView(WaveUI.header(home,sheet,t(label)),-1,-2);
        body.addView(labels(home,p.track.title,p.track.artist),-1,dp(home,72));
        {
            String file=p.track.file;
            android.content.SharedPreferences prefs=home.getSharedPreferences("localLyrics",0);
            EditText lyrics=new EditText(home);lyrics.setHint(t(R.string.wave_paste));lyrics.setTextColor(WHITE);
            lyrics.setFilters(new android.text.InputFilter[]{new android.text.InputFilter.LengthFilter(50000)});
            lyrics.setText(prefs.getString(file,""));lyrics.setGravity(Gravity.TOP);
            body.addView(lyrics,new LinearLayout.LayoutParams(-1,0,1));
            sheet.setOnDismissListener(d->prefs.edit().putString(file,lyrics.getText().toString()).apply());
        }
        sheet.setContentView(body);sheet.show();
    }
    void expand(){
        Player p=app.player;
        if(dialog!=null||p==null||p.track==null||p.track.file==null)return;
        dialog=new PlayerDialog(home);
        stage=line(home,true);
        WaveUI.edge(dialog.getWindow());int pad=Math.max(dp(home,21),(getResources().getDisplayMetrics().widthPixels-dp(home,1120))/2);
        stage.setPadding(pad,dp(home,12),pad,dp(home,12));
        stage.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(pad+i.getSystemWindowInsetLeft(),Math.max(dp(home,8),i.getSystemWindowInsetTop()+dp(home,5)),
                pad+i.getSystemWindowInsetRight(),Math.max(dp(home,6),WaveUI.bottom(home,i)));return i;
        });
        LinearLayout head=line(home,false);
        icon(head,R.drawable.glyph_chevron,R.string.done,()->dialog.dismiss(),48);
        TextView caption=text(home,p.inRoom()?t(R.string.room):t(R.string.wave_now),14,WHITE);caption.setTypeface(face(home,true));
        caption.setGravity(Gravity.CENTER);
        if(p.inRoom())caption.setOnClickListener(v->{dialog.dismiss();home.openRoom();});
        LinearLayout.LayoutParams center=stretch();center.leftMargin=dp(home,44);
        head.addView(caption,center);
        Spectrum meter=new Spectrum(home);meter.setVisibility(GONE);
        ImageButton spectrum=icon(head,R.drawable.glyph_bars,R.string.spectrum_mode,()->{},44);
        icon(head,R.drawable.glyph_dots,R.string.pc_more,()->{
            if(p.guest!=null){home.openRoom();return;}
            WaveUI.choices(home,t(R.string.pc_more),java.util.Arrays.asList(t(R.string.wave_queue),t(R.string.wave_mods),t(R.string.wave_mix)),i->{
                int[] tools={3,1,0},labels={R.string.wave_queue,R.string.wave_mods,R.string.wave_mix};tools(p,tools[i],labels[i]);
            });
        },48);
        LinearLayout.LayoutParams headParams=new LinearLayout.LayoutParams(-1,dp(home,54));
        headParams.leftMargin=headParams.rightMargin=-dp(home,11);stage.addView(head,headParams);
        LinearLayout middle=line(home,true);
        middle.setGravity(Gravity.CENTER);middle.setPadding(0,dp(home,12),0,0);
        ScrollView viewport=new ScrollView(home);viewport.setFillViewport(true);viewport.setVerticalScrollBarEnabled(false);
        viewport.setClipChildren(false);viewport.addView(middle,-1,-2);
        stage.addView(viewport,new LinearLayout.LayoutParams(-1,0,1));
        large=image();
        FrameLayout deck=WaveUI.deck(home,large,1);
        View disc=deck.getChildAt(0);middle.setClipChildren(false);stage.setClipChildren(false);
        middle.addView(deck,1,1);
        LinearLayout controls=line(home,true);
        controls.setGravity(Gravity.CENTER);controls.setClipChildren(false);
        middle.addView(controls,-1,-2);
        title=text(home,"",getResources().getConfiguration().screenWidthDp<360?22:27,WHITE);title.setLetterSpacing(-.0415f);
        title.setTypeface(face(home,true));
        artist=text(home,"",16,0xffc3becb);artist.setPadding(0,dp(home,5),0,0);
        LinearLayout metadata=line(home,false);
        LinearLayout labels=line(home,true);
        labels.addView(title,-1,-2);labels.addView(artist,-1,-2);
        metadata.addView(labels,stretch());
        heart=icon(metadata,R.drawable.glyph_heart,R.string.like,p::favorite,48);heart.setTag("heart");
        metadata.setPadding(0,0,0,dp(home,12));heart.setTranslationX(dp(home,10));
        controls.addView(metadata,-1,-2);
        chart=text(home,"",12,home.design.muted());
        chart.setOnClickListener(v->{
            if(p.track==null)return;
            java.util.List<String> labelsForMaps=new java.util.ArrayList<>();
            java.util.List<Integer> ids=new java.util.ArrayList<>();
            for(java.util.Set<Integer> maps:p.track.ids.values())for(int id:maps)if(id>0){
                ids.add(id);labelsForMaps.add("osu! · #"+id);
            }
            if(ids.isEmpty())return;
            WaveUI.choices(home,t(R.string.wave_charts),labelsForMaps,i->{
                try{home.startActivity(new android.content.Intent(android.content.Intent.ACTION_VIEW,
                    android.net.Uri.parse("https://osu.ppy.sh/b/"+ids.get(i))));}
                catch(android.content.ActivityNotFoundException e){home.toast(t(R.string.no_browser));}
            });
        });
        chart.setGravity(Gravity.CENTER_VERTICAL);chart.setPadding(0,0,0,dp(home,15));controls.addView(chart,-1,dp(home,33));
        LinearLayout buttons=line(home,false);buttons.setGravity(Gravity.CENTER);buttons.setTag("playbackControls");
        int gap=dp(home,8);
        ImageButton shuffle=icon(buttons,R.drawable.glyph_shuffle,R.string.wave_shuffle,()->{},44);
        shuffle.setColorFilter(p.shuffle?PINK:MUTED);
        shuffle.setOnClickListener(v->{p.shuffle=!p.shuffle;shuffle.setColorFilter(p.shuffle?PINK:MUTED);});
        shuffle.setEnabled(p.guest==null);
        icon(buttons,R.drawable.glyph_next,R.string.back,()->p.move(-1),60).setScaleX(-1);
        play=icon(buttons,R.drawable.glyph_play,R.string.play,p::toggle,67);
        play.setBackground(bg(home,0xffffffff,34));play.setColorFilter(0xff16161c);
        icon(buttons,R.drawable.glyph_next,R.string.next_song,()->p.move(1),60);
        ImageButton repeat=icon(buttons,R.drawable.glyph_repeat,R.string.wave_repeat,()->{},44);
        repeat.setColorFilter(p.repeatOne?PINK:MUTED);
        repeat.setOnClickListener(v->{p.repeatOne=!p.repeatOne;repeat.setColorFilter(p.repeatOne?PINK:MUTED);});
        repeat.setEnabled(p.guest==null);
        viewport.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            int w=r-l,h=b-t-middle.getPaddingTop();
            if(w<=0||h<=0)return;
            boolean horizontal=w>=dp(home,600)&&w>h*1.14f;
            middle.setOrientation(horizontal?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
            int side=Math.max(dp(home,94),Math.min(dp(home,438),horizontal?Math.min(w*29/100,h-gap):Math.min(home.design.desktop()?w*320/471:w*246/352,h-Math.max(dp(home,274),controls.getMeasuredHeight()-controls.getPaddingTop())-dp(home,50))));
            int span=WaveUI.deckWidth(home,side);
            int spacing=horizontal?0:Math.min(dp(home,43),Math.max(0,(h-side-Math.max(dp(home,274),controls.getMeasuredHeight()-controls.getPaddingTop()))/2));
            if(controls.getPaddingTop()!=spacing)controls.setPadding(0,spacing,0,0);
            if(large.getLayoutParams().width!=side){
                deck.setLayoutParams(new LinearLayout.LayoutParams(span,side));
                disc.setLayoutParams(WaveUI.plateSize(home,side));
                large.setLayoutParams(new LayoutParams(side,side,Gravity.START|Gravity.CENTER_VERTICAL));
                bind(large);
            }
            int cw=horizontal?w-span-dp(home,28):Math.min(w,dp(home,590));
            if(horizontal)controls.setTranslationX(dp(home,14));else controls.setTranslationX(0);
            if(controls.getLayoutParams().width!=cw)controls.setLayoutParams(new LinearLayout.LayoutParams(cw,-2));
        });
        seek=new SeekBar(home){
            final Paint bars=new Paint(Paint.ANTI_ALIAS_FLAG);
            @Override protected synchronized void onDraw(Canvas c){
                float progress=getProgress()/(float)Math.max(1,getMax());
                int width=getWidth(),bar=dp(home,2);
                float y=getHeight()/2f,height=Math.min(getHeight(),dp(home,38));
                int count=Math.max(1,(int)(width/(getResources().getDisplayMetrics().density*4)));
                if(peaks!=null){
                    for(int i=0;i<count;i++){
                        float level=(peaks[i*peaks.length/count]&255)/255f;
                        float size=Math.max(bar,Math.round(level*(height-dp(home,4))));
                        int x=i*width/count;
                        bars.setColor(i/(float)count<progress?0xffff7aa9:0xff8d8a91);
                        c.drawRect(x,y-size/2,x+bar,y+size/2,bars);
                    }
                }else{
                    bars.setColor(0xff625f65);c.drawRect(0,y-bar/2f,width,y+bar/2f,bars);
                    bars.setColor(PINK);c.drawRect(0,y-bar/2f,width*progress,y+bar/2f,bars);
                }
                int end=Math.round((width-bar)*progress);
                bars.setColor(0xffff7eac);c.drawRect(end,y-height/2,end+bar,y+height/2,bars);
            }
        };
        seek.setThumb(null);seek.setPadding(0,0,0,0);
        seek.setEnabled(p.guest==null);
        seek.setProgressTintList(ColorStateList.valueOf(PINK));
        seek.setThumbTintList(ColorStateList.valueOf(PINK));
        time=text(home,"",12,Color.WHITE);
        time.setGravity(Gravity.CENTER_VERTICAL);time.setTextColor(PINK);
        total=text(home,"",12,MUTED);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){dragging=true;}
            public void onStopTrackingTouch(SeekBar s){dragging=false;p.seek(s.getProgress());}
            public void onProgressChanged(SeekBar s,int value,boolean user){
                if(user)time.setText(stamp(value));
            }
        });
        controls.addView(seek,-1,dp(home,66));
        controls.addView(meter,-1,dp(home,66));
        spectrum.setOnClickListener(v->{
            boolean live=meter.getVisibility()!=VISIBLE;
            dialog.visual(live);
            spectrum.setColorFilter(live?PINK:WHITE);spectrum.setSelected(live);
            meter.setVisibility(live?VISIBLE:GONE);seek.setVisibility(live?GONE:VISIBLE);
            spectrum.setContentDescription(t(live?R.string.wave_now:R.string.spectrum_mode));
        });
        LinearLayout times=line(home,false);times.addView(time,stretch());times.addView(total,-2,-2);
        controls.addView(times,-1,dp(home,18));
        controls.addView(new Space(home),1,dp(home,22));
        // Anchor both outside actions to equal touch targets. Only the two
        // skip buttons flex, keeping the play button on the centre line.
        for(int i:new int[]{0,4})buttons.getChildAt(i).setLayoutParams(new LinearLayout.LayoutParams(dp(home,48),dp(home,54)));
        for(int i:new int[]{1,3})buttons.getChildAt(i).setLayoutParams(new LinearLayout.LayoutParams(0,dp(home,54),1));
        LinearLayout.LayoutParams buttonParams=new LinearLayout.LayoutParams(-1,-2);
        buttonParams.leftMargin=buttonParams.rightMargin=-dp(home,12);
        controls.addView(buttons,buttonParams);
        LinearLayout tray=line(home,false);
        int[] icons={R.drawable.glyph_sliders,R.drawable.glyph_bars,R.drawable.glyph_lyrics,R.drawable.glyph_queue};
        int[] names={R.string.wave_mix,R.string.wave_mods,R.string.wave_lyrics,R.string.wave_queue};
        for(int i=0;i<names.length;i++){
            int n=i;
            TextView link=home.button(t(names[n]),()->tools(p,n,names[n]));
            link.setTextColor(MUTED);link.setTextSize(12);link.setMinHeight(dp(home,60));
            link.setCompoundDrawables(null,WaveUI.glyph(home,icons[n],22,0xffc5c1cb),null,null);
            link.setCompoundDrawablePadding(dp(home,7));link.setEnabled(n==0||p.guest==null);
            if(n==1){modButton=link;link.setSingleLine(true);link.setAutoSizeTextTypeUniformWithConfiguration(9,12,1,android.util.TypedValue.COMPLEX_UNIT_SP);updateMod(p);}
            tray.addView(link,stretch());
        }
        View rule=new View(home);rule.setBackgroundColor(0x20ffffff);
        tray.setPadding(0,dp(home,15),0,0);
        stage.addView(rule,-1,1);LinearLayout.LayoutParams trayParams=new LinearLayout.LayoutParams(-1,-2);
        trayParams.leftMargin=trayParams.rightMargin=-dp(home,21);stage.addView(tray,trayParams);
        dialog.controls(head,heart,chart,times,buttons,rule,tray);
        dialog.setContentView(stage);
        dialog.setOnDismissListener(d->{
            if(analysis!=null)analysis.cancel(true);analysis=null;peaks=null;
            backdrop=null;dialog=null;timer.removeCallbacks(pulse);stage=null;large=null;seek=null;
            title=artist=time=total=modButton=null;play=heart=null;dragging=false;
            home.syncPosition();
        });
        dialog.show();
        home.syncPosition();
        update(p);
    }
}
