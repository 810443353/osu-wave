package com.tohrumeow.osuwave.preview;

import android.app.Dialog;
import android.graphics.*;
import android.graphics.drawable.*;
import android.view.*;
import android.widget.*;
import java.util.List;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

final class WaveUI {
    // Tile the same bundled paper for panels, buttons and selected rows.
    static Drawable graphite(android.content.Context c,int radius,int tint,int edge){
        float[] corners=new float[8];
        java.util.Arrays.fill(corners,dp(c,radius));
        ShapeDrawable paper=new ShapeDrawable(new android.graphics.drawable.shapes.RoundRectShape(corners,null,null));
        Bitmap tile=((BitmapDrawable)c.getDrawable(R.drawable.pc_paper)).getBitmap();
        paper.getPaint().setShader(new BitmapShader(tile,Shader.TileMode.REPEAT,Shader.TileMode.REPEAT));
        paper.setColorFilter(new PorterDuffColorFilter(tint,PorterDuff.Mode.SCREEN));
        GradientDrawable outline=bg(c,Color.TRANSPARENT,radius);
        outline.setStroke(dp(c,1),edge);
        int round=dp(c,radius);
        return new LayerDrawable(new Drawable[]{paper,outline}){
            @Override public int getOpacity(){return PixelFormat.TRANSLUCENT;}
            @Override public void getOutline(Outline out){out.setRoundRect(getBounds(),round);}
        };
    }
    static void rounded(View view,Drawable surface){
        view.setBackground(surface);
        view.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
        view.setClipToOutline(true);
    }
    static Drawable panel(android.content.Context c,int radius){
        return graphite(c,radius,0xff0a090e,0x24ffffff);
    }
    static Drawable choice(android.content.Context c,boolean on,int radius){
        return on?graphite(c,radius,0xff323237,Color.WHITE):graphite(c,radius,0xff101014,0x16ffffff);
    }
    static void select(TextView button,boolean active,int radius){
        button.setSelected(active);
        button.setTextColor(active?Color.WHITE:WHITE);
        rounded(button,new RippleDrawable(android.content.res.ColorStateList.valueOf(0x20ffffff),
            choice(button.getContext(),active,radius),null));
    }
    // A deterministic record sleeve for tracks without a local image. No network lookups.
    private static final int[] JACKETS={R.drawable.jacket0,R.drawable.jacket1,R.drawable.jacket2,R.drawable.jacket3,R.drawable.jacket4,
        R.drawable.jacket5,R.drawable.jacket6,R.drawable.jacket7,R.drawable.jacket8,R.drawable.jacket9};
    static int jacket(String name){
        int n=0;
        if(name!=null)for(int i=0;i<name.length();i++)n=(n*31+name.charAt(i))%10;
        return JACKETS[n];
    }
    // Some tablet taskbars report transient zero insets while still covering the controls.
    static void edge(Window window){
        window.setStatusBarColor(Color.TRANSPARENT);window.setNavigationBarColor(Color.TRANSPARENT);
        window.getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_LAYOUT_STABLE|View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN|View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }
    static int bottom(Home h,WindowInsets i){
        return Math.max(i.getSystemWindowInsetBottom(),i.getStableInsetBottom());
    }
    static void insets(Home h,View v,int max,int gap){insets(h,v,max,gap,48);}
    static void insets(Home h,View v,int max,int gap,int top){
        int side=Math.max(dp(h,gap),(h.getResources().getDisplayMetrics().widthPixels-dp(h,max))/2);
        v.setPadding(side,dp(h,Math.min(top,12)),side,dp(h,16));
        v.setOnApplyWindowInsetsListener((view,i)->{
            int inset=Math.max(dp(h,gap),(h.getResources().getDisplayMetrics().widthPixels-dp(h,max))/2);
            view.setPadding(inset+i.getSystemWindowInsetLeft(),Math.max(dp(h,top),dp(h,4)+i.getSystemWindowInsetTop()),
                inset+i.getSystemWindowInsetRight(),Math.max(dp(h,38),bottom(h,i)));return i;
        });
    }
    static Drawable glyph(Home h,int id,int size,int color){
        Drawable d=h.getDrawable(id).mutate();
        d.setTint(color);d.setBounds(0,0,dp(h,size),dp(h,size));return d;
    }
    static ImageButton icon(Home h,int id,int size,int ink,String label,Runnable task){
        ImageButton b=new ImageButton(h){
            @Override protected void onSizeChanged(int w,int height,int oldW,int oldH){
                int x=Math.max(0,(w-dp(h,size))/2),y=Math.max(0,(height-dp(h,size))/2);
                setPadding(x,y,x,y);super.onSizeChanged(w,height,oldW,oldH);
            }
        };
        b.setBackground(null);b.setScaleType(ImageView.ScaleType.FIT_CENTER);
        b.setImageResource(id);b.setColorFilter(ink);b.setContentDescription(label);
        b.setOnClickListener(v->task.run());return b;
    }
    static TextView brand(Home h){
        TextView logo=text(h,"osu!wave",24,WHITE);
        logo.setTypeface(face(h,true));logo.setLetterSpacing(-1.1f/24);
        Drawable disc=h.getDrawable(R.drawable.wave_logo);disc.setBounds(0,0,dp(h,32),dp(h,32));
        logo.setCompoundDrawables(disc,null,null,null);logo.setCompoundDrawablePadding(dp(h,8));
        return logo;
    }
    // The transparent margins belong to the CSS shadows, outside the visible deck.
    static int deckWidth(Home h,int side){return h.design.desktop()?side*467/320:side*348/246;}
    static FrameLayout.LayoutParams plateSize(Home h,int side){
        boolean pc=h.design.desktop();
        return new FrameLayout.LayoutParams(pc?side*547/320:side*428/246,pc?side*400/320:side*326/246,Gravity.CENTER);
    }
    static boolean originalCover(Home h){
        return h.getSharedPreferences("wave",0).getBoolean("originalCover",false);
    }
    // Size the actual outline to the image, without letterbox bars.
    static final class PlayerCover extends ImageView {
        private final boolean fixedJacket;
        PlayerCover(Home h){this(h,false);}
        PlayerCover(Home h,boolean fixedJacket){super(h);this.fixedJacket=fixedJacket;}
        // Shadows may overflow the deck. A center-cropped bitmap must never do so.
        @Override protected void onDraw(Canvas canvas){
            int save=canvas.save();
            canvas.clipRect(0,0,getWidth(),getHeight());
            super.onDraw(canvas);
            canvas.restoreToCount(save);
        }
        void fit(boolean original,int side){
            setScaleType(original?ScaleType.FIT_CENTER:ScaleType.CENTER_CROP);
            int size=original?ViewGroup.LayoutParams.WRAP_CONTENT:side;
            setLayoutParams(new FrameLayout.LayoutParams(size,size,original?Gravity.CENTER:Gravity.START|Gravity.CENTER_VERTICAL));
        }
        @Override protected void onMeasure(int w,int h){
            Drawable art=getDrawable();
            if(getScaleType()!=ScaleType.FIT_CENTER||art==null||art.getIntrinsicWidth()<1||art.getIntrinsicHeight()<1){
                super.onMeasure(w,h);return;
            }
            int width=art.getIntrinsicWidth(),height=art.getIntrinsicHeight();
            float k=Math.min(MeasureSpec.getSize(w)/(float)width,MeasureSpec.getSize(h)/(float)height);
            setMeasuredDimension(Math.max(1,Math.round(width*k)),Math.max(1,Math.round(height*k)));
        }
    }
    static void styleDeck(Home h,FrameLayout deck,ImageView cover,int side){
        boolean pc=h.design.desktop();
        ImageView plate=(ImageView)deck.getChildAt(0);
        boolean original=cover instanceof PlayerCover&&!((PlayerCover)cover).fixedJacket&&originalCover(h);
        if(cover instanceof PlayerCover)((PlayerCover)cover).fit(original,side);
        plate.setVisibility(original?View.GONE:View.VISIBLE);
        plate.setImageResource(pc?R.drawable.pc_record:R.drawable.record_base);
        plate.setLayoutParams(plateSize(h,side));
        int style=h.design.variant(),radius=style==2?22:pc||h.design.vinyl()?3:5;
        cover.setBackground(bg(h,PANEL,radius));
        android.graphics.drawable.Drawable gloss=h.getDrawable(pc?R.drawable.pc_gloss:R.drawable.jacket_gloss);
        if(style==1){
            GradientDrawable stroke=bg(h,0,radius);stroke.setStroke(dp(h,2),PINK);
            gloss=new android.graphics.drawable.LayerDrawable(new android.graphics.drawable.Drawable[]{gloss,stroke});
        }
        cover.setForeground(original?null:gloss);cover.setElevation(dp(h,style==2?10:0));
    }
    static FrameLayout deck(Home h,ImageView cover,int side){
        FrameLayout deck=new FrameLayout(h);deck.setClipChildren(false);
        ImageView plate=new ImageView(h);
        plate.setScaleType(ImageView.ScaleType.FIT_XY);
        deck.addView(plate);
        cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
        cover.setClipToOutline(true);
        deck.addView(cover,side,side);
        styleDeck(h,deck,cover,side);
        return deck;
    }
    static void tab(Home h,TextView v,boolean active,boolean full){
        v.setTextColor(active?PINK:h.design.muted());v.setSelected(active);
        GradientDrawable bar=bg(h,active?PINK:0x15ffffff,0);
        int width=full||!active?-1:Math.round(android.text.Layout.getDesiredWidth(v.getText(),v.getPaint()));
        android.graphics.drawable.LayerDrawable layer=new LayerDrawable(new Drawable[]{bar});
        layer.setLayerSize(0,width,dp(h,active?2:1));
        layer.setLayerGravity(0,Gravity.BOTTOM|(full||!active?Gravity.FILL_HORIZONTAL:v.getGravity()&Gravity.HORIZONTAL_GRAVITY_MASK));
        v.setBackground(layer);
    }
    static LinearLayout field(Home h,EditText search,Runnable filter){
        search(h,search);LinearLayout box=line(h,false);
        box.setBackground(search.getBackground());search.setBackground(null);
        box.addView(search,new LinearLayout.LayoutParams(0,-1,1));
        box.addView(icon(h,R.drawable.glyph_sliders,18,h.design.muted(),t(R.string.search),filter),dp(h,45),-1);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,dp(h,45));
        lp.setMargins(0,dp(h,15),0,dp(h,9));box.setLayoutParams(lp);
        return box;
    }
    static LinearLayout header(Home h,Dialog d,String title){
        LinearLayout row=line(h,false);
        ImageButton back=icon(h,R.drawable.glyph_back,23,WHITE,t(R.string.back),d::dismiss);
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(dp(h,44),dp(h,54));
        lp.leftMargin=-dp(h,10);row.addView(back,lp);
        TextView heading=text(h,title,19,WHITE);heading.setTypeface(face(h,true));heading.setLetterSpacing(-.7f/19);
        heading.setSingleLine(false);row.addView(heading,stretch());
        return row;
    }
    static void search(Home h,EditText search){
        GradientDrawable g=bg(h,0x09ffffff,13);
        g.setStroke(dp(h,1),0x15ffffff);search.setBackground(g);
        search.setPadding(dp(h,12),0,dp(h,12),0);search.setTextSize(14);
        search.setTypeface(face(h,false));search.setTextColor(WHITE);search.setHintTextColor(h.design.muted());
        search.setCompoundDrawables(glyph(h,R.drawable.glyph_search,19,h.design.muted()),null,null,null);
        search.setCompoundDrawablePadding(dp(h,12));
    }
    static void styleRow(Home h,TextView row,int icon,boolean primary){
        row.setCompoundDrawablesWithIntrinsicBounds(icon,0,R.drawable.wave_forward_arrow,0);
        row.setCompoundDrawablePadding(dp(h,14));
        row.setPadding(dp(h,16),dp(h,10),dp(h,14),dp(h,10));
        row.setMinHeight(dp(h,60));row.setTextSize(15);row.setTextColor(WHITE);
        row.setGravity(Gravity.CENTER_VERTICAL);row.setSingleLine(false);
        select(row,primary,15);
    }
    static void choices(Home h,String title,List<String> items,java.util.function.IntConsumer onSelect){
        choices(h,title,items,onSelect,0);
    }
    static void choices(Home h,String title,List<String> items,java.util.function.IntConsumer onSelect,int keepOpenBefore){
        options(h,title,items,onSelect,keepOpenBefore,-1,null);
    }
    static void options(Home h,String title,List<String> items,java.util.function.IntConsumer onSelect,int keepOpenBefore,int selected,int[] icons){
        Dialog d=new Dialog(h,android.R.style.Theme_Material_NoActionBar);
        LinearLayout body=line(h,true);body.setBackground(h.design.surface());insets(h,body,600,18);
        body.addView(header(h,d,title),-1,-2);
        ListView list=new ListView(h);list.setDivider(new ColorDrawable(Color.TRANSPARENT));list.setDividerHeight(dp(h,10));
        list.setPadding(0,dp(h,6),0,dp(h,16));list.setVerticalScrollBarEnabled(false);
        list.setAdapter(new BaseAdapter(){
            public int getCount(){return items.size();}
            public String getItem(int i){return items.get(i);}
            public long getItemId(int i){return i;}
            public View getView(int i,View recycled,ViewGroup parent){
                TextView row=(TextView)recycled;
                if(row==null){
                    row=h.button("",null);styleRow(h,row,R.drawable.wave_tracks,false);
                    row.setLayoutParams(new AbsListView.LayoutParams(-1,-2));
                }
                boolean active=i==selected;
                int icon=icons!=null&&i<icons.length?icons[i]:R.drawable.glyph_playlists;
                styleRow(h,row,icon,active);
                row.setCompoundDrawables(glyph(h,icon,21,WHITE),null,
                    glyph(h,active?R.drawable.glyph_check:R.drawable.glyph_right,18,active?PINK:MUTED),null);
                row.setSelected(active);row.setText(getItem(i));return row;
            }
        });
        list.setOnItemClickListener((v,row,i,id)->{if(i>=keepOpenBefore)d.dismiss();onSelect.accept(i);});
        body.addView(list,-1,-1);d.setContentView(body);d.show();
    }
    static void account(Home h,String username,int id,java.util.function.IntConsumer onSelect){
        menu(h,username,id,java.util.Arrays.asList(t(R.string.visit),t(R.string.pc_profile),t(R.string.sign_out)),
            java.util.Arrays.asList(()->onSelect.accept(0),()->onSelect.accept(1),()->onSelect.accept(2)),true);
    }
    static Dialog hub(Home h,String username,int id,List<String> options,List<Runnable> actions){
        return menu(h,username,id,options,actions,false);
    }
    private static Dialog menu(Home h,String username,int id,List<String> options,List<Runnable> actions,boolean account){
        Dialog d=new Dialog(h,android.R.style.Theme_Material_NoActionBar);
        ScrollView scroll=new ScrollView(h);scroll.setBackground(h.design.surface());
        edge(d.getWindow());
        scroll.setVerticalScrollBarEnabled(false);scroll.setFillViewport(!account);
        scroll.setOnApplyWindowInsetsListener((v,i)->{
            int side=dp(h,h.tablet==null?16:24);
            v.setPadding(side+i.getSystemWindowInsetLeft(),i.getSystemWindowInsetTop(),
                side+i.getSystemWindowInsetRight(),bottom(h,i));
            return i;
        });
        LinearLayout body=line(h,true);body.setGravity(Gravity.TOP);scroll.addView(body);
        body.addView(header(h,d,account?t(R.string.wave_profile):"osu!wave Connect"),-1,-2);
        if(id>0){
            LinearLayout profile=line(h,false);profile.setPadding(0,dp(h,6),0,dp(h,7));
            ImageView avatar=new ImageView(h);
            MapArt.avatar(avatar,((Library)h.getApplication()).login.profile());
            if(!account)avatar.setOnClickListener(v->{d.dismiss();h.account();});
            profile.addView(avatar,dp(h,46),dp(h,46));
            LinearLayout name=labels(h,username,"osu!  ·  #"+id);name.setPadding(dp(h,14),0,0,0);
            ((TextView)name.getChildAt(0)).setTextSize(19);profile.addView(name,stretch());body.addView(profile,-1,-2);
        }
        if(!account&&options.contains(t(R.string.pc_qr))){
            TextView guide=text(h,t(R.string.connect_hint),13,MUTED);guide.setSingleLine(false);
            guide.setLineSpacing(dp(h,3),1);guide.setPadding(0,dp(h,12),0,dp(h,6));body.addView(guide,-1,-2);
        }
        for(int i=0;i<options.size();i++){
            String name=options.get(i);Runnable tap=actions.get(i);
            boolean cloud=name.equals(t(R.string.cloud_music));
            int icon=cloud||name.equals(t(R.string.pc_restore))?R.drawable.wave_cloud:
                name.equals(t(R.string.visit))?R.drawable.wave_user:
                name.equals(t(R.string.sign_out))?R.drawable.wave_back_arrow:
                name.equals(t(R.string.pc_discover))?R.drawable.wave_discover:
                name.equals(t(R.string.pc_profile))?R.drawable.wave_tracks:
                name.equals(t(R.string.sign_in))?R.drawable.wave_user:
                name.equals(t(R.string.pc_forget))?R.drawable.wave_more:
                name.equals(t(R.string.pc_qr))?R.drawable.scan_badge:R.drawable.wave_computer;
            TextView row=h.button(name,()->{d.dismiss();tap.run();});
            styleRow(h,row,icon,i==0);
            row.setMinHeight(dp(h,48));
            row.setPadding(dp(h,13),dp(h,4),dp(h,12),dp(h,4));
            row.setTextSize(14);
            row.setSingleLine(false);
            LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);
            if(!account){
                if(h.tablet!=null)row.setTextSize(16);
                body.addView(new Space(h),new LinearLayout.LayoutParams(-1,0,1));
            }
            lp.topMargin=dp(h,h.tablet==null?6:10);body.addView(row,lp);
        }
        if(!account){
            body.addView(new Space(h),new LinearLayout.LayoutParams(-1,0,1));
            TextView note=text(h,t(R.string.cloud_terms),h.tablet==null?12:14,MUTED);note.setSingleLine(false);
            note.setLineSpacing(dp(h,1),1);note.setPadding(0,dp(h,10),0,dp(h,6));body.addView(note,-1,-2);
        }
        if(!account&&h.tablet!=null)body.addView(h.tabletMini(d::dismiss),-1,-2);
        d.setContentView(scroll);d.show();return d;
    }
}
