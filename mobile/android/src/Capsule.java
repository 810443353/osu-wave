package com.tohrumeow.osuwave.preview;

import static com.tohrumeow.osuwave.preview.Words.t;

import android.app.Dialog;
import android.content.*;
import android.content.res.*;
import android.graphics.*;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.InsetDrawable;
import android.provider.Settings;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.util.Locale;
import static com.tohrumeow.osuwave.preview.Home.*;

final class Capsule {
    private static final int PINK=0xffff80ab, WHITE=0xfff7f6f7, MUTED=0xffb5b3be;
    private final SharedPreferences prefs;
    int motion,transport;
    // -1 inherits the preset. Overrides survive changes of theme and size.
    int frame,backdrop,jacket,labels,wave,finish;
    private int option(String key,int max){return clamp(prefs.getInt("islandPart"+key,-1),-1,max);}
    void clearParts(){frame=backdrop=jacket=labels=wave=finish=-1;}
    boolean composed(){return backdrop>=0||jacket>=0||labels>=0||wave>=0||finish>0;}
    int shape(){return frame>=0?frame:layout>=4||design()==1?1:0;}
    int radius(int height){return shape()==0?(height+1)/2:shape()==1?Math.round(height/4f):0;}
    int backgroundMode(){return backdrop>=0?backdrop:layout==8?2:layout==5||layout<4?0:1;}
    int previewMode(){return jacket>=0?jacket:layout==5||layout<4&&design()!=2?2:layout<4?1:0;}
    int textMode(){return labels>=0?labels:layout==6?2:layout==7?1:0;}
    int waveMode(){return wave>=0?wave:layout<=5?motion+1:0;}
    int mono(){return finish==1?appDesign():Math.max(0,finish-1);}
    int size,layout,theme,offset,opacity,custom;
    boolean hidden;

    Capsule(Context c) {
        prefs = c.getSharedPreferences("wave",0);
        frame=option("Frame",2);backdrop=option("Backdrop",2);jacket=option("Jacket",2);
        labels=option("Labels",2);wave=option("Wave",3);finish=option("Finish",4);
        layout=clamp(prefs.getInt("islandLayout",4),0,8);
        motion=clamp(prefs.getInt("islandMotion",1),0,2);
        transport=clamp(prefs.getInt("islandTransport",0),0,4);
        size = clamp(prefs.getInt("pillSize",1),0,2);
        offset = clamp(prefs.getInt("pillOffset",8),0,120);
        opacity = clamp(prefs.getInt("pillOpacity",100),40,100);
        theme = clamp(prefs.getInt("pillTheme",0),0,6);
        custom = prefs.getInt("pillColor",0xff584873);
        hidden = prefs.getBoolean("pillHidden",false);
    }
    void save() {
        prefs.edit().putInt("islandPartFrame",frame).putInt("islandPartBackdrop",backdrop)
            .putInt("islandPartJacket",jacket).putInt("islandPartLabels",labels)
            .putInt("islandPartWave",wave).putInt("islandPartFinish",finish).putInt("islandLayout",layout).putInt("islandMotion",motion).putInt("islandTransport",transport).putInt("pillSize",size).putInt("pillOffset",offset)
            .putInt("pillOpacity",opacity).putInt("pillTheme",theme).putInt("pillColor",custom)
            .putBoolean("pillHidden",hidden).apply();
    }
    private static int clamp(int x,int min,int max) { return Math.min(max,Math.max(min,x)); }
    int design(){
        return layout==0?appDesign():layout;
    }
    private int appDesign(){
        if(prefs.getBoolean("desktopStyle",!prefs.contains("vinylStyle")&&prefs.getInt("background",0)==0))return 1;
        return prefs.getBoolean("vinylStyle",false)?3:2;
    }
    int compactHeight(){return size==0?28:size==1?32:40;}
    int controls(){return transport==0?(layout==5?3:layout==4?2:layout<4?4:1):transport;}
    int openHeight(){return size==0?44:size==1?50:58;}
    int openWidth(){return Math.round(100*openHeight()/32f);}
    int compactWidth(){return Math.round((composed()||layout>=4||design()==1?100:design()==2?90:80)*compactHeight()/32f);}
    int width(boolean floating) {
        // The extra action in the overlay needs room on both sides of the transport.
        return floating ? 232+26*size : 194+22*size;
    }
    int height() { return new int[]{40,46,50}[size]; }
    int height(Player p) { return height()+(p!=null&&p.inRoom()?18:0); }
    int background(Context c,Player p) {
        int graphite=0xf624222c, light=0xfff3eff6;
        switch (theme) {
            case 1: return light;
            case 2: return 0xff191b39;
            case 3: return 0xffffccdf;
            case 4: return (c.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK)
                == Configuration.UI_MODE_NIGHT_YES ? graphite : light;
            case 5: return p!=null && p.track!=null && p.track.tint!=0 ? p.track.tint : graphite;
            case 6: return custom;
            default: return graphite;
        }
    }

    private void icon(LinearLayout row,String tag,int res,String name,Runnable action,int ink,boolean primary,boolean preview) {
        Context c=row.getContext();
        ImageButton b=new ImageButton(c);
        b.setImageResource(res);
        b.setTag(tag);
        b.setContentDescription(name);
        int width=dp(c,new int[]{31,35,39}[size]);
        if(primary)width+=dp(c,3);
        int height=dp(c,height());
        int trim=(width-dp(c,28+size*3))/2;
        int inset=(height-width)/2+trim;
        b.setBackground(primary?new InsetDrawable(bg(c,ink==WHITE?PINK:0xff27212b,30),trim,inset,trim,inset):null);
        int glyph=dp(c,(primary?19:17)+size);
        b.setScaleType(ImageView.ScaleType.FIT_CENTER);
        b.setPadding((width-glyph)/2,(height-glyph)/2,(width-glyph)/2,(height-glyph)/2);
        b.setColorFilter(primary?(ink==WHITE?0xff19191d:WHITE):ink);
        if(!preview)b.setOnClickListener(v->action.run());
        row.addView(b,width,height);
    }

    LinearLayout bar(Context c,Player p,boolean floating,boolean preview) {
        LinearLayout bar=line(c,true),row=line(c,false);
        int color=background(c,p), ink=Color.luminance(color)>.35f?0xff221e29:WHITE;
        int accent=ink==WHITE?PINK:0xffa5124c;
        android.graphics.drawable.GradientDrawable surface=bg(c,color,floating&&frame>=0?radius(height(p)):32);
        surface.setStroke(1,ink==WHITE?0x40ffffff:0x24000000);
        bar.setBackground(surface);if(floating)bar.setClipToOutline(true);
        bar.setAlpha(opacity/100f);
        boolean haveSong=p!=null&&p.track!=null,room=haveSong&&p.inRoom();
        bar.addView(row,-1,dp(c,height()));
        // Equal side columns anchor the pause button even when the title is short,
        // the recording is missing or the overlay adds a close button.
        LinearLayout title=line(c,true);
        title.setGravity(Gravity.CENTER);
        title.setPadding(dp(c,12),0,0,0);
        title.setTag("grip");
        TextView name=text(c,haveSong?p.track.title:"Snow",size+12,ink);
        name.setGravity(Gravity.CENTER);
        name.setTypeface(Typeface.DEFAULT_BOLD);
        name.setIncludeFontPadding(false);
        title.addView(name);
        if(size>0&&!room){
            TextView artist=text(c,haveSong?p.track.artist:"Wave",size+10,ink==WHITE?0xffbcb9c7:0xff534a59);
            artist.setGravity(Gravity.CENTER);
            artist.setIncludeFontPadding(false);
            title.addView(artist);
        }
        if(!preview&&room)title.setOnClickListener(v->p.openRoom());
        if(!preview&&!floating&&!room&&c instanceof Home){
            title.setOnClickListener(v->((Home)c).sleeve.expand());
            title.setOnLongClickListener(v->{p.stopSelf();return true;});
        }
        row.addView(title,new LinearLayout.LayoutParams(0,-1,1));
        icon(row,"previous",R.drawable.previous,t(R.string.back),()->p.move(-1),ink,false,preview);
        boolean playing=p==null||p.playing;
        icon(row,"toggle",playing?R.drawable.pause:R.drawable.play,t(playing?R.string.pause:R.string.play),
            ()->p.toggle(),ink,true,preview);
        icon(row,"next",R.drawable.next,t(R.string.next_song),()->p.move(1),ink,false,preview);
        LinearLayout actions=line(c,false);
        actions.setGravity(Gravity.CENTER);
        actions.setPadding(0,0,dp(c,floating?4:12),0);
        row.addView(actions,new LinearLayout.LayoutParams(0,-1,1));
        boolean liked=haveSong&&p.liked();
        if(!haveSong||p.track.file!=null)icon(actions,"heart",liked?R.drawable.liked:R.drawable.heart,
            t(liked?R.string.unlike:R.string.like),()->p.favorite(),liked?accent:ink,false,preview);
        if(floating)icon(actions,"hide",R.drawable.close,t(R.string.hide_capsule),()->{
            prefs.edit().remove("overlay").apply();
            p.overlay();
        },ink,false,preview);
        if(room){
            TextView badge=text(c,t(R.string.room),11,accent);
            badge.setGravity(Gravity.CENTER_HORIZONTAL|Gravity.TOP);
            badge.setIncludeFontPadding(false);
            badge.setTypeface(Typeface.DEFAULT_BOLD);
            badge.setTag("room");
            if(!preview)badge.setOnClickListener(v->p.openRoom());
            bar.addView(badge,-1,dp(c,18));
        }
        return bar;
    }

    // The full transport stays available on tap. Keep this view independent
    // of the activity so the player service can also show it in the background.
    View compact(Context c,Player p,boolean preview){
        if(composed()||layout>=4)return new Island(c,this,p,preview,false);
        int mode=design(),h=compactHeight();
        int fill=theme!=0?background(c,p):mode==1?0xff141418:mode==2?0xff09090c:0xff19171d;
        int ink=Color.luminance(fill)>.35f?0xff211d27:WHITE;
        int accent=ink==WHITE?PINK:0xffa5124c;
        LinearLayout row=line(c,false);
        row.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
        android.graphics.drawable.GradientDrawable surface=bg(c,fill,radius(h));
        surface.setStroke(Math.max(1,dp(c,1)/2),ink==WHITE?0x38ffffff:0x24000000);
        row.setBackground(surface);row.setClipToOutline(true);
        row.setAlpha(opacity/100f);
        boolean playing=p==null||p.playing;
        Maps.Track track=p==null?null:p.track;
        FrameLayout grip=new FrameLayout(c);
        grip.setTag("grip");
        grip.setContentDescription(track==null?t(R.string.capsule):track.title);
        View detail=new View(c){
            final Paint brush=new Paint(Paint.ANTI_ALIAS_FLAG);
            final int[] levels={4,9,15,7,11,5,8,3};
            protected void onDraw(Canvas canvas){
                float scale=getHeight()/32f;
                canvas.save();canvas.scale(scale,scale);
                float cx=mode==1?25:16;
                if(mode!=2){
                    brush.setStyle(Paint.Style.FILL);brush.setColor(0xff08080b);
                    canvas.drawCircle(cx,16,12,brush);
                    brush.setStyle(Paint.Style.STROKE);brush.setStrokeWidth(.55f);
                    brush.setColor(0xff514d59);
                    for(float r=6;r<=12;r+=1.35f)canvas.drawCircle(cx,16,r,brush);
                    brush.setStyle(Paint.Style.FILL);brush.setColor(accent);canvas.drawCircle(cx,16,4,brush);
                    if(mode==3){
                        brush.setStyle(Paint.Style.STROKE);brush.setStrokeWidth(1.45f);
                        float fraction=preview ? .36f : p.duration()>0 ? Math.min(1f,(float)p.position()/p.duration()) : 0;
                        canvas.drawArc(3,3,29,29,-90,360*fraction,false,brush);
                    }
                }
                brush.setStyle(Paint.Style.FILL);
                int count=mode==3?5:8;
                float start=mode==1?42:mode==2?33:32;
                long step=android.os.SystemClock.uptimeMillis()/150;
                for(int i=0;i<count;i++){
                    float a=playing?levels[(i+(preview?0:(int)(step%8)))%8]/2f:1.5f;
                    brush.setColor(i<count/2?accent:ink);brush.setAlpha(i<count/2?255:174);
                    float x=start+i*2.85f;
                    canvas.drawRoundRect(x,16-a,x+1.55f,16+a,1,1,brush);
                }
                if(mode==1){brush.setColor(ink);brush.setAlpha(50);canvas.drawRect(67,9,67.6f,23,brush);}
                canvas.restore();
                if(!preview&&playing&&isShown())postInvalidateDelayed(150);
            }
        };
        grip.addView(detail,-1,-1);
        ImageView art=new ImageView(c){
            final Path mask=new Path();
            protected void onSizeChanged(int w,int h,int oldW,int oldH){
                super.onSizeChanged(w,h,oldW,oldH);
                mask.reset();
                float radius=mode==3?w*.5f:w*.14f;
                mask.addRoundRect(0,0,w,h,radius,radius,Path.Direction.CW);
            }
            public void draw(Canvas canvas){
                canvas.save();canvas.clipPath(mask);super.draw(canvas);canvas.restore();
            }
        };
        art.setScaleType(ImageView.ScaleType.CENTER_CROP);
        int edge=dp(c,mode==3?h*3/8:h*2/3);
        art.setBackgroundColor(0xff34313b);
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(edge,edge,Gravity.LEFT|Gravity.CENTER_VERTICAL);
        lp.leftMargin=(dp(c,h)-edge)/2;
        grip.addView(art,lp);
        if(track==null)art.setImageResource(R.drawable.absolute);
        else MapArt.bindIsland(art,track);
        if(!preview){
            grip.setOnClickListener(v->p.expandIsland());
            grip.setOnLongClickListener(v->{p.fullIsland();return true;});
        }
        row.addView(grip,new LinearLayout.LayoutParams(0,-1,1));
        FrameLayout toggle=new FrameLayout(c);
        toggle.setTag("toggle");toggle.setContentDescription(t(playing?R.string.pause:R.string.play));
        ImageView glyph=new ImageView(c);
        glyph.setImageResource(playing?R.drawable.pause:R.drawable.play);
        glyph.setColorFilter(mode==2?fill:ink);
        if(mode==2)glyph.setBackground(bg(c,ink,h));
        int d=dp(c,h*2/3),pad=dp(c,h/8);
        glyph.setPadding(pad,pad,pad,pad);
        toggle.addView(glyph,new FrameLayout.LayoutParams(d,d,Gravity.CENTER));
        if(!preview)toggle.setOnClickListener(v->p.toggle());
        row.addView(toggle,dp(c,h),-1);
        return row;
    }

    // The same artwork, waveform and controls as the overlay, without opening a service window.
    void drag(View pill,WindowManager windows,WindowManager.LayoutParams params,View host) {
        View handle=pill.findViewWithTag("grip");
        handle.setContentDescription((handle.getContentDescription()!=null?handle.getContentDescription()+" · ":handle.isClickable()?t(R.string.room)+" · ":"")+t(R.string.drag));
        handle.setOnTouchListener(new View.OnTouchListener() {
            float x,y;
            int top;
            boolean moved;
            public boolean onTouch(View v,MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        x=e.getRawX(); y=e.getRawY(); top=params.y;moved=false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        if(!moved&&Math.hypot(e.getRawX()-x,e.getRawY()-y)<ViewConfiguration.get(v.getContext()).getScaledTouchSlop())return true;
                        moved=true;
                        params.y=clamp(top+Math.round(e.getRawY()-y),0,dp(v.getContext(),120));
                        if (host.isAttachedToWindow()) windows.updateViewLayout(host,params);
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if(!moved){if(e.getActionMasked()==MotionEvent.ACTION_UP){
                            if(e.getEventTime()-e.getDownTime()<ViewConfiguration.getLongPressTimeout()||!v.isLongClickable())v.performClick();
                            else v.performLongClick();
                        }return true;}
                        offset=Math.round(params.y/v.getResources().getDisplayMetrics().density);
                        save();
                        return true;
                    default: return false;
                }
            }
        });
    }

    static final class Options extends Dialog {
        private final Home home;
        private final Player player;
        private final Capsule style;
        private final LinearLayout body;
        private final FrameLayout preview;
        private final boolean narrow;
        private final TextView previewLabel;
        private TextView alpha,inset;
        private boolean openPreview;
        private int previewWidth,previewHeight;
        private static final int FULL=-1, WRAP=-2;
        private int px(int n){return dp(home,n);}
        Options(Home home,Player player) {
            super(home,android.R.style.Theme_Material_NoActionBar);
            this.home=home;
            this.player=player;
            style=new Capsule(home);
            narrow=home.getResources().getConfiguration().smallestScreenWidthDp<600;
            LinearLayout page=line(home,true);
            page.setBackground(home.design.surface());
            page.setGravity(Gravity.TOP);
            WaveUI.edge(getWindow());
            LinearLayout heading=WaveUI.header(home,this,t(R.string.capsule));
            TextView done=home.button(t(R.string.done),this::dismiss);
            done.setBackground(bg(home,0x24ff80ab,12));
            heading.addView(done,px(88),px(40));
            page.addView(heading,FULL,WRAP);
            LinearLayout columns=line(home,narrow);
            columns.setGravity(Gravity.TOP);
            columns.setPadding(0,px(2),0,0);
            page.addView(columns,new LinearLayout.LayoutParams(FULL,0,1));
            LinearLayout footer=line(home,true);
            LinearLayout left=new LinearLayout(home){
                @Override protected void onMeasure(int widthSpec,int heightSpec){
                    int width=MeasureSpec.getSize(widthSpec);
                    int height=MeasureSpec.getSize(heightSpec);
                    previewLabel.measure(MeasureSpec.makeMeasureSpec(width,MeasureSpec.EXACTLY),
                        MeasureSpec.makeMeasureSpec(0,MeasureSpec.UNSPECIFIED));
                    int clearance=previewLabel.getMeasuredHeight()+px(8)+footer.getPaddingBottom();
                    preview.getLayoutParams().height=Math.max(0,narrow?height-clearance:Math.min(width,height-2*clearance));
                    super.onMeasure(widthSpec,heightSpec);
                }
            };
            left.setOrientation(LinearLayout.VERTICAL);
            left.setGravity(Gravity.TOP|Gravity.CENTER_HORIZONTAL);
            columns.addView(left,narrow?new LinearLayout.LayoutParams(FULL,0,.32f):new LinearLayout.LayoutParams(0,FULL,.42f));
            columns.addView(new Space(home),narrow?1:px(24),narrow?px(8):1);
            preview=new FrameLayout(home){
                private final Path mask=new Path();
                @Override protected void onMeasure(int widthSpec,int heightSpec){
                    if(narrow){super.onMeasure(widthSpec,heightSpec);return;}
                    int side=Math.min(MeasureSpec.getSize(widthSpec),MeasureSpec.getSize(heightSpec));
                    int square=MeasureSpec.makeMeasureSpec(side,MeasureSpec.EXACTLY);
                    super.onMeasure(square,square);
                }
                @Override protected void onSizeChanged(int w,int h,int oldW,int oldH){
                    super.onSizeChanged(w,h,oldW,oldH);
                    int radius=px(narrow?16:24);
                    mask.reset();mask.addRoundRect(0,0,w,h,radius,radius,Path.Direction.CW);
                }
                @Override public void draw(Canvas canvas){
                    if(canvas.isHardwareAccelerated()){super.draw(canvas);return;}
                    int saved=canvas.save();canvas.clipPath(mask);super.draw(canvas);canvas.restoreToCount(saved);
                }
            };
            preview.setTag("island-preview");
            preview.setLayoutDirection(View.LAYOUT_DIRECTION_LTR);
            preview.setBackground(home.design.hero(true,0));

            preview.setOutlineProvider(new ViewOutlineProvider(){
                public void getOutline(View view,Outline out){out.setRoundRect(0,0,view.getWidth(),view.getHeight(),px(narrow?16:24));}
            });
            preview.setClipToOutline(true);
            preview.setContentDescription(t(R.string.island_controls));
            if(!narrow)left.addView(new Space(home),new LinearLayout.LayoutParams(FULL,0,1));
            left.addView(preview,FULL,WRAP);
            preview.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob)->positionPreview());
            preview.setOnClickListener(v->{openPreview=!openPreview;update();});
            previewLabel=home.button("",()->preview.performClick());
            previewLabel.setSingleLine(false);
            previewLabel.setTextSize(14);previewLabel.setTag("island-preview-action");
            previewLabel.setBackground(bg(home,0x13ff80ab,12));
            footer.setGravity(Gravity.TOP);
            left.addView(footer,new LinearLayout.LayoutParams(FULL,0,1));
            footer.addView(new Space(home),1,px(8));
            footer.addView(previewLabel,FULL,WRAP);
            ScrollView scroll=new ScrollView(home);
            scroll.setTag("island-settings-scroll");
            scroll.setVerticalScrollBarEnabled(false);
            body=line(home,true);body.setGravity(Gravity.TOP);
            if(android.os.Build.VERSION.SDK_INT>=29)getWindow().setNavigationBarContrastEnforced(false);
            scroll.setVerticalFadingEdgeEnabled(false);
            // Keep the viewport full height. Only the end of the list needs navigation clearance.
            page.setOnApplyWindowInsetsListener((view,insets)->{
                int gap=px(narrow?10:22);
                view.setPadding(gap+insets.getSystemWindowInsetLeft(),0,
                    gap+insets.getSystemWindowInsetRight(),0);
                heading.setPadding(0,insets.getSystemWindowInsetTop(),0,0);
                footer.setPadding(0,0,0,narrow?0:WaveUI.bottom(home,insets));
                body.setPadding(0,0,0,WaveUI.bottom(home,insets)+px(6));
                return insets;
            });
            scroll.addView(body,FULL,WRAP);
            columns.addView(scroll,narrow?new LinearLayout.LayoutParams(FULL,0,.68f):new LinearLayout.LayoutParams(0,FULL,.58f));
            setContentView(page);
            setOnDismissListener(d -> {
                home.options=null;
                home.overlayLabel();
                home.now();
            });
            build();
        }

        private TextView section(String name) {
            TextView label=text(home,name,narrow?13:15,WHITE);
            label.setTypeface(face(home,true));
            label.setPadding(px(3),px(16),0,px(7));
            body.addView(label,FULL,WRAP);
            return label;
        }
        private void positionPreview(){
            if(preview.getChildCount()==0||preview.getWidth()==0)return;
            View island=preview.getChildAt(0);
            float room=preview.getWidth()-px(narrow?8:24);
            float scale=Math.min(1.75f,Math.min(room/previewWidth,(preview.getHeight()-px(8))/(float)previewHeight));
            island.setPivotX(0);island.setPivotY(0);
            island.setScaleX(scale);island.setScaleY(scale);
            island.setTranslationX((preview.getWidth()-previewWidth*scale)/2f);
            island.setTranslationY((preview.getHeight()-previewHeight*scale)/2f);
        }
        private void update(){
            preview.removeAllViews();
            boolean all=openPreview&&style.controls()==4;
            View island=!openPreview?style.compact(home,player,true):
                all?style.bar(home,player,true,true):new Island(home,style,player,true,true);
            previewWidth=px(!openPreview?style.compactWidth():all?style.width(true):style.openWidth());
            previewHeight=px(!openPreview?style.compactHeight():all?style.height(player):style.openHeight());
            preview.addView(island,previewWidth,previewHeight);
            refreshValues();
        }
        private void refreshValues(){
            style.save();
            preview.getChildAt(0).setAlpha(style.opacity/100f);
            positionPreview();
            previewLabel.setText(t(openPreview?R.string.capsule:R.string.island_controls)+"  ›");
            alpha.setText(t(R.string.opacity)+style.opacity+"%");
            inset.setText(t(R.string.offset)+style.offset+" dp");
        }
        interface Choice { void choose(int value); }
        private String partTag;
        private void choices(String[] names,int start,int chosen,Choice change) {
            int count=names.length;
            if(narrow&&count>2&&home.getResources().getConfiguration().screenWidthDp<96*count){
                int split=count==3&&names[0].length()>=names[2].length()?1:2;
                choices(java.util.Arrays.copyOfRange(names,0,split),start,chosen,change);
                choices(java.util.Arrays.copyOfRange(names,split,count),start+split,chosen,change);
                return;
            }
            LinearLayout row=line(home,false);
            for (int i=0;i<names.length;i++) {
                int k=i+start;
                TextView b=home.button(names[i],() -> change.choose(k));
                b.setTag(partTag==null?names[i]:partTag+k);
                b.setTextSize(narrow?13:14);
                b.setSingleLine(false);b.setMaxLines(names[i].contains(" ")?2:1);b.setPadding(px(3),0,px(3),0);
                b.setAutoSizeTextTypeUniformWithConfiguration(narrow?9:10,narrow?13:14,1,android.util.TypedValue.COMPLEX_UNIT_SP);
                WaveUI.select(b,k==chosen,11);
                LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(0,px(45),1);
                lp.setMargins(px(2),px(3),px(2),px(3));row.addView(b,lp);
            }
            body.addView(row,FULL,WRAP);
        }
        private void slider(int value,int min,int max,Choice change) {
            SeekBar slider=new SeekBar(home);
            slider.setMin(min);
            slider.setMax(max);
            slider.setProgress(value);
            slider.setProgressTintList(ColorStateList.valueOf(PINK));
            slider.setThumbTintList(ColorStateList.valueOf(PINK));
            slider.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
                public void onStartTrackingTouch(SeekBar s) {}
                public void onStopTrackingTouch(SeekBar s) {}
                public void onProgressChanged(SeekBar s,int n,boolean user) {
                    if (user) { change.choose(n); refreshValues(); }
                }
            });
            body.addView(slider,FULL,dp(home,40));
        }
        private void toggle(String label,boolean checked,Runnable action) {
            Switch s=new Switch(home);
            s.setText(label);
            s.setTag(label);
            s.setTextSize(narrow?12:14);s.setTypeface(face(home,true));s.setSingleLine(false);
            s.setPadding(px(10),px(6),px(8),px(6));s.setSwitchPadding(px(6));
            s.setBackground(bg(home,0x0dffffff,12));
            s.setTextColor(WHITE);
            s.setChecked(checked);
            s.setThumbTintList(ColorStateList.valueOf(checked ? PINK : MUTED));
            s.setTrackTintList(ColorStateList.valueOf(checked ? 0xff944669 : 0xff47454f));
            s.setOnClickListener(v -> action.run());
            s.setMinHeight(px(50));
            body.addView(s,FULL,WRAP);body.addView(new Space(home),1,px(6));
        }
        private void customize(){openPreview=false;build();}
        private void build() {
            body.removeAllViews();
            toggle(t(R.string.inside),!style.hidden,() -> { style.hidden=!style.hidden; build(); });
            toggle(t(R.string.floating),style.prefs.getBoolean("overlay",false)&&Settings.canDrawOverlays(home),() -> {
                if (!Settings.canDrawOverlays(home)) dismiss();
                home.toggleOverlay();
                if (isShowing()) build();
            });
            section(t(R.string.design));
            Choice appearance=n->{style.layout=n;openPreview=false;build();};
            choices(new String[]{t(R.string.island_wave),t(R.string.graphite),t(R.string.island_titleartist)},4,style.layout,appearance);
            choices(new String[]{t(R.string.island_title),t(R.string.cover_mode)},7,style.layout,appearance);
            choices(new String[]{t(R.string.island_auto),"Desktop","Classic","Vinyl"},0,style.layout,appearance);
            String off=t(R.string.part_off);
            section(t(R.string.part_frame));
            choices(new String[]{t(R.string.capsule),t(R.string.part_round),t(R.string.part_rect)},0,style.shape(),n->{style.frame=n;customize();});
            section(t(R.string.part_background));
            choices(new String[]{t(R.string.theme),t(R.string.part_fade),t(R.string.part_full)},0,style.backgroundMode(),n->{style.backdrop=n;customize();});
            section(t(R.string.part_preview));
            choices(new String[]{off,t(R.string.cover_mode),t(R.string.part_record)},0,style.previewMode(),n->{style.jacket=n;customize();});
            section(t(R.string.island_wave));
            choices(new String[]{off,t(R.string.island_still),t(R.string.island_progress),t(R.string.spectrum_mode)},0,style.waveMode(),n->{style.wave=n;customize();});
            section(t(R.string.part_text));partTag="part-text-";
            choices(new String[]{off,t(R.string.island_title),t(R.string.island_titleartist)},0,style.textMode(),n->{style.labels=n;customize();});
            partTag=null;section(t(R.string.part_mono));
            Choice finish=n->{style.finish=n;customize();};
            choices(new String[]{off,t(R.string.island_auto)},0,Math.max(0,style.finish),finish);
            choices(new String[]{"Desktop","Classic","Vinyl"},2,style.finish,finish);
            body.addView(home.button(t(R.string.part_restore),()->{style.clearParts();customize();}),FULL,WRAP);
            section(t(R.string.island_controls));
            Choice controls=n->{style.transport=n;openPreview=true;build();};
            choices(new String[]{t(R.string.island_auto),t(R.string.center),t(R.string.right)},0,style.transport,controls);
            choices(new String[]{t(R.string.graphite),t(R.string.island_full)},3,style.transport,controls);
            section(t(R.string.size));
            choices(new String[]{t(R.string.small),t(R.string.normal),t(R.string.large)},0,style.size,n -> { style.size=n; build(); });
            section(t(R.string.theme));
            Choice set=n -> { style.theme=n; build(); };
            choices(new String[]{t(R.string.graphite),t(R.string.light),t(R.string.midnight),t(R.string.sakura)},0,style.theme,set);
            body.addView(new Space(home),FULL,dp(home,5));
            choices(new String[]{t(R.string.system),t(R.string.cover),t(R.string.custom)},4,style.theme,set);
            if (style.theme==5) {
                TextView hint=section(t(R.string.tint_hint));
                hint.setSingleLine(false);
            }
            if (style.theme==6) {
                EditText color=new EditText(home);
                color.setSingleLine();
                color.setHint("#584873");
                color.setText(String.format(Locale.ROOT,"#%06X",style.custom & 0xffffff));
                color.setFilters(new InputFilter[]{new InputFilter.LengthFilter(7)});
                color.addTextChangedListener(new TextWatcher(){
                    public void beforeTextChanged(CharSequence s,int a,int b,int c) {}
                    public void onTextChanged(CharSequence s,int a,int b,int c) {
                        String hex=s.toString().replaceFirst("^#","");
                        if (hex.matches("[0-9a-fA-F]{6}")) {
                            style.custom=Color.parseColor("#"+hex);
                            update();
                        }
                    }
                    public void afterTextChanged(Editable s) {}
                });
                body.addView(color,FULL,WRAP);
            }
            alpha=section("");
            slider(style.opacity,40,100,n -> style.opacity=n);
            inset=section("");
            slider(style.offset,0,120,n -> style.offset=n);
            TextView help=section(t(style.composed()||style.layout>=4?R.string.island_help:R.string.drag_help));
            help.setSingleLine(false);help.setTextColor(MUTED);help.setTypeface(face(home,false));
            body.addView(home.button(t(R.string.reset),() -> {
                style.hidden=false; style.size=1; style.offset=8;
                style.clearParts();style.layout=4; style.motion=1; style.transport=0; openPreview=false; style.theme=0; style.opacity=100; style.custom=0xff584873;
                style.prefs.edit().remove("overlay").apply();
                build();
            }),FULL,WRAP);
            update();
        }
    }
}
