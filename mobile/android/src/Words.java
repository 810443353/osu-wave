package com.tohrumeow.osuwave.preview;

import android.app.AlertDialog;
import android.content.*;
import android.content.res.*;
import android.os.LocaleList;
import android.widget.Toast;
import java.util.Locale;
import java.util.Arrays;

final class Words {
    static final String[] codes={"","en","ru","ja","zh-Hans","es","fr","pt-BR","de"};
    private static volatile Resources res;
    private static boolean automatic;
    static String t(int id){return res.getString(id);}
    static Locale locale(){return res.getConfiguration().getLocales().get(0);}
    static String tracks(int n){
        String quantity=String.format(locale(),"%,d",n);
        if(!"ru".equals(locale().getLanguage()))return quantity;
        int last=n%10;
        return quantity+(n%100>=11&&n%100<=14?" треков":last==1?" трек":last>=2&&last<=4?" трека":" треков");
    }
    static String size(long bytes,boolean gb){
        boolean ru="ru".equals(locale().getLanguage());
        return String.format(locale(),"%.1f ",bytes/(gb?1000000000.0:1000000.0))+(gb?(ru?"ГБ":"GB"):(ru?"МБ":"MB"));
    }
    static String language(){
        if(automatic)return t(R.string.system_language);
        Locale locale=res.getConfiguration().getLocales().get(0);
        String name=locale.getDisplayLanguage(locale);
        return name.isEmpty()?name:name.substring(0,1).toUpperCase(locale)+name.substring(1);
    }
    static Locale preferred(LocaleList locales){
        for(int i=0;i<locales.size();i++){
            Locale candidate=locales.get(i);
            for(int j=1;j<codes.length;j++)
                if(Locale.forLanguageTag(codes[j]).getLanguage().equals(candidate.getLanguage()))return candidate;
        }
        return Locale.ENGLISH;
    }
    static void init(Context c){
        String lang=c.getSharedPreferences("wave",0).getString("language","");
        automatic=lang.isEmpty()||!Arrays.asList(codes).contains(lang);
        Configuration conf=new Configuration();
        conf.setLocale(automatic?preferred(c.getResources().getConfiguration().getLocales()):Locale.forLanguageTag(lang));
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
            .setSingleChoiceItems(new String[]{t(R.string.system_language),"English","Русский","日本語","简体中文",
                    "Español","Français","Português (Brasil)","Deutsch"},
                Math.max(0,Arrays.asList(codes).indexOf(lang)),(d,i)->{
                    d.dismiss();
                    String value=codes[i];
                    if(lang.equals(value))return;
                    prefs.edit().putString("language",value).apply();
                    init(home);
                    Library app=(Library)home.getApplication();
                    if(app.player!=null)app.player.refreshLanguage();
                    home.recreate();
                }).show();
    }
}
