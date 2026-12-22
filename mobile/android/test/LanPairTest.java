package com.tohrumeow.osuwave.preview;

import java.io.*;

public final class LanPairTest {
    public static void main(String[] args) throws Exception {
        BufferedReader in=new BufferedReader(new InputStreamReader(System.in));
        String link=in.readLine();
        if("qr".equals(args[0])){
            int side=Integer.parseInt(in.readLine());
            byte[] pixels=java.util.Base64.getDecoder().decode(in.readLine());
            String decoded=ConnectQR.decode(pixels,side,side,side);
            if(!link.equals(decoded))throw new IOException("Wrong QR");
            link=decoded;
        }
        ConnectLink client=new ConnectLink(link);
        client.pair("317524");
        if(!new String(client.read("/list",1<<20),"UTF-8").contains("\"songs\":["))
            throw new IOException("Invalid catalog");
        byte[] list="[{\"title\":\"Tablet only\",\"artist\":\"Test\",\"setId\":123,\"file\":\"private\"}]".getBytes("UTF-8");
        client.upload("/device/catalog",new ByteArrayInputStream(list),list.length);
        String cover=client.upload("/device/wait",new ByteArrayInputStream(new byte[0]),0);
        if(!cover.matches("art/[a-f0-9]{48}/0"))throw new IOException("Missing cover request");
        byte[] art="[\"/9j/AAAA\"]".getBytes("UTF-8");
        client.upload("/device/art/"+cover.substring(4,52),new ByteArrayInputStream(art),art.length);
        for(int i=0;i<4;i++){
            String cmd=client.upload("/device/wait",new ByteArrayInputStream(new byte[0]),0);
            if(cmd.equals("idle")){Thread.sleep(50);continue;}
            if(!cmd.matches("[a-f0-9]{48}/0"))throw new IOException("Bad song request");
            byte[] data=new byte[512000];
            for(int j=0;j<data.length;j++)data[j]=(byte)j;
            client.upload("/device/audio/"+cmd.substring(0,48),new ByteArrayInputStream(data),data.length);
            client.upload("/device/stop",new ByteArrayInputStream(new byte[0]),0);
            return;
        }
        throw new IOException("No request from desktop");
    }
}
