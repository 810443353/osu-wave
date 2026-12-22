package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.graphics.drawable.*;
import android.net.Uri;
import android.view.*;
import android.widget.*;
import java.util.concurrent.*;
import java.net.*;
import java.io.*;
import org.json.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

// Keep only the selected wallpaper on disk. Decode sampled images on demand.
final class Appearance {
    private static final int[] names={R.string.classic,R.string.berry,R.string.aurora,R.string.night};
    private static final int[][] colors={{0xff111115,0xff111115,0xff111115},
        {0xff57253c,0xff271928,0xff13111a},{0xff124443,0xff132e3b,0xff161827},
        {0xff373063,0xff23213f,0xff121322}};
    private final Home home;
    private final View root;
    private final SharedPreferences prefs;
    private final File wallpaper;
    private final ExecutorService worker=Executors.newFixedThreadPool(2);
    Dialog dialog;
    private LinearLayout grid;
    private TextView status,prev,next;
    private JSONArray groups;
    private int group,page;
    private volatile int generation;
    private int revision;
    private boolean active;
    Appearance(Home h,View v){
        home=h;root=v;
        prefs=h.getSharedPreferences("wave",0);
        wallpaper=new File(h.getFilesDir(),"wallpaper.jpg");
    }
    private GradientDrawable swatch(int i){
        return new GradientDrawable(GradientDrawable.Orientation.TL_BR,colors[i]);
    }
    private static final class Crop extends Drawable {
        final Bitmap image;
        final Paint paint=new Paint(Paint.FILTER_BITMAP_FLAG);
        final Rect src=new Rect();
        float x=.5f,y=.5f,zoom=1f,extraX,extraY;
        boolean preview;
        Crop(Bitmap b){image=b;}
        String key(){return getBounds().width()>getBounds().height()?"wallLandscape":"wallPortrait";}
        void read(SharedPreferences prefs,boolean wide){
            String key=wide?"wallLandscape":"wallPortrait";
            x=prefs.getFloat(key+"X",.5f);y=prefs.getFloat(key+"Y",.5f);
            zoom=prefs.getFloat(key+"Z",1);
        }
        void save(SharedPreferences prefs){
            prefs.edit().putFloat(key()+"X",x).putFloat(key()+"Y",y).putFloat(key()+"Z",zoom).apply();
        }
        @Override public void setAlpha(int a){paint.setAlpha(a);}
        @Override public void setColorFilter(ColorFilter f){paint.setColorFilter(f);}
        @Override public int getOpacity(){return PixelFormat.OPAQUE;}
        @Override public void draw(Canvas canvas){
            Rect b=getBounds();
            if(b.isEmpty())return;
            int w=image.getWidth(),h=image.getHeight();
            float scale=Math.max((float)b.width()/w,(float)b.height()/h)*zoom;
            int cw=Math.max(1,Math.min(w,Math.round(b.width()/scale)));
            int ch=Math.max(1,Math.min(h,Math.round(b.height()/scale)));
            extraX=(w-cw)*scale;extraY=(h-ch)*scale;
            int left=Math.round((w-cw)*x),top=Math.round((h-ch)*y);
            src.set(left,top,left+cw,top+ch);
            canvas.drawBitmap(image,src,b,paint);
            canvas.drawColor(preview?0x35070710:0xb8070710);
        }
    }
    Dialog editor;
    boolean loaded(){return root.getBackground() instanceof Crop;}
    private void draw(Bitmap bitmap){
        Crop crop=new Crop(bitmap);
        crop.read(prefs,home.getResources().getConfiguration().orientation==2);
        root.setBackground(crop);
        if(home.tablet!=null)home.tablet.style();
    }
    void adjust(){
        if(editor!=null||!(root.getBackground() instanceof Crop))return;
        Crop current=(Crop)root.getBackground();
        Crop crop=new Crop(current.image);
        crop.preview=true;
        crop.x=current.x;crop.y=current.y;crop.zoom=current.zoom;
        editor=new Dialog(home,android.R.style.Theme_Material_NoActionBar);
        FrameLayout stage=new FrameLayout(home);
        stage.setBackground(crop);
        ScaleGestureDetector scale=new ScaleGestureDetector(home,new ScaleGestureDetector.SimpleOnScaleGestureListener(){
            @Override public boolean onScale(ScaleGestureDetector d){
                crop.zoom=Math.min(3,Math.max(1,crop.zoom*d.getScaleFactor()));
                crop.invalidateSelf();return true;
            }
        });
        stage.setOnTouchListener(new View.OnTouchListener(){
            float x,y;
            public boolean onTouch(View v,MotionEvent e){
                scale.onTouchEvent(e);
                if(e.getActionMasked()==MotionEvent.ACTION_MOVE&&e.getPointerCount()==1&&!scale.isInProgress()){
                    if(crop.extraX>0)crop.x=Math.max(0,Math.min(1,crop.x+(x-e.getX())/crop.extraX));
                    if(crop.extraY>0)crop.y=Math.max(0,Math.min(1,crop.y+(y-e.getY())/crop.extraY));
                    crop.invalidateSelf();
                }
                int index=e.getActionMasked()==MotionEvent.ACTION_POINTER_UP&&e.getActionIndex()==0?1:0;
                x=e.getX(index);y=e.getY(index);return true;
            }
        });
        LinearLayout tray=line(home,true);
        tray.setBackground(bg(home,0xef201e29,22));
        TextView hint=text(home,t(R.string.pan),14,Color.WHITE);
        hint.setGravity(Gravity.CENTER);hint.setSingleLine(false);
        tray.addView(hint,-1,dp(home,44));
        LinearLayout actions=line(home,false);
        actions.addView(home.button(t(R.string.cancel),()->editor.dismiss()),stretch());
        actions.addView(home.button(t(R.string.center),()->{crop.x=crop.y=.5f;crop.zoom=1;crop.invalidateSelf();}),stretch());
        TextView done=home.button(t(R.string.done),()->{
            crop.save(prefs);draw(crop.image);editor.dismiss();
        });
        done.setTag("applyCrop");
        actions.addView(done,stretch());
        tray.addView(actions,-1,-2);
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(-1,-2,Gravity.BOTTOM);
        int gap=dp(home,16);
        lp.setMargins(gap,gap,gap,gap);
        stage.addView(tray,lp);
        stage.setOnApplyWindowInsetsListener((v,i)->{
            v.setPadding(i.getSystemWindowInsetLeft(),0,i.getSystemWindowInsetRight(),i.getSystemWindowInsetBottom());return i;
        });
        editor.setOnDismissListener(d->editor=null);
        editor.setContentView(stage);editor.show();
    }
    void resume(){
        active=true;
        int n=prefs.getInt("background",0),id=++revision;
        if(home.tablet==null&&(home.design.desktop()||home.design.vinyl()||n==0))
            root.setBackground(home.design.desktop()?home.design.desktopStage():home.design.hero(home.design.vinyl(),home.design.variant()));
        else root.setBackground(home.design.desktop()||home.design.vinyl()||n==0?home.design.surface():swatch(n>=0&&n<colors.length?n:0));
        if(home.tablet!=null)home.tablet.style();
        if(n==-1&&!home.design.desktop()&&!home.design.vinyl())worker.execute(()->{
            Bitmap b=sample(wallpaper,2560);
            if(b!=null)home.runOnUiThread(()->{if(active&&id==revision)draw(b);});
        });
    }
    void pause(){
        active=false;
        if(editor!=null)editor.dismiss();
        ++generation;
        ++revision;
        root.setBackgroundColor(0xff111115);
        if(dialog!=null)dialog.dismiss();
    }
    void destroy(){pause();worker.shutdownNow();}
    private static Bitmap sample(File f,int edge){
        BitmapFactory.Options opts=new BitmapFactory.Options();
        opts.inJustDecodeBounds=true;
        BitmapFactory.decodeFile(f.getPath(),opts);
        int size=Math.max(opts.outWidth,opts.outHeight);
        if(size<1||size>10000||Math.min(opts.outWidth,opts.outHeight)<=0)return null;
        opts.inSampleSize=1;
        while(size/opts.inSampleSize>edge)opts.inSampleSize*=2;
        opts.inJustDecodeBounds=false;
        opts.inPreferredConfig=edge>500?Bitmap.Config.ARGB_8888:Bitmap.Config.RGB_565;
        Bitmap image=BitmapFactory.decodeFile(f.getPath(),opts);
        if(image==null||edge<=500)return image;
        try{
            android.media.ExifInterface exif=new android.media.ExifInterface(f.getPath());
            int turn=exif.getAttributeInt(android.media.ExifInterface.TAG_ORIENTATION,1);
            if(turn>1&&turn<=8){
                Matrix m=new Matrix();
                if(turn==2||turn==4||turn==5||turn==7)m.setScale(-1,1);
                m.postRotate(turn==3||turn==4?180:turn==6||turn==7?90:turn==5||turn==8?-90:0);
                return Bitmap.createBitmap(image,0,0,image.getWidth(),image.getHeight(),m,true);
            }
        }catch(IOException ignored){}
        return image;
    }
    private void install(File next,Bitmap image,String credit){
        if(!next.renameTo(wallpaper)){
            next.delete();home.toast(t(R.string.load_error));return;
        }
        ++revision;
        SharedPreferences.Editor change=prefs.edit().putInt("background",-1).putString("artCredit",credit)
            .putBoolean("desktopStyle",false).putBoolean("vinylStyle",false);
        for(String key:new String[]{"wallPortrait","wallLandscape"})
            change.remove(key+"X").remove(key+"Y").remove(key+"Z");
        change.apply();
        home.design.resetIntro();home.refresh();draw(image);
        if(dialog!=null)dialog.dismiss();
        if(active)adjust();else root.post(()->{if(active)adjust();});
    }
    void custom(Uri uri){
        int request=++generation;
        worker.execute(()->{
            File copy=null;
            try{
                copy=File.createTempFile("personal-",".img",home.getFilesDir());
                try(InputStream in=home.getContentResolver().openInputStream(uri);OutputStream out=new FileOutputStream(copy)){
                    if(in==null)throw new IOException();
                    Maps.copy(in,out,24*Maps.MB);
                }
                Bitmap image=sample(copy,2560);
                if(image==null)throw new IOException();
                File result=copy;
                home.runOnUiThread(()->{
                    if(request!=generation||home.isDestroyed()){result.delete();return;}
                    install(result,image,t(R.string.own_wallpaper));
                });
                copy=null;
            }catch(Exception e){home.runOnUiThread(()->home.toast(t(R.string.load_error)));}
            finally{if(copy!=null)copy.delete();}
        });
    }
    static boolean allowed(String link){
        return link.startsWith("https://assets.ppy.sh/contests/")||link.startsWith("https://assets.ppy.sh/media/")||
            link.startsWith("https://assets.ppy.sh/user-contest-entries/")||
            link.startsWith("https://osu.ppy.sh/wiki/images/shared/news/");
    }
    private void fetch(String link,int id,ImageView thumb,String credit){
        if(!allowed(link))return;
        boolean full=thumb==null;
        worker.execute(()->{
            if(id!=generation)return;
            android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_BACKGROUND);
            File file=null;
            HttpURLConnection conn=null;
            try{
                file=File.createTempFile("wave-", ".img",full?home.getFilesDir():home.getCacheDir());
                conn=(HttpURLConnection)new URL(link.replace(" ","%20")).openConnection();
                conn.setInstanceFollowRedirects(false);
                conn.setConnectTimeout(6000);conn.setReadTimeout(10000);
                conn.setRequestProperty("User-Agent","osu!wave/2.1 (+https://github.com/tohrumeow/osu-wave)");
                if(conn.getResponseCode()!=200||id!=generation)throw new IOException();
                try(InputStream in=conn.getInputStream();OutputStream out=new FileOutputStream(file)){
                    Maps.copy(in,out,(full?16:6)*Maps.MB);
                }
                if(id!=generation)return;
                Bitmap b=sample(file,full?2560:360);
                if(b==null)throw new IOException();
                File result=file;
                home.runOnUiThread(()->{
                    if(id!=generation){result.delete();return;}
                    if(!full){thumb.setImageBitmap(b);return;}
                    install(result,b,credit);
                });
                if(full)file=null;
            }catch(Exception e){
                if(full)home.runOnUiThread(()->{if(id==generation)status.setText(t(R.string.load_error));});
            }finally{
                if(conn!=null)conn.disconnect();
                if(file!=null)file.delete();
            }
        });
    }
    private void choose(JSONArray a,String title){
        String url=a.optString(1),credit=a.optString(2)+" · "+title;
        if(url.isEmpty())url=a.optString(0);
        final String image=url;
        status.setText(t(R.string.loading));
        fetch(image,++generation,null,credit);
    }
    private void fill(){
        int id=++generation;
        grid.removeAllViews();
        JSONObject contest=groups.optJSONObject(group);
        JSONArray works=contest.optJSONArray("works");
        String title=contest.optString("title")+" · "+contest.optInt("year");
        int pages=Math.max(1,(works.length()+3)/4);
        page=Math.max(0,Math.min(pages-1,page));
        status.setText(title+"    "+(page+1)+" / "+pages);
        prev.setEnabled(page>0);next.setEnabled(page+1<pages);
        prev.setAlpha(page==0?.35f:1f);next.setAlpha(page+1==pages?.35f:1f);
        LinearLayout row=null;
        for(int i=page*4;i<Math.min(works.length(),page*4+4);i++){
            JSONArray a=works.optJSONArray(i);
            if(i%2==0){row=line(home,false);grid.addView(row,-1,-2);}
            LinearLayout tile=line(home,true);
            int pad=dp(home,4);
            tile.setPadding(pad,pad,pad,pad);
            row.addView(tile,stretch());
            ImageView image=new ImageView(home);
            image.setBackground(bg(home,0xff2e2936,12));
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
            image.setClipToOutline(true);
            tile.addView(image,-1,dp(home,78));
            TextView credit=text(home,a.optString(2),13,0xfff9eef6);
            credit.setGravity(Gravity.CENTER);
            tile.addView(credit,-1,dp(home,34));
            tile.setContentDescription(t(R.string.choose)+" · "+a.optString(2));
            tile.setOnClickListener(v->choose(a,title));
            String link=a.optString(0);
            fetch(link.isEmpty()?a.optString(1):link,id,image,"");
        }
    }
    private void gallery(LinearLayout body){
        int id=++generation;
        status.setText(t(R.string.loading));
        worker.execute(()->{
            try{
                JSONArray all=new JSONArray(Maps.text(()->home.getAssets().open("gallery.json"),2*Maps.MB));
                home.runOnUiThread(()->{
                    if(id!=generation)return;
                    groups=all;
                    String[] titles=new String[all.length()];
                    for(int i=0;i<titles.length;i++){
                        JSONObject g=all.optJSONObject(i);
                        titles[i]=g.optString("title")+"  ·  "+g.optInt("year");
                    }
                    group=page=0;
                    TextView picker=home.button(titles[0]+"  ▾",()->{});
                    picker.setOnClickListener(v->new AlertDialog.Builder(home).setTitle(t(R.string.gallery))
                        .setItems(titles,(d,i)->{group=i;page=0;picker.setText(titles[i]+"  ▾");fill();}).show());
                    body.addView(picker,-1,-2);
                    grid=line(home,true);
                    body.addView(grid,-1,-2);
                    LinearLayout nav=line(home,false);
                    prev=home.button("‹  "+t(R.string.back),()->{page--;fill();});
                    next=home.button(t(R.string.next)+"  ›",()->{page++;fill();});
                    nav.addView(prev,stretch());nav.addView(next,stretch());
                    body.addView(nav,-1,-2);
                    body.addView(home.button(t(R.string.credit),()->{
                        String news=groups.optJSONObject(group).optString("news");
                        if(news.matches("[a-z0-9!-]+"))try{
                            home.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://osu.ppy.sh/home/news/"+news)));
                        }catch(ActivityNotFoundException e){status.setText(t(R.string.no_browser));}
                    }),-1,-2);
                    fill();
                });
            }catch(Exception e){home.runOnUiThread(()->{if(id==generation)status.setText(t(R.string.load_error));});}
        });
    }
    // Draw the same album, sleeve and controls as the player in a small portrait viewport.
    private final class Sample extends FrameLayout {
        final Paint ink=new Paint(Paint.ANTI_ALIAS_FLAG|Paint.FILTER_BITMAP_FLAG);
        final Drawable logo=home.getDrawable(R.drawable.wave_logo);
        final Drawable heart=home.getDrawable(R.drawable.glyph_liked).mutate();
        final Drawable play=home.getDrawable(R.drawable.glyph_play).mutate();
        final Drawable next=home.getDrawable(R.drawable.glyph_next).mutate();
        final String title;
        Sample(String name,int width){
            super(home);
            boolean desk=name.equals("Desktop"),vinyl=name.equals("Vinyl");
            int variant=vinyl?prefs.getInt("introStyle",0):0;
            if(desk)setBackgroundResource(R.drawable.pc_mobile);
            else if(!vinyl&&root.getBackground() instanceof Crop)setBackground(new Crop(((Crop)root.getBackground()).image));
            else if(!vinyl&&prefs.getInt("background",0)>0)setBackground(swatch(prefs.getInt("background",0)));
            else setBackground(home.design.hero(vinyl,variant));
            heart.setTint(PINK);play.setTint(0xff141217);next.setTint(WHITE);
            Library app=(Library)home.getApplication();
            Maps.Track song=null;
            String preferred=desk?"LSD":vinyl?"Vinyl":"down";
            for(Maps.Track item:app.tracks.values())if(item.title.equalsIgnoreCase(preferred)){song=item;break;}
            if(song==null&&!vinyl){
                song=app.player!=null&&app.player.track!=null?app.player.track:home.firstPlayable();
                if(!desk)for(Maps.Track other:app.tracks.values())if(other!=song){song=other;break;}
            }
            title=song!=null?song.title:vinyl?"absolute":"osu!wave";
            int edge=dp(home,Math.round(width*.53f));
            FrameLayout deck=new FrameLayout(home);deck.setClipChildren(false);
            ImageView plate=new ImageView(home);plate.setImageResource(desk?R.drawable.pc_record:R.drawable.record_base);
            deck.addView(plate,new LayoutParams(desk?edge*547/320:edge*428/246,desk?edge*400/320:edge*326/246,Gravity.CENTER));
            ImageView cover=new ImageView(home);cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
            cover.setClipToOutline(true);cover.setBackground(bg(home,PANEL,variant==2?7:2));
            if(song!=null)MapArt.bind(cover,song);
            if(cover.getDrawable()==null)cover.setImageResource(vinyl?R.drawable.absolute:WaveUI.jacket(title));
            GradientDrawable border=bg(home,0,2);if(variant==1)border.setStroke(dp(home,1),PINK);
            cover.setForeground(border);deck.addView(cover,edge,edge);
            LayoutParams art=new LayoutParams(desk?edge*467/320:edge*348/246,edge,Gravity.TOP|Gravity.CENTER_HORIZONTAL);
            art.topMargin=dp(home,Math.round(width*.22f));addView(deck,art);
            setClipChildren(false);setImportantForAccessibility(IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
        }
        private void icon(Canvas c,Drawable d,int x,int y,int size){d.setBounds(x,y,x+size,y+size);d.draw(c);}
        @Override protected void dispatchDraw(Canvas c){
            super.dispatchDraw(c);
            c.save();c.scale(getWidth()/200f,getHeight()/272f);
            ink.setColor(WHITE);ink.setTypeface(face(home,true));ink.setTextSize(15);
            icon(c,logo,13,10,20);c.drawText("osu!wave",38,26,ink);
            ink.setTextSize(16);c.drawText(android.text.TextUtils.ellipsize(title,new android.text.TextPaint(ink),140,android.text.TextUtils.TruncateAt.END).toString(),14,178,ink);
            icon(c,heart,168,164,16);
            int[] heights={2,5,7,9,6,4,8,7,8,6,5,4,3,7,6,2};
            for(int i=0;i<43;i++){
                int hh=heights[i*heights.length/43];ink.setColor(i<15?PINK:MUTED);
                c.drawRect(14+i*4,206-hh,16+i*4,206+hh,ink);
            }
            ink.setColor(WHITE);c.drawCircle(100,242,17,ink);icon(c,play,93,235,14);
            icon(c,next,142,234,16);c.translate(200,0);c.scale(-1,1);icon(c,next,142,234,16);c.restore();
        }
    }
    void show(){
        if(dialog!=null)return;
        dialog=new Dialog(home,android.R.style.Theme_Material_NoActionBar);
        LinearLayout body=line(home,true);
        int pad=dp(home,18);
        body.setPadding(pad,0,pad,pad);
        body.addView(WaveUI.header(home,dialog,t(R.string.design)),-1,-2);
        int n=prefs.getInt("background",0);
        LinearLayout styles=line(home,false);
        for(String name:new String[]{"Desktop","Classic","Vinyl"}){
            boolean vinyl=name.equals("Vinyl");
            boolean desktop=name.equals("Desktop");
            boolean selected=desktop?home.design.desktop():!home.design.desktop()&&home.design.vinyl()==vinyl;
            LinearLayout tile=line(home,true);
            tile.setGravity(Gravity.CENTER);
            tile.setPadding(0,0,0,0);tile.setClipToOutline(true);
            GradientDrawable border=bg(home,0xff1d1d23,18);
            border.setStroke(dp(home,selected?2:1),selected?WHITE:0x26ffffff);tile.setBackground(border);
            int width=Math.min(644,home.getResources().getConfiguration().screenWidthDp-36)/3-8;
            tile.addView(new Sample(name,Math.max(66,width)),-1,dp(home,Math.max(98,Math.round(width*1.36f))));
            TextView choice=home.button((selected?"✓  ":"")+name,null);WaveUI.select(choice,selected,10);
            choice.setPadding(0,0,0,0);choice.setSingleLine(true);choice.setTextSize(13);
            choice.setAutoSizeTextTypeUniformWithConfiguration(9,13,1,android.util.TypedValue.COMPLEX_UNIT_SP);
            LinearLayout.LayoutParams labelSize=new LinearLayout.LayoutParams(-1,dp(home,32));
            labelSize.setMargins(dp(home,6),0,dp(home,6),dp(home,6));tile.addView(choice,labelSize);
            GradientDrawable outline=bg(home,0,18);
            outline.setStroke(dp(home,selected?2:1),selected?WHITE:0x26ffffff);tile.setForeground(outline);
            tile.setTag(name);tile.setOnClickListener(v->{
                if(selected)return;
                prefs.edit().putBoolean("vinylStyle",vinyl).putBoolean("desktopStyle",desktop).apply();
                home.design.resetIntro();
                if(home.tablet!=null)home.tablet.style();
                resume();home.refresh();dialog.dismiss();

            });
            LinearLayout.LayoutParams lp=stretch();lp.setMargins(dp(home,4),dp(home,12),dp(home,4),dp(home,20));styles.addView(tile,lp);
        }
        body.addView(styles,-1,-2);
        body.addView(text(home,t(R.string.cover_mode),15,WHITE),-1,-2);
        LinearLayout shapes=line(home,false);
        for(int i=0;i<2;i++){
            boolean original=i==1;
            TextView choice=home.button(t(original?R.string.cover_original:R.string.cover_square),()->{
                prefs.edit().putBoolean("originalCover",original).apply();
                if(home.tablet!=null)home.tablet.style();
                dialog.dismiss();
            });
            choice.setTag(original?"cover-original":"cover-square");
            WaveUI.select(choice,original==WaveUI.originalCover(home),10);
            shapes.addView(choice,stretch());
        }
        body.addView(shapes,-1,dp(home,50));
        CheckBox automatic=new CheckBox(home);
        automatic.setText(t(R.string.bg_auto));automatic.setTextColor(WHITE);
        automatic.setChecked(prefs.getBoolean("autoBG",true));
        TextView fetch=home.button(t(R.string.bg_fetch),()->{
            WaveConnect pc=((Library)home.getApplication()).connectedPC;
            if(pc!=null)pc.refreshBackground(true);else home.toast(t(R.string.bg_missing));
        });
        fetch.setVisibility(automatic.isChecked()?View.GONE:View.VISIBLE);
        automatic.setOnCheckedChangeListener((v,enabled)->{
            prefs.edit().putBoolean("autoBG",enabled).apply();
            fetch.setVisibility(enabled?View.GONE:View.VISIBLE);
            WaveConnect pc=((Library)home.getApplication()).connectedPC;
            if(pc!=null)pc.refreshBackground();
        });
        body.addView(automatic,-1,-2);body.addView(fetch,-1,-2);
        if(home.design.vinyl()){
            LinearLayout variants=line(home,false);
            String[] labels={"Vinyl","Outline","Soft"};
            for(int i=0;i<3;i++){
                int index=i;
                TextView choice=home.button(labels[i],()->{
                    prefs.edit().putInt("introStyle",index).apply();dialog.dismiss();
                    home.design.resetIntro();resume();home.refresh();
                });
                WaveUI.select(choice,prefs.getInt("introStyle",0)==index,9);
                choice.setTag("variant-"+index);variants.addView(choice,stretch());
            }
            body.addView(variants,-1,-2);
        }
        TextView pick=home.button(t(R.string.own_wallpaper),()->{
            Intent intent=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("image/*").addCategory(Intent.CATEGORY_OPENABLE);
            try{home.startActivityForResult(intent,75);}catch(ActivityNotFoundException e){home.toast(t(R.string.no_picker));}
        });
        pick.setTag("customWallpaper");WaveUI.select(pick,false,12);
        body.addView(pick,-1,dp(home,48));
        if(!home.design.vinyl()&&!home.design.desktop()){
        for(int row=0;row<2;row++){
            LinearLayout pair=line(home,false);
            for(int j=0;j<2;j++){
                int k=row*2+j;
                TextView b=home.button((k==n?"✓  ":"")+t(names[k]),()->{
                    prefs.edit().putInt("background",k).remove("artCredit").apply();
                    wallpaper.delete();resume();dialog.dismiss();
                });
                b.setSingleLine(false);b.setTextSize(14);b.setTextColor(Color.WHITE);
                b.setTag("theme"+k);
                GradientDrawable g=swatch(k);
                g.setCornerRadius(dp(home,14));
                g.setStroke(dp(home,1),k==n?WHITE:0x33ffffff);
                b.setBackground(g);
                LinearLayout.LayoutParams lp=stretch();lp.setMargins(4,5,4,5);
                pair.addView(b,lp);
            }
            body.addView(pair,-1,-2);
        }
        if(n==-1&&root.getBackground() instanceof Crop)
            body.addView(home.button(t(R.string.adjust),()->{dialog.dismiss();adjust();}),-1,-2);
        TextView open=home.button(t(R.string.gallery)+"  ›",()->{});
        open.setOnClickListener(v->{v.setVisibility(View.GONE);gallery(body);});
        body.addView(open,-1,-2);
        status=text(home,(n==-1?prefs.getString("artCredit","")+"\n":"")+t(R.string.art_intro),14,0xffd5cbd6);
        status.setSingleLine(false);
        status.setPadding(0,pad/2,0,pad/2);
        body.addView(status,-1,-2);
        }
        ScrollView scroll=new ScrollView(home);scroll.setVerticalScrollBarEnabled(false);
        scroll.addView(body);
        WaveUI.insets(home,scroll,680,0);scroll.setBackground(home.design.surface());
        dialog.setContentView(scroll);
        dialog.setOnDismissListener(d->{++generation;dialog=null;groups=null;grid=null;status=prev=next=null;});
        dialog.show();
        scroll.requestApplyInsets();
    }
}
