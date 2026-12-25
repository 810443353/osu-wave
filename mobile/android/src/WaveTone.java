package com.tohrumeow.osuwave.preview;

import android.content.SharedPreferences;
import android.media.AudioTrack;
import android.media.MediaPlayer;
import android.media.audiofx.Equalizer;

// Each device exposes its own set of bands. Sample the desktop curves at
// their actual center frequencies. Never attach effects to session zero.
final class WaveTone {
    static final int[] LABELS={R.string.eq_flat,R.string.eq_bass,R.string.eq_vocal,
        R.string.eq_bright,R.string.eq_punch,R.string.eq_custom};
    private static final int[] HZ={60,150,400,1000,2500,6000,12000};
    private static final int[][] CURVES={{0,0,0,0,0,0,0},{5,4,1,0,0,0,0},{-2,-1,1,3,3,1,0},
        {-1,-1,0,0,1,3,4},{3,2,0,-2,0,2,3}};
    private final SharedPreferences prefs;
    private Equalizer eq;
    private MediaPlayer output;
    private AudioTrack trackOutput;
    private float volume,headroom=1;
    int preset,min,max;
    int[] hz={},levels={};
    WaveTone(SharedPreferences prefs){
        this.prefs=prefs;
        preset=Math.max(0,Math.min(5,prefs.getInt("tonePreset",0)));
    }
    void attach(MediaPlayer deck,float gain){
        release();
        output=deck;
        volume(gain);
        if(preset!=0)open();
    }
    void attach(AudioTrack deck,float gain){
        release();
        trackOutput=deck;
        volume(gain);
        if(preset!=0)open();
    }
    void volume(float gain){
        volume=gain;
        float level=volume*headroom;
        if(output!=null)output.setVolume(level,level);
        if(trackOutput!=null)trackOutput.setVolume(level);
    }
    boolean open(){
        if(eq!=null)return true;
        if(output==null&&trackOutput==null)return false;
        try{
            int session=output!=null?output.getAudioSessionId():trackOutput.getAudioSessionId();
            if(session<=0)return false;
            eq=new Equalizer(0,session);
            int count=eq.getNumberOfBands();
            short[] range=eq.getBandLevelRange();
            min=Math.max(-9,range[0]/100);max=Math.min(9,range[1]/100);
            if(count<=0||min>=max||!eq.hasControl())return unavailable();
            hz=new int[count];levels=new int[count];
            for(short i=0;i<count;i++)hz[i]=Math.max(1,eq.getCenterFreq(i)/1000);
            return choose(preset);
        }catch(RuntimeException unsupported){return unavailable();}
    }
    private int curve(int n,int f){
        int[] values=CURVES[n];
        if(f<=HZ[0])return values[0];
        for(int i=1;i<HZ.length;i++)if(f<=HZ[i]){
            double part=Math.log((double)f/HZ[i-1])/Math.log((double)HZ[i]/HZ[i-1]);
            return (int)Math.round(values[i-1]+part*(values[i]-values[i-1]));
        }
        return values[values.length-1];
    }
    boolean choose(int n){
        if(eq==null)return false;
        for(int i=0;i<hz.length;i++){
            int db=n==5?prefs.getInt("toneBand"+hz[i],0):curve(n,hz[i]);
            levels[i]=Math.max(min,Math.min(max,db));
        }
        return apply(n);
    }
    boolean edit(int i,int db){
        if(eq==null||i>=levels.length)return false;
        levels[i]=Math.max(min,Math.min(max,db));
        return apply(5);
    }
    private boolean apply(int n){
        try{
            int peak=0;
            for(int db:levels)peak=Math.max(peak,db);
            float scale=(float)Math.pow(10,-peak/20.0);
            if(scale<headroom){headroom=scale;volume(volume);}
            for(short i=0;i<levels.length;i++)eq.setBandLevel(i,(short)(100*levels[i]));
            if(eq.setEnabled(n!=0)!=0)return unavailable();
            headroom=scale;volume(volume);
            SharedPreferences.Editor save=prefs.edit().putInt("tonePreset",n);
            if(n==5)for(int i=0;i<hz.length;i++)save.putInt("toneBand"+hz[i],levels[i]);
            save.apply();preset=n;
            return true;
        }catch(RuntimeException lost){return unavailable();}
    }
    private boolean unavailable(){
        if(eq!=null)eq.release();
        eq=null;headroom=1;
        volume(volume);
        return false;
    }
    void release(){
        output=null;
        trackOutput=null;
        if(eq!=null)eq.release();
        eq=null;headroom=1;
    }
}
