package com.tohrumeow.osuwave.preview;

import android.net.nsd.*;
import android.os.*;
import java.util.ArrayDeque;
import java.util.function.Consumer;

@SuppressWarnings("deprecation")
final class NearbyPC implements NsdManager.DiscoveryListener {
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final NsdManager nsd;
    private final Consumer<String> result;
    private final int id;
    private final ArrayDeque<NsdServiceInfo> queue=new ArrayDeque<>();
    private boolean done,resolving;
    NearbyPC(Home home,int id,Consumer<String> result){
        this.id=id;this.result=result;
        nsd=home.getSystemService(NsdManager.class);
    }
    void start(){
        try{
            nsd.discoverServices("_osuwave._tcp.",NsdManager.PROTOCOL_DNS_SD,this);
            ui.postDelayed(()->finish(null),12000);
        }catch(Exception e){finish(null);}
    }
    void cancel(){
        done=true;
        ui.removeCallbacksAndMessages(null);
        try{nsd.stopServiceDiscovery(this);}catch(Exception ignored){}
    }
    private void finish(String link){if(!done){cancel();result.accept(link);}}
    public void onDiscoveryStarted(String type){}
    public void onDiscoveryStopped(String type){}
    public void onStopDiscoveryFailed(String type,int error){}
    public void onStartDiscoveryFailed(String type,int error){ui.post(()->finish(null));}
    public void onServiceLost(NsdServiceInfo info){}
    public void onServiceFound(NsdServiceInfo info){
        ui.post(()->{if(!done&&queue.size()<32){queue.add(info);next();}});
    }
    private void next(){
        if(done||resolving||queue.isEmpty())return;
        resolving=true;
        try{
            nsd.resolveService(queue.remove(),new NsdManager.ResolveListener(){
                public void onResolveFailed(NsdServiceInfo info,int error){ui.post(()->{resolving=false;next();});}
                public void onServiceResolved(NsdServiceInfo info){
                    ui.post(()->{
                        if(done)return;
                        resolving=false;
                        try{
                            java.util.Map<String,byte[]> a=info.getAttributes();
                            String link=ConnectLink.nearby(new String(a.get("ip"),"UTF-8"),info.getPort(),
                                new String(a.get("pin"),"UTF-8"),new String(a.get("match"),"UTF-8"),id);
                            if(link!=null){finish(link);return;}
                        }catch(Exception ignored){}
                        next();
                    });
                }
            });
        }catch(Exception e){resolving=false;next();}
    }
}
