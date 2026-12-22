package com.tohrumeow.osuwave.preview;

import android.app.*;
import android.view.*;
import android.webkit.*;
import android.widget.*;
import static com.tohrumeow.osuwave.preview.Home.*;
import static com.tohrumeow.osuwave.preview.Words.t;

final class MapBrowser extends Dialog {
    private final Home home;
    private final Library app;
    private final WebView web;
    private final int set;
    private boolean handedOff;
    MapBrowser(Home h,Library library,int id){
        super(h,android.R.style.Theme_Material_NoActionBar);
        home=h;app=library;set=id;
        LinearLayout root=line(h,true),bar=line(h,false);
        root.setBackground(h.design.surface());
        bar.setGravity(Gravity.CENTER_VERTICAL);
        root.addView(bar,-1,dp(h,52));
        if(set>0){
            TextView hint=text(h,t(R.string.official_hint),13,WHITE);
            hint.setSingleLine(false);
            hint.setPadding(dp(h,16),0,dp(h,16),dp(h,10));
            root.addView(hint,-1,-2);
        }
        web=new WebView(h);
        bar.addView(WaveUI.icon(h,R.drawable.wave_back_arrow,20,WHITE,t(R.string.back),this::goBack),dp(h,48),-1);
        TextView title=text(h,"osu.ppy.sh",15,WHITE);
        bar.addView(title,new LinearLayout.LayoutParams(0,-2,1));
        bar.addView(WaveUI.icon(h,R.drawable.wave_globe,20,PINK,t(R.string.browser_open),this::external),dp(h,48),-1);
        bar.addView(WaveUI.icon(h,R.drawable.close,18,WHITE,t(R.string.cancel),this::dismiss),dp(h,48),-1);
        TextView fallback=h.button(t(R.string.browser_failed)+"  ·  "+t(R.string.browser_open),this::external);
        fallback.setSingleLine(false);
        fallback.setVisibility(View.GONE);
        root.addView(fallback,-1,-2);
        root.addView(web,new LinearLayout.LayoutParams(-1,0,1));
        web.setWebChromeClient(new WebChromeClient(){
            @Override public boolean onConsoleMessage(ConsoleMessage msg){
                if(msg.messageLevel()==ConsoleMessage.MessageLevel.ERROR&&msg.message().contains("SyntaxError"))
                    fallback.setVisibility(View.VISIBLE);
                return true;
            }
        });
        setContentView(root);
        WebSettings settings=web.getSettings();
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setDomStorageEnabled(true);
        settings.setJavaScriptEnabled(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.setWebViewClient(new WebViewClient(){
            @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){
                if(!r.isForMainFrame())return !"https".equals(r.getUrl().getScheme());
                String url=r.getUrl().toString();
                if(OfficialMap.accepts(url,true)){receive(url);return true;}
                if(OfficialMap.accepts(url,false))return false;
                h.toast(t(R.string.browser_failed));
                return true;
            }
            @Override public void onReceivedError(WebView w,WebResourceRequest req,WebResourceError error){
                if(req.isForMainFrame()&&!handedOff)fallback.setVisibility(View.VISIBLE);
            }
        });
        web.setDownloadListener((url,agent,disposition,mime,length)->receive(url));
        setOnDismissListener(d->{
            CookieManager.getInstance().flush();
            root.removeView(web);web.stopLoading();web.destroy();
        });
        web.loadUrl(Maps.officialPage(id));
    }
    private void goBack(){if(web.canGoBack())web.goBack();else dismiss();}
    @Override public void onBackPressed(){goBack();}
    private void external(){
        String page=web.getUrl();
        int id=set;
        if(OfficialMap.accepts(page,false)){
            java.util.List<String> parts=android.net.Uri.parse(page).getPathSegments();
            if(parts.size()==2&&"beatmapsets".equals(parts.get(0))&&parts.get(1).matches("[1-9][0-9]{0,8}"))id=Integer.parseInt(parts.get(1));
        }
        dismiss();home.externalMap(id);
    }
    private void receive(String url){
        if(handedOff||!isShowing())return;
        if(!OfficialMap.accepts(url,true)){home.toast(t(R.string.browser_failed));return;}
        if(app.busy){home.toast(t(R.string.loading));return;}
        handedOff=true;
        dismiss();
        app.officialDownload(url);
    }
}
