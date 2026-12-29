package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.SharedPreferences;
import android.graphics.*;
import android.text.*;
import android.util.LruCache;
import android.view.*;
import android.widget.*;
import java.io.File;
import java.text.SimpleDateFormat;
import java.util.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Maps.Track;
import static com.tohrumeow.osuwave.preview.Words.t;

final class HistoryDialog {
    final Home h;
    final Library app;
    final Dialog dialog;
    private final EditText query;
    private final TextView empty;
    private final ListView list;
    private final SharedPreferences plays;
    private final File musicDir;
    private final List<PlayHistory.Entry> all=new ArrayList<>();
    private final List<PlayHistory.Entry> shown=new ArrayList<>();
    private final LruCache<String,Bitmap> covers=new LruCache<String,Bitmap>(2*1024*1024){
        protected int sizeOf(String key,Bitmap bitmap){return bitmap.getByteCount();}
    };
    private final SimpleDateFormat sameDay=new SimpleDateFormat("HH:mm",Locale.getDefault());
    private final SimpleDateFormat otherDay=new SimpleDateFormat("MM-dd HH:mm",Locale.getDefault());
    private final Calendar calNow=Calendar.getInstance();
    private final Calendar calItem=Calendar.getInstance();

    HistoryDialog(Home home){
        h=home;
        app=(Library)h.getApplication();
        plays=h.getSharedPreferences("plays",0);
        musicDir=h.getDir("music",0);
        dialog=new Dialog(h,android.R.style.Theme_Material_NoActionBar);
        LinearLayout root=line(h,true);
        root.setBackground(h.design.surface());
        WaveUI.insets(h,root,760,14);
        LinearLayout header=WaveUI.header(h,dialog,t(R.string.history_title));
        TextView clearBtn=h.button(t(R.string.history_clear),this::confirmClear);
        clearBtn.setTextSize(13);
        clearBtn.setPadding(dp(h,10),0,dp(h,10),0);
        header.addView(clearBtn);
        root.addView(header);
        query=new EditText(h);
        WaveUI.search(h,query);
        query.setHint(t(R.string.search));
        query.setSingleLine();
        query.addTextChangedListener(new TextWatcher(){
            public void beforeTextChanged(CharSequence s,int a,int b,int c){}
            public void onTextChanged(CharSequence s,int a,int b,int c){filter();}
            public void afterTextChanged(Editable s){}
        });
        LinearLayout.LayoutParams sp=new LinearLayout.LayoutParams(-1,dp(h,46));
        sp.setMargins(0,dp(h,6),0,dp(h,10));
        root.addView(query,sp);
        empty=text(h,t(R.string.history_empty),14,MUTED);
        empty.setGravity(Gravity.CENTER);
        empty.setPadding(0,dp(h,28),0,dp(h,28));
        list=new ListView(h);
        list.setDivider(null);
        list.setDividerHeight(dp(h,6));
        list.setAdapter(adapter);
        list.setOnItemClickListener((parent,view,pos,id)->playAt(pos));
        root.addView(empty,-1,-2);
        root.addView(list,new LinearLayout.LayoutParams(-1,0,1));
        dialog.setContentView(root);
        dialog.getWindow().setSoftInputMode(WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_HIDDEN|WindowManager.LayoutParams.SOFT_INPUT_ADJUST_RESIZE);
        dialog.setOnDismissListener(d->{
            covers.evictAll();
            h.history=null;
        });
        reload();
        dialog.show();
    }

    private void confirmClear(){
        if(all.isEmpty())return;
        new AlertDialog.Builder(h)
            .setTitle(t(R.string.history_title))
            .setMessage(t(R.string.history_clear)+"?")
            .setNegativeButton(t(R.string.cancel),null)
            .setPositiveButton(t(R.string.history_clear),(d,w)->{
                PlayHistory.clear(h);
                reload();
            }).show();
    }

    private void reload(){
        all.clear();
        all.addAll(PlayHistory.load(h));
        filter();
    }

    private void filter(){
        String q=query.getText().toString().trim().toLowerCase(Locale.ROOT);
        shown.clear();
        for(PlayHistory.Entry e:all){
            if(q.isEmpty()||TrackSearch.matches(new Track(e.title,e.artist,e.file),app.tracks.get(e.file),q))shown.add(e);
        }
        empty.setVisibility(shown.isEmpty()?View.VISIBLE:View.GONE);
        list.setVisibility(shown.isEmpty()?View.GONE:View.VISIBLE);
        adapter.notifyDataSetChanged();
    }

    private String formatTime(long ms){
        if(ms<=0)return "";
        calNow.setTimeInMillis(System.currentTimeMillis());
        calItem.setTimeInMillis(ms);
        boolean today=calNow.get(Calendar.YEAR)==calItem.get(Calendar.YEAR)
            &&calNow.get(Calendar.DAY_OF_YEAR)==calItem.get(Calendar.DAY_OF_YEAR);
        Date d=new Date(ms);
        return (today?sameDay:otherDay).format(d);
    }

    private Bitmap loadCover(String hash){
        if(hash==null||!hash.matches("[a-f0-9]{64}"))return null;
        Bitmap cached=covers.get(hash);
        if(cached!=null)return cached;
        File jpg=new File(musicDir,hash+".jpg");
        if(!jpg.isFile())return null;
        BitmapFactory.Options o=new BitmapFactory.Options();
        o.inJustDecodeBounds=true;
        BitmapFactory.decodeFile(jpg.getPath(),o);
        if(o.outWidth<=0||o.outHeight<=0)return null;
        o.inSampleSize=1;
        while(Math.max(o.outWidth,o.outHeight)/o.inSampleSize>160)o.inSampleSize*=2;
        o.inJustDecodeBounds=false;
        Bitmap b=BitmapFactory.decodeFile(jpg.getPath(),o);
        if(b!=null)covers.put(hash,b);
        return b;
    }

    private void playAt(int pos){
        if(pos<0||pos>=shown.size())return;
        PlayHistory.Entry picked=shown.get(pos);
        Track target=app.tracks.get(picked.file);
        if(target==null){
            h.toast(t(R.string.need_map));
            return;
        }
        List<Track> queue=new ArrayList<>();
        int startIndex=0;
        for(PlayHistory.Entry e:shown){
            Track tr=app.tracks.get(e.file);
            if(tr==null)continue;
            if(tr==target)startIndex=queue.size();
            queue.add(tr);
        }
        if(queue.isEmpty()){h.toast(t(R.string.need_map));return;}
        dialog.dismiss();
        h.playTracks(queue,startIndex);
    }

    private final class Row {
        final LinearLayout box=line(h,false);
        final ImageView cover=new ImageView(h);
        final TextView title=text(h,"",15,WHITE);
        final TextView artist=text(h,"",13,MUTED);
        final TextView meta=text(h,"",12,MUTED);
        Row(){
            box.setTag(this);
            box.setGravity(Gravity.CENTER_VERTICAL);
            box.setBackground(bg(h,PANEL,14));
            int pad=dp(h,10);
            box.setPadding(pad,pad,pad,pad);
            cover.setScaleType(ImageView.ScaleType.CENTER_CROP);
            cover.setBackground(bg(h,0x18ffffff,10));
            cover.setClipToOutline(true);
            box.addView(cover,dp(h,52),dp(h,52));
            LinearLayout info=line(h,true);
            info.setPadding(dp(h,12),0,dp(h,8),0);
            title.setTypeface(face(h,true));
            title.setSingleLine();
            artist.setSingleLine();
            artist.setPadding(0,dp(h,3),0,0);
            info.addView(title);
            info.addView(artist);
            box.addView(info,stretch());
            meta.setGravity(Gravity.END);
            box.addView(meta);
        }
        void bind(PlayHistory.Entry e){
            Bitmap art=loadCover(e.file);
            if(art!=null)cover.setImageBitmap(art);
            else cover.setImageResource(WaveUI.jacket(e.file));
            boolean current=app.player!=null&&app.player.track!=null&&e.file.equals(app.player.track.file);
            title.setText(e.title.isEmpty()?e.file:e.title);
            title.setTextColor(current?PINK:WHITE);
            artist.setText(e.artist);
            int count=plays.getInt(e.file,0);
            String when=formatTime(e.playedAt);
            meta.setText(count>0?(when.isEmpty()?"×"+count:when+"\n×"+count):when);
            meta.setTextColor(app.tracks.containsKey(e.file)?MUTED:0x88b1acbb);
        }
    }

    private final BaseAdapter adapter=new BaseAdapter(){
        public int getCount(){return shown.size();}
        public PlayHistory.Entry getItem(int i){return shown.get(i);}
        public long getItemId(int i){return i;}
        public View getView(int i,View recycled,ViewGroup parent){
            Row r=recycled==null?new Row():(Row)recycled.getTag();
            r.bind(getItem(i));
            return r.box;
        }
    };
}
