package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.net.*;
import java.util.Locale;

final class OfficialMap {
    static boolean accepts(String address,boolean download){
        try{
            URI u=new URI(address);
            if(!"https".equals(u.getScheme())||u.getHost()==null||u.getRawUserInfo()!=null||
                (u.getPort()!=-1&&u.getPort()!=443))return false;
            String host=u.getHost().toLowerCase(Locale.ROOT);
            if(!download)return host.equals("osu.ppy.sh");
            String query=u.getRawQuery();
            return host.endsWith(".ppy.sh")&&u.getRawPath().matches("/d/[1-9][0-9]{0,9}")
                &&query!=null&&query.length()<8192&&("&"+query+"&").contains("&cs=")
                &&("&"+query+"&").contains("&fs=")&&query.toLowerCase(Locale.ROOT).contains(".osz");
        }catch(Exception invalid){return false;}
    }
    // Only the signed CDN URL leaves the WebView. Never forward the browser's cookies.
    static InputStream open(String url)throws IOException{
        if(!accepts(url,true))throw new IOException();
        HttpURLConnection c=(HttpURLConnection)new URL(url).openConnection();
        c.setConnectTimeout(12000);
        c.setReadTimeout(30000);
        c.setUseCaches(false);
        c.setInstanceFollowRedirects(false);
        c.setRequestProperty("User-Agent","osu!wave/2.1 (https://github.com/tohrumeow/osu-wave)");
        try{
            if(c.getResponseCode()!=200||c.getContentLengthLong()>256L*Maps.MB)throw new IOException();
            BufferedInputStream stream=new BufferedInputStream(c.getInputStream());
            stream.mark(4);
            if(new DataInputStream(stream).readInt()!=0x504b0304)throw new IOException();
            stream.reset();
            return new FilterInputStream(stream){
                @Override public void close()throws IOException{try{super.close();}finally{c.disconnect();}}
            };
        }catch(IOException|RuntimeException e){c.disconnect();throw e;}
    }
}
