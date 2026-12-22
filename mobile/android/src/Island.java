package com.tohrumeow.osuwave.preview;

import android.content.Context;
import android.graphics.*;
import android.graphics.drawable.*;
import android.text.TextUtils;
import android.view.*;
import android.widget.*;
import static com.tohrumeow.osuwave.preview.Home.dp;
import static com.tohrumeow.osuwave.preview.Words.t;

// All dimensions use the same 100 x 32 design grid. Only the wave redraws.
final class Island extends FrameLayout {
    private float radius;
    private ColorMatrixColorFilter gray;
    private boolean darkInk;
    private final Path mask=new Path();
    @Override protected void onSizeChanged(int w,int h,int oldW,int oldH){
        super.onSizeChanged(w,h,oldW,oldH);
        mask.reset();
        mask.addRoundRect(0,0,w,h,radius,radius,Path.Direction.CW);
    }
    @Override public void draw(Canvas canvas){
        if(canvas.isHardwareAccelerated()){super.draw(canvas);return;}
        int saved=canvas.save();
        canvas.clipPath(mask);
        super.draw(canvas);
        canvas.restoreToCount(saved);
    }
    private final Context c;
    private final Player player;
    private final boolean preview;
    private final float scale;
    private final int h;
    private final Maps.Track track;
    private int px(float n){return Math.round(n*scale);}
    private void place(View v,float x,float y,float width,float height){
        LayoutParams lp=new LayoutParams(px(width),px(height),Gravity.LEFT|Gravity.TOP);
        lp.leftMargin=px(x);lp.topMargin=px(y);addView(v,lp);
    }
    private void jacket(float x,float y,float w,float height){
        ImageView art=new ImageView(c);
        art.setScaleType(ImageView.ScaleType.CENTER_CROP);
        art.setBackgroundColor(0xff212026);
        if(track==null)art.setImageResource(R.drawable.jacket0);
        else MapArt.bindIsland(art,track);
        if(gray!=null)art.setColorFilter(gray);
        if(w<100){
            art.setBackground(Home.bg(c,0xff212026,2));
            art.setClipToOutline(true);
        }
        place(art,x,y,w,height);
    }
    private void label(String value,float x,float y,float width,float font,boolean bold,boolean right){
        TextView text=new TextView(c);
        text.setText(value);
        text.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX,scale*font);
        text.setTypeface(Home.face(c,bold));text.setTextColor(darkInk?(bold?0xff17151c:0xff47434a):(bold?0xfffaf9fd:0xffd0cdd4));
        text.setMaxLines(1);text.setHorizontallyScrolling(false);text.setEllipsize(TextUtils.TruncateAt.END);
        text.setIncludeFontPadding(false);
        text.setGravity(Gravity.CENTER_VERTICAL|(right?Gravity.RIGHT:Gravity.LEFT));
        place(text,x,y,width,font*1.35f);
    }
    private void button(String tag,float x,float width,int icon,int description,Runnable click){
        FrameLayout target=new FrameLayout(c);
        target.setTag(tag);target.setContentDescription(t(description));
        boolean center=tag.equals("toggle");
        ImageView glyph=new ImageView(c);
        glyph.setImageResource(icon);
        if(tag.equals("previous"))glyph.setScaleX(-1);
        glyph.setColorFilter(center?0xff17151c:Color.WHITE);
        if(center){
            GradientDrawable circle=new GradientDrawable();circle.setShape(GradientDrawable.OVAL);
            circle.setColor(Color.WHITE);glyph.setBackground(circle);
            int pad=px(4);glyph.setPadding(pad,pad,pad,pad);
        }
        int side=px(center?16:12);
        target.addView(glyph,new LayoutParams(side,side,Gravity.CENTER));
        if(!preview){
            target.setOnClickListener(v->click.run());
            target.setOnLongClickListener(v->{player.fullIsland();return true;});
        }
        place(target,x,0,width,32);
    }
    private void compose(Capsule style,int color,boolean expanded){
        int mono=style.mono(),bg=style.backgroundMode(),art=style.previewMode();
        int words=expanded?0:style.textMode(),motion=expanded?0:style.waveMode();
        if(mono!=0){
            ColorMatrix matrix=new ColorMatrix();matrix.setSaturation(0);
            gray=new ColorMatrixColorFilter(matrix);
            ImageView texture=new ImageView(c);
            texture.setImageResource(mono==1?R.drawable.pc_stage:mono==2?R.drawable.classic_hero:R.drawable.vinyl_hero);
            texture.setScaleType(ImageView.ScaleType.CENTER_CROP);
            texture.setColorFilter(gray);
            addView(texture,-1,-1);
        }else if(bg==0){
            BitmapDrawable grain=(BitmapDrawable)c.getDrawable(R.drawable.pc_paper).mutate();
            grain.setTileModeXY(Shader.TileMode.REPEAT,Shader.TileMode.REPEAT);
            View paper=new View(c);paper.setBackground(grain);paper.setAlpha(.36f);addView(paper,-1,-1);
        }
        boolean content=words!=0||motion!=0||expanded;
        darkInk=mono==0&&Color.luminance(color)>.35f&&!expanded;
        if(bg!=0){
            jacket(0,0,100,32);
            View photo=getChildAt(getChildCount()-1);
            if(bg==1){
                int shade=expanded||mono!=0?0xff1a191e:color|0xff000000;
                int tint=shade&0xffffff;
                View veil=new View(c);
                veil.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                    new int[]{tint,tint|0x44000000,tint|0xd5000000,shade,shade}));
                addView(veil,-1,-1);
            }else if(content)photo.setAlpha(.32f);
            else if(mono!=0)photo.setAlpha(.82f);
        }
        if(expanded&&Color.luminance(color)>.35f){
            View shade=new View(c);shade.setBackgroundColor(0x99110f14);addView(shade,-1,-1);
        }
        if(art!=0&&(!expanded||style.controls()!=1)){
            float edge=expanded?19:22,x=expanded?4:6,y=(32-edge)/2;
            if(art==2){
                ImageView disc=new ImageView(c);disc.setImageResource(R.drawable.record_base);
                disc.setScaleType(ImageView.ScaleType.FIT_XY);
                if(gray!=null)disc.setColorFilter(gray);
                place(disc,x-edge*80/492,y-edge*80/492,edge*856/492,edge*652/492);
            }
            jacket(x,y,edge,edge);
        }
        if(expanded)return;
        float start=art==2?42:art==1?32:bg==1?40:style.shape()==0?9:6;
        float end=style.shape()==0?91:94;
        float room=end-start;
        if(words!=0){
            float width=motion==0?room:room*.59f;
            label(track==null?"ESSE CARA!":track.title,start,words==2?6:10.6f,width,words==2?6.8f:7.6f,true,words==1&&motion==0&&bg==1);
            if(words==2)label(track==null?"Sayfalse":track.artist,start,16.3f,width,5.6f,false,false);
        }
        if(motion!=0){
            Spectrum wave=new Spectrum(c,motion-1);
            wave.islandPalette(darkInk,mono!=0);
            wave.setTag("island-wave");
            float width=words==0?room:room*.36f;
            place(wave,end-width,7,width,18);
        }
    }
    Island(Context context,Capsule style,Player p,boolean sample,boolean expanded){
        super(context);
        c=context;player=p;preview=sample;track=p==null?null:p.track;
        h=dp(c,expanded?style.openHeight():style.compactHeight());scale=h/32f;
        setLayoutDirection(LAYOUT_DIRECTION_LTR);
        int layout=style.layout;
        boolean graphite=expanded?style.controls()==3:layout==5;
        int color=style.theme==0?0xff232227:style.background(c,p);
        int corners=style.radius(expanded?style.openHeight():style.compactHeight());
        radius=dp(c,corners);
        GradientDrawable shape=Home.bg(c,color,corners);
        setBackground(shape);setClipToOutline(true);setAlpha(style.opacity/100f);
        if(style.composed())compose(style,color,expanded);
        else if(graphite){
            ImageView paper=new ImageView(c);
            BitmapDrawable texture=(BitmapDrawable)c.getDrawable(R.drawable.pc_paper).mutate();
            texture.setTileModeXY(Shader.TileMode.REPEAT,Shader.TileMode.REPEAT);
            paper.setImageDrawable(texture);paper.setScaleType(ImageView.ScaleType.FIT_XY);
            paper.setAlpha(.39f);addView(paper,-1,-1);
            ImageView disc=new ImageView(c);disc.setImageResource(R.drawable.record_base);
            disc.setScaleType(ImageView.ScaleType.FIT_XY);
            float edge=expanded?20:23,x=expanded?4:6,y=(32-edge)/2;
            place(disc,x-edge*80/492,y-edge*80/492,edge*856/492,edge*652/492);
            jacket(x,y,edge,edge);
        }else{
            jacket(0,0,100,32);
            if(expanded||layout!=8){
                View veil=new View(c);
                if(expanded&&style.controls()==1)veil.setBackgroundColor(0x850b0913);
                else{
                    int shade=Color.luminance(color)>.3f?0xff25222b:color;
                    veil.setBackground(new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                        new int[]{0x08151018,0x21160e19,shade&0xffffff|0xb0000000,0xed110e16,0xfa0e0d12}));
                }
                addView(veil,-1,-1);
            }
        }
        if(!expanded&&!style.composed()){
            if(layout==4||layout==5){
                Spectrum wave=new Spectrum(c,style.motion);
                wave.setTag("island-wave");
                if(graphite)place(wave,50,6.4f,43.56f,19.2f);
                else place(wave,58,8,36.3f,16);
            }else if(layout==6){
                label(track==null?"ESSE CARA!":track.title,48,6.2f,47,6.6f,true,false);
                label(track==null?"Sayfalse":track.artist,48,16.3f,47,5.3f,false,false);
            }else if(layout==7)label(track==null?"ESSE CARA!":track.title,43,10.5f,51,8,true,true);
        }
        View grip=new View(c);grip.setTag("grip");
        grip.setContentDescription(track==null?t(R.string.capsule):track.title);
        if(!preview){
            grip.setOnClickListener(v->{if(expanded)p.closeIsland();else p.expandIsland();});
            grip.setOnLongClickListener(v->{p.fullIsland();return true;});
        }
        addView(grip,-1,-1);
        if(expanded){
            boolean playing=p==null||p.playing;
            float left=style.controls()==1?11:35,step=style.controls()==1?26:21;
            button("previous",left,step,R.drawable.glyph_next,R.string.previous_song,()->p.move(-1));
            button("toggle",left+step,step,playing?R.drawable.glyph_pause:R.drawable.glyph_play,
                playing?R.string.pause:R.string.play,()->p.toggle());
            button("next",left+2*step,step,R.drawable.glyph_next,R.string.next_song,()->p.move(1));
        }
        GradientDrawable outline=Home.bg(c,0,corners);
        outline.setStroke(Math.max(1,dp(c,1)/2),0x38ffffff);setForeground(outline);
    }
}
