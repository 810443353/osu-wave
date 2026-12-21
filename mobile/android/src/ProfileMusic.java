package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.Intent;
import android.media.MediaPlayer;
import android.net.Uri;
import java.net.*;
import java.util.*;
import java.io.IOException;
import org.json.*;
import static com.tohrumeow.osuwave.preview.Words.t;

// Same public lists as the desktop profile. No osu! cookies or credentials.
final class ProfileMusic {
    private final Home home;
    private final Library app;
    private MediaPlayer sample;
    ProfileMusic(Home home,Library app){this.home=home;this.app=app;}

    static void site(Home home,int id){
        try{
            home.startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse("https://osu.ppy.sh/beatmapsets"+(id>0?"/"+id:""))));
        }catch(Exception e){home.toast(t(R.string.pc_failed));}
    }
    void open(int user){
        WaveUI.choices(home,t(R.string.pc_profile),Arrays.asList(t(R.string.favorites),t(R.string.pc_played)),i->load(user,i==1,0));
    }
    private void load(int user,boolean played,int offset){
        String title=t(played?R.string.pc_played:R.string.favorites);
        AlertDialog loading=new AlertDialog.Builder(home).setTitle(title).setMessage("…")
            .setNegativeButton(t(R.string.cancel),null).show();
        new Thread(()->{
            LinkedHashMap<Integer,String> tracks=new LinkedHashMap<>();
            int count=-1;
            try{
                URL url=new URL("https://osu.ppy.sh/users/"+user+"/beatmapsets/"+(played?"most_played":"favourite")+"?limit=50&offset="+offset);
                HttpURLConnection c=(HttpURLConnection)url.openConnection();
                c.setInstanceFollowRedirects(false);
                c.setRequestProperty("Accept","application/json");
                c.setRequestProperty("User-Agent","osu!wave/2.1 (https://github.com/tohrumeow/osu-wave)");
                c.setConnectTimeout(7000);c.setReadTimeout(12000);
                try{
                    if(c.getResponseCode()!=200)throw new IOException();
                    JSONArray list=new JSONArray(Maps.text(c::getInputStream,4<<20));
                    for(int i=0;i<list.length();i++){
                        JSONObject row=list.optJSONObject(i);
                        if(played&&row!=null)row=row.optJSONObject("beatmapset");
                        if(row==null||row.optInt("id")<1||row.optString("title").isEmpty())continue;
                        tracks.put(row.optInt("id"),row.optString("artist")+" — "+row.optString("title"));
                    }
                    count=list.length();
                }finally{c.disconnect();}
            }catch(Exception ignored){}
            int n=count;
            home.runOnUiThread(()->{
                if(!loading.isShowing()||home.isDestroyed()||home.isFinishing())return;
                loading.dismiss();
                if(tracks.isEmpty()){
                    new AlertDialog.Builder(home).setTitle(title).setMessage(t(n==0?R.string.empty_list:R.string.pc_failed))
                        .setPositiveButton(t(R.string.pc_discover),(d,i)->site(home,0)).setNegativeButton(t(R.string.done),null).show();
                    return;
                }
                List<Integer> ids=new ArrayList<>(tracks.keySet());
                List<String> options=new ArrayList<>(tracks.values());
                if(n==50&&offset<950)options.add(t(R.string.pc_more));
                WaveUI.choices(home,title,options,i->{
                    if(i==ids.size())load(user,played,offset+50);
                    else choose(ids.get(i),tracks.get(ids.get(i)));
                },ids.size());
            });
        }).start();
    }
    private void release(){
        if(sample!=null){sample.release();sample=null;}
    }
    private void choose(int id,String name){
        AlertDialog dialog=new AlertDialog.Builder(home).setTitle(name).setMessage(t(R.string.pc_how))
            .setPositiveButton(t(R.string.pc_getmap),(d,w)->site(home,id))
            .setNeutralButton(t(R.string.pc_sample),null).setNegativeButton(t(R.string.done),null)
            .setOnDismissListener(d->release()).show();
        android.widget.Button button=dialog.getButton(AlertDialog.BUTTON_NEUTRAL);
        button.setOnClickListener(v->{
            if(sample!=null){release();button.setText(t(R.string.pc_sample));return;}
            if(app.player!=null)app.player.pause();
            sample=new MediaPlayer();
            button.setText("■");
            sample.setOnPreparedListener(p->{if(sample==p)p.start();});
            sample.setOnCompletionListener(p->{release();button.setText(t(R.string.pc_sample));});
            sample.setOnErrorListener((p,a,b)->{release();button.setText(t(R.string.pc_sample));home.toast(t(R.string.pc_failed));return true;});
            try{
                sample.setDataSource("https://b.ppy.sh/preview/"+id+".mp3");
                sample.prepareAsync();
            }catch(Exception e){release();button.setText(t(R.string.pc_sample));home.toast(t(R.string.pc_failed));}
        });
    }
}
