package com.tohrumeow.osuwave.preview;

import android.app.AlertDialog;
import android.content.Context;
import android.util.AtomicFile;
import android.widget.*;
import java.util.*;
import java.util.function.Consumer;
import java.io.*;
import java.net.*;
import java.util.zip.GZIPInputStream;
import org.json.*;
import static com.tohrumeow.osuwave.preview.Maps.*;
import static com.tohrumeow.osuwave.preview.Words.t;

final class RestorePC {
    private static final class Limited extends IOException {}
    static final class Song implements RestoreSelection.Row {
        public String label(){return track.artist+" — "+track.title;}
        public boolean popular(){return popular;}
        final String hash;
        final Track track;
        final int set,map,bytes;
        final boolean popular;
        Song(JSONObject row)throws Exception{
            bytes=Math.max(0,row.optInt("bytes"));popular=row.optBoolean("popular");
            set=row.getInt("setId");map=row.optInt("mapId");
            hash=row.getString("hash");
            if(set<1||map<0||!hash.matches("[a-f0-9]{64}"))throw new IOException();
            track=new Track(row.getString("title"),row.getString("artist"),null);
            track.add(set,map);
            track.modes=row.optInt("modes")&15;
        }
    }
    private static AtomicFile file(Context app){return new AtomicFile(new File(app.getNoBackupFilesDir(),"restore-installed.json"));}
    static synchronized void clear(Context app){file(app).delete();}
    static boolean available(Context app){return file(app).getBaseFile().isFile();}
    private static String tag(JSONObject saved)throws Exception{
        return android.util.Base64.encodeToString(java.security.MessageDigest.getInstance("SHA-256")
            .digest(saved.getString("url").getBytes("UTF-8")),android.util.Base64.NO_WRAP);
    }
    private static boolean current(Library app,String ticket)throws Exception{
        if(ticket.startsWith("cloud:"))return ticket.length()>6&&ticket.equals("cloud:"+app.login.cloud());
        JSONObject saved=PairedPC.read(app);
        if(saved==null||!tag(saved).equals(ticket))return false;
        int id=saved.getInt("owner");
        JSONObject user=app.login.profile();
        return id==0||user!=null&&user.optInt("id")==id;
    }
    static void snapshot(Library app,ConnectLink link,int version,Consumer<String> progress){
        try{
            JSONObject saved=PairedPC.read(app);
            if(saved==null||!saved.getString("url").startsWith("osuwave://connect/"+link.host+"/"+link.port+"/"+link.fingerprint+"/"))return;
            String ticket=tag(saved);
            JSONArray songs=new JSONArray();
            int cursor=0,total;
            do{
                if(link.closed||link.snapshot!=version)return;
                String route="/restore/"+version+"/"+cursor;
                JSONObject page=new JSONObject(new String(link.read(route,128*1024),"UTF-8"));
                int next=page.getInt("cursor");
                total=page.getInt("total");
                JSONArray rows=page.getJSONArray("songs");
                if(!page.optBoolean("installedOnly")||page.getInt("version")!=version||total<0||total>50000||next>total||
                    next<cursor||next==cursor&&total!=0||rows.length()>next-cursor)throw new IOException();
                for(int i=0;i<rows.length();i++){
                    JSONObject row=rows.getJSONObject(i);
                    new Song(row);
                    songs.put(row);
                }
                cursor=next;
                progress.accept(cursor+"/"+total);
            }while(cursor<total);
            byte[] data=new JSONObject().put("ticket",ticket).put("songs",songs).toString().getBytes("UTF-8");
            if(data.length>32*MB)throw new IOException();
            synchronized(RestorePC.class){
                if(link.closed||link.snapshot!=version||!current(app,ticket))return;
                AtomicFile target=file(app);
                FileOutputStream out=target.startWrite();
                try{out.write(data);target.finishWrite(out);}
                catch(IOException e){target.failWrite(out);throw e;}
            }
            progress.accept("✓ "+songs.length());
        }catch(Exception ignored){progress.accept("—");}
    }
    private static synchronized JSONObject read(Context app)throws Exception{
        return new JSONObject(new String(file(app).readFully(),"UTF-8"));
    }

    private static AtomicFile cache(Context app){
        return new AtomicFile(new File(app.getNoBackupFilesDir(),"account-library-v1.json"));
    }
    static synchronized void clearCloud(Context app){cache(app).delete();}
    private static String stamp(String token)throws Exception{
        return android.util.Base64.encodeToString(java.security.MessageDigest.getInstance("SHA-256")
            .digest(token.getBytes("UTF-8")),android.util.Base64.NO_WRAP);
    }
    private static List<JSONObject> verified(JSONObject data)throws Exception{
        JSONArray rows=data.getJSONArray("songs");
        if(rows.length()>50000)throw new IOException();
        List<JSONObject> list=new ArrayList<>(rows.length());
        for(int i=0;i<rows.length();i++){
            JSONObject row=rows.getJSONObject(i);
            new Song(row);
            list.add(row);
        }
        return list;
    }
    private static synchronized JSONObject cached(Context app,String owner){
        try{
            AtomicFile source=cache(app);
            if(source.getBaseFile().length()>40L*MB)return null;
            JSONObject data=new JSONObject(new String(source.readFully(),"UTF-8"));
            if(!owner.equals(data.getString("owner"))||!data.getString("revision").matches("[0-9a-f-]{36}"))return null;
            verified(data);
            return data;
        }catch(Exception invalid){return null;}
    }
    private static JSONObject online(Library app)throws Exception{
        String token=app.login.cloud();
        if(token.isEmpty())throw new IOException();
        String owner=stamp(token);
        JSONObject old=cached(app,owner);
        JSONObject reply=request(token,old);
        if(!token.equals(app.login.cloud()))throw new IOException();
        if(reply==null){clearCloud(app);throw new IOException();}
        if(reply!=old&&!reply.has("songs")&&reply.has("personal")){
            if(old==null||!reply.getString("catalog").equals(old.optString("catalog",old.getString("revision"))))
                throw new IOException();
            reply.put("songs",old.getJSONArray("songs"));
        }
        if(reply!=old&&reply.has("base")){
            try{
                if(old==null||!old.getString("revision").equals(reply.getString("base")))throw new IOException();
                JSONArray pairs=reply.getJSONArray("runs");
                if(pairs.length()>100000)throw new IOException();
                int[] runs=new int[pairs.length()];
                for(int i=0;i<runs.length;i++)runs[i]=pairs.getInt(i);
                List<JSONObject> rows=CloudPatch.merge(verified(old),verified(reply),runs,reply.getInt("total"));
                reply=new JSONObject().put("revision",reply.getString("revision")).put("songs",new JSONArray(rows));
            }catch(Exception badPatch){
                reply=request(token,null);
                if(reply==null||reply.has("base"))throw new IOException();
            }
        }
        if(reply!=old){
            verified(reply);
            if(reply.has("revision")){
                byte[] bytes=reply.put("owner",owner).toString().getBytes("UTF-8");
                synchronized(RestorePC.class){
                    if(!token.equals(app.login.cloud()))throw new IOException();
                    if(bytes.length<=40*MB&&app.getNoBackupFilesDir().getUsableSpace()>bytes.length+RESERVE){
                        AtomicFile target=cache(app);
                        try{
                            FileOutputStream out=target.startWrite();
                            try{out.write(bytes);target.finishWrite(out);}
                            catch(IOException e){target.failWrite(out);}
                        }catch(IOException ignored){}
                    }
                }
            }else clearCloud(app);
        }
        return reply.put("ticket","cloud:"+token);
    }
    private static JSONObject request(String token,JSONObject old)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL("https://connect.osuwave.app/api/library").openConnection();
        c.setRequestProperty("Authorization","Bearer "+token);
        c.setRequestProperty("Accept-Encoding","gzip");
        c.setRequestProperty("X-Wave-Sync","1");
        if(old!=null){
            c.setRequestProperty("X-Wave-Revision",old.getString("revision"));
            c.setRequestProperty("X-Wave-Catalog",old.optString("catalog",old.getString("revision")));
        }
        c.setUseCaches(false);c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(10000);c.setReadTimeout(30000);
        try{
            int code=c.getResponseCode();
            if(code==429)throw new Limited();
            if(code==204&&old!=null)return old;
            if(code==404||code==401)return null;
            if(code!=200)throw new IOException();
            try(InputStream in=c.getInputStream()){
                return new JSONObject(Maps.text(()->"gzip".equalsIgnoreCase(c.getContentEncoding())?
                    new GZIPInputStream(in):in,40*MB));
            }
        }finally{c.disconnect();}
    }
    // Keep references separate from the playable tracks. A download assigns a local
    // filename to Song.track and must never mutate a row in the saved catalog.
    static Catalog account(Library app,String token){
        try{
            if(token.isEmpty())return null;
            JSONObject data;
            try{data=online(app);}
            catch(Exception unavailable){
                data=cached(app,stamp(token));
                if(data==null)return null;
                data.put("ticket","cloud:"+token);
            }
            return current(app,data.getString("ticket"))&&data.getString("ticket").equals("cloud:"+token)?new Catalog(data):null;
        }catch(Exception invalid){return null;}
    }
    static final class Catalog {
        final List<String> names=new ArrayList<>();
        final List<List<Track>> lists=new ArrayList<>();
        final Set<String> favorites=new HashSet<>();
        final String revision;
        boolean liked(Track row){
            if(row==null||favorites.isEmpty())return false;
            if(favorites.contains(row.file)||favorites.contains("account-"+row.file))return true;
            Track ref=index.recording(row);
            return ref!=null&&favorites.contains(ref.file);
        }
        final String ticket;
        final Map<String,Song> songs=new LinkedHashMap<>();
        final Index index;
        Catalog(JSONObject data)throws Exception{
            ticket=data.getString("ticket");
            revision=data.optString("revision");
            List<Track> sequence=new ArrayList<>();
            Map<String,Track> tracks=new LinkedHashMap<>();
            Set<String> seen=new HashSet<>();
            JSONArray rows=data.getJSONArray("songs");
            if(rows.length()>50000)throw new IOException();
            for(int i=0;i<rows.length();i++){
                Song song=new Song(rows.getJSONObject(i));
                boolean account=ticket.startsWith("cloud:");
                if(!account&&!seen.add(song.hash))continue;
                String key=account?"account-"+song.set+"-"+song.hash:"pc-"+song.set+"-"+song.map+(song.map==0?"-"+song.hash:"");
                Track ref=new Track(song.track.title,song.track.artist,key);
                ref.remote=true;
                ref.modes=song.track.modes;
                ref.add(song.set,song.map);
                sequence.add(ref);
                tracks.put(key,ref);
                songs.put(key,song);
            }
            index=new Index(tracks);
            JSONObject personal=data.optJSONObject("personal");
            if(personal!=null&&personal.optInt("schema")==1){
                JSONArray hearts=personal.getJSONArray("favorites");
                for(int i=0;i<hearts.length();i++){
                    Track ref=sequence.get(hearts.getInt(i));
                    favorites.add(ref.file);
                    favorites.add("account-"+songs.get(ref.file).hash);
                }
                JSONArray groups=personal.getJSONArray("lists");
                for(int i=0;i<groups.length();i++){
                    JSONObject group=groups.getJSONObject(i);
                    names.add(group.getString("name"));
                    JSONArray ids=group.getJSONArray("songs");
                    List<Track> list=new ArrayList<>();
                    for(int j=0;j<ids.length();j++)list.add(sequence.get(ids.getInt(j)));
                    lists.add(list);
                }
            }
        }
        Song find(Track row){
            if(row.file!=null)return songs.get(row.file);
            if(row.ids.isEmpty())return null;
            Track ref=index.recording(row);
            return ref==null?null:songs.get(ref.file);
        }
    }
    static Catalog catalog(Library app){
        try{
            JSONObject data=read(app);
            String ticket=data.getString("ticket");
            if(!ticket.startsWith("cloud:")&&current(app,ticket))return new Catalog(data);
        }catch(Exception ignored){}
        return null;
    }
    static void open(Home home,Library app){open(home,app,false);}
    static void open(Home home,Library app,boolean cloud){
        if(app.busy){home.toast(t(R.string.loading));return;}
        if(cloud)home.toast(t(R.string.loading));
        new Thread(()->{
            try{
                JSONObject data=cloud?online(app):read(app);
                String ticket=data.getString("ticket");
                if(!current(app,ticket))throw new IOException();
                JSONArray rows=data.getJSONArray("songs");
                List<Song> tracks=new ArrayList<>();
                Set<String> seen=new HashSet<>();
                for(int i=0;i<rows.length();i++){
                    Song song=new Song(rows.getJSONObject(i));
                    if(seen.add(song.hash))tracks.add(song);
                }
                home.runOnUiThread(()->{
                    if(home.isFinishing()||home.isDestroyed())return;
                    choose(home,app,ticket,tracks);
                });
            }catch(Limited e){home.runOnUiThread(()->home.toast(t(R.string.cloud_limited)));}
            catch(Exception e){home.runOnUiThread(()->home.toast(t(cloud?R.string.cloud_wait:R.string.pc_offline)));}
        },"restore-list").start();
    }
    static android.app.Dialog choose(Home home,Library app,String ticket,List<Song> tracks){
        if(tracks.isEmpty()){home.toast(t(R.string.pc_none));return null;}
        RestoreSelection<Song> state=new RestoreSelection<>();
        for(Song item:tracks)if(app.tracks.containsKey(item.hash)||app.index.match(item.track)!=null)state.local.add(item);
        Set<Song> selected=state.selected;
        android.app.Dialog dialog=new android.app.Dialog(home,android.R.style.Theme_Material_NoActionBar);
        LinearLayout body=Home.line(home,true);
        int pad=Home.dp(home,14);
        body.setClipToPadding(false);WaveUI.edge(dialog.getWindow());WaveUI.insets(home,body,740,21);body.setBackground(home.design.surface());
        boolean cloud=ticket.startsWith("cloud:");
        LinearLayout header=WaveUI.header(home,dialog,t(cloud?R.string.cloud_music:R.string.pc_restore));
        LinearLayout.LayoutParams end=new LinearLayout.LayoutParams(Home.dp(home,44),Home.dp(home,44));
        end.rightMargin=-Home.dp(home,11);
        header.addView(WaveUI.icon(home,R.drawable.glyph_refresh,21,Home.PINK,t(R.string.wave_refresh),()->{
            dialog.dismiss();open(home,app,cloud);
        }),end);body.addView(header,-1,-2);
        LinearLayout tabs=Home.line(home,false);
        TextView all=home.button(t(R.string.all_music),null);
        TextView top=home.button(t(R.string.cloud_top),null);
        tabs.addView(all,Home.stretch());
        tabs.addView(top,Home.stretch());
        body.addView(tabs,-1,Home.dp(home,44));
        EditText search=new EditText(home);
        search.setSingleLine();
        search.setTextSize(15);
        search.setHint(t(R.string.search));
        search.setTextColor(Home.WHITE);
        search.setHintTextColor(Home.MUTED);
        search.setBackground(Home.bg(home,0x14ffffff,12));search.setPadding(pad,0,pad,0);search.setMinHeight(Home.dp(home,46));
        search.setImeOptions(android.view.inputmethod.EditorInfo.IME_ACTION_DONE);

        LinearLayout info=Home.line(home,false);
        TextView count=Home.text(home,"",13,Home.MUTED);
        TextView bulk=home.button("",null);
        info.addView(count,Home.stretch());
        info.addView(bulk,-2,-2);

        ListView list=new ListView(home);list.setTag("downloads");list.setVerticalScrollBarEnabled(false);
        BaseAdapter rows=new BaseAdapter(){
            public int getCount(){return state.shown.size();}
            public Song getItem(int i){return state.shown.get(i);}
            public long getItemId(int i){return i;}
            public boolean areAllItemsEnabled(){return false;}
            public boolean isEnabled(int i){return !state.local.contains(getItem(i));}
            public android.view.View getView(int i,android.view.View recycled,android.view.ViewGroup parent){
                LinearLayout row=(LinearLayout)recycled;
                if(row==null){
                    row=Home.line(home,false);
                    row.setPadding(Home.dp(home,8),0,Home.dp(home,8),0);row.setMinimumHeight(Home.dp(home,59));
                    ImageView cover=new ImageView(home);cover.setBackground(Home.bg(home,Home.PANEL,9));cover.setClipToOutline(true);cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
                    row.addView(cover,Home.dp(home,47),Home.dp(home,47));
                    LinearLayout labels=Home.line(home,true);labels.setPadding(Home.dp(home,12),0,pad/2,0);
                    labels.addView(Home.text(home,"",15,Home.WHITE),-1,-2);
                    ((TextView)labels.getChildAt(0)).setTypeface(Home.face(home,true));
                    labels.addView(Home.text(home,"",13,Home.MUTED),-1,-2);
                    row.addView(labels,Home.stretch());
                    TextView size=Home.text(home,"",12,Home.MUTED);size.setPadding(0,0,Home.dp(home,12),0);row.addView(size,-2,-2);
                    ImageView check=new ImageView(home);
                    row.addView(check,Home.dp(home,26),Home.dp(home,26));
                }
                Song item=getItem(i);
                boolean local=state.local.contains(item),picked=selected.contains(item);
                Track stored=local?app.tracks.get(item.hash):null;
                if(stored==null&&local)stored=app.index.match(item.track);
                home.thumbnail((ImageView)row.getChildAt(0),stored==null?item.track:stored,item.track.title);
                LinearLayout labels=(LinearLayout)row.getChildAt(1);
                ((TextView)labels.getChildAt(0)).setText(item.track.title);
                ((TextView)labels.getChildAt(1)).setText(item.track.artist);
                ((TextView)row.getChildAt(2)).setText(local?t(R.string.pc_on_device):
                    item.bytes>0?Words.size(item.bytes,false):"");
                ImageView check=(ImageView)row.getChildAt(3);
                check.setImageResource(local||picked?R.drawable.glyph_check:0);
                check.setColorFilter(picked?0xff21121a:home.design.muted());
                int inset=Home.dp(home,local?2:4);check.setPadding(inset,inset,inset,inset);
                android.graphics.drawable.GradientDrawable circle=Home.bg(home,picked?Home.WHITE:0,20);
                if(!local&&!picked)circle.setStroke(Home.dp(home,1),0xff77727f);
                check.setBackground(circle);
                row.setBackground(picked?WaveUI.choice(home,true,11):null);row.setSelected(picked);
                return row;
            }
        };
        list.setDivider(new android.graphics.drawable.ColorDrawable(0));list.setDividerHeight(Home.dp(home,4));list.setAdapter(rows);
        TextView empty=Home.text(home,"",14,Home.MUTED);
        empty.setGravity(android.view.Gravity.CENTER);
        empty.setSingleLine(false);
        LinearLayout searchSlot=Home.line(home,true);body.addView(searchSlot,-1,-2);
        body.addView(info,-1,Home.dp(home,33));
        LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,0,1);lp.leftMargin=lp.rightMargin=-Home.dp(home,8);
        lp.topMargin=Home.dp(home,2);body.addView(list,lp);
        body.addView(empty,new LinearLayout.LayoutParams(-1,0,1));
        list.setEmptyView(empty);
        TextView space=Home.text(home,"",12,Home.MUTED);
        space.setGravity(android.view.Gravity.END);
        space.setPadding(0,pad/2,0,pad/2);
        LinearLayout tally=Home.line(home,false);
        TextView pickedCount=Home.text(home,"",13,Home.WHITE);
        pickedCount.setTypeface(Home.face(home,true));tally.addView(pickedCount,Home.stretch());tally.addView(space,-2,-2);body.addView(tally,-1,-2);
        ProgressBar meter=new ProgressBar(home,null,android.R.attr.progressBarStyleHorizontal);
        meter.setMax(1000);
        meter.setProgressDrawable(new android.graphics.drawable.Drawable(){
            final android.graphics.Paint ink=new android.graphics.Paint(1);
            public void draw(android.graphics.Canvas c){
                int w=getBounds().width(),h=getBounds().height();
                float used=(float)(1.-(double)app.getFilesDir().getUsableSpace()/Math.max(1,app.getFilesDir().getTotalSpace()));
                ink.setColor(0xff37353d);c.drawRoundRect(0,0,w,h,h,h,ink);
                ink.setColor(0xff746979);c.drawRoundRect(0,0,w*used,h,h,h,ink);
                ink.setColor(Home.PINK);c.drawRect(w*used,0,w*Math.min(1,used+meter.getProgress()/1000f),h,ink);
            }
            public int getOpacity(){return android.graphics.PixelFormat.TRANSLUCENT;}
            public void setAlpha(int a){}
            public void setColorFilter(android.graphics.ColorFilter f){}
        });
        body.addView(meter,-1,Home.dp(home,5));
        LinearLayout footer=Home.line(home,false);
        footer.setGravity(android.view.Gravity.CENTER);
        TextView save=home.button("",null);
        footer.setBackground(WaveUI.choice(home,true,15));
        save.setTextColor(Home.WHITE);save.setTextSize(15);
        save.setMinHeight(Home.dp(home,54));
        save.setCompoundDrawables(WaveUI.glyph(home,R.drawable.glyph_import,21,Home.WHITE),null,null,null);
        save.setCompoundDrawablePadding(Home.dp(home,10));
        footer.addView(save,-2,-2);footer.setOnClickListener(v->{if(save.isEnabled())save.performClick();});
        LinearLayout.LayoutParams footerParams=new LinearLayout.LayoutParams(-1,-2);
        footerParams.topMargin=Home.dp(home,16);body.addView(footer,footerParams);
        dialog.setContentView(body);
        android.view.Window window=dialog.getWindow();
        window.setBackgroundDrawableResource(android.R.color.transparent);
        window.setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE
            |android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN);
        android.util.DisplayMetrics metrics=home.getResources().getDisplayMetrics();
        window.setLayout(-1,-1);
        Runnable update=()->{
            long bytes=0;
            for(Song item:selected)bytes+=item.bytes;
            long free=app.getFilesDir().getUsableSpace();
            pickedCount.setText(t(R.string.wave_selected)+" "+Words.tracks(selected.size()));
            space.setText(t(R.string.link_free)+" "+Words.size(free,true));
            meter.setProgress((int)Math.min(1000,bytes*1000.0/Math.max(1,app.getFilesDir().getTotalSpace())));meter.invalidate();
            save.setEnabled(!selected.isEmpty()&&bytes+RESERVE<free);
            footer.setAlpha(save.isEnabled()?1f:.45f);footer.setEnabled(save.isEnabled());
            save.setText(selected.size()==1?t(R.string.osz_site):t(R.string.mirror_download)+(bytes>0?" · "+Words.size(bytes,false):""));
            bulk.setText(t(state.all()?R.string.pc_unselect:R.string.pc_select));
            bulk.setEnabled(!state.available.isEmpty());
            bulk.setAlpha(bulk.isEnabled()?1f:.4f);
            rows.notifyDataSetChanged();
        };
        Runnable refresh=()->{
            state.filter(tracks,search.getText().toString());
            for(TextView tab:new TextView[]{all,top}){
                boolean active=(tab==top)==state.frequent;
                WaveUI.tab(home,tab,active,true);
            }
            count.setText(state.shown.size()==tracks.size()?Words.tracks(tracks.size()):state.shown.size()+" / "+tracks.size());
            empty.setText(t(state.frequent&&search.getText().toString().trim().isEmpty()?R.string.pc_no_top:R.string.pc_no_results));
            body.requestLayout();
            update.run();
            list.setSelection(0);
        };
        searchSlot.addView(WaveUI.field(home,search,()->WaveUI.choices(home,t(R.string.search),
            Arrays.asList(t(R.string.all_music),t(R.string.wave_filter),t(R.string.stream_pc)),i->{
                if(i==2){dialog.dismiss();home.connect.listen();return;}
                state.missingOnly=i==1;refresh.run();
            })));
        all.setOnClickListener(v->{state.frequent=false;refresh.run();});
        top.setOnClickListener(v->{state.frequent=true;refresh.run();});
        search.addTextChangedListener(new android.text.TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){}
            public void afterTextChanged(android.text.Editable s){refresh.run();}
        });
        list.setOnItemClickListener((v,row,i,id)->{
            Song item=state.shown.get(i);
            if(!state.local.contains(item)&&!selected.add(item))selected.remove(item);
            update.run();
        });
        bulk.setOnClickListener(v->{state.toggleAll();update.run();});
        dialog.show();body.requestApplyInsets();
        save.setOnClickListener(v->{
            Runnable start=()->{
                if(app.busy){home.toast(t(R.string.loading));return;}
                dialog.dismiss();
                app.restoreSongs(ticket,new ArrayList<>(selected));
            };
            if(selected.isEmpty())return;
            if(selected.size()==1){
                int set=selected.iterator().next().set;
                dialog.dismiss();
                home.officialMap(set);
                return;
            }
            Runnable authorized=()->{
                if(app.allowedMirrors()==0)home.chooseMirrors(start);
                else start.run();
            };
            new AlertDialog.Builder(home).setTitle(t(R.string.mirror_download)+" · "+selected.size())
                .setMessage(t(R.string.pc_notice)).setNegativeButton(t(R.string.cancel),null)
                .setPositiveButton(t(R.string.pc_saveone),(d,w)->authorized.run()).show();
        });
        refresh.run();
        return dialog;
    }
    static Track fetch(Library app,File dir,String ticket,Song song,Mirror mirrors)throws Exception{
        mirrors.colors=Library.chartArt;
        if(!app.restoring||!current(app,ticket))throw new Mirror.Pause();
        String audio=Maps.cachedAudio(Player.musicCache(app),dir,song.hash);
        if(audio==null)audio=mirrors.fetch(app.getCacheDir(),dir,song.set,song.map,song.hash,()->app.restoring&&current(app,ticket));
        if(!app.restoring||!current(app,ticket))throw new Mirror.Pause();
        song.track.file=audio;
        return song.track;
    }
}
