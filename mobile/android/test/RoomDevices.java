package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.content.*;
import android.os.*;
import android.widget.*;
import android.graphics.*;
import java.util.*;
import java.net.*;
import java.io.*;
import java.util.function.*;
import org.json.*;

// Test APK only. adb reverse connects this instrumented player to the test runner.
// The normal library click handler, room, relay client, Connect and decoder run in the app.
public final class RoomDevices extends Instrumentation {
    private String who;
    private Library app;
    private Dialog panel;
    private Home home;
    public void onCreate(Bundle b){super.onCreate(b);who=b.getString("role");start();}
    private static <T>T get(Object obj,String name){
        try{
            java.lang.reflect.Field f=obj.getClass().getDeclaredField(name);
            f.setAccessible(true);
            return (T)f.get(obj);
        }catch(Exception e){throw new AssertionError(e);}
    }
    private void waitFor(BooleanSupplier condition){
        for(int n=0;n<900;n++){
            boolean[] ok={false};
            runOnMainSync(()->ok[0]=condition.getAsBoolean());
            if(ok[0])return;
            SystemClock.sleep(80);
        }
        throw new AssertionError("Timeout "+state());
    }
    private String state(){
        String[] result={""};
        runOnMainSync(()->{
            Room r=app.activeRoom;
            Player p=app.player;
            result[0]="connected="+(app.connectedPC!=null)+" local="+app.tracks.size()+" busy="+app.busy+
                " room="+(r==null?"off":RoomDevices.<TextView>get(r,"status").getText())+
                " track="+(p==null||p.track==null?0:MapArt.set(p.track))+" playing="+(p!=null&&p.playing);
        });
        return result[0];
    }
    private boolean playing(int id){
        Player p=app.player;
        return p!=null&&p.ready&&p.track!=null&&p.playing&&MapArt.set(p.track)==id&&p.position()>0;
    }
    private int index(int id){
        List<Maps.Track> rows=get(home,"shown");
        for(int n=0;n<rows.size();n++)if(MapArt.set(rows.get(n))==id)return n;
        return -1;
    }
    private void click(int id){
        waitFor(()->!app.busy&&index(id)>=0);
        runOnMainSync(()->{
            ListView list=home.findViewById(android.R.id.list);
            int i=index(id);
            if(!list.isShown()||!list.performItemClick(list.getChildAt(i-list.getFirstVisiblePosition()),i,i))
                throw new AssertionError("Library row not clickable");
        });
    }
    private void button(String field){
        waitFor(()->home.room!=null&&RoomDevices.<TextView>get(home.room,field).isShown());
        runOnMainSync(()->RoomDevices.<TextView>get(home.room,field).performClick());
    }
    private String command(String input)throws Exception{
        String[] args=input.split(" ",2);
        String arg=args.length>1?args[1]:"";
        switch(args[0]){
        case "pair":{
            byte[] data=android.util.Base64.decode(arg,0);
            Bitmap qr=BitmapFactory.decodeByteArray(data,0,data.length);
            int size=qr.getWidth();
            byte[] luma=new byte[size*size];
            for(int i=0;i<luma.length;i++)luma[i]=(byte)qr.getPixel(i%size,i/size);
            String link=ConnectQR.decode(luma,size,size,size);
            if(link==null)throw new AssertionError("QR decode");
            String[] code={""};
            runOnMainSync(()->{
                home.connect.scanned(link);
                AlertDialog dialog=get(home.connect,"dialog");
                code[0]=findTitle(dialog).getText().toString();
            });
            return code[0];
        }
        case "catalog":
            waitFor(()->app.connectedPC!=null&&index(73)>=0&&index(74)>=0);
            if(!app.tracks.isEmpty())throw new AssertionError("Expected empty device");
            break;
        case "manual":
            app.getSharedPreferences("wave",0).edit().putBoolean("roomAuto",false).apply();
            break;
        case "archive":{
            byte[] file=android.util.Base64.decode(arg,0);
            runOnMainSync(()->app.work(()->app.importArchive(()->new ByteArrayInputStream(file),"1/1",false,app.selected)));
            waitFor(()->!app.busy);break;
        }
        case "playlist":{
            byte[] bytes=arg.getBytes("UTF-8");
            runOnMainSync(()->app.work(()->app.playlist(()->new ByteArrayInputStream(bytes))));
            waitFor(()->!app.busy&&app.selected>0);break;
        }
        case "start":
            click(Integer.parseInt(arg));waitFor(()->playing(Integer.parseInt(arg)));
            runOnMainSync(home::openRoom);button("create");
            waitFor(()->RoomDevices.<TextView>get(home.room,"copy").getText().length()>0);
            return RoomDevices.<TextView>get(home.room,"copy").getText().toString();
        case "join":
            runOnMainSync(()->{
                home.openRoom();
                EditText code=get(home.room,"code");
                code.requestFocus();
                code.setText(arg);
                code.postDelayed(()->home.getSystemService(android.view.inputmethod.InputMethodManager.class).showSoftInput(code,0),150);
            });
            SystemClock.sleep(650);
            button("join");break;
        case "backTest":{
            Room current=app.activeRoom;
            if(current==null)throw new AssertionError("Missing guest");
            Dialog roomDialog=get(current,"dialog");
            button("leave");
            waitFor(()->RoomDevices.<Dialog>get(current,"confirmLeave")!=null);
            sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
            waitFor(()->RoomDevices.<Dialog>get(current,"confirmLeave")==null);
            sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK);
            waitFor(()->!roomDialog.isShowing());
            runOnMainSync(()->home.openRoom());
            waitFor(()->roomDialog.isShowing());
            runOnMainSync(roomDialog::cancel);
            waitFor(()->!roomDialog.isShowing());
            runOnMainSync(()->home.openRoom());
            waitFor(()->roomDialog.isShowing());
            if(current!=app.activeRoom||!current.connected())throw new AssertionError("Guest disconnected");
            break;
        }
        case "accept":
            button("accept");button("permit");break;
        case "hide":button("hide");break;
        case "select":
            click(Integer.parseInt(arg));break;
        case "missing":{
            int id=Integer.parseInt(arg);
            waitFor(()->index(id)>=0);
            if(app.index.roomSong("",id,0)!=null)throw new AssertionError("Already on device");
            break;
        }
        case "playing":{
            int id=Integer.parseInt(arg);
            waitFor(()->playing(id));
            Player p=app.player;
            int first=p.position();
            SystemClock.sleep(550);
            waitFor(()->playing(id)&&p.position()>first+300);
            if(p.track.remote||!new File(app.getDir("music",0),p.track.file).isFile())throw new AssertionError("Missing local file");
            return Integer.toString(p.position());
        }
        case "clock":{
            String[] s={""};
            runOnMainSync(()->{
                JSONObject last=get(app.activeRoom,"lastFrame");
                JSONObject now=last.optJSONObject("now");
                s[0]="target="+(now==null?"-":Math.round(now.optDouble("time")*1000))+" actual="+app.player.position()
                    +" bias="+RoomDevices.<Long>get(app.activeRoom,"seekBias")+" point="+RoomDevices.<Long>get(app.activeRoom,"seekPoint");
            });
            return s[0];
        }
        case "time":{
            int[] n={0};runOnMainSync(()->n[0]=app.player.position());return Integer.toString(n[0]);
        }
        case "pause":runOnMainSync(()->app.player.toggle());break;
        case "effects":
            runOnMainSync(()->{
                if(panel!=null)panel.dismiss();
                boolean tone=arg.equals("bass");
                panel=tone?home.sleeve.mixerSheet(app.player):home.sleeve.speedSheet(app.player);
                android.view.View v=panel.getWindow().getDecorView().findViewWithTag(tone?"eq1":arg);
                if(v!=null)v.performClick();
            });
            break;
        case "closeEffects":runOnMainSync(()->{if(panel!=null)panel.dismiss();panel=null;});break;
        case "bass":{
            WaveTone tone=app.player.tone;
            android.media.audiofx.Equalizer eq=get(tone,"eq");
            if(eq==null||!eq.getEnabled()||tone.preset!=1||eq.getBandLevel((short)0)<=0)
                throw new AssertionError("Bass effect unavailable");
            return "bass "+tone.hz[0]+" Hz "+eq.getBandLevel((short)0)+" mB";
        }
        case "speed":{
            float expected=Float.parseFloat(arg);
            waitFor(()->{
                Player p=app.player;
                android.media.MediaPlayer audio=p.guest==null?get(p,"audio"):get(p.guest,"deck");
                if(audio==null||!p.ready||!audio.isPlaying())return false;
                android.media.PlaybackParams params=audio.getPlaybackParams();
                return Math.abs(params.getSpeed()-expected)<.01&&Math.abs(params.getPitch()-expected)<.01;
            });
            break;
        }
        case "paused":waitFor(()->app.player!=null&&app.player.ready&&!app.player.playing);break;
        case "snapshot":{
            SystemClock.sleep(panel!=null?1450:450);
            Bitmap screen=getUiAutomation().takeScreenshot();
            try(FileOutputStream out=new FileOutputStream(new File(home.getExternalFilesDir(null),"room-device.jpg"))){
                screen.compress(Bitmap.CompressFormat.JPEG,94,out);
            }break;
        }
        case "state":return state();
        case "end":runOnMainSync(()->{if(home.room!=null)home.room.destroy();});break;
        default:throw new AssertionError("Unknown request");
        }
        return "ok";
    }
    private static TextView findTitle(AlertDialog dialog){
        return dialog.findViewById(dialog.getContext().getResources().getIdentifier("alertTitle","id","android"));
    }
    public void onStart(){
        Bundle result=new Bundle();
        try(Socket pipe=new Socket("127.0.0.1",37820)){
            pipe.setSoTimeout(100000);
            BufferedReader reader=new BufferedReader(new InputStreamReader(pipe.getInputStream(),"UTF-8"));
            PrintWriter writer=new PrintWriter(pipe.getOutputStream(),true);
            Context context=getTargetContext();
            context.getSharedPreferences("osu-login",0).edit().putInt("id",who.equals("phone")?987654321:987654320).putString("name",who).apply();
            home=(Home)startActivitySync(new Intent(context,Home.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
            app=(Library)home.getApplication();
            waitFor(()->!app.busy&&app.visible);
            writer.println(who);
            for(String line;(line=reader.readLine())!=null;){
                try{writer.println(command(line));}
                catch(Throwable e){writer.println("error "+e+" "+state());throw e;}
                if(line.equals("end"))break;
            }
            result.putString("result","ROOM_DEVICE_OK");finish(Activity.RESULT_OK,result);
        }catch(Throwable failure){result.putString("error",android.util.Log.getStackTraceString(failure));finish(Activity.RESULT_CANCELED,result);}
    }
}
