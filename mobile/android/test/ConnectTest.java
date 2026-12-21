package com.tohrumeow.osuwave.preview;
import java.io.*;
import java.util.Arrays;

public final class ConnectTest {
    public static void main(String[] args)throws Exception{
        String invite=new BufferedReader(new InputStreamReader(System.in)).readLine();
        for(String host:new String[]{"127.0.0.1","localhost","8.8.8.8","169.254.169.254","10.0.0.256","10.01.0.1"}){
            try {new ConnectLink(invite.replace("127.0.0.1",host));throw new AssertionError();}
            catch(IOException expected){}
        }
        new ConnectLink(invite.replace("127.0.0.1","192.168.0.2"));
        String pin=String.join("",java.util.Collections.nCopies(64,"a"));
        String hint="6ca89e77c5a69f7e";
        assert ConnectLink.nearby("192.168.0.2",42727,pin,hint,5143)==null;
        String nearby=ConnectLink.nearby("192.168.0.2",42727,pin,hint,5142);
        assert nearby.endsWith("/efca21e0829b5b54bb8b8fca66c32677bd5f98dd5419319b");
        assert new ConnectLink(nearby,false,"pc.example.org").origin.equals("https://pc.example.org:42727");
        for(String invalid:new String[]{"a@b","user/path","host:443","a?b","a#b"}){
            try {new ConnectLink(nearby,false,invalid);throw new AssertionError();}
            catch(IOException expected){}
        }
        String[] parts=invite.split("/");
        String wrong=invite.replace(parts[5],String.join("",java.util.Collections.nCopies(64,"0")));
        try {new ConnectLink(wrong,true).pair("123456");throw new AssertionError();}
        catch(javax.net.ssl.SSLException expected){}
        ConnectLink client=new ConnectLink(invite,true);
        client.pair("123456");
        assert new String(client.read("/list",32<<20),"UTF-8").contains("Sky");
        assert new String(client.read("/catalog",24<<20),"UTF-8").contains("osu!wave-library");
        byte[] zip=client.read("/zip/1",1<<20);
        byte[] audio=client.read("/audio/1/0",262144);
        assert audio.length==262144;
        assert Arrays.equals(Arrays.copyOfRange(audio,400,800),Arrays.copyOf(client.read("/audio/1/400",262144),400));
        assert zip.length>audio.length;
        try {new ConnectLink(invite,true).pair("123456");throw new AssertionError();}
        catch(IOException expected){}
        System.out.println("Java pairing, pin, invite reuse, catalog, ZIP and seek passed");
    }
}
