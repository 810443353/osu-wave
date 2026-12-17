package com.tohrumeow.osuwave.preview;

import static com.tohrumeow.osuwave.preview.Words.t;

import android.app.Dialog;
import android.content.*;
import android.content.res.*;
import android.graphics.*;
import android.graphics.drawable.ColorDrawable;
import android.provider.Settings;
import android.text.*;
import android.view.*;
import android.widget.*;
import java.util.Locale;
import static com.tohrumeow.osuwave.preview.Home.*;

final class Capsule {
    private static final int PINK=0xffff80ab, WHITE=0xfff7f6f7, MUTED=0xffb5b3be;
    private final SharedPreferences prefs;
    int size,theme,position,offset,opacity,custom;
    boolean hidden;

    Capsule(Context c) {
        prefs = c.getSharedPreferences("wave",0);
        size = clamp(prefs.getInt("pillSize",1),0,2);
        position = clamp(prefs.getInt("pillPosition",50),0,100);
        offset = clamp(prefs.getInt("pillOffset",8),0,120);
        opacity = clamp(prefs.getInt("pillOpacity",100),40,100);
        theme = clamp(prefs.getInt("pillTheme",0),0,6);
        custom = prefs.getInt("pillColor",0xff584873);
        hidden = prefs.getBoolean("pillHidden",false);
    }
    void save() {
        prefs.edit().putInt("pillSize",size).putInt("pillPosition",position).putInt("pillOffset",offset)
            .putInt("pillOpacity",opacity).putInt("pillTheme",theme).putInt("pillColor",custom)
            .putBoolean("pillHidden",hidden).apply();
    }
    private static int clamp(int x,int min,int max) { return Math.min(max,Math.max(min,x)); }
    int width() { return new int[]{286,364,420}[size]; }
    int height() { return new int[]{44,54,66}[size]; }
    private int background(Context c,Player p) {
        int graphite=0xff29272f, light=0xfff3eff6;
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

    private void icon(LinearLayout bar,int res,String name,Runnable action,int ink,boolean primary,boolean preview) {
        Context c = bar.getContext();
        ImageButton b = new ImageButton(c);
        b.setImageResource(res);
        b.setContentDescription(name);
        b.setBackground(primary ? bg(c,ink==WHITE ? PINK : 0xff27212b,32) : null);
        b.setColorFilter(primary ? (ink==WHITE ? 0xff19191d : WHITE) : ink);
        if (!preview) b.setOnClickListener(v -> action.run());
        int side=dp(c,new int[]{36,41,48}[size]);
        bar.addView(b,side,side);
    }

    LinearLayout bar(Context c,Player p,boolean floating,boolean preview) {
        LinearLayout bar = line(c,false);
        int color=background(c,p), ink=Color.luminance(color)>.35f ? 0xff221e29 : WHITE;
        bar.setBackground(bg(c,color,36));
        bar.setAlpha(opacity/100f);
        int pad=dp(c,size==0 ? 3 : 6);
        bar.setPadding(pad,0,pad,0);
        icon(bar,R.drawable.previous,t(R.string.back),() -> p.move(-1),ink,false,preview);
        LinearLayout title = line(c,true);
        boolean haveSong = p!=null && p.track!=null;
        boolean room=haveSong&&p.inRoom(),guest=room&&p.guest!=null;
        TextView name = text(c,room?"Listening Room":haveSong ? p.track.title : "Snow",size+14,ink);
        name.setTypeface(Typeface.DEFAULT_BOLD);
        title.addView(name);
        if (size>0) title.addView(text(c,haveSong ? (room?p.track.title:p.track.artist) : "Wave",size+12,ink==WHITE ? 0xffd0cdd6 : 0xff514957));
        if(room&&!preview)title.setOnClickListener(v->p.openRoom());
        title.setPadding(pad,0,pad,0);
        bar.addView(title,stretch());
        boolean playing = p==null || p.playing;
        icon(bar,playing ? R.drawable.pause : R.drawable.play,playing ? t(R.string.pause) : t(R.string.play),
            () -> p.toggle(),ink,true,preview);
        icon(bar,R.drawable.next,t(R.string.next_song),() -> p.move(1),ink,false,preview);
        if(guest){bar.getChildAt(0).setVisibility(View.GONE);bar.getChildAt(3).setVisibility(View.GONE);}
        boolean liked=haveSong&&p.liked();
        icon(bar,liked?R.drawable.liked:R.drawable.heart,t(liked?R.string.unlike:R.string.like),
            ()->p.favorite(),liked?(ink==WHITE?PINK:0xffa5124c):ink,false,preview);
        bar.getChildAt(4).setTag("heart");
        if(haveSong&&p.track.file==null)bar.getChildAt(4).setVisibility(View.GONE);
        icon(bar,R.drawable.close,floating ? t(R.string.hide_capsule) : t(R.string.stop),() -> {
            if (floating) {
                prefs.edit().remove("overlay").apply();
                p.overlay();
            } else if(room)p.openRoom();
            else p.stopSelf();
        },ink,false,preview);
        if(room&&!floating)bar.getChildAt(5).setVisibility(View.GONE);
        return bar;
    }

    // Only the bar occupies a window outside the app. A rail is for in-app layout.
    View rail(Context c,Player p,boolean preview) {
        LinearLayout rail = line(c,false);
        View pill = bar(c,p,false,preview);
        rail.addView(pill,dp(c,width()),dp(c,height()));
        rail.addOnLayoutChangeListener((v,l,t,r,b,ol,ot,or,ob) -> {
            int w=Math.min(r-l,dp(c,width()));
            if (w<=0) return;
            LinearLayout.LayoutParams lp = (LinearLayout.LayoutParams)pill.getLayoutParams();
            int left=Math.round((r-l-w)*position/100f);
            if (lp.width!=w || lp.leftMargin!=left) {
                lp.width=w;
                lp.leftMargin=left;
                pill.setLayoutParams(lp);
            }
        });
        return rail;
    }

    void drag(View pill,WindowManager windows,WindowManager.LayoutParams params,int margin,int travel) {
        View handle=((LinearLayout)pill).getChildAt(1);
        handle.setContentDescription((handle.isClickable()?"Listening Room · ":"")+t(R.string.drag));
        handle.setOnTouchListener(new View.OnTouchListener() {
            float x,y;
            int left,top;
            boolean moved;
            public boolean onTouch(View v,MotionEvent e) {
                switch (e.getActionMasked()) {
                    case MotionEvent.ACTION_DOWN:
                        x=e.getRawX(); y=e.getRawY(); left=params.x; top=params.y;moved=false;
                        return true;
                    case MotionEvent.ACTION_MOVE:
                        if(!moved&&Math.hypot(e.getRawX()-x,e.getRawY()-y)<ViewConfiguration.get(v.getContext()).getScaledTouchSlop())return true;
                        moved=true;
                        params.x=clamp(left+Math.round(e.getRawX()-x),margin,margin+travel);
                        params.y=clamp(top+Math.round(e.getRawY()-y),0,dp(v.getContext(),120));
                        if (pill.isAttachedToWindow()) windows.updateViewLayout(pill,params);
                        return true;
                    case MotionEvent.ACTION_UP:
                    case MotionEvent.ACTION_CANCEL:
                        if(!moved){if(e.getActionMasked()==MotionEvent.ACTION_UP)v.performClick();return true;}
                        if (travel>0) position=Math.round((params.x-margin)*100f/travel);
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
        private final LinearLayout body,preview;
        private TextView align,alpha,inset;
        private static final int FULL=-1, WRAP=-2;
        Options(Home home,Player player) {
            super(home,android.R.style.Theme_Material_NoActionBar);
            this.home=home;
            this.player=player;
            style=new Capsule(home);
            getWindow().setBackgroundDrawable(new ColorDrawable(0xff141418));
            LinearLayout page=line(home,true);
            page.setGravity(Gravity.TOP);
            int side=Math.max(dp(home,18),(home.getResources().getDisplayMetrics().widthPixels-dp(home,540))/2);
            page.setPadding(side,dp(home,20),side,dp(home,8));
            LinearLayout heading=line(home,false);
            TextView label=text(home,t(R.string.capsule),24,WHITE);
            label.setTypeface(Typeface.DEFAULT_BOLD);
            heading.addView(label,stretch());
            heading.addView(home.button(t(R.string.done),this::dismiss),dp(home,80),WRAP);
            page.addView(heading,FULL,WRAP);
            preview=line(home,true);
            page.addView(preview,FULL,dp(home,80));
            ScrollView scroll=new ScrollView(home);
            body=line(home,true);
            scroll.addView(body,FULL,WRAP);
            page.addView(scroll,new LinearLayout.LayoutParams(FULL,0,1));
            setContentView(page);
            setOnDismissListener(d -> {
                home.options=null;
                home.overlayLabel();
                home.now();
            });
            build();
        }

        private TextView section(String name) {
            TextView t=text(home,name,14,MUTED);
            t.setPadding(0,dp(home,12),0,dp(home,6));
            body.addView(t,FULL,WRAP);
            return t;
        }
        private void update() {
            style.save();
            preview.removeAllViews();
            preview.addView(style.rail(home,player,true),FULL,dp(home,style.height()));
            align.setText(t(R.string.position)+style.position+"%");
            alpha.setText(t(R.string.opacity)+style.opacity+"%");
            inset.setText(t(R.string.offset)+style.offset+" dp");
        }
        interface Choice { void choose(int value); }
        private void choices(String[] names,int start,int selected,Choice change) {
            LinearLayout row=line(home,false);
            row.setBackground(bg(home,0xff212127,14));
            for (int i=0;i<names.length;i++) {
                int k=i+start;
                TextView b=home.button(names[i],() -> change.choose(k));
                b.setTag(names[i]);
                b.setTextSize(13);
                b.setTextColor(k==selected ? 0xff211821 : WHITE);
                if (k==selected) b.setBackground(bg(home,PINK,14));
                row.addView(b,stretch());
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
                    if (user) { change.choose(n); update(); }
                }
            });
            body.addView(slider,FULL,dp(home,40));
        }
        private void toggle(String label,boolean checked,Runnable action) {
            Switch s=new Switch(home);
            s.setText(label);
            s.setTag(label);
            s.setTextSize(15);
            s.setTextColor(WHITE);
            s.setChecked(checked);
            s.setThumbTintList(ColorStateList.valueOf(checked ? PINK : MUTED));
            s.setTrackTintList(ColorStateList.valueOf(checked ? 0xff944669 : 0xff47454f));
            s.setOnClickListener(v -> action.run());
            body.addView(s,FULL,dp(home,46));
        }
        private void build() {
            body.removeAllViews();
            toggle(t(R.string.inside),!style.hidden,() -> { style.hidden=!style.hidden; build(); });
            toggle(t(R.string.floating),style.prefs.getBoolean("overlay",false)&&Settings.canDrawOverlays(home),() -> {
                if (!Settings.canDrawOverlays(home)) dismiss();
                home.toggleOverlay();
                if (isShowing()) build();
            });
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
            align=section("");
            choices(new String[]{t(R.string.left),t(R.string.center),t(R.string.right)},0,style.position%50==0 ? style.position/50 : -1,
                n -> { style.position=n*50; build(); });
            LinearLayout presets=(LinearLayout)body.getChildAt(body.getChildCount()-1);
            slider(style.position,0,100,n -> {
                style.position=n;
                for (int i=0;i<3;i++) {
                    TextView b=(TextView)presets.getChildAt(i);
                    b.setTextColor(n==i*50 ? 0xff211821 : WHITE);
                    b.setBackground(n==i*50 ? bg(home,PINK,14) : null);
                }
            });
            alpha=section("");
            slider(style.opacity,40,100,n -> style.opacity=n);
            inset=section("");
            slider(style.offset,0,120,n -> style.offset=n);
            TextView help=section(t(R.string.drag_help));
            help.setSingleLine(false);
            body.addView(home.button(t(R.string.reset),() -> {
                style.hidden=false; style.size=1; style.position=50; style.offset=8;
                style.theme=0; style.opacity=100; style.custom=0xff584873;
                style.prefs.edit().remove("overlay").apply();
                build();
            }),FULL,WRAP);
            update();
        }
    }
}
