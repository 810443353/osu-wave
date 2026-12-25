package com.tohrumeow.osuwave.preview;

import android.graphics.*;
import android.content.Context;
import android.widget.ImageView;
import android.util.LruCache;
import java.io.*;
import java.util.*;
import java.net.*;
import java.util.concurrent.*;
import org.json.*;
import static com.tohrumeow.osuwave.preview.Maps.*;

final class MapArt {
    private static final ExecutorService io=new ThreadPoolExecutor(3,3,30,TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(48),new ThreadPoolExecutor.DiscardOldestPolicy());
    private static final ExecutorService thumbnails=new ThreadPoolExecutor(2,2,30,TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(72),new ThreadPoolExecutor.DiscardOldestPolicy());
    private static final LruCache<String,Bitmap> images=new LruCache<String,Bitmap>(16*MB){
        protected int sizeOf(String k,Bitmap b){return b.getByteCount();}
    };
    private static final LruCache<String,Long> failures=new LruCache<>(256);
    private static final Object[] locks={new Object(),new Object(),new Object(),new Object(),new Object()};
    static int set(Track t){return t==null||t.ids.isEmpty()?0:t.ids.keySet().iterator().next();}
    static int map(Track t){int id=set(t);return id==0?0:t.ids.get(id).iterator().next();}
    static byte[] get(String url,int limit)throws IOException{
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(4200);c.setReadTimeout(7000);c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent","osu!wave/2.1 (https://github.com/tohrumeow/osu-wave)");
        try{
            if(c.getResponseCode()!=200||c.getContentLengthLong()>limit)throw new IOException();
            try(InputStream in=c.getInputStream();ByteArrayOutputStream out=new ByteArrayOutputStream()){
                Maps.copy(in,out,limit);return out.toByteArray();
            }
        }finally{c.disconnect();}
    }
    static void loadPC(Library app,WaveConnect.Audio source,Runnable refresh){
        Track track=source.item.stream;
        io.execute(()->{
            try{
                byte[] data=source.link.read("/art/"+source.item.id,MB);
                BitmapFactory.Options opts=new BitmapFactory.Options();
                opts.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(data,0,data.length,opts);
                if(opts.outWidth<=0||opts.outHeight<=0||opts.outWidth>1024||opts.outHeight>1024)return;
                Bitmap picture=BitmapFactory.decodeByteArray(data,0,data.length);
                if(picture==null||source.link.closed)return;
                images.put("original-"+track.file,picture);
                images.put(track.file,picture);
                new android.os.Handler(app.getMainLooper()).post(refresh);
            }catch(IOException ignored){}
        });
    }
    static Bitmap cached(Track t){
        if(t==null)return null;
        Bitmap original=t.remote&&t.file!=null?images.get("original-"+t.file):null;
        if(original!=null)return original;
        Bitmap thumb=images.get(t.file!=null?t.file:"set"+set(t));
        return thumb!=null||set(t)<=0?thumb:images.get("set"+set(t));
    }
    static Bitmap localPreview(Context c,Track t){
        Bitmap hit=cached(t);
        if(hit!=null)return hit;
        Bitmap small=cover(c,t,false,false);
        if(small!=null&&t.file!=null)images.put(t.file,small);
        return small;
    }
    static void mediaCover(Library app,Track track,java.util.function.Consumer<Bitmap> ready){
        io.execute(()->{
            String key=track.file!=null?track.file:"set"+set(track);
            Bitmap cached=cached(track);
            Bitmap image=cached!=null?cached:cover(app,track,false);
            if(image==null)return;
            images.put(key,image);
            int w=image.getWidth(),h=image.getHeight(),side=Math.min(w,h);
            int size=Math.min(384,side);
            Bitmap square=Bitmap.createBitmap(size,size,Bitmap.Config.ARGB_8888);
            int x=(w-side)/2,y=(h-side)/2;
            new Canvas(square).drawBitmap(image,new Rect(x,y,x+side,y+side),
                new Rect(0,0,size,size),new Paint(Paint.FILTER_BITMAP_FLAG));
            new android.os.Handler(app.getMainLooper()).post(()->{
                if(app.home!=null&&app.home.sleeve!=null)app.home.sleeve.preview(key,image);
                ready.accept(square);
            });
        });
    }
    static String thumbnail(Context c,Track track){
        try{
            Bitmap bitmap=cover(c,track,true,false);
            if(bitmap==null)return "";
            float factor=Math.min(1f,1024f/Math.max(bitmap.getWidth(),bitmap.getHeight()));
            Bitmap small=Bitmap.createScaledBitmap(bitmap,Math.max(1,Math.round(bitmap.getWidth()*factor)),
                Math.max(1,Math.round(bitmap.getHeight()*factor)),true);
            java.io.ByteArrayOutputStream data=new java.io.ByteArrayOutputStream();
            for(int quality:new int[]{92,82,68,48}){
                data.reset();
                if(!small.compress(Bitmap.CompressFormat.JPEG,quality,data))return "";
                if(data.size()<=195000)break;
            }
            if(data.size()>195000)return "";
            return android.util.Base64.encodeToString(data.toByteArray(),android.util.Base64.NO_WRAP);
        }catch(RuntimeException invalid){return "";}
    }
    static Bitmap cover(Context c,Track t,boolean large){return cover(c,t,large,true);}
    private static Bitmap cover(Context c,Track t,boolean large,boolean fetch){
        if(t==null)return null;
        if(t.remote){
            Bitmap pc=images.get("original-"+t.file);
            if(pc!=null)return pc;
        }
        int id=set(t);
        String local=t.remote?t.mirrorHash:t.file;
        File original=local==null?null:new File(c.getDir("music",0),local+".jpg");
        File image=original!=null&&original.isFile()?original:null;
        if(image==null&&id>0&&c.getSharedPreferences("wave",0).getBoolean("onlineArt",true)){
            if(large){
                File full=new File(c.getCacheDir(),"osu-"+id+"-full.jpg");
                synchronized(locks[id%locks.length]){
                    Long failed=failures.get(full.getName());
                    if(fetch&&!full.exists()&&(failed==null||System.currentTimeMillis()-failed>120000)){
                        try{
                            byte[] bytes=get("https://assets.ppy.sh/beatmaps/"+id+"/covers/fullsize.jpg",3*MB);
                            Library.tint(()->new ByteArrayInputStream(bytes),full);
                        }catch(IOException ignored){}
                        if(!full.exists())failures.put(full.getName(),System.currentTimeMillis());
                        else trimPosters(c.getCacheDir(),full);
                    }
                }
                if(full.isFile())return BitmapFactory.decodeFile(full.getPath());
            }
            image=new File(c.getCacheDir(),"osu-"+id+"-list.jpg");
            // A thumbnail read must never queue behind an unrelated HTTP request.
            if(!fetch)return image.isFile()?BitmapFactory.decodeFile(image.getPath()):null;
            synchronized(locks[id%locks.length]){
                Long failed=failures.get(image.getName());
                if(fetch&&!image.exists()&&(failed==null||System.currentTimeMillis()-failed>120000)){
                    try{
                        byte[] bytes=get("https://assets.ppy.sh/beatmaps/"+id+"/covers/list@2x.jpg",350000);
                        Library.tint(()->new ByteArrayInputStream(bytes),image);
                    }catch(Exception ignored){}
                    if(!image.exists())failures.put(image.getName(),System.currentTimeMillis());
                }
            }
        }
        if(image==null||!image.isFile())return null;
        BitmapFactory.Options opts=new BitmapFactory.Options();
        opts.inPreferredConfig=large?Bitmap.Config.ARGB_8888:Bitmap.Config.RGB_565;
        if(!large&&image==original){
            opts.inJustDecodeBounds=true;BitmapFactory.decodeFile(image.getPath(),opts);opts.inJustDecodeBounds=false;
            opts.inSampleSize=1;
            while(Math.min(opts.outWidth,opts.outHeight)/opts.inSampleSize>=360)opts.inSampleSize*=2;
        }
        return BitmapFactory.decodeFile(image.getPath(),opts);
    }
    // Only the playing track requests a wide poster. List rows keep tiny thumbnails.
    private static synchronized void trimPosters(File dir,File current){
        File[] files=dir.listFiles(f->f.getName().startsWith("osu-")&&f.getName().endsWith("-full.jpg"));
        if(files==null)return;
        long total=0;
        for(File f:files)total+=f.length();
        if(total<=48L*MB)return;
        java.util.Arrays.sort(files,java.util.Comparator.comparingLong(File::lastModified));
        for(File f:files){
            if(total<=40L*MB)break;
            long bytes=f.length();
            if(!f.equals(current)&&f.delete())total-=bytes;
        }
    }
    static void avatar(ImageView view,JSONObject profile){
        Context c=view.getContext();
        int id=profile==null?0:profile.optInt("id");
        String key="avatar-"+id;
        view.setContentDescription(id>0?profile.optString("username"):Words.t(R.string.sign_in));
        if(key.equals(view.getTag()))return;
        view.setTag(key);
        view.setBackground(Home.bg(c,Home.PANEL,32));view.setClipToOutline(true);
        view.setScaleType(ImageView.ScaleType.CENTER_CROP);
        int edge=Home.dp(c,9);
        view.setPadding(edge,edge,edge,edge);
        view.setImageResource(R.drawable.glyph_user);
        if(id<=0)return;
        Bitmap cached=images.get(key);
        if(cached!=null){view.setPadding(0,0,0,0);view.setImageBitmap(cached);return;}
        Context app=c.getApplicationContext();
        io.execute(()->{
            try{
                File file=new File(app.getCacheDir(),key+".jpg");
                synchronized(locks[id%locks.length]){
                    if(!file.isFile()||System.currentTimeMillis()-file.lastModified()>86400000L)try{
                        byte[] bytes=get("https://a.ppy.sh/"+id,2*MB);
                        File next=new File(app.getCacheDir(),key+"-new.jpg");
                        Library.tint(()->new ByteArrayInputStream(bytes),next);
                        if(next.isFile())next.renameTo(file);
                    }catch(IOException ignored){}
                }
                if(!file.isFile())return;
                Bitmap picture=BitmapFactory.decodeFile(file.getPath());
                if(picture==null)return;
                images.put(key,picture);
                view.post(()->{if(key.equals(view.getTag())){
                    view.setPadding(0,0,0,0);view.setImageBitmap(picture);
                }});
            }catch(RuntimeException ignored){}
        });
    }
    static void bindLarge(ImageView view,Track track){
        if(track==null||track.remote||track.file==null){bind(view,track);return;}
        String key="large-"+track.file;
        if(key.equals(view.getTag()))return;
        view.setTag(key);
        view.setImageBitmap(images.get(track.file));
        Context app=view.getContext().getApplicationContext();
        java.lang.ref.WeakReference<ImageView> ref=new java.lang.ref.WeakReference<>(view);
        io.execute(()->{
            Bitmap bitmap=cover(app,track,true);
            ImageView target=ref.get();
            if(target!=null&&bitmap!=null)target.post(()->{if(key.equals(target.getTag()))target.setImageBitmap(bitmap);});
        });
    }
    // The overlay only consumes existing images. Never schedule a network fetch.
    static void bindIsland(ImageView view,Track track){
        String key=track.file!=null?track.file:"set"+set(track);
        Bitmap found=cached(track);
        view.setTag(key);
        if(found!=null){view.setImageBitmap(found);return;}
        view.setImageResource(R.drawable.wave_logo);
        Context app=view.getContext().getApplicationContext();
        java.lang.ref.WeakReference<ImageView> ref=new java.lang.ref.WeakReference<>(view);
        thumbnails.execute(()->{
            if(ref.get()==null||images.get(key)!=null){
                Bitmap hit=images.get(key);
                if(hit!=null)publish(ref,key,hit);
                return;
            }
            Bitmap image=cover(app,track,false,false);
            if(image!=null)publish(ref,key,image);
        });
    }
    static void bind(ImageView view,Track track){
        String key=track==null?"-":track.file!=null?track.file:"set"+set(track);
        Bitmap found=cached(track);
        if(found!=null){view.setTag(key);view.setImageBitmap(found);return;}
        if(!key.equals(view.getTag()))view.setImageDrawable(null);
        view.setTag(key);
        if(track==null)return;
        Context app=view.getContext().getApplicationContext();
        java.lang.ref.WeakReference<ImageView> ref=new java.lang.ref.WeakReference<>(view);
        // A network request must never block local thumbnails or paint over a recycled row.
        thumbnails.execute(()->{
            Bitmap disk=cover(app,track,false,false);
            if(disk!=null){publish(ref,key,disk);return;}
            if(set(track)<=0)return;
            view.postDelayed(()->{
                if(!key.equals(view.getTag())||!view.isAttachedToWindow())return;
                io.execute(()->{
                    Bitmap fetched=cover(app,track,false);
                    if(fetched!=null)publish(ref,key,fetched);
                });
            },140);
        });
    }
    private static void publish(java.lang.ref.WeakReference<ImageView> ref,String key,Bitmap image){
        images.put(key,image);
        ImageView target=ref.get();
        if(target!=null)target.post(()->{
            if(key.equals(target.getTag()))target.setImageBitmap(image);
            Library app=(Library)target.getContext().getApplicationContext();
            if(app.home!=null&&app.home.sleeve!=null)app.home.sleeve.preview(key,image);
        });
    }
    static void custom(ImageView view,File file){
        thumbnails.execute(()->{
            BitmapFactory.Options opts=new BitmapFactory.Options();opts.inSampleSize=2;
            Bitmap image=BitmapFactory.decodeFile(file.getPath(),opts);
            if(image!=null)view.post(()->view.setImageBitmap(image));
        });
    }
    // Only read metadata for rows still on screen after scrolling stops.
    static void duration(android.widget.TextView label,Track track){
        String file=track==null?null:track.file;
        label.setTag(file);label.setText("");
        if(file==null)return;
        Context c=label.getContext().getApplicationContext();
        android.content.SharedPreferences plays=c.getSharedPreferences("plays",0);
        int known=plays.getInt("ms/"+file,0);
        if(known>0){label.setText(Home.stamp(known));return;}
        if(track.remote)return;
        label.postDelayed(()->{
            if(!label.isAttachedToWindow()||!file.equals(label.getTag()))return;
            io.execute(()->{
                android.media.MediaMetadataRetriever reader=new android.media.MediaMetadataRetriever();
                try{
                    reader.setDataSource(new File(c.getDir("music",0),file).getPath());
                    int ms=Integer.parseInt(reader.extractMetadata(android.media.MediaMetadataRetriever.METADATA_KEY_DURATION));
                    if(ms<=0)return;
                    plays.edit().putInt("ms/"+file,ms).apply();
                    label.post(()->{if(file.equals(label.getTag()))label.setText(Home.stamp(ms));});
                }catch(RuntimeException ignored){}finally{try{reader.release();}catch(Exception ignored){}}
            });
        },125);
    }
    static String details(Context c,Track t){
        if(t.chartLabel!=null)return t.chartLabel;
        int set=set(t),map=map(t);
        String version="",bpm="",stars="";
        File meta=new File(c.getDir("music",0),t.file+".chart");
        try(DataInputStream in=new DataInputStream(new FileInputStream(meta))){
            int stored=in.readInt();
            if(map==0||map==stored||t.ids.get(set).contains(stored)){
                map=stored;version=in.readUTF();bpm=in.readUTF();
            }
        }catch(Exception ignored){}
        File hits=new File(c.getDir("music",0),t.file+".hits");
        if(!t.remote&&hits.isFile())try{
            List<Hitsounds.Chart> local=Hitsounds.readMeta(hits);
            int selected=HitPlayer.selected(local,c.getSharedPreferences("wave",0),t.file);
            if(selected>=0){
                Hitsounds.Chart chart=local.get(selected);
                map=chart.mapId;version=chart.version;
                if(chart.setId>0)set=chart.setId;
                if(chart.stars>0)stars=String.format(Locale.getDefault(),"★ %.2f",chart.stars);
            }
        }catch(IOException ignored){}
        if(set>0&&map>0&&c.getSharedPreferences("wave",0).getBoolean("onlineArt",true))try{
            File cache=new File(c.getCacheDir(),"osu-meta-"+set);
            JSONArray charts;
            if(cache.exists()&&cache.length()<MB&&System.currentTimeMillis()-cache.lastModified()<7*86400000L)
                charts=new JSONArray(Maps.text(()->new FileInputStream(cache),MB));
            else{
                String html=new String(get("https://osu.ppy.sh/beatmapsets/"+set,2*MB),"UTF-8");
                int tag=html.indexOf("id=\"json-beatmapset\"");
                if(tag<0)throw new IOException();
                int start=html.indexOf('>',tag)+1;
                JSONObject data=new JSONObject(html.substring(start,html.indexOf("</script>",start)));
                if(data.getInt("id")!=set)throw new IOException();
                charts=data.getJSONArray("beatmaps");
                try(FileOutputStream file=new FileOutputStream(cache)){file.write(charts.toString().getBytes("UTF-8"));}
            }
            if(!t.remote&&hits.isFile()){
                Map<Integer,Float> ratings=new HashMap<>();
                for(int i=0;i<charts.length();i++){
                    JSONObject row=charts.optJSONObject(i);
                    if(row==null)continue;
                    double sr=row.optDouble("difficulty_rating");
                    if(sr>0&&sr<100)ratings.put(row.optInt("id"),(float)sr);
                }
                if(Maps.updateRatings(hits,ratings)){
                    List<Hitsounds.Chart> local=Hitsounds.readMeta(hits);
                    int selected=HitPlayer.selected(local,c.getSharedPreferences("wave",0),t.file);
                    if(selected>=0){
                        Hitsounds.Chart chart=local.get(selected);
                        if(map!=chart.mapId&&c instanceof Library){
                            Library app=(Library)c;
                            new android.os.Handler(c.getMainLooper()).post(()->{
                                if(app.player!=null&&app.player.track==t)app.player.refreshHits();
                            });
                        }
                        map=chart.mapId;version=chart.version;
                    }
                }
            }
            for(int i=0;i<charts.length();i++){
                JSONObject m=charts.getJSONObject(i);
                if(m.optInt("id")!=map)continue;
                double rating=m.optDouble("difficulty_rating"),tempo=m.optDouble("bpm");
                if(rating>0&&rating<100)stars=String.format(Locale.getDefault(),"★ %.2f",rating);
                if(tempo>0&&tempo<10000)bpm=String.valueOf(Math.round(tempo));
                version=m.optString("version",version);break;
            }
        }catch(Exception ignored){}
        String difficulty=stars.isEmpty()?version:version.isEmpty()?stars:stars+"  · "+version;
        if(!difficulty.isEmpty()&&map(t)>0)difficulty+="  \ufffc";
        if(bpm.isEmpty())return difficulty;
        return (difficulty.isEmpty()?"":difficulty+"   │   ")+bpm+" BPM";
    }
}
