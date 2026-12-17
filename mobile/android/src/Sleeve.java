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
    private TextView title,artist,time;
    private ImageButton play,heart;
    private SeekBar seek;
    private boolean dragging;
    private int shade;
    Dialog dialog;
    private static final int PINK=0xffff80ab;
    Sleeve(Home h, Library a, int side){
        super(h);
        home=h; app=a;
        setTag("sleeve");
        setContentDescription(t(R.string.expand_player));
        setOnClickListener(v->expand());
        View vinyl=new View(h){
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
        addView(vinyl,new LayoutParams(side*97/100,side*97/100,Gravity.END|Gravity.CENTER_VERTICAL));
        square=image();
        square.setElevation(dp(h,5));
        addView(square,new LayoutParams(side,side,Gravity.START|Gravity.CENTER_VERTICAL));
        setVisibility(GONE);
    }
    private ImageView image(){
        ImageView v=new ImageView(home);
        v.setScaleType(ImageView.ScaleType.CENTER_CROP);
        v.setBackground(bg(home,0xff211d28,10));
        v.setClipToOutline(true);
        return v;
    }
    private void bind(ImageView v){
        int inset=art==null?Math.max(0,v.getLayoutParams().width/6):0;
        v.setPadding(inset,inset,inset,inset);
        if(art==null)v.setImageResource(R.drawable.vinyl);
        else v.setImageBitmap(art);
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
        if(!file.equals(key)){
            art=null;key=file;
            shade=p.track.tint;
            int id=++generation;
            bind(square);
            worker.execute(()->{
                if(id!=generation)return;
                android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
                BitmapFactory.Options opts=new BitmapFactory.Options();
                opts.inPreferredConfig=Bitmap.Config.RGB_565;
                Bitmap result=BitmapFactory.decodeFile(new File(app.getDir("music",0),file+".jpg").getPath(),opts);
                home.runOnUiThread(()->{
                    if(id!=generation||!app.visible)return;
                    art=result;
                    bind(square);
                    if(dialog!=null)bind(large);
                });
            });
        }
        if(dialog==null)return;
        stage.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{shade==0?0xff44324c:shade,0xff211d2a,0xff0d0d12}));
        bind(large);
        title.setText(p.track.title);
        artist.setText(p.track.artist);
        play.setImageResource(p.playing?R.drawable.pause:R.drawable.play);
        play.setContentDescription(t(p.playing?R.string.pause:R.string.play));
        heart.setImageResource(p.liked()?R.drawable.liked:R.drawable.heart);
        heart.setColorFilter(p.liked()?PINK:Color.WHITE);
        heart.setContentDescription(t(p.liked()?R.string.unlike:R.string.like));
        timer.removeCallbacks(pulse);
        pulse.run();
    }
    private final Runnable pulse=new Runnable(){
        public void run(){
            Player p=app.player;
            if(dialog==null||!app.visible||p==null)return;
            if(!dragging){
                seek.setMax(Math.max(1,p.duration()));
                seek.setProgress(p.position());
                String label=stamp(p.position())+"   /   "+stamp(p.duration());
                if(!label.contentEquals(time.getText()))time.setText(label);
            }
            if(p.playing)timer.postDelayed(this,500);
        }
    };
    void clear(){
        ++generation;key=null;art=null;
        square.setImageDrawable(null);
        if(dialog!=null)large.setImageDrawable(null);
        timer.removeCallbacks(pulse);
    }
    void destroy(){
        clear();
        if(dialog!=null)dialog.dismiss();
        worker.shutdownNow();
    }
    private ImageButton icon(LinearLayout row,int res,int label,Runnable action,int side){
        ImageButton b=new ImageButton(home);
        b.setImageResource(res);b.setColorFilter(Color.WHITE);
        b.setContentDescription(t(label));
        b.setBackground(null);
        b.setOnClickListener(v->action.run());
        row.addView(b,dp(home,side),dp(home,side));
        return b;
    }
    void expand(){
        Player p=app.player;
        if(dialog!=null||p==null||p.track==null||p.track.file==null)return;
        dialog=new Dialog(home,android.R.style.Theme_Material_NoActionBar);
        stage=line(home,true);
        int pad=dp(home,22);
        stage.setPadding(pad,dp(home,12),pad,dp(home,12));
        stage.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(pad+i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop()+dp(home,8),
                pad+i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom()+dp(home,8));return i;
        });
        LinearLayout head=line(home,false);
        icon(head,R.drawable.close,R.string.done,()->dialog.dismiss(),48);
        TextView caption=text(home,p.inRoom()?"Listening Room":"osu!wave",16,0xffece6ed);
        caption.setGravity(Gravity.CENTER);
        if(p.inRoom())caption.setOnClickListener(v->{dialog.dismiss();home.openRoom();});
        head.addView(caption,stretch());
        heart=icon(head,R.drawable.heart,R.string.like,p::favorite,48);
        heart.setTag("heart");
        stage.addView(head,-1,-2);
        LinearLayout middle=line(home,true);
        middle.setGravity(Gravity.CENTER);
        stage.addView(middle,new LinearLayout.LayoutParams(-1,0,1));
        large=image();
        middle.addView(large,1,1);
        LinearLayout controls=line(home,true);
        controls.setGravity(Gravity.CENTER);
        middle.addView(controls,-1,-2);
        title=text(home,"",25,Color.WHITE);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        artist=text(home,"",16,0xffdfdbe3);
        for(TextView label:new TextView[]{title,artist}){
            label.setGravity(Gravity.CENTER);label.setSingleLine(false);
            label.setMaxLines(label==title?2:1);label.setPadding(0,dp(home,label==title?18:4),0,0);
            controls.addView(label,-1,-2);
        }
        LinearLayout buttons=line(home,false);
        buttons.setBackground(bg(home,0x880e0d14,42));
        int gap=dp(home,8);
        buttons.setPadding(gap,gap,gap,gap);
        if(p.guest==null)icon(buttons,R.drawable.previous,R.string.back,()->p.move(-1),60);
        play=icon(buttons,R.drawable.play,R.string.play,p::toggle,56);
        play.setBackground(bg(home,0xfffcf8fa,32));play.setColorFilter(0xff16161c);
        if(p.guest==null)icon(buttons,R.drawable.next,R.string.next_song,()->p.move(1),60);
        controls.addView(new Space(home),1,dp(home,16));
        controls.addView(buttons,-2,-2);
        middle.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->{
            int w=r-l,h=b-t;
            if(w<=0||h<=0)return;
            boolean horizontal=w>h&&h<dp(home,480);
            middle.setOrientation(horizontal?LinearLayout.HORIZONTAL:LinearLayout.VERTICAL);
            int side=Math.max(1,Math.min(dp(home,438),horizontal?Math.min(w*42/100,h-gap):Math.min(w*90/100,h-dp(home,210))));
            LinearLayout.LayoutParams lp=(LinearLayout.LayoutParams)large.getLayoutParams();
            if(lp.width!=side){lp.width=lp.height=side;lp.rightMargin=horizontal?gap*3:0;large.setLayoutParams(lp);bind(large);}
            int cw=horizontal?w-side-gap*3:-1;
            if(controls.getLayoutParams().width!=cw)controls.setLayoutParams(new LinearLayout.LayoutParams(cw,-2));
        });
        seek=new SeekBar(home);
        seek.setEnabled(p.guest==null);
        seek.setProgressTintList(ColorStateList.valueOf(PINK));
        seek.setThumbTintList(ColorStateList.valueOf(PINK));
        time=text(home,"",13,Color.WHITE);
        time.setGravity(Gravity.CENTER);
        seek.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar s){dragging=true;}
            public void onStopTrackingTouch(SeekBar s){dragging=false;p.seek(s.getProgress());}
            public void onProgressChanged(SeekBar s,int value,boolean user){
                if(user)time.setText(stamp(value)+"   /   "+stamp(p.duration()));
            }
        });
        stage.addView(seek,-1,dp(home,42));
        stage.addView(time,-1,dp(home,26));
        dialog.setContentView(stage);
        dialog.setOnDismissListener(d->{
            dialog=null;timer.removeCallbacks(pulse);stage=null;large=null;seek=null;
            title=artist=time=null;play=heart=null;dragging=false;
            home.syncPosition();
        });
        dialog.show();
        update(p);
    }
}
