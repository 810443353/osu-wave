package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.util.zip.*;

public final class DesktopConnectTest {
    public static void main(String[] args) throws Exception {
        BufferedReader input=new BufferedReader(new InputStreamReader(System.in));
        // Decode the actual desktop QR pixels with the Android decoder,
        // including the padded row stride common on camera devices.
        byte[] screen=java.util.Base64.getDecoder().decode(input.readLine());
        java.awt.image.BufferedImage image=javax.imageio.ImageIO.read(new ByteArrayInputStream(screen));
        int w=image.getWidth(),h=image.getHeight(),stride=w+16;
        byte[] y=new byte[stride*h];
        for(int row=0;row<h;row++)for(int col=0;col<w;col++)y[row*stride+col]=(byte)image.getRGB(col,row);
        String invite=ConnectQR.decode(y,stride,w,h);
        if(invite==null)throw new IOException("Unable to read displayed QR");
        ConnectLink client=new ConnectLink(invite);
        client.pair("317524");
        String binding=new String(client.read("/binding",1024),"UTF-8");
        java.util.regex.Matcher m=java.util.regex.Pattern.compile("\"key\":\"([a-f0-9]{48})\"").matcher(binding);
        if(!m.find())throw new IOException("Missing saved device");
        String reconnect="osuwave://connect/"+client.host+"/"+client.port+"/"+client.fingerprint+"/"+m.group(1);
        System.out.println("Paired");
        if(!"resume".equals(input.readLine()))throw new IOException();
        client=new ConnectLink(reconnect);
        client.pair(null);
        String list=new String(client.read("/list",32<<20),"UTF-8");
        assert list.contains("\"modes\":1") && list.contains("Wave fixture") && !list.contains("file:") && !list.contains("test.wav");
        String sizes=new String(client.read("/prepare/1",512),"UTF-8");
        assert sizes.contains("length")&&sizes.contains("\"art\":true"):sizes;
        byte[] peaks=client.read("/wave/1",1200);
        assert peaks.length==1200&&peaks[4]!=peaks[18];
        byte[] cover=client.read("/art/1",1<<20);
        assert javax.imageio.ImageIO.read(new ByteArrayInputStream(cover)).getWidth()==1024;
        byte[] zip=client.read("/zip/1",16<<20);
        boolean found=false,chart=false;
        try(ZipInputStream in=new ZipInputStream(new ByteArrayInputStream(zip))){
            ZipEntry next;
            while((next=in.getNextEntry())!=null)if(next.getName().equals("audio.m4a")){
                byte[] audio=client.read("/audio/1/0",262144);
                assert audio.length>1000;
                for(int n=0;n<audio.length;n++)assert in.read()==(audio[n]&255);
                found=true;
            }else if(next.getName().endsWith(".osu")){
                ByteArrayOutputStream map=new ByteArrayOutputStream();
                for(int ch;(ch=in.read())!=-1;)map.write(ch);
                if(map.toString("UTF-8").contains("Mode:0"))chart=true;
            }
        }
        assert found&&chart;
        System.out.println("Ready");
        for(String line;(line=input.readLine())!=null;){
            if(line.equals("quit"))break;
            System.out.println(new String(client.read(line,1024),"UTF-8"));
        }
    }
}
