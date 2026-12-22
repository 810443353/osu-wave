package com.tohrumeow.osuwave.preview;
import java.io.*;
import java.util.*;

public class LanDownloadTest {
    public static void main(String[] args)throws Exception{
        byte[] zip=new byte[3*1048576+129];
        new Random(12).nextBytes(zip);
        for(int mode=0;mode<3;mode++){
            boolean interrupted=mode==1;
            List<String> routes=new ArrayList<>();
            ByteArrayOutputStream file=new ByteArrayOutputStream();
            List<Integer> progress=new ArrayList<>();
            LanDownload.copy((route,out,limit)->{
                routes.add(route);
                if(route.equals("/zip/5")){
                    if(interrupted){out.write(zip,0,234567);throw new EOFException();}
                    out.write(zip);
                }else out.write(zip,Integer.parseInt(route.substring(7)),limit);
                return limit;
            },()->false,"/zip/5",zip.length,mode!=2,true,file,progress::add);
            assert Arrays.equals(zip,file.toByteArray());
            assert progress.get(progress.size()-1)==100;
            if(mode==0)assert routes.size()==1;
            if(mode==1)assert routes.get(1).equals("/zip/5/234567");
            if(mode==2)assert routes.size()==4&&routes.get(0).equals("/zip/5/0");
        }
        System.out.println("PASS single LAN request, interrupted transfer resume and peer chunks");
    }
}
