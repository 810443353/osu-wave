package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.*;
import android.content.res.ColorStateList;
import android.net.Uri;
import android.widget.*;
import java.io.*;
import java.util.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

final class HitDialog {
    static final int PICK=77;
    final Home h;
    final Library app;
    final SharedPreferences prefs;
    final Dialog dialog;
    final LinearLayout body;

    static void show(Home h){
        if(!h.isFinishing()&&!h.isDestroyed())new HitDialog(h);
    }
    static void install(Home h,Uri uri){
        new Thread(()->{
            String imported=null;
            try{imported=HitSkins.importOsk(h,uri);}catch(Exception ignored){}
            String id=imported;
            h.runOnUiThread(()->{
                if(id!=null){
                    h.getSharedPreferences("wave",0).edit().putString("hitsSkin",id).apply();
                    Player p=((Library)h.getApplication()).player;
                    if(p!=null)p.refreshHits();
                }
                h.toast(t(id==null?R.string.hits_failed:R.string.hits_imported));
                show(h);
            });
        },"osk-import").start();
    }
    private HitDialog(Home home){
        h=home;app=(Library)h.getApplication();prefs=h.getSharedPreferences("wave",0);
        dialog=new Dialog(h,android.R.style.Theme_Material_NoActionBar);
        LinearLayout panel=line(h,true);
        panel.setBackground(h.design.surface());WaveUI.insets(h,panel,600,18);
        panel.addView(WaveUI.header(h,dialog,t(R.string.hits_title)),-1,-2);
        ScrollView scroll=new ScrollView(h);
        body=line(h,true);scroll.addView(body);panel.addView(scroll,-1,-1);
        toggle(R.string.hits_enabled,"hitsEnabled",true);
        TextView musicLabel=label(R.string.hits_music_volume);
        SeekBar musicBar=new SeekBar(h);
        int musicPct=Math.round(Math.max(0f,Math.min(1f,prefs.getFloat("gain",1f)))*100);
        musicBar.setMax(100);musicBar.setProgress(musicPct);
        musicBar.setProgressTintList(ColorStateList.valueOf(PINK));musicBar.setThumbTintList(ColorStateList.valueOf(WHITE));
        musicLabel.setText(t(R.string.hits_music_volume)+" · "+musicPct+"%");
        musicBar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar b){}
            public void onStopTrackingTouch(SeekBar b){}
            public void onProgressChanged(SeekBar b,int n,boolean user){
                if(!user)return;
                musicLabel.setText(t(R.string.hits_music_volume)+" · "+n+"%");
                if(app.player!=null)app.player.volume(n/100f);
                else prefs.edit().putFloat("gain",n/100f).apply();
                if(h.tablet!=null)h.tablet.sync();
            }
        });
        body.addView(musicBar,-1,dp(h,48));
        TextView volume=label(R.string.hits_volume);
        SeekBar bar=new SeekBar(h);
        bar.setMax(200);bar.setProgress(Math.max(0,Math.min(200,Math.round(prefs.getFloat("hitsVolume",.5f)*100))));
        bar.setProgressTintList(ColorStateList.valueOf(PINK));bar.setThumbTintList(ColorStateList.valueOf(WHITE));
        volume.setText(t(R.string.hits_volume)+" · "+bar.getProgress()+"%");
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar b){}
            public void onStopTrackingTouch(SeekBar b){}
            public void onProgressChanged(SeekBar b,int n,boolean user){
                if(!user)return;
                volume.setText(t(R.string.hits_volume)+" · "+n+"%");
                prefs.edit().putFloat("hitsVolume",n/100f).apply();
                if(app.player!=null)app.player.setHitsVolume(n/100f);
            }
        });
        body.addView(bar,-1,dp(h,48));
        TextView test=h.button(t(R.string.hits_test),()->{
            Player cur=app.player;
            File mapSamples=cur!=null&&cur.hasHitsData()?new File(h.getDir("music",0),cur.track.file+".samples"):null;
            boolean preferMap=!prefs.getBoolean("hitsSkinOnly",false);
            HitPlayer.playPreviewTap(h,prefs.getString("hitsSkin",HitSkins.CLASSIC),mapSamples,preferMap,prefs.getFloat("hitsVolume",.5f));
        });
        test.setBackground(bg(h,0x25ff80ab,12));test.setTextColor(PINK);
        body.addView(test,-1,-2);
        Player p=app.player;
        if(p!=null&&p.hasHitsData()){
            syncOffset(p.track.file,p.track.title);
            difficulties(p.track.file);
        }else label(R.string.hits_missing);
        skins();
        dialog.setContentView(panel);dialog.show();
    }
    private void syncOffset(String hash,String songTitle){
        int initial=HitPlayer.savedOffsetMs(prefs,hash);
        TextView heading=label(R.string.hits_offset);
        SeekBar bar=new SeekBar(h);
        bar.setMax(200);
        bar.setProgress((initial+500)/5);
        bar.setProgressTintList(ColorStateList.valueOf(PINK));
        bar.setThumbTintList(ColorStateList.valueOf(WHITE));
        Runnable[] show=new Runnable[1];
        java.util.function.IntConsumer apply=ms->{
            int clamped=Math.max(-500,Math.min(500,ms));
            HitPlayer.saveOffsetMs(prefs,hash,clamped);
            if(app.player!=null)app.player.setHitsOffset(clamped);
            heading.setText(t(R.string.hits_offset)+" · "+(clamped>0?"+":"")+clamped+" ms");
        };
        show[0]=()->{
            int cur=HitPlayer.savedOffsetMs(prefs,hash);
            bar.setProgress((cur+500)/5);
            heading.setText(t(R.string.hits_offset)+" · "+(cur>0?"+":"")+cur+" ms");
        };
        bar.setOnSeekBarChangeListener(new SeekBar.OnSeekBarChangeListener(){
            public void onStartTrackingTouch(SeekBar b){}
            public void onStopTrackingTouch(SeekBar b){}
            public void onProgressChanged(SeekBar b,int n,boolean user){if(user)apply.accept((n-100)*5);}
        });
        heading.setText(t(R.string.hits_offset)+" · "+(initial>0?"+":"")+initial+" ms");
        LinearLayout row=line(h,false);
        row.addView(h.button("−10",()->{apply.accept(HitPlayer.savedOffsetMs(prefs,hash)-10);show[0].run();}),dp(h,52),dp(h,44));
        row.addView(bar,stretch());
        row.addView(h.button("+10",()->{apply.accept(HitPlayer.savedOffsetMs(prefs,hash)+10);show[0].run();}),dp(h,52),dp(h,44));
        row.addView(h.button("0",()->{apply.accept(0);show[0].run();}),dp(h,44),dp(h,44));
        body.addView(row,-1,-2);
        TextView hint=text(h,(songTitle==null||songTitle.isEmpty()?"":songTitle+" · ")+t(R.string.hits_offset_hint),12,MUTED);
        hint.setSingleLine(false);
        body.addView(hint,-1,-2);
    }
    private void refresh(){if(app.player!=null)app.player.refreshHits();}
    private void rebuild(){refresh();dialog.dismiss();show(h);}
    private TextView label(int id){
        TextView v=text(h,t(id),14,MUTED);
        v.setSingleLine(false);v.setPadding(0,dp(h,15),0,dp(h,8));body.addView(v,-1,-2);
        return v;
    }
    private void toggle(int title,String key,boolean initial){
        Switch v=new Switch(h);v.setText(t(title));v.setTypeface(face(h,true));v.setTextColor(WHITE);
        v.setMinHeight(dp(h,54));v.setSwitchPadding(dp(h,12));
        v.setChecked(prefs.getBoolean(key,initial));
        v.setOnCheckedChangeListener((button,value)->{
            prefs.edit().putBoolean(key,value).apply();refresh();
        });
        body.addView(v,-1,-2);
    }
    private void choose(int title,List<String> names,int index,java.util.function.IntConsumer select){
        label(title);
        TextView button=h.button(names.get(index),()->WaveUI.options(h,t(title),names,select,0,index,null));
        WaveUI.styleRow(h,button,R.drawable.wave_disc,true);body.addView(button,-1,-2);
    }
    private void difficulties(String hash){
        try{
            List<Hitsounds.Chart> charts=Hitsounds.readMeta(new File(h.getDir("music",0),hash+".hits"));
            int selected=HitPlayer.selected(charts,prefs,hash);
            if(selected>=0){
                List<String> names=new ArrayList<>();
                for(Hitsounds.Chart c:charts)names.add((c.version.isEmpty()?"#"+c.mapId:c.version)
                    +(c.stars>0?String.format(Words.locale(),"  ★ %.2f",c.stars):""));
                choose(R.string.hits_difficulty,names,selected,i->{
                    Hitsounds.Chart c=charts.get(i);
                    prefs.edit().putString("hitChart/"+hash,c.mapId+"\n"+c.version).apply();rebuild();
                });
                return;
            }
        }catch(IOException ignored){}
        label(R.string.hits_missing);
    }
    private void skins(){
        boolean preferMap=!prefs.getBoolean("hitsSkinOnly",false);
        Switch prefer=new Switch(h);prefer.setText(t(R.string.hits_prefer_map));prefer.setTypeface(face(h,true));prefer.setTextColor(WHITE);
        prefer.setMinHeight(dp(h,54));prefer.setSwitchPadding(dp(h,12));
        prefer.setChecked(preferMap);
        prefer.setOnCheckedChangeListener((button,value)->{
            prefs.edit().putBoolean("hitsSkinOnly",!value).apply();rebuild();
        });
        body.addView(prefer,-1,-2);
        TextView hint=text(h,t(R.string.hits_prefer_map_hint),12,MUTED);
        hint.setSingleLine(false);hint.setPadding(0,0,0,dp(h,6));
        body.addView(hint,-1,-2);
        Player cur=app.player;
        if(cur!=null&&cur.hasHitsData()){
            int count=HitPlayer.countMapSamples(new File(h.getDir("music",0),cur.track.file+".samples"));
            TextView status=text(h,count>0?t(R.string.hits_map_found)+" · "+count:t(R.string.hits_map_none),12,count>0&&preferMap?PINK:MUTED);
            status.setSingleLine(false);status.setPadding(0,0,0,dp(h,8));
            body.addView(status,-1,-2);
        }
        Map<String,String> skins=new LinkedHashMap<>();
        skins.put(HitSkins.CLASSIC,t(R.string.hits_classic));
        skins.put(HitSkins.SYNTH,t(R.string.hits_builtin));
        skins.putAll(HitSkins.list(h));
        List<String> ids=new ArrayList<>(skins.keySet());
        String saved=prefs.getString("hitsSkin",HitSkins.CLASSIC);
        String selected=saved.isEmpty()?HitSkins.CLASSIC:saved;
        int index=Math.max(0,ids.indexOf(selected));
        choose(R.string.hits_skin,new ArrayList<>(skins.values()),index,i->{
            prefs.edit().putString("hitsSkin",ids.get(i)).apply();rebuild();
        });
        body.addView(h.button(t(R.string.hits_import),()->{
            try{
                h.startActivityForResult(new Intent(Intent.ACTION_OPEN_DOCUMENT)
                    .addCategory(Intent.CATEGORY_OPENABLE).setType("*/*"),PICK);
                dialog.dismiss();
            }catch(ActivityNotFoundException ex){h.toast(t(R.string.no_picker));}
        }),-1,-2);
        if(HitSkins.valid(selected)&&skins.containsKey(selected))body.addView(h.button(t(R.string.hits_delete),()->
            new AlertDialog.Builder(h).setTitle(t(R.string.hits_delete)).setMessage(skins.get(selected))
                .setNegativeButton(android.R.string.cancel,null).setPositiveButton(android.R.string.ok,(d,i)->{
                    HitSkins.delete(h,selected);
                    prefs.edit().putString("hitsSkin",HitSkins.CLASSIC).apply();rebuild();
                }).show()),-1,-2);
    }
}
