package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.net.*;
import java.security.*;
import java.security.cert.*;
import javax.net.ssl.*;
import java.util.regex.*;

// Per-session trust. Never change app-wide TLS settings or send tokens across redirects.
final class ConnectLink {
    private static final Pattern INVITE=Pattern.compile("osuwave://connect/([0-9.]{7,15})/([0-9]{4,5})/([a-f0-9]{64})/([a-f0-9]{48})");
    final String host, origin, fingerprint;
    final int port;
    final boolean local;
    static String nearby(String ip,int port,String pin,String hint,int id)throws Exception{
        if(id<=0||!pin.matches("[a-f0-9]{64}"))return null;
        byte[] bytes=MessageDigest.getInstance("SHA-256").digest((pin+"."+id).getBytes("UTF-8"));
        StringBuilder hash=new StringBuilder();
        for(byte b:bytes)hash.append(String.format(java.util.Locale.ROOT,"%02x",b&255));
        if(!hash.substring(0,16).equals(hint))return null;
        String link="osuwave://connect/"+ip+"/"+port+"/"+pin+"/"+hash.substring(16);
        if(!INVITE.matcher(link).matches())return null;
        return link;
    }
    final SSLSocketFactory factory;
    volatile String token;
    volatile boolean closed;
    volatile int snapshot;
    interface Direct {
        byte[] read(String route,String token,int limit)throws IOException;
        void close();
    }
    Direct peer;
    boolean quick;

    ConnectLink(String link) throws Exception { this(link,false); }
    ConnectLink(String link,boolean testLoopback) throws Exception {this(link,testLoopback,"");}
    ConnectLink(String link,boolean testLoopback,String remote) throws Exception {
        Matcher match=INVITE.matcher(link);
        if(!match.matches()) throw new IOException();
        host=match.group(1);
        String[] parts=host.split("\\.",-1);
        if(parts.length!=4)throw new IOException();
        for(String p:parts)if(!p.matches("0|[1-9][0-9]{0,2}")||Integer.parseInt(p)>255)throw new IOException();
        int a=Integer.parseInt(parts[0]),b=Integer.parseInt(parts[1]);port=Integer.parseInt(match.group(2));
        if(port<1024||port>65535||!((testLoopback&&host.equals("127.0.0.1"))||a==10||a==192&&b==168||a==172&&b>=16&&b<=31||a==100&&b>=64&&b<=127))throw new IOException();
        fingerprint=match.group(3);
        if(!remote.isEmpty()&&!remote.matches("[a-z0-9.-]{1,253}"))throw new IOException();
        local=remote.isEmpty();
        origin="https://"+(remote.isEmpty()?host:remote)+":"+port;
        token=match.group(4);
        byte[] pin=new byte[32];
        for(int i=0;i<32;i++)pin[i]=(byte)Integer.parseInt(match.group(3).substring(2*i,2*i+2),16);
        SSLContext ssl=SSLContext.getInstance("TLS");
        ssl.init(null,new TrustManager[]{new X509TrustManager(){
            public X509Certificate[] getAcceptedIssuers(){return new X509Certificate[0];}
            public void checkClientTrusted(X509Certificate[] chain,String type) throws CertificateException{throw new CertificateException();}
            public void checkServerTrusted(X509Certificate[] chain,String type) throws CertificateException{
                try{
                    if(chain.length==0 || !MessageDigest.isEqual(pin,MessageDigest.getInstance("SHA-256").digest(chain[0].getEncoded())))
                        throw new CertificateException();
                    chain[0].checkValidity();
                }catch(NoSuchAlgorithmException e){throw new CertificateException(e);}
            }
        }},null);
        factory=ssl.getSocketFactory();
    }
    void pair(String code)throws IOException{
        String session=new String(read(code==null?"/resume":"/pair/"+code,48),"UTF-8");
        if(!session.matches("[a-f0-9]{48}"))throw new IOException();
        token=session;
    }
    String upload(String path,InputStream data,long length)throws IOException{
        if(closed||peer!=null||!path.startsWith("/device/"))throw new IOException();
        HttpsURLConnection c=(HttpsURLConnection)new URL(origin+path).openConnection(Proxy.NO_PROXY);
        c.setSSLSocketFactory(factory);
        c.setInstanceFollowRedirects(false);
        c.setConnectTimeout(5000);c.setReadTimeout(10000);
        c.setRequestMethod("POST");c.setDoOutput(true);c.setFixedLengthStreamingMode(length);
        c.setRequestProperty("Authorization","Bearer "+token);
        c.setRequestProperty("Content-Type","application/octet-stream");
        try{
            try(OutputStream out=c.getOutputStream()){
                byte[] buf=new byte[65536];
                for(int n;(n=data.read(buf))!=-1;){
                    if(closed||Thread.currentThread().isInterrupted())throw new IOException();
                    out.write(buf,0,n);
                }
            }
            if(c.getResponseCode()!=200)throw new IOException();
            try(InputStream in=c.getInputStream()){
                ByteArrayOutputStream result=new ByteArrayOutputStream();
                for(int b;(b=in.read())!=-1;){
                    if(result.size()>=128)throw new IOException();
                    result.write(b);
                }
                return result.toString("UTF-8");
            }
        }finally{c.disconnect();}
    }
    int fetch(String path,OutputStream out,int limit)throws IOException{
        if(closed&&!path.equals("/disconnect"))throw new IOException();
        if(peer!=null){
            byte[] data=peer.read(path,token,limit);
            if(closed||data.length>limit)throw new IOException();
            out.write(data);
            return data.length;
        }
        HttpsURLConnection c=(HttpsURLConnection)new URL(origin+path).openConnection(Proxy.NO_PROXY);
        c.setSSLSocketFactory(factory);
        c.setInstanceFollowRedirects(false);
        c.setUseCaches(false);
        c.setConnectTimeout(quick&&path.equals("/resume")?2200:7000);
        c.setReadTimeout(quick&&path.equals("/resume")?3000:path.startsWith("/control/")?2200:path.startsWith("/prepare/")?185000:path.startsWith("/pair/")?65000:12000);
        c.setRequestProperty("Authorization","Bearer "+token);
        c.setRequestProperty("Accept-Encoding","identity");
        try {
            if(c.getResponseCode()!=200||c.getContentLengthLong()>limit)throw new IOException();
            try(InputStream in=c.getInputStream()){
                int size=0,n;
                byte[] buf=new byte[32768];
                while((n=in.read(buf))!=-1){
                    if(closed||(size+=n)>limit)throw new IOException();
                    out.write(buf,0,n);
                }
                return size;
            }
        } finally {c.disconnect();}
    }
    byte[] read(String path,int limit)throws IOException{
        ByteArrayOutputStream data=new ByteArrayOutputStream();
        fetch(path,data,limit);
        return data.toByteArray();
    }
}
