package com.tohrumeow.osuwave.preview;

import android.app.AlertDialog;
import android.content.*;
import android.content.res.*;
import android.widget.Toast;
import java.util.Locale;

final class Words {
    private static volatile Resources res;
    static String t(int id){return res.getString(id);}
    static void init(Context c){
        Configuration conf=new Configuration(c.getResources().getConfiguration());
        String lang=c.getSharedPreferences("wave",0).getString("language","");
        if(!lang.isEmpty())conf.setLocale(Locale.forLanguageTag(lang));
        res=c.createConfigurationContext(conf).getResources();
    }
    static void choose(Home home){
        if(home.room!=null&&home.room.connected()){
            Toast.makeText(home,t(R.string.end_room_first),Toast.LENGTH_SHORT).show();
            return;
        }
        SharedPreferences prefs=home.getSharedPreferences("wave",0);
        String lang=prefs.getString("language","");
        new AlertDialog.Builder(home).setTitle(t(R.string.language))
            .setSingleChoiceItems(new String[]{t(R.string.system),"English","Русский"},
                "ru".equals(lang)?2:"en".equals(lang)?1:0,(d,i)->{
                    d.dismiss();
                    String value=i==1?"en":i==2?"ru":"";
                    if(lang.equals(value))return;
                    prefs.edit().putString("language",value).apply();
                    init(home);
                    home.recreate();
                }).show();
    }
}
