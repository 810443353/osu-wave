package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.*;
import android.graphics.*;
import android.media.MediaPlayer;
import android.net.Uri;
import android.text.InputType;
import android.util.LruCache;
import android.view.*;
import android.view.inputmethod.*;
import android.widget.*;
import java.io.*;
import java.net.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.OnlineSearch.*;
import static com.tohrumeow.osuwave.preview.Words.t;
import com.tohrumeow.osuwave.preview.Maps.Track;

final class DiscoverDialog {
    static final int PICK=78;
    final Home h;
    final Library app;
    final Dialog dialog;
    private final LinearLayout chips;
    private final EditText query;
    private final TextView filters,footer,notice;
    private final ListView list;
    private final List<BeatmapSet> rows=new ArrayList<>();
    private final Set<Integer> ids=new HashSet<>();
    private final ExecutorService searches=Executors.newCachedThreadPool(r->{
        Thread t=new Thread(r,"discover-search");
        t.setDaemon(true);
        return t;
    });
    private final ExecutorService downloads=Executors.newSingleThreadExecutor();
    private final ThreadPoolExecutor images=new ThreadPoolExecutor(2,2,0,TimeUnit.SECONDS,
        new ArrayBlockingQueue<Runnable>(32),new ThreadPoolExecutor.DiscardOldestPolicy());
    private final LruCache<String,Bitmap> cache=new LruCache<String,Bitmap>(4*1024*1024){
        protected int sizeOf(String key,Bitmap bitmap){return bitmap.getByteCount();}
    };
    static final class State {
        Params params;
        final List<BeatmapSet> rows=new ArrayList<>();
        boolean loaded,hasMore,fallback;
        String mirrorUsed="",noticeText="";
        int listIndex,listTop;
    }
    private Params params=new Params();
    private OnlineSearch.SearchCancel activeSearch;
    private Runnable watchdog;
    private int generation;
    private boolean loaded,hasMore,fallback;
    private String mirrorUsed="";
    private BeatmapSet selected;
    private boolean autoplay;
    private boolean noVideo;
    private int downloadingId;
    private String downloadStatus="";
    private AtomicBoolean downloadCancelled;
    private MediaPlayer sample;
    private int sampling;
    private final String defaultMirror="zh".equals(Words.locale().getLanguage())?"sayobot":"osudirect";
    private final String[] mirrorNames={"SayoBot","osu.direct","catboy.best"};
    private final String[] modes={t(R.string.ds_all),"osu!","taiko","catch","mania"};
    private final String[] states={t(R.string.ds_all),"Ranked","Loved","Qualified","Pending","WIP","Graveyard","Approved"};
    private final String[] ranks={"","1","4","3","0","-1","-2","2"};
    private final String[] sorts=t(R.string.ds_sorts).split(";");

    private Params defaultParams(){
        Params p=new Params();
        p.mirror=defaultMirror;
        p.mode="0";
        p.status="1";
        p.sort="ranked_date:desc";
        return p;
    }
    private static Float parseOptFloat(String raw){
        if(raw==null||raw.trim().isEmpty())return null;
        try{
            float f=Float.parseFloat(raw.trim());
            return Float.isFinite(f)&&f>=0?f:null;
        }catch(NumberFormatException e){return null;}
    }
    private Params loadPrefs(SharedPreferences prefs){
        Params p=defaultParams();
        String m=prefs.getString("discoverMirror",p.mirror);
        p.mirror=Arrays.asList(MIRRORS).contains(m)?m:defaultMirror;
        String mode=prefs.getString("discoverMode",p.mode);
        p.mode=(mode!=null&&(mode.isEmpty()||mode.matches("[0-3]")))?mode:"0";
        String st=prefs.getString("discoverStatus",p.status);
        p.status=Arrays.asList(ranks).contains(st)?st:"1";
        String so=prefs.getString("discoverSort",p.sort);
        p.sort=Arrays.asList(SORT).contains(so)?so:"ranked_date:desc";
        String g=prefs.getString("discoverGenre","");
        p.genre=(g!=null&&g.matches("[1-9]|1[0-4]"))?g:"";
        String l=prefs.getString("discoverLanguage","");
        p.language=(l!=null&&l.matches("[1-9]|1[0-4]"))?l:"";
        p.bpmFrom=parseOptFloat(prefs.getString("discoverBpmFrom",""));
        p.bpmTo=parseOptFloat(prefs.getString("discoverBpmTo",""));
        p.starsFrom=parseOptFloat(prefs.getString("discoverStarsFrom",""));
        p.starsTo=parseOptFloat(prefs.getString("discoverStarsTo",""));
        return p;
    }
    private void savePrefs(){
        h.getSharedPreferences("wave",0).edit()
            .putString("discoverMirror",params.mirror)
            .putString("discoverMode",params.mode)
            .putString("discoverStatus",params.status)
            .putString("discoverSort",params.sort)
            .putString("discoverGenre",params.genre)
            .putString("discoverLanguage",params.language)
            .putString("discoverBpmFrom",params.bpmFrom==null?"":params.bpmFrom.toString())
            .putString("discoverBpmTo",params.bpmTo==null?"":params.bpmTo.toString())
            .putString("discoverStarsFrom",params.starsFrom==null?"":params.starsFrom.toString())
            .putString("discoverStarsTo",params.starsTo==null?"":params.starsTo.toString())
            .putBoolean("discoverNoVideo",noVideo)
            .apply();
    }

    DiscoverDialog(Home home){
        h=home;
        app=(Library)h.getApplication();
        SharedPreferences prefs=h.getSharedPreferences("wave",0);
        noVideo=prefs.getBoolean("discoverNoVideo",true);
        State saved=h.discoverState;
        if(saved!=null&&saved.params!=null){
            params=saved.params.copy();
        }else{
            params=loadPrefs(prefs);
        }
        dialog=new Dialog(h,android.R.style.Theme_Material_NoActionBar);
        LinearLayout root=line(h,true);
        root.setBackground(h.design.surface());
        WaveUI.insets(h,root,760,14);
        LinearLayout header=WaveUI.header(h,dialog,t(R.string.discover));
        filters=action(t(R.string.ds_filter),this::advanced);
        header.addView(filters);
        root.addView(header);
        LinearLayout bar=line(h,false);
        query=new EditText(h);
        WaveUI.search(h,query);
        query.setHint(t(R.string.ds_hint));
        query.setSingleLine();
        query.setImeOptions(EditorInfo.IME_ACTION_SEARCH);
        query.setOnEditorActionListener((v,id,event)->{
            if(event==null||event.getAction()==KeyEvent.ACTION_UP)restart();
            return true;
        });
        bar.addView(query,new LinearLayout.LayoutParams(0,dp(h,46),1));
        bar.addView(WaveUI.icon(h,R.drawable.glyph_search,22,PINK,t(R.string.discover_search),this::restart),dp(h,48),dp(h,48));
        root.addView(bar);
        HorizontalScrollView scroll=new HorizontalScrollView(h);
        chips=line(h,false);
        scroll.addView(chips);
        root.addView(scroll,-1,-2);
        notice=text(h,"",12,MUTED);
        notice.setSingleLine(false);
        root.addView(notice);
        list=new ListView(h);
        list.setDivider(null);
        list.setDividerHeight(dp(h,10));
        footer=h.button("",null);
        footer.setSingleLine(false);
        list.addFooterView(footer,null,false);
        list.setAdapter(adapter);
        root.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        dialog.setContentView(root);
        dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        dialog.setOnDismissListener(d->{
            generation++;
            cancelSearch();
            params.query=query.getText().toString().trim();
            savePrefs();
            State snap=new State();
            snap.params=params.copy();
            snap.rows.addAll(rows);
            snap.loaded=loaded;
            snap.hasMore=hasMore;
            snap.fallback=fallback;
            snap.mirrorUsed=mirrorUsed;
            snap.noticeText=notice.getVisibility()==View.VISIBLE?notice.getText().toString():"";
            snap.listIndex=list.getFirstVisiblePosition();
            snap.listTop=list.getChildCount()>0?list.getChildAt(0).getTop():0;
            h.discoverState=snap;
            if(downloadCancelled!=null)downloadCancelled.set(true);
            searches.shutdownNow();
            downloads.shutdownNow();
            images.shutdownNow();
            stopSample();
            cache.evictAll();
            h.discover=null;
        });
        dialog.show();
        query.setText(params.query);
        if(saved!=null&&saved.loaded){
            renderChips();
            for(BeatmapSet s:saved.rows)if(ids.add(s.setId))rows.add(s);
            loaded=true;
            hasMore=saved.hasMore;
            fallback=saved.fallback;
            mirrorUsed=saved.mirrorUsed;
            if(!saved.noticeText.isEmpty()){
                notice.setVisibility(View.VISIBLE);
                notice.setText(saved.noticeText);
            }else if(fallback){
                notice.setVisibility(View.VISIBLE);
                notice.setText(t(R.string.ds_fallback)+" · "+mirrorLabel(mirrorUsed));
            }else{
                notice.setVisibility(View.GONE);
            }
            footer.setEnabled(hasMore);
            footer.setText((rows.isEmpty()?t(R.string.ds_empty)+"   ":"")+(hasMore?t(R.string.ds_more):""));
            footer.setOnClickListener(v->request());
            adapter.notifyDataSetChanged();
            int idx=saved.listIndex,top=saved.listTop;
            list.post(()->list.setSelectionFromTop(idx,top));
        }else{
            restart();
        }
    }

    private void cancelSearch(){
        if(watchdog!=null){list.removeCallbacks(watchdog);watchdog=null;}
        OnlineSearch.SearchCancel prev=activeSearch;
        activeSearch=null;
        if(prev!=null){
            Thread killer=new Thread(prev::cancel,"discover-cancel");
            killer.setDaemon(true);
            killer.start();
        }
    }
    private static String errorSummary(Throwable e){
        if(e instanceof SocketTimeoutException)return "timeout";
        if(e instanceof UnknownHostException)return "DNS error";
        String msg=e.getMessage();
        if(msg!=null&&!msg.trim().isEmpty())return msg.trim().length()>140?msg.trim().substring(0,140):msg.trim();
        return e.getClass().getSimpleName();
    }
    private int mirrorIndex(String id){
        int idx=Arrays.asList(MIRRORS).indexOf(id);
        return idx<0?0:idx;
    }
    private void saveMirror(String id){
        params.mirror=id;
        h.getSharedPreferences("wave",0).edit().putString("discoverMirror",id).apply();
    }

    private TextView action(String label,Runnable run){
        TextView v=h.button(label,run);
        v.setTextSize(13);
        v.setPadding(dp(h,10),0,dp(h,10),0);
        return v;
    }
    private void quick(String title,String[] names,int choice,java.util.function.IntConsumer update){
        TextView chip=action(title+" · "+names[choice],()->WaveUI.options(h,title,Arrays.asList(names),
            i->{update.accept(i);restart();},0,choice,null));
        chip.setTextColor(choice==0?MUTED:PINK);
        chips.addView(chip);
    }
    private String code(int i){return i==0?"":String.valueOf(i);}
    private int pos(String code){return code.isEmpty()?0:Integer.parseInt(code);}
    private void renderChips(){
        chips.removeAllViews();
        int mode=params.mode.isEmpty()?0:pos(params.mode)+1;
        int state=Math.max(0,Arrays.asList(ranks).indexOf(params.status));
        int sort=Math.max(0,Arrays.asList(SORT).indexOf(params.sort));
        int mirrorIdx=mirrorIndex(params.mirror);
        quick(t(R.string.ds_source),mirrorNames,mirrorIdx,i->{saveMirror(MIRRORS[i]);savePrefs();});
        quick(t(R.string.ds_mode),modes,mode,i->{params.mode=i==0?"":""+(i-1);savePrefs();});
        quick(t(R.string.ds_status),states,state,i->{params.status=ranks[i];savePrefs();});
        quick(t(R.string.ds_sort),sorts,sort,i->{params.sort=SORT[i];savePrefs();});
        TextView nv=action(t(R.string.ds_no_video)+(noVideo?" ✓":""),()->{
            noVideo=!noVideo;
            savePrefs();
            restart();
        });
        nv.setTextColor(noVideo?PINK:MUTED);
        chips.addView(nv);
        boolean active=!"0".equals(params.mode)||!"1".equals(params.status)||!"ranked_date:desc".equals(params.sort)
            ||!params.genre.isEmpty()||!params.language.isEmpty()
            ||params.bpmFrom!=null||params.bpmTo!=null||params.starsFrom!=null||params.starsTo!=null||!defaultMirror.equals(params.mirror);
        filters.setBackground(bg(h,active?0x35ff80ab:0,12));
        filters.setTextColor(active?PINK:WHITE);
    }
    private void restart(){
        ((InputMethodManager)h.getSystemService(Context.INPUT_METHOD_SERVICE)).hideSoftInputFromWindow(query.getWindowToken(),0);
        params.query=query.getText().toString().trim();
        params.offset=0;
        loaded=false;
        hasMore=false;
        fallback=false;
        mirrorUsed="";
        renderChips();
        stopSample();
        rows.clear();
        ids.clear();
        adapter.notifyDataSetChanged();
        notice.setVisibility(View.GONE);
        list.setSelection(0);
        request();
    }
    private void request(){
        cancelSearch();
        int token=++generation;
        Params p=params.copy();
        OnlineSearch.SearchCancel cancel=new OnlineSearch.SearchCancel();
        activeSearch=cancel;
        footer.setText(t(R.string.loading)+" · "+mirrorLabel(p.mirror));
        footer.setEnabled(false);
        Runnable wd=()->{
            if(token!=generation||!dialog.isShowing())return;
            cancelSearch();
            notice.setVisibility(View.VISIBLE);
            notice.setText(mirrorLabel(p.mirror)+": timeout");
            footer.setEnabled(true);
            footer.setText(t(R.string.ds_retry));
            footer.setOnClickListener(v->request());
        };
        watchdog=wd;
        list.postDelayed(wd,22000);
        searches.execute(()->{
            try{
                ResultSet result=search(p,cancel);
                h.runOnUiThread(()->{
                    if(token!=generation||!dialog.isShowing())return;
                    if(watchdog!=null){list.removeCallbacks(watchdog);watchdog=null;}
                    activeSearch=null;
                    loaded=true;
                    hasMore=result.hasMore;
                    fallback=result.fallback;
                    mirrorUsed=result.mirrorUsed;
                    notice.setVisibility(result.fallback?View.VISIBLE:View.GONE);
                    notice.setText(t(R.string.ds_fallback)+" · "+mirrorLabel(result.mirrorUsed));
                    for(BeatmapSet s:result.items)if(ids.add(s.setId))rows.add(s);
                    params.offset=result.offset+p.amount;
                    footer.setEnabled(result.hasMore);
                    footer.setText((rows.isEmpty()?t(R.string.ds_empty)+"   ":"")+(result.hasMore?t(R.string.ds_more):""));
                    footer.setOnClickListener(v->request());
                    adapter.notifyDataSetChanged();
                });
            }catch(Throwable e){
                if(cancel.isCancelled()||e instanceof InterruptedIOException)return;
                String detail=errorSummary(e);
                h.runOnUiThread(()->{
                    if(token!=generation||!dialog.isShowing())return;
                    if(watchdog!=null){list.removeCallbacks(watchdog);watchdog=null;}
                    activeSearch=null;
                    notice.setVisibility(View.VISIBLE);
                    notice.setText(detail);
                    footer.setEnabled(true);
                    footer.setText(t(R.string.ds_retry));
                    footer.setOnClickListener(v->request());
                });
            }
        });
    }

    private Spinner choice(LinearLayout body,int label,String[] labels,int index){
        body.addView(text(h,t(label),13,PINK));
        Spinner s=new Spinner(h);
        ArrayAdapter<String> a=new ArrayAdapter<>(h,android.R.layout.simple_spinner_item,labels);
        a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);
        s.setAdapter(a);
        s.setSelection(index);
        body.addView(s,-1,dp(h,48));
        return s;
    }
    private String[] categories(int key){return (t(R.string.ds_all)+";"+t(key)).split(";");}
    private EditText number(LinearLayout row,Float value,String hint){
        EditText input=new EditText(h);
        input.setSingleLine();
        input.setInputType(InputType.TYPE_CLASS_NUMBER|InputType.TYPE_NUMBER_FLAG_DECIMAL);
        input.setHint(hint);
        if(value!=null)input.setText(value.toString());
        row.addView(input,stretch());
        return input;
    }
    private Float read(EditText input){
        String s=input.getText().toString().trim().replace(',','.');
        if(s.isEmpty())return null;
        float f=Float.parseFloat(s);
        if(!Float.isFinite(f)||f<0)throw new NumberFormatException();
        return f;
    }
    private void advanced(){
        Dialog d=new Dialog(h,android.R.style.Theme_Material_NoActionBar);
        LinearLayout root=line(h,true);
        root.setBackground(h.design.surface());
        WaveUI.insets(h,root,580,18);
        root.addView(WaveUI.header(h,d,t(R.string.ds_filter)));
        ScrollView scroll=new ScrollView(h);
        LinearLayout body=line(h,true);
        scroll.addView(body);
        root.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        Spinner mode=choice(body,R.string.ds_mode,modes,params.mode.isEmpty()?0:pos(params.mode)+1);
        Spinner status=choice(body,R.string.ds_status,states,Arrays.asList(ranks).indexOf(params.status));
        Spinner sort=choice(body,R.string.ds_sort,sorts,Arrays.asList(SORT).indexOf(params.sort));
        Spinner source=choice(body,R.string.ds_source,mirrorNames,mirrorIndex(params.mirror));
        Spinner genre=choice(body,R.string.ds_genre,categories(R.string.ds_genres),pos(params.genre));
        Spinner language=choice(body,R.string.language,categories(R.string.ds_languages),pos(params.language));
        LinearLayout bpm=line(h,false),stars=line(h,false);
        body.addView(bpm);
        body.addView(stars);
        EditText min=number(bpm,params.bpmFrom,"BPM ≥"),max=number(bpm,params.bpmTo,"BPM ≤");
        EditText low=number(stars,params.starsFrom,t(R.string.ds_stars)+" ≥"),high=number(stars,params.starsTo,t(R.string.ds_stars)+" ≤");
        Switch nvSwitch=new Switch(h);
        nvSwitch.setText(t(R.string.ds_no_video));
        nvSwitch.setTextColor(WHITE);
        nvSwitch.setChecked(noVideo);
        body.addView(nvSwitch,-1,dp(h,48));
        LinearLayout buttons=line(h,false);
        buttons.addView(h.button(t(R.string.reset),()->{
            params=defaultParams();
            noVideo=true;
            savePrefs();
            d.dismiss();
            restart();
        }),stretch());
        buttons.addView(h.button(t(R.string.done),()->{
            Params p=defaultParams();
            try{
                p.bpmFrom=read(min);p.bpmTo=read(max);
                p.starsFrom=read(low);p.starsTo=read(high);
                if(p.bpmFrom!=null&&p.bpmTo!=null&&p.bpmFrom>p.bpmTo||
                    p.starsFrom!=null&&p.starsTo!=null&&p.starsFrom>p.starsTo)throw new NumberFormatException();
            }catch(NumberFormatException e){h.toast(t(R.string.ds_range));return;}
            int m=mode.getSelectedItemPosition();
            p.mode=m==0?"":""+(m-1);
            p.status=ranks[status.getSelectedItemPosition()];
            p.sort=SORT[sort.getSelectedItemPosition()];
            p.mirror=MIRRORS[Math.max(0,Math.min(MIRRORS.length-1,source.getSelectedItemPosition()))];
            p.genre=code(genre.getSelectedItemPosition());
            p.language=code(language.getSelectedItemPosition());
            p.query=query.getText().toString().trim();
            noVideo=nvSwitch.isChecked();
            params=p;
            savePrefs();
            d.dismiss();
            restart();
        }),stretch());
        root.addView(buttons);
        d.setContentView(root);
        d.show();
    }

    private void cover(ImageView view,BeatmapSet set){
        String url=set.coverUrl.isEmpty()
            ?("sayobot".equals(params.mirror)?"https://cdn.sayobot.cn:25225/beatmaps/"+set.setId+"/covers/cover.jpg":"https://assets.ppy.sh/beatmaps/"+set.setId+"/covers/list.jpg")
            :set.coverUrl;
        if(url.equals(view.getTag())&&view.getDrawable()!=null)return;
        view.setTag(url);
        Bitmap hit=cache.get(url);
        view.setImageBitmap(hit);
        if(hit!=null||images.isShutdown())return;
        images.execute(()->{
            try{
                byte[] bytes=fetch(url,1024*1024);
                BitmapFactory.Options o=new BitmapFactory.Options();
                o.inJustDecodeBounds=true;
                BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);
                if(o.outWidth<=0||o.outHeight<=0||o.outWidth>8192||o.outHeight>8192)return;
                o.inSampleSize=1;
                while(Math.max(o.outWidth,o.outHeight)/o.inSampleSize>320)o.inSampleSize*=2;
                o.inJustDecodeBounds=false;
                Bitmap b=BitmapFactory.decodeByteArray(bytes,0,bytes.length,o);
                if(b==null)return;
                cache.put(url,b);
                h.runOnUiThread(()->{if(dialog.isShowing()&&url.equals(view.getTag()))view.setImageBitmap(b);});
            }catch(IOException|RuntimeException ignored){}
        });
    }
    private final class Card {
        final LinearLayout box=line(h,true);
        final ImageView image=new ImageView(h);
        final TextView title=text(h,"",16,WHITE),artist=text(h,"",13,MUTED);
        final TextView badges=text(h,"",12,PINK),stats=text(h,"",12,WHITE);
        final LinearLayout buttons=line(h,false);
        Card(){
            box.setTag(this);
            box.setBackground(bg(h,PANEL,16));
            int gap=dp(h,12);
            box.setPadding(gap,gap,gap,0);
            LinearLayout top=line(h,false),info=line(h,true);
            image.setScaleType(ImageView.ScaleType.CENTER_CROP);
            image.setBackground(bg(h,0x18ffffff,10));
            image.setClipToOutline(true);
            top.addView(image,dp(h,72),dp(h,72));
            info.setPadding(gap,0,0,0);
            title.setTypeface(face(h,true));
            info.addView(title);
            artist.setPadding(0,dp(h,4),0,dp(h,4));
            info.addView(artist);
            badges.setSingleLine(false);
            info.addView(badges);
            top.addView(info,stretch());
            box.addView(top);
            stats.setPadding(0,gap,0,0);
            stats.setSingleLine(false);
            box.addView(stats);
            HorizontalScrollView actions=new HorizontalScrollView(h);
            actions.addView(buttons);
            box.addView(actions,-1,-2);
        }
        void bind(BeatmapSet s){
            Track track=app.findBySetId(s.setId);
            cover(image,s);
            title.setText(s.titleUnicode.isEmpty()?s.title:s.titleUnicode);
            artist.setText((s.artistUnicode.isEmpty()?s.artist:s.artistUnicode)+" · "+s.creator);
            StringBuilder tags=new StringBuilder(track==null?"":t(R.string.ds_local)+"  ·  ");
            tags.append(s.status);
            for(int i=0;i<4;i++)if((s.modes&(1<<i))!=0)tags.append("  ").append(modes[i+1]);
            badges.setText(tags);
            StringBuilder statLine=new StringBuilder();
            if(!s.beatmapStars.isEmpty())statLine.append(String.format(Words.locale(),"★ %.2f–%.2f   ",s.starsMin,s.starsMax));
            if(s.bpm>0)statLine.append(String.format(Words.locale(),"%.1f BPM   ",s.bpm));
            if(s.lengthSeconds>0)statLine.append(String.format(Words.locale(),"%d:%02d   ",s.lengthSeconds/60,s.lengthSeconds%60));
            statLine.append(String.format(Words.locale(),"▶ %,d   ♥ %,d",s.playCount,s.favouriteCount));
            stats.setText(statLine.toString());
            buttons.removeAllViews();
            boolean isDownloading=downloadingId==s.setId;
            TextView main;
            if(isDownloading){
                main=action(downloadStatus+" · "+t(R.string.cancel),()->{
                    if(downloadCancelled!=null)downloadCancelled.set(true);
                });
            }else if(track!=null){
                main=action(t(R.string.play),()->{
                    stopSample();
                    app.playWithRatings(track,s.beatmapStars,()->play(track));
                });
            }else{
                main=action(t(R.string.ds_download_play),()->download(s,true));
            }
            main.setBackground(bg(h,0x25ff80ab,12));
            main.setTextColor(PINK);
            buttons.addView(main);
            if(track!=null||!s.previewUrl.isEmpty()){
                buttons.addView(action(t(sampling==s.setId?R.string.stop:R.string.ds_preview),()->preview(track,s)));
            }
            if(track==null&&!isDownloading){
                buttons.addView(action(t(R.string.ds_download_only),()->download(s,false)));
            }
            buttons.addView(action(t(R.string.import_action),()->pick(s,false)));
            buttons.addView(action(t(R.string.open_map),()->{
                try{h.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(Maps.officialPage(s.setId))));}
                catch(ActivityNotFoundException e){h.toast(t(R.string.no_browser));}
            }));
        }
    }
    private final BaseAdapter adapter=new BaseAdapter(){
        public int getCount(){return rows.size();}
        public BeatmapSet getItem(int i){return rows.get(i);}
        public long getItemId(int i){return rows.get(i).setId;}
        public View getView(int i,View recycled,ViewGroup parent){
            Card c=recycled==null?new Card():(Card)recycled.getTag();
            c.bind(getItem(i));
            return c.box;
        }
    };
    private void play(Track track){
        if(!dialog.isShowing()||h.isDestroyed())return;
        stopSample();
        dialog.dismiss();
        h.playTracks(Collections.singletonList(track),0);
    }
    private void pick(BeatmapSet s,boolean play){
        if(app.busy){h.toast(t(R.string.loading));return;}
        selected=s;
        autoplay=play;
        try{h.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE),PICK);}
        catch(ActivityNotFoundException e){selected=null;h.toast(t(R.string.no_picker));}
    }
    void picked(Uri uri){
        BeatmapSet set=selected;
        selected=null;
        if(set==null||uri==null||!"content".equals(uri.getScheme()))return;
        boolean start=autoplay;
        h.toast(t(R.string.loading));
        app.importSelectedOsz(()->h.getContentResolver().openInputStream(uri),set.setId,set.beatmapStars,track->{
            if(!dialog.isShowing())return;
            adapter.notifyDataSetChanged();
            if(track==null)h.toast(t(R.string.ds_failed));
            else if(start&&app.visible)play(track);
            else h.toast(t(R.string.ds_local));
        });
    }
    void stopSample(){
        if(sample==null)return;
        sample.release();
        sample=null;
        sampling=0;
        adapter.notifyDataSetChanged();
    }
    private void download(BeatmapSet s,boolean startAfter){
        if(app.busy||downloadingId!=0){h.toast(t(R.string.loading));return;}
        if(s.downloadDisabled){h.toast(t(R.string.ds_failed));return;}
        stopSample();
        downloadingId=s.setId;
        downloadStatus="0%";
        AtomicBoolean cancelled=new AtomicBoolean(false);
        downloadCancelled=cancelled;
        String mirrorPref=params.mirror;
        boolean nv=noVideo;
        adapter.notifyDataSetChanged();
        File temp;
        try{
            temp=File.createTempFile("discover-"+s.setId+"-",".osz",h.getCacheDir());
        }catch(IOException e){
            downloadingId=0;downloadCancelled=null;adapter.notifyDataSetChanged();
            h.toast(t(R.string.ds_failed));
            return;
        }
        downloads.execute(()->{
            try{
                downloadOsz(s.setId,nv,mirrorPref,temp,(bytes,total,mirror)->{
                    String label=total>0?Math.min(100,(int)(100L*bytes/total))+"%":Words.size(bytes,true);
                    h.runOnUiThread(()->{
                        if(downloadingId==s.setId&&dialog.isShowing()){
                            downloadStatus=label;
                            adapter.notifyDataSetChanged();
                        }
                    });
                },cancelled);
                h.runOnUiThread(()->{
                    if(!dialog.isShowing()){temp.delete();return;}
                    downloadStatus=t(R.string.loading);
                    adapter.notifyDataSetChanged();
                    app.importDownloadedOsz(temp,s.setId,s.beatmapStars,track->{
                        downloadingId=0;
                        downloadCancelled=null;
                        if(!dialog.isShowing())return;
                        adapter.notifyDataSetChanged();
                        if(track==null)h.toast(t(R.string.ds_failed));
                        else if(startAfter&&app.visible)play(track);
                        else h.toast(t(R.string.ds_local));
                    });
                });
            }catch(InterruptedIOException stop){
                temp.delete();
                h.runOnUiThread(()->{
                    downloadingId=0;downloadCancelled=null;
                    if(dialog.isShowing())adapter.notifyDataSetChanged();
                });
            }catch(IOException|RuntimeException err){
                temp.delete();
                h.runOnUiThread(()->{
                    downloadingId=0;downloadCancelled=null;
                    if(dialog.isShowing()){
                        adapter.notifyDataSetChanged();
                        h.toast(t(R.string.ds_failed));
                    }
                });
            }
        });
    }
    private void preview(Track track,BeatmapSet set){
        int id=set.setId;
        boolean stop=sampling==id;
        stopSample();
        if(stop)return;
        MediaPlayer player=new MediaPlayer();
        sample=player;
        sampling=id;
        adapter.notifyDataSetChanged();
        try{
            if(track!=null){
                player.setDataSource(new File(h.getDir("music",0),track.file).getPath());
            }else if(!set.previewUrl.isEmpty()){
                player.setDataSource(set.previewUrl);
            }else{
                stopSample();return;
            }
            player.setOnPreparedListener(p->{
                if(sample!=p)return;
                if(app.player!=null&&app.player.playing)app.player.pause();
                if(track!=null)p.seekTo(p.getDuration()/3);
                p.start();
                list.postDelayed(()->{if(sample==p)stopSample();},15000);
            });
            player.setOnCompletionListener(p->{if(sample==p)stopSample();});
            player.setOnErrorListener((p,a,b)->{
                if(sample==p){stopSample();h.toast(t(R.string.audio_failed));}
                return true;
            });
            player.prepareAsync();
        }catch(IOException|RuntimeException e){stopSample();h.toast(t(R.string.audio_failed));}
    }
}
