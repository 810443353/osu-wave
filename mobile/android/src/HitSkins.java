package com.tohrumeow.osuwave.preview;

import android.content.Context;
import android.database.Cursor;
import android.net.Uri;
import android.provider.OpenableColumns;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.regex.Pattern;
import java.util.zip.*;

final class HitSkins {
    static final String CLASSIC="classic-legacy";
    static final String SYNTH="synth";
    private static final String[] CLASSIC_FILES={
        "normal-hitnormal.wav","normal-hitwhistle.wav","normal-hitfinish.wav","normal-hitclap.wav",
        "soft-hitnormal.wav","soft-hitwhistle.wav","soft-hitfinish.wav","soft-hitclap.wav",
        "drum-hitnormal.wav","drum-hitwhistle.wav","drum-hitfinish.wav","drum-hitclap.wav"
    };
    private static final Pattern HIT=Pattern.compile("(normal|soft|drum)-hit(normal|whistle|finish|clap)\\d*\\.(wav|ogg|mp3)",Pattern.CASE_INSENSITIVE);
    static File root(Context c){return new File(c.getFilesDir(),"hit-skins");}
    static synchronized File ensureClassic(Context c){
        File dir=new File(root(c),CLASSIC);
        if(!dir.isDirectory()&&!dir.mkdirs())return null;
        int ok=0;
        for(String name:CLASSIC_FILES){
            File dest=new File(dir,name);
            if(dest.isFile()&&dest.length()>0){ok++;continue;}
            try(InputStream in=c.getAssets().open("hit-skins/classic-legacy/"+name)){
                File tmp=new File(dir,name+".tmp");
                try(OutputStream out=new FileOutputStream(tmp)){Maps.copy(in,out,2*Maps.MB);}
                if(!tmp.renameTo(dest)){dest.delete();tmp.renameTo(dest);}
                if(dest.isFile()&&dest.length()>0)ok++;
            }catch(IOException ignored){}
        }
        return ok>0?dir:null;
    }
    static File resolveSkinDir(Context c,String id){
        if(SYNTH.equals(id))return null;
        if(id==null||id.isEmpty()||CLASSIC.equals(id))return ensureClassic(c);
        return valid(id)?new File(root(c),id):null;
    }
    static String importOsk(Context c,Uri uri)throws IOException{
        String name=uri.getLastPathSegment();
        try(Cursor cursor=c.getContentResolver().query(uri,new String[]{OpenableColumns.DISPLAY_NAME},null,null,null)){
            if(cursor!=null&&cursor.moveToFirst())name=cursor.getString(0);
        }
        try(InputStream in=c.getContentResolver().openInputStream(uri)){
            if(in==null)throw new IOException();
            return importOsk(root(c),name,in);
        }
    }
    static String importOsk(File root,String displayName,InputStream input)throws IOException{
        String id=UUID.randomUUID().toString();
        File folder=new File(root,id);
        if(!folder.mkdirs())throw new IOException();
        boolean done=false;
        try{
            int count=0,remaining=64*Maps.MB,expanded=384*Maps.MB,added=0;
            try(ZipInputStream zip=new ZipInputStream(new BufferedInputStream(input))){
                byte[] buffer=new byte[32768];
                for(ZipEntry e;(e=zip.getNextEntry())!=null;){
                    if(++count>4096)throw new IOException("Entry limit");
                    String path=Maps.key(e.getName()),name=path.substring(path.lastIndexOf('/')+1);
                    File file=new File(folder,name);
                    if(e.isDirectory()||!HIT.matcher(name).matches()||file.exists()){
                        for(int n;(n=zip.read(buffer))!=-1;)if((expanded-=n)<0)throw new IOException("Expansion limit");
                        continue;
                    }
                    try(OutputStream out=new FileOutputStream(file)){
                        long size=Maps.copy(zip,out,remaining,root.getUsableSpace());
                        remaining-=size;
                        if(size>0)added++;else file.delete();
                    }
                }
            }
            if(added==0)throw new IOException("No samples");
            String label=displayName==null?"":displayName.replaceFirst("(?i)\\.osk$","").trim();
            if(label.isEmpty())label=id;
            try(OutputStream out=new FileOutputStream(new File(folder,"skin.name"))){
                out.write(label.substring(0,Math.min(180,label.length())).getBytes(StandardCharsets.UTF_8));
            }
            done=true;
            return id;
        }finally{if(!done)remove(folder);}
    }
    static Map<String,String> list(Context c){
        Map<String,String> names=new LinkedHashMap<>();
        File[] dirs=root(c).listFiles();
        if(dirs!=null)for(File dir:dirs){
            if(!valid(dir.getName()))continue;
            try{names.put(dir.getName(),Maps.text(()->new FileInputStream(new File(dir,"skin.name")),1024));}
            catch(IOException ignored){}
        }
        return names;
    }
    static boolean valid(String id){return id!=null&&id.matches("[0-9a-f-]{36}");}
    static void delete(Context c,String id){if(valid(id))remove(new File(root(c),id));}
    private static void remove(File folder){
        File[] files=folder.listFiles();
        if(files!=null)for(File f:files)f.delete();
        folder.delete();
    }
    static File sample(File dir,String stem){
        if(dir==null)return null;
        for(String ext:new String[]{".wav",".ogg",".mp3"}){
            File f=new File(dir,stem+ext);
            if(f.isFile())return f;
        }
        return null;
    }
    static File resolve(File dir,String bank,String kind,int index){
        String stem=bank+"-hit"+kind;
        if(!HIT.matcher(stem+".wav").matches())return null;
        File f=index>0?sample(dir,stem+index):null;
        if(f==null)f=sample(dir,stem);
        return f!=null?f:sample(dir,"normal-hit"+kind);
    }
}
