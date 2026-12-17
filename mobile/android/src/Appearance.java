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
        int n=prefs.getInt("background",3),id=++revision;
        root.setBackground(swatch(n>=0&&n<colors.length?n:3));
        if(n==-1)worker.execute(()->{
            Bitmap b=sample(wallpaper,1440);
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
        opts.inPreferredConfig=Bitmap.Config.RGB_565;
        return BitmapFactory.decodeFile(f.getPath(),opts);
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
                conn.setRequestProperty("User-Agent","osu!wave/2.0 (+https://github.com/tohrumeow/osu-wave)");
                if(conn.getResponseCode()!=200||id!=generation)throw new IOException();
                try(InputStream in=conn.getInputStream();OutputStream out=new FileOutputStream(file)){
                    Maps.copy(in,out,(full?16:6)*Maps.MB);
                }
                if(id!=generation)return;
                Bitmap b=sample(file,full?1440:360);
                if(b==null)throw new IOException();
                File result=file;
                home.runOnUiThread(()->{
                    if(id!=generation){result.delete();return;}
                    if(!full){thumb.setImageBitmap(b);return;}
                    if(!result.renameTo(wallpaper)){
                        result.delete();status.setText(t(R.string.load_error));return;
                    }
                    ++revision;
                    SharedPreferences.Editor change=prefs.edit().putInt("background",-1).putString("artCredit",credit);
                    for(String key:new String[]{"wallPortrait","wallLandscape"})
                        change.remove(key+"X").remove(key+"Y").remove(key+"Z");
                    change.apply();
                    draw(b);
                    dialog.dismiss();
                    adjust();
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
    void show(){
        if(dialog!=null)return;
        LinearLayout body=line(home,true);
        int pad=dp(home,16);
        body.setPadding(pad,pad,pad,pad);
        body.setBackgroundColor(0xff1a1821);
        LinearLayout header=line(home,false);
        TextView heading=text(home,t(R.string.themes),22,Color.WHITE);
        heading.setTypeface(Typeface.DEFAULT_BOLD);
        header.addView(heading,stretch());
        header.addView(home.button(t(R.string.done),()->dialog.dismiss()),dp(home,84),-2);
        body.addView(header,-1,-2);
        int n=prefs.getInt("background",3);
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
                g.setStroke(dp(home,1),k==n?0xffff80ab:0x33ffffff);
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
        ScrollView scroll=new ScrollView(home);
        scroll.addView(body);
        dialog=new Dialog(home);
        dialog.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dialog.setContentView(scroll);
        dialog.setOnDismissListener(d->{++generation;dialog=null;groups=null;grid=null;status=prev=next=null;});
        dialog.show();
        dialog.getWindow().setLayout(Math.min(dp(home,540),home.getResources().getDisplayMetrics().widthPixels-dp(home,22)),-2);
    }
}
