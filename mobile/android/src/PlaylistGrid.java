package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.*;
import android.graphics.drawable.GradientDrawable;
import android.view.*;
import android.widget.*;
import java.util.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Maps.Track;
import static com.tohrumeow.osuwave.preview.Words.t;

final class PlaylistGrid extends Dialog {
    private final RestorePC.Catalog snapshot;
    private final Home h;
    private final Library app;
    private final GridView grid;
    private final List<Long> ids;
    private final java.util.function.LongConsumer open;
    PlaylistGrid(Home h,Library app,java.util.function.LongConsumer open,Runnable imports){
        super(h,android.R.style.Theme_Material_NoActionBar);
        this.h=h;this.app=app;this.open=open;
        ids=new ArrayList<>(app.lists.keySet());
        snapshot=h.accountPC;
        if(snapshot!=null)for(int i=0;i<snapshot.lists.size();i++)ids.add(-2L-i);
        LinearLayout root=line(h,true);root.setGravity(Gravity.TOP);
        root.setBackground(h.design.surface());WaveUI.insets(h,root,1020,20,4);
        LinearLayout heading=WaveUI.header(h,this,t(R.string.playlists));
        heading.addView(WaveUI.icon(h,R.drawable.glyph_import,22,PINK,t(R.string.import_action),()->{dismiss();imports.run();}),dp(h,44),dp(h,44));
        root.addView(heading,-1,-2);
        LinearLayout quick=line(h,false);
        quick.setGravity(Gravity.TOP);quick.setBaselineAligned(false);
        quick.setPadding(0,dp(h,10),0,dp(h,6));
        for(int i=0;i<2;i++){
            int id=-i;
            TextView link=h.button(t(i==0?R.string.all_music:R.string.favorites),()->select(id));
            link.setTextSize(13);link.setGravity(Gravity.CENTER);
            link.setTextColor(WHITE);
            link.setCompoundDrawables(WaveUI.glyph(h,i==0?R.drawable.glyph_library:R.drawable.glyph_heart,18,link.getCurrentTextColor()),null,null,null);
            link.setCompoundDrawablePadding(dp(h,5));
            link.setPadding(dp(h,10),0,dp(h,10),0);
            WaveUI.select(link,app.selected==id,13);
            LinearLayout.LayoutParams lp=stretch();lp.setMargins(i==0?0:dp(h,10),0,0,0);
            quick.addView(link,lp);
        }
        root.addView(quick,-1,-2);
        TextView create=h.button(t(R.string.add_list),()->{dismiss();h.newLocalPlaylist();});
        create.setTextColor(PINK);
        root.addView(create,-1,dp(h,48));
        grid=new GridView(h);grid.setVerticalScrollBarEnabled(false);
        grid.setHorizontalSpacing(dp(h,16));grid.setVerticalSpacing(dp(h,20));
        grid.setNumColumns(columns());grid.setStretchMode(GridView.STRETCH_COLUMN_WIDTH);
        grid.setPadding(0,0,0,dp(h,14));grid.setClipToPadding(true);
        grid.setAdapter(new BaseAdapter(){
            public int getCount(){return ids.size();}
            public Long getItem(int i){return ids.get(i);}
            public long getItemId(int i){return ids.get(i);}
            public View getView(int i,View old,ViewGroup parent){
                long id=ids.get(i);
                if(old!=null&&Long.valueOf(id).equals(old.getTag())&&old.getWidth()==grid.getColumnWidth())return old;
                return tile(id,Math.max(dp(h,90),grid.getColumnWidth()));
            }
        });
        root.addView(grid,new LinearLayout.LayoutParams(-1,0,1));
        if(ids.isEmpty()){
            grid.setVisibility(View.GONE);
            TextView add=h.button(t(R.string.import_files),()->{dismiss();imports.run();});
            WaveUI.styleRow(h,add,R.drawable.wave_tracks,true);root.addView(add,-1,-2);
        }
        if(app.selected>0){
            TextView remove=h.button(t(R.string.delete_current),()->new AlertDialog.Builder(h)
                .setTitle(app.listName(app.selected)).setMessage(t(R.string.music_stays))
                .setNegativeButton(t(R.string.cancel),null).setPositiveButton(t(R.string.delete_action),(d,w)->{dismiss();app.deleteList();}).show());
            root.addView(remove,-1,-2);
        }
        if(h.tablet!=null)root.addView(h.tabletMini(this::dismiss),-1,-2);
        setContentView(root);
    }
    private int columns(){
        int width=Math.min(1020,h.getResources().getConfiguration().screenWidthDp);
        return Math.max(2,width/182);
    }
    private void select(long id){dismiss();open.accept(id);}
    private void edit(long id){
        if(!app.artwork(id).exists()){h.pickArtwork(id);return;}
        WaveUI.options(h,app.listName(id),Arrays.asList(t(R.string.pick_cover),t(R.string.track_covers)),
            i->{if(i==0)h.pickArtwork(id);else app.artwork(id,null,this::reload);},0,-1,new int[]{R.drawable.glyph_palette,R.drawable.glyph_collections});
    }
    void reload(){
        int pos=grid.getFirstVisiblePosition();
        grid.setAdapter(grid.getAdapter());
        grid.setSelection(pos);
    }
    private View tile(long id,int size){
        LinearLayout card=line(h,true);card.setTag(id);
        FrameLayout cover=new FrameLayout(h);
        GradientDrawable surface=bg(h,0xff29262f,h.design.vinyl()?9:16);
        cover.setBackground(surface);cover.setClipToOutline(true);
        if(id==app.selected){
            GradientDrawable border=bg(h,0,h.design.vinyl()?9:16);border.setStroke(dp(h,2),PINK);
            cover.setForeground(border);
        }
        int position=(int)(-2-id);
        boolean cloud=id<=-2;
        List<Track> songs=cloud?snapshot.lists.get(position):app.previews.getOrDefault(id,Collections.emptyList());
        boolean custom=!cloud&&app.artwork(id).isFile();
        int cells=custom||songs.size()<2?1:4;
        for(int i=0;i<cells;i++){
            FrameLayout box=new FrameLayout(h);
            ImageView empty=new ImageView(h);
            empty.setImageResource(R.drawable.glyph_playlists);empty.setColorFilter(0x66ffffff);
            box.addView(empty,new FrameLayout.LayoutParams(dp(h,24),dp(h,24),Gravity.CENTER));
            ImageView art=new ImageView(h);art.setScaleType(ImageView.ScaleType.CENTER_CROP);
            box.addView(art,-1,-1);
            if(custom)MapArt.custom(art,app.artwork(id));
            else if(!songs.isEmpty()){
                Track ref=songs.get(i%songs.size()),match=app.playable(ref);
                MapArt.bind(art,match==null?ref:match);
            }
            int side=cells==1?size:(size+1)/2;
            FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(side,side);
            lp.leftMargin=(i%2)*side;lp.topMargin=(i/2)*side;
            cover.addView(box,lp);
        }
        card.addView(cover,size,size);
        LinearLayout info=line(h,false);
        TextView title=text(h,cloud?"☁ · "+snapshot.names.get(position):app.listName(id),14,id==app.selected?PINK:WHITE);title.setTypeface(face(h,true));
        TextView count=text(h,Words.tracks(cloud?songs.size():app.lengths.getOrDefault(id,0)),12,MUTED);
        LinearLayout text=line(h,true);text.addView(title,-1,-2);text.addView(count,-1,-2);
        info.addView(text,stretch());
        ImageButton palette=WaveUI.icon(h,R.drawable.glyph_palette,19,MUTED,t(R.string.pick_cover)+" · "+app.listName(id),()->edit(id));
        if(!cloud)info.addView(palette,dp(h,42),dp(h,46));card.addView(info,-1,-2);
        card.setOnClickListener(v->select(id));if(!cloud)card.setOnLongClickListener(v->{edit(id);return true;});
        return card;
    }
}
