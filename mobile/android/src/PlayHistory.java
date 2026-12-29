package com.tohrumeow.osuwave.preview;

import android.content.Context;
import android.content.SharedPreferences;
import java.util.*;

final class PlayHistory {
    static final int MAX_ENTRIES=200;
    private static final String PREFS="history";
    private static final String KEY="entries";

    static final class Entry {
        final String file,title,artist;
        final long playedAt;
        Entry(String file,String title,String artist,long playedAt){
            this.file=file;
            this.title=title;
            this.artist=artist;
            this.playedAt=playedAt;
        }
    }

    static String sanitize(String s){
        if(s==null)return "";
        return s.replace('\t',' ').replace('\r',' ').replace('\n',' ').trim();
    }

    static List<Entry> parse(String raw){
        List<Entry> out=new ArrayList<>();
        if(raw==null||raw.isEmpty())return out;
        String[] lines=raw.split("\n");
        for(String line:lines){
            if(line.isEmpty())continue;
            String[] parts=line.split("\t",4);
            if(parts.length<4)continue;
            long ts;
            try{ts=Long.parseLong(parts[0]);}
            catch(NumberFormatException e){continue;}
            String file=parts[1];
            if(file.isEmpty())continue;
            out.add(new Entry(file,parts[2],parts[3],ts));
            if(out.size()>=MAX_ENTRIES)break;
        }
        return out;
    }

    static String serialize(List<Entry> list){
        StringBuilder sb=new StringBuilder();
        int limit=Math.min(MAX_ENTRIES,list.size());
        for(int i=0;i<limit;i++){
            Entry e=list.get(i);
            if(e==null||e.file==null||e.file.isEmpty())continue;
            if(sb.length()>0)sb.append('\n');
            sb.append(e.playedAt).append('\t')
                .append(sanitize(e.file)).append('\t')
                .append(sanitize(e.title)).append('\t')
                .append(sanitize(e.artist));
        }
        return sb.toString();
    }

    static List<Entry> insert(List<Entry> existing,String file,String title,String artist,long nowMs){
        String cleanFile=sanitize(file);
        if(cleanFile.isEmpty())return new ArrayList<>(existing);
        List<Entry> next=new ArrayList<>();
        next.add(new Entry(cleanFile,sanitize(title),sanitize(artist),nowMs));
        for(Entry e:existing){
            if(e==null||e.file==null||e.file.isEmpty()||cleanFile.equals(e.file))continue;
            next.add(e);
            if(next.size()>=MAX_ENTRIES)break;
        }
        return next;
    }

    static List<Entry> load(Context c){
        SharedPreferences p=c.getSharedPreferences(PREFS,0);
        return parse(p.getString(KEY,""));
    }

    static void record(Context c,Maps.Track track){
        if(track==null||track.file==null||track.file.isEmpty())return;
        SharedPreferences p=c.getSharedPreferences(PREFS,0);
        List<Entry> updated=insert(parse(p.getString(KEY,"")),track.file,track.title,track.artist,System.currentTimeMillis());
        p.edit().putString(KEY,serialize(updated)).apply();
    }

    static List<Entry> remove(List<Entry> existing,String file){
        List<Entry> next=new ArrayList<>();
        if(existing==null)return next;
        for(Entry e:existing){
            if(e==null||e.file==null||e.file.isEmpty()||e.file.equals(file))continue;
            next.add(e);
        }
        return next;
    }

    static void remove(Context c,String file){
        if(file==null||file.isEmpty())return;
        SharedPreferences p=c.getSharedPreferences(PREFS,0);
        List<Entry> updated=remove(parse(p.getString(KEY,"")),file);
        p.edit().putString(KEY,serialize(updated)).apply();
    }

    static void clear(Context c){
        c.getSharedPreferences(PREFS,0).edit().remove(KEY).apply();
    }
}
