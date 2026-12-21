package com.tohrumeow.osuwave.preview;

import android.app.Dialog;
import android.view.MotionEvent;
import android.view.View;
import android.view.accessibility.AccessibilityManager;

// Keep the artwork and spectrum in place while the transport fades.
// Consume the wake gesture so the first tap never skips or seeks by accident.
final class PlayerDialog extends Dialog {
    private final Library app;
    private final AccessibilityManager accessibility;
    private View[] controls=new View[0];
    private boolean visual,hidden,waking,playing;
    private final Runnable timeout=this::hideControls;

    PlayerDialog(Home home){
        super(home,android.R.style.Theme_Material_NoActionBar);
        app=(Library)home.getApplication();
        accessibility=home.getSystemService(AccessibilityManager.class);
    }
    void controls(View... views){controls=views;}
    void visual(boolean active){visual=active;reveal();schedule();}
    void playback(boolean active){
        if(playing==active)return;
        playing=active;reveal();schedule();
    }
    private void schedule(){
        View root=getWindow().getDecorView();
        root.removeCallbacks(timeout);
        if(visual&&playing&&isShowing())root.postDelayed(timeout,3500);
    }
    private void hideControls(){
        if(!isShowing()||!visual||!playing||accessibility.isTouchExplorationEnabled())return;
        hidden=true;
        for(View v:controls){
            v.animate().alpha(0).setDuration(250).withEndAction(()->{
                if(hidden)v.setVisibility(View.INVISIBLE);
            }).start();
        }
    }
    private void reveal(){
        getWindow().getDecorView().removeCallbacks(timeout);
        if(!hidden)return;
        hidden=false;
        for(View v:controls){
            v.animate().cancel();v.setVisibility(View.VISIBLE);v.setAlpha(1);
        }
    }
    @Override public boolean dispatchTouchEvent(MotionEvent event){
        int action=event.getActionMasked();
        if(action==MotionEvent.ACTION_DOWN){waking=hidden;reveal();}
        boolean handled=waking||super.dispatchTouchEvent(event);
        if(action==MotionEvent.ACTION_UP||action==MotionEvent.ACTION_CANCEL){waking=false;schedule();}
        return handled;
    }
    @Override public void onWindowFocusChanged(boolean focused){
        super.onWindowFocusChanged(focused);
        reveal();
        if(focused){playing=app.player!=null&&app.player.playing;schedule();}
    }
    @Override protected void onStop(){reveal();super.onStop();}
}
