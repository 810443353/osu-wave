package com.tohrumeow.osuwave.preview;

import android.app.Dialog;
import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;
import java.io.File;
import java.util.concurrent.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

// Both surfaces control the same player and share one analysis of the current file.
final class TabletPlayer extends FrameLayout {
    private final Home h;
    private final Library app;
    private final TextView title,artist,elapsed,total;
    private final ImageButton play,like,shuffle,repeat;
    private final ImageView cover;
    private final FrameLayout deck;
    private final int side;
    private void background(){
        setBackground(h.design.wallpaper()?null:h.design.desktop()?h.design.desktopStage():h.design.hero(h.design.vinyl(),h.design.variant()));
    }
    void style(){
        background();
        WaveUI.styleDeck(h,deck,cover,side);
        deck.setLayoutParams(box(WaveUI.deckWidth(h,side),side));
    }
    private final SeekBar wave,volume;
    private final LinearLayout rates;
    private final ExecutorService pool=Executors.newSingleThreadExecutor();
    private Future<?> analysis;
    private String key;
    private Bitmap art;
    private byte[] levels;
    private boolean dragging,visual,openWhenReady;
    private ImageView poster;
    private LinearLayout theater;
    private TextView name,by,from,to,visualButton,coverButton;
    private ImageButton toggle,saveBG;
    private SeekBar timeline;
    private View spectrum;
    PlayerDialog full;

    private int px(int n){return dp(h,n);}
    private Player player(){return app.player!=null&&app.player.track!=null?app.player:null;}
    private void run(java.util.function.Consumer<Player> task){Player p=player();if(p!=null)task.accept(p);else h.playFirst();}
    private ImageButton icon(int id,int size,int label,Runnable task){return WaveUI.icon(h,id,size,WHITE,t(label),task);}
    private TextView label(int size,boolean bold){
        TextView v=text(h,"",size,bold?WHITE:MUTED);
        v.setTypeface(face(h,bold));v.setLetterSpacing(-.032f);
        return v;
    }
    private LinearLayout.LayoutParams box(int w,int height){return new LinearLayout.LayoutParams(w,height);}
    private ImageButton center(int size){
        ImageButton b=icon(R.drawable.glyph_play,size/2,R.string.play,()->run(Player::toggle));
        b.setBackground(bg(h,WHITE,size));b.setColorFilter(0xff17151b);return b;
    }
    private void seek(SeekBar s){
        s.setMax(1);s.setProgressTintList(ColorStateList.valueOf(PINK));s.setThumbTintList(ColorStateList.valueOf(PINK));
        s.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar view){dragging=true;}
            public void onProgressChanged(SeekBar view,int value,boolean user){
                if(user){elapsed.setText(stamp(value));if(from!=null)from.setText(stamp(value));}
            }
            public void onStopTrackingTouch(SeekBar view){dragging=false;Player p=player();if(p!=null)p.seek(view.getProgress());}
        });
    }
    TabletPlayer(Home home,Library library,int width,int height){
        super(home);h=home;app=library;
        background();
        ScrollView scroll=new ScrollView(h);scroll.setFillViewport(true);scroll.setVerticalScrollBarEnabled(false);
        addView(scroll,-1,-1);
        LinearLayout body=line(h,true);body.setGravity(Gravity.CENTER);body.setClipChildren(false);body.setClipToPadding(false);
        int gutter=px(Math.max(19,width/14));
        body.setPadding(gutter,px(14),gutter,px(9));scroll.addView(body,-1,-2);
        side=px(Math.max(130,Math.min(width*48/100,height-369)));
        cover=new WaveUI.PlayerCover(h,true);
        deck=WaveUI.deck(h,cover,side);
        deck.setTag("tablet-deck");
        body.addView(new Space(h),new LinearLayout.LayoutParams(-1,0,1));
        body.addView(deck,WaveUI.deckWidth(h,side),side);
        LinearLayout meta=line(h,false);meta.setPadding(0,px(21),0,px(7));
        title=label(width>480?27:22,true);artist=label(15,false);
        LinearLayout words=line(h,true);words.addView(title,-1,-2);words.addView(artist,-1,px(27));
        meta.addView(words,stretch());
        meta.addView(icon(R.drawable.glyph_queue,20,R.string.wave_queue,()->run(p->p.showQueue(h))),px(44),px(48));
        like=icon(R.drawable.glyph_heart,23,R.string.like,()->run(Player::favorite));meta.addView(like,px(44),px(48));
        body.addView(new Space(h),new LinearLayout.LayoutParams(-1,0,1));
        body.addView(meta,-1,-2);
        wave=new SeekBar(h){
            final Paint paint=new Paint();
            protected synchronized void onDraw(Canvas c){
                int w=getWidth(),mid=getHeight()/2,n=Math.max(1,w/px(4));
                float pos=getProgress()/(float)Math.max(1,getMax());
                // Only the fullscreen Spectrum should subscribe to live room levels.
                for(int i=0;i<n;i++){
                    int x=i*w/n;
                    float level=levels==null||levels.length==0?0:(levels[i*levels.length/n]&255)/255f;
                    float half=Math.max(px(1),level*px(17));
                    paint.setColor(i<n*pos?PINK:0xff89858f);c.drawRect(x,mid-half,x+px(2),mid+half,paint);
                }
                int x=Math.round((w-px(2))*pos);paint.setColor(PINK);c.drawRect(x,mid-px(19),x+px(2),mid+px(19),paint);
            }
        };
        wave.setPadding(0,0,0,0);wave.setThumb(null);seek(wave);body.addView(wave,-1,px(46));
        LinearLayout times=line(h,false);
        elapsed=label(12,false);total=label(12,false);elapsed.setTextColor(PINK);times.addView(elapsed,stretch());times.addView(total);
        body.addView(times,-1,px(20));
        LinearLayout keys=line(h,false);
        shuffle=icon(R.drawable.glyph_shuffle,22,R.string.wave_shuffle,()->run(p->{p.toggleShuffle();sync();}));
        repeat=icon(R.drawable.glyph_repeat,22,R.string.wave_repeat,()->run(p->{p.cycleRepeat();sync();}));
        keys.addView(shuffle,px(44),px(48));keys.addView(new Space(h),stretch());
        ImageButton prev=icon(R.drawable.glyph_next,24,R.string.previous_song,()->run(p->p.move(-1)));prev.setScaleX(-1);
        keys.addView(prev,px(70),px(54));play=center(58);keys.addView(play,px(58),px(58));
        keys.addView(icon(R.drawable.glyph_next,24,R.string.next_song,()->run(p->p.move(1))),px(70),px(54));
        keys.addView(new Space(h),stretch());keys.addView(repeat,px(44),px(48));
        body.addView(keys,new LinearLayout.LayoutParams(-1,px(74),2));
        View divider=new View(h);divider.setBackgroundColor(0x20ffffff);body.addView(divider,-1,1);
        LinearLayout tools=line(h,false);rates=line(h,false);
        for(String tag:new String[]{"HT","DC","1×","DT","NC"}){
            float rate=tag.equals("HT")||tag.equals("DC")?.75f:tag.equals("1×")?1:1.5f;
            boolean preserve=!tag.equals("DC")&&!tag.equals("NC");
            TextView speed=h.button(tag,()->run(p->{p.rate(rate,preserve);sync();}));
            speed.setTextSize(13);speed.setTag(rate);speed.setMinHeight(0);
            if(!preserve)speed.setContentDescription(rate<1?"Daycore":"Nightcore");
            if(tag.equals("1×"))speed.setOnLongClickListener(v->{run(p->h.sleeve.tools(p,1,R.string.wave_mods));return true;});
            rates.addView(speed,new LinearLayout.LayoutParams(0,px(40),tag.equals("1×")?1.25f:1));
        }
        tools.addView(rates,px(Math.max(144,Math.min(206,width*6/10-46))),px(40));
        tools.addView(icon(R.drawable.wave_disc,20,R.string.hits_title,()->HitDialog.show(h)),px(42),px(44));
        tools.addView(icon(R.drawable.glyph_headphones,19,R.string.wave_mix,()->run(p->h.sleeve.tools(p,0,R.string.wave_mix))),px(43),px(44));
        volume=new SeekBar(h);volume.setMax(100);volume.setProgressTintList(ColorStateList.valueOf(PINK));
        volume.setThumbTintList(ColorStateList.valueOf(WHITE));
        volume.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){}
            public void onStopTrackingTouch(SeekBar s){}
            public void onProgressChanged(SeekBar s,int n,boolean user){if(user&&player()!=null)player().volume(n/100f);}
        });
        tools.addView(volume,stretch());
        tools.addView(icon(R.drawable.glyph_lyrics,20,R.string.wave_lyrics,()->run(p->h.sleeve.tools(p,2,R.string.wave_lyrics))),px(44),px(44));
        tools.addView(icon(R.drawable.glyph_sliders,20,R.string.wave_mods,()->run(p->h.sleeve.tools(p,1,R.string.wave_mods))),px(44),px(44));
        body.addView(tools,-1,px(55));
        ImageButton zoom=icon(R.drawable.fullscreen,21,R.string.expand_player,this::expand);
        zoom.setBackground(bg(h,0xaa151319,9));
        LayoutParams spot=new LayoutParams(px(44),px(44),Gravity.START|Gravity.TOP);
        spot.setMargins(px(10),px(10),0,0);addView(zoom,spot);
    }
    private void analyze(Maps.Track song,Player p){
        if(song.waveform!=null){levels=song.waveform;wave.invalidate();return;}
        if(analysis!=null||levels!=null)return;
        android.media.MediaDataSource stream=song.remote&&p!=null&&p.ready?p.analysisStream():null;
        if(song.remote&&stream==null)return;
        String file=key;
        int duration=p==null?app.getSharedPreferences("plays",0).getInt("ms/"+file,0):p.duration();
        analysis=pool.submit(()->{
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            File music=stream==null?new File(app.getDir("music",0),file):new File(Player.musicCache(h),song.mirrorHash);
            try{
                int length=duration;
                if(length<=0){
                    android.media.MediaMetadataRetriever reader=new android.media.MediaMetadataRetriever();
                    try{
                        reader.setDataSource(music.getAbsolutePath());
                        length=Integer.parseInt(reader.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION));
                    }finally{reader.release();}
                }
                byte[] data=Peaks.read(music,stream,h.getCacheDir(),length,
                    partial->post(()->{if(file.equals(key)){levels=partial;wave.invalidate();}}));
                post(()->{if(file.equals(key)){levels=data;wave.invalidate();if(data==null)analysis=null;}});
            }catch(Exception ignored){
                post(()->{if(file.equals(key))analysis=null;});
            }
        });
    }
    private final Runnable clock=new Runnable(){
        public void run(){
            Player p=player();
            if(p==null||!app.visible)return;
            int len=Math.max(1,p.duration()),pos=p.position();
            if(!dragging){
                if(full==null){
                    wave.setMax(len);wave.setProgress(pos);elapsed.setText(stamp(pos));total.setText(stamp(len));
                }else{timeline.setMax(len);timeline.setProgress(pos);from.setText(stamp(pos));to.setText(stamp(len));}
            }
            if(p.playing)postDelayed(this,300);
        }
    };
    void sync(){
        Player p=player();
        Maps.Track song=p==null?h.firstPlayable():p.track;
        if(song==null||song.file==null){
            removeCallbacks(clock);
            if(analysis!=null)analysis.cancel(true);
            analysis=null;openWhenReady=false;key=null;levels=null;art=null;
            if(full!=null)full.dismiss();
            elapsed.setText("");total.setText("");wave.setProgress(0);wave.invalidate();
            cover.setTag(null);cover.setImageResource(R.drawable.wave_logo);
            title.setText(song==null?"osu!wave":t(R.string.room));
            artist.setText(t(song==null?R.string.import_files:R.string.waiting));
            like.setOnClickListener(null);like.setColorFilter(MUTED);
            play.setImageResource(R.drawable.glyph_play);
            return;
        }
        boolean changed=!song.file.equals(key);
        if(changed){
            if(analysis!=null)analysis.cancel(true);
            analysis=null;levels=null;key=song.file;art=null;
            if(p==null)MapArt.bindLarge(cover,song);
            else{cover.setTag(null);cover.setImageResource(R.drawable.wave_logo);}
            wave.invalidate();
        }
        Bitmap next=p==null?null:h.sleeve.artwork();
        if(next!=null&&next!=art){art=next;cover.setTag(null);cover.setImageBitmap(art);changed=true;}
        if(p==null){
            elapsed.setText("0:00");MapArt.duration(total,song);
        }else if(openWhenReady){openWhenReady=false;post(this::expand);}
        analyze(song,p);
        title.setText(song.title);artist.setText(song.artist);
        boolean playing=p!=null&&p.playing,liked=app.liked(song),allowed=p!=null&&p.guest==null;
        play.setImageResource(playing?R.drawable.glyph_pause:R.drawable.glyph_play);
        play.setContentDescription(t(playing?R.string.pause:R.string.play));
        like.setImageResource(liked?R.drawable.glyph_liked:R.drawable.glyph_heart);like.setColorFilter(liked?PINK:MUTED);
        like.setEnabled(p!=null);like.setOnClickListener(v->app.toggleHeart(song));like.setContentDescription(t(liked?R.string.unlike:R.string.like));
        String savedMode=p==null?Player.readPlaybackMode(app.getSharedPreferences("wave",0)):null;
        boolean shuf=p!=null?p.shuffle:Player.MODE_SHUFFLE.equals(savedMode);
        boolean repOne=p!=null?p.repeatOne:Player.MODE_REPEAT_ONE.equals(savedMode);
        boolean repAll=p!=null?p.repeatAll:Player.MODE_REPEAT_ALL.equals(savedMode);
        repeat.setColorFilter(repOne?WHITE:repAll?PINK:MUTED);
        repeat.setContentDescription(t(repAll?R.string.repeat_all:repOne?R.string.wave_repeat:R.string.repeat_off));
        shuffle.setColorFilter(shuf?PINK:MUTED);
        repeat.setEnabled(allowed);shuffle.setEnabled(allowed);volume.setEnabled(p!=null);wave.setEnabled(allowed);
        volume.setProgress(p==null?100:Math.round(100*p.gain));
        for(int i=0;i<rates.getChildCount();i++){
            TextView v=(TextView)rates.getChildAt(i);
            boolean preset=p==null||p.speed==.75f||p.speed==1||p.speed==1.5f;
            boolean on=preset?(Float)v.getTag()==(p==null?1f:p.speed)&&(i==2||((i!=1&&i!=4)==(p==null||p.preserve))):i==2;
            if(i==2){
                v.setText(preset?"1×":
                    String.format(java.util.Locale.ROOT,"%.2f×",p.speed));
                v.setAutoSizeTextTypeUniformWithConfiguration(9,13,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            }
            v.setEnabled(p!=null);if(v.getBackground()==null||v.isSelected()!=on)WaveUI.select(v,on,7);
        }
        if(full!=null){
            full.playback(playing);
            if(changed||poster.getDrawable()==null)saveBG.setVisibility(h.backgroundFor(song)==null?GONE:VISIBLE);
            name.setText(song.title);by.setText(song.artist);
            toggle.setImageResource(playing?R.drawable.glyph_pause:R.drawable.glyph_play);timeline.setEnabled(allowed);
            if(changed||poster.getDrawable()==null){
                if(art==null)MapArt.bindLarge(poster,song);else{poster.setTag(null);poster.setImageBitmap(art);}
                if(art!=null){
                    BitmapDrawable soft=new BitmapDrawable(getResources(),Sleeve.blur(art));
                    GradientDrawable fade=new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,new int[]{0x66090914,0xbf090912,0xfa090910});
                    theater.setBackground(new LayerDrawable(new Drawable[]{soft,fade}));
                }else theater.setBackgroundColor(0xff14131b);
            }
        }
        removeCallbacks(clock);clock.run();
    }
    private void mode(boolean live){
        visual=live;full.visual(true);
        poster.setVisibility(VISIBLE);spectrum.setVisibility(live?VISIBLE:GONE);
        WaveUI.select(coverButton,!live,8);WaveUI.select(visualButton,live,8);
        removeCallbacks(clock);clock.run();
    }
    void expand(){
        if(full!=null)return;
        if(player()!=null&&player().track.file==null){h.openRoom();return;}
        if(player()==null){openWhenReady=h.firstPlayable()!=null;h.playFirst();return;}
        PlayerDialog d=full=new PlayerDialog(h);
        WaveUI.edge(d.getWindow());
        d.getWindow().getDecorView().setSystemUiVisibility(SYSTEM_UI_FLAG_IMMERSIVE_STICKY|SYSTEM_UI_FLAG_HIDE_NAVIGATION|
            SYSTEM_UI_FLAG_FULLSCREEN|SYSTEM_UI_FLAG_LAYOUT_STABLE|SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
        theater=line(h,true);theater.setGravity(Gravity.CENTER_HORIZONTAL);theater.setPadding(px(16),px(12),px(16),px(6));
        LinearLayout header=line(h,false);
        LinearLayout modes=line(h,false);modes.setBackground(bg(h,0xb00a0a13,10));
        coverButton=h.button(t(R.string.cover_mode),()->mode(false));visualButton=h.button(t(R.string.spectrum_mode),()->mode(true));
        for(TextView v:new TextView[]{coverButton,visualButton}){
            v.setPadding(px(14),0,px(14),0);v.setCompoundDrawablePadding(px(7));v.setMinHeight(px(42));
            v.setCompoundDrawables(WaveUI.glyph(h,v==coverButton?R.drawable.glyph_drive:R.drawable.glyph_bars,17,WHITE),null,null,null);
            modes.addView(v);
        }
        header.addView(modes);header.addView(new Space(h),stretch());
        saveBG=icon(R.drawable.glyph_import,19,R.string.bg_save,()->run(p->h.saveBackground(p.track)));
        header.addView(saveBG,px(48),px(46));
        header.addView(icon(R.drawable.glyph_lyrics,19,R.string.wave_lyrics,()->run(p->h.sleeve.tools(p,2,R.string.wave_lyrics))),px(48),px(46));
        header.addView(icon(R.drawable.close,21,R.string.done,d::dismiss),px(48),px(46));
        theater.addView(header,-1,px(48));
        FrameLayout center=new FrameLayout(h);
        poster=new WaveUI.PlayerCover(h);poster.setScaleType(ImageView.ScaleType.CENTER_CROP);poster.setBackground(bg(h,PANEL,11));poster.setClipToOutline(true);
        center.addView(poster,new LayoutParams(1,1,Gravity.CENTER));
        if(WaveUI.originalCover(h)){
            center.setPadding(px(21),px(21),px(21),px(21));
            ((WaveUI.PlayerCover)poster).fit(true,1);
        }
        center.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            if(poster==null||WaveUI.originalCover(h))return;
            int edge=Math.max(1,Math.min(r-l-px(42),b-t-px(42)));
            if(edge!=poster.getLayoutParams().width)poster.setLayoutParams(new LayoutParams(edge,edge,Gravity.CENTER));
        });
        spectrum=new Spectrum(h);
        visualButton.setTag("spectrumMode");
        theater.addView(center,box(-1,0));((LinearLayout.LayoutParams)center.getLayoutParams()).weight=1;
        name=label(32,true);by=label(17,false);name.setGravity(Gravity.CENTER);by.setGravity(Gravity.CENTER);
        theater.addView(name,-1,px(47));theater.addView(by,-1,px(30));
        int height=h.getResources().getConfiguration().screenHeightDp;
        theater.addView(spectrum,px(Math.min(860,h.getResources().getConfiguration().screenWidthDp-90)),px(Math.min(150,height/6)));
        theater.addView(new Space(h),1,px(18));
        LinearLayout buttons=line(h,false);GradientDrawable pill=bg(h,0x990c0b10,35);pill.setStroke(px(1),0x24ffffff);buttons.setBackground(pill);
        ImageButton back=icon(R.drawable.glyph_next,20,R.string.previous_song,()->run(p->p.move(-1)));back.setScaleX(-1);
        buttons.addView(back,px(63),px(52));toggle=center(46);buttons.addView(toggle,px(46),px(46));
        buttons.addView(icon(R.drawable.glyph_next,20,R.string.next_song,()->run(p->p.move(1))),px(63),px(52));
        theater.addView(buttons,-2,px(64));
        LinearLayout line=line(h,false);from=label(13,true);to=label(13,true);timeline=new SeekBar(h);seek(timeline);
        line.addView(from);line.addView(timeline,stretch());line.addView(to);theater.addView(line,-1,px(48));
        d.controls(header,buttons,line);
        d.setContentView(theater);
        d.setOnDismissListener(v->{full=null;theater=null;poster=null;name=by=from=to=null;timeline=null;toggle=saveBG=null;spectrum=coverButton=visualButton=null;dragging=false;removeCallbacks(clock);clock.run();});
        d.show();mode(false);sync();
    }
    void pause(){removeCallbacks(clock);}
    void destroy(){pause();if(full!=null)full.dismiss();pool.shutdownNow();}
}
