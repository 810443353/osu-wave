package com.tohrumeow.osuwave.preview;

import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.regex.Pattern;

final class Hitsounds {
    static final String[] BANK={"","normal","soft","drum"}, KIND={"normal","whistle","finish","clap"};
    static final Pattern SAMPLE=Pattern.compile("[^\\\\/:*?\"<>|\\x00]{1,180}\\.(wav|ogg|mp3)",Pattern.CASE_INSENSITIVE);
    static final int LIMIT=50000, MAGIC=0x57415648;
    static final class Sound {
        final String bank,kind,filename;
        final int index;
        Sound(String b,String k,int i,String f){bank=b;kind=k;index=i;filename=f;}
        String stem(){return bank+"-hit"+kind;}
    }
    static final class Event {
        final double timeMs;
        final int volume;
        final int[] soundIndices;
        Event(double t,int v,int[] ids){timeMs=t;volume=v;soundIndices=ids;}
    }
    static final class Chart {
        int mapId,setId,mode;
        String version="";
        float stars,difficultyScore,hp=5,cs=5,od=5,ar=5;
        double multiplier=1.4;
        // Metadata-only charts can be reordered by copying their original event block.
        private File backing;
        private long offset;
        private int length;
        final List<Sound> sounds=new ArrayList<>();
        final List<Event> events=new ArrayList<>();
    }
    static final Comparator<Chart> ORDER=Comparator.comparingDouble((Chart c)->c.stars)
        .thenComparingDouble(c->c.difficultyScore).reversed();
    static int selectDefaultIndex(List<Chart> charts,int id,String version){
        int best=-1,byName=-1;
        for(int i=0;i<charts.size();i++){
            Chart c=charts.get(i);
            if(id>0&&id==c.mapId)return i;
            if(byName<0&&!c.version.isEmpty()&&c.version.equals(version))byName=i;
            if(best<0||ORDER.compare(c,charts.get(best))<0)best=i;
        }
        return byName>=0?byName:best;
    }
    static float computeDifficultyScore(int mode,float od,float ar,float cs,List<Event> events){
        int n=events.size(),peak=0;
        if(n==0)return 0;
        for(int i=0,left=0;i<n;i++){
            while(events.get(i).timeMs-events.get(left).timeMs>=5000)left++;
            peak=Math.max(peak,i-left+1);
        }
        double seconds=Math.max(5,(events.get(n-1).timeMs-events.get(0).timeMs)/1000);
        return (float)(peak*.12+n/seconds*.85+od*.42+ar*(mode==3?.05:.32)+cs*.14+Math.log1p(n)*.45);
    }
    private static class Point {
        double at,ms,beat=500,sv=1;
        int bank=1,index,volume=100;
        boolean red;
    }
    private final Point base=new Point();
    private final List<Point> timing=new ArrayList<>();
    private final Map<String,Integer> ids=new HashMap<>();
    private final Chart chart=new Chart();
    static Chart parse(String text)throws IOException{return new Hitsounds().load(text);}
    private static String col(String[] row,int i){return row.length>i?row[i].trim():"";}
    private static double num(String s,double d){
        try{double v=Double.parseDouble(s);return Double.isFinite(v)?v:d;}catch(NumberFormatException e){return d;}
    }
    private static int val(String[] row,int i){return (int)num(col(row,i),0);}
    private static double clamp(double v,double lo,double hi){return Math.max(lo,Math.min(hi,v));}
    private static int bank(int n,int fallback){return n>=1&&n<=3?n:fallback;}
    private Chart load(String text)throws IOException{
        boolean hasAR=false;
        // Second pass allows unordered sections without retaining raw object rows.
        for(int pass=0;pass<2;pass++){
            BufferedReader lines=new BufferedReader(new StringReader(text));
            String section="";
            for(String line;(line=lines.readLine())!=null;){
                if(line.length()>65536)continue;
                String s=line.trim();
                if(s.startsWith("\ufeff"))s=s.substring(1);
                if(s.isEmpty()||s.startsWith("//"))continue;
                if(s.startsWith("[")){section=s.toLowerCase(Locale.ROOT);continue;}
                if(pass==1){
                    if(section.equals("[hitobjects]"))object(s.split(",",12));
                }else if(section.equals("[timingpoints]")){
                    String[] r=s.split(",",9);
                    Point p=new Point();
                    p.at=num(r[0],Double.NaN);p.ms=num(col(r,1),0);
                    if(!Double.isFinite(p.at)||p.ms==0)continue;
                    if(timing.size()>=LIMIT)throw new IOException("Timing limit");
                    p.bank=val(r,3);p.index=val(r,4);
                    p.volume=(int)clamp(num(col(r,5),100),0,100);
                    p.red=p.ms>0&&num(col(r,6),1)!=0;
                    timing.add(p);
                }else if(section.equals("[general]")||section.equals("[metadata]")||section.equals("[difficulty]")){
                    int sep=s.indexOf(':');
                    if(sep<1||s.length()>1024)continue;
                    String v=s.substring(sep+1).trim();
                    float stat=(float)clamp(num(v,5),0,20);
                    switch(s.substring(0,sep).trim().toLowerCase(Locale.ROOT)){
                        case "mode":chart.mode=Maps.number(v);break;
                        case "sampleset":base.bank=bank(Arrays.asList(BANK).indexOf(v.toLowerCase(Locale.ROOT)),1);break;
                        case "version":chart.version=v;break;
                        case "beatmapid":chart.mapId=Maps.number(v);break;
                        case "beatmapsetid":chart.setId=Maps.number(v);break;
                        case "slidermultiplier":chart.multiplier=clamp(num(v,1.4),.1,10);break;
                        case "hpdrainrate":chart.hp=stat;break;
                        case "circlesize":chart.cs=stat;break;
                        case "overalldifficulty":chart.od=stat;break;
                        case "approachrate":chart.ar=stat;hasAR=true;break;
                    }
                }
            }
            if(pass==0){
                timing.sort(Comparator.comparingDouble(p->p.at));
                double beat=500;
                for(Point p:timing){
                    if(p.red)beat=clamp(p.ms,10,60000);
                    p.beat=beat;p.sv=p.ms<0?clamp(-100/p.ms,.1,10):1;
                    p.bank=bank(p.bank,base.bank);
                }
            }
        }
        if(!hasAR)chart.ar=chart.od;
        chart.events.sort(Comparator.comparingDouble(e->e.timeMs));
        chart.difficultyScore=computeDifficultyScore(chart.mode,chart.od,chart.ar,chart.cs,chart.events);
        return chart;
    }
    private Point point(double t){
        int l=0,h=timing.size();
        while(l<h){int m=(l+h)/2;if(timing.get(m).at<=t)l=m+1;else h=m;}
        return l==0?base:timing.get(l-1);
    }
    private void object(String[] r)throws IOException{
        double t=num(col(r,2),Double.NaN);
        if(!Double.isFinite(t))return;
        int type=val(r,3),flags=val(r,4)&15;
        if((type&2)!=0){
            Point p=point(t);
            double span=num(col(r,7),0)*p.beat/(100*chart.multiplier*p.sv);
            int count=span>0?(int)clamp(val(r,6),1,256):0;
            String[] edges=col(r,8).split("\\|",258),sets=col(r,9).split("\\|",258);
            for(int i=0;i<=count;i++)hit(t+i*span,col(edges,i).isEmpty()?flags:val(edges,i)&15,col(r,10),col(sets,i));
        }else if((type&8)!=0)hit(num(col(r,5),-1),flags,col(r,6),"");
        else if((type&128)!=0){
            String hold=col(r,5);
            hit(t,flags,hold.substring(hold.indexOf(':')+1),"");
        }else if((type&1)!=0)hit(t,flags,col(r,5),"");
    }
    static String normalizeSample(String raw){
        if(raw==null)return "";
        String s=raw.trim().replace('\\','/');
        while(s.startsWith("./"))s=s.substring(2);
        s=s.toLowerCase(Locale.ROOT);
        if(s.isEmpty()||s.length()>180||s.startsWith("/")||s.endsWith("/"))return "";
        for(int i=0;i<s.length();i++){
            char ch=s.charAt(i);
            if(ch<0x20||":*?\"<>|".indexOf(ch)>=0)return "";
        }
        String[] parts=s.split("/",-1);
        for(String p:parts)if(p.isEmpty()||p.equals(".")||p.equals(".."))return "";
        if(s.endsWith(".wav")||s.endsWith(".ogg")||s.endsWith(".mp3"))return s;
        String base=parts[parts.length-1];
        return base.indexOf('.')<0?s:"";
    }
    static boolean validSampleName(String s){
        return s!=null&&!s.isEmpty()&&s.equals(normalizeSample(s));
    }
    static boolean validSampleFile(String s){
        return validSampleName(s)&&(s.endsWith(".wav")||s.endsWith(".ogg")||s.endsWith(".mp3"));
    }
    private void hit(double t,int flags,String spec,String edge)throws IOException{
        if(!(t>=0&&t<=86400000))return;
        if(chart.events.size()>=LIMIT)throw new IOException("Hit limit");
        Point p=point(t);
        String[] s=spec.split(":",5),e=edge.split(":",3);
        int b=bank(val(e,0),bank(val(s,0),p.bank)),a=bank(val(e,1),bank(val(s,1),b));
        int index=(int)clamp(val(s,2)==0?p.index:val(s,2),0,10000);
        int volume=(int)clamp(val(s,3)==0?p.volume:val(s,3),0,100);
        if(volume==0)return;
        String f=normalizeSample(col(s,4));
        int[] keys=new int[4];int size=0;
        for(int k=0;k<4;k++){
            if(k==0?chart.mode==3&&flags!=0&&(flags&1)==0&&f.isEmpty():(flags&(1<<k))==0)continue;
            String name=k==0?f:"",bank=BANK[k==0?b:a];
            String key=bank+KIND[k]+index+"|"+name;
            Integer id=ids.get(key);
            if(id==null){
                if(ids.size()>=512)continue;
                id=ids.size();ids.put(key,id);chart.sounds.add(new Sound(bank,KIND[k],index,name));
            }
            keys[size++]=id;
        }
        if(size>0)chart.events.add(new Event(t,volume,Arrays.copyOf(keys,size)));
    }

    static void write(File file,List<Chart> input)throws IOException{
        List<Chart> charts=new ArrayList<>(input);
        charts.sort(ORDER);
        File tmp=File.createTempFile("hits-", ".tmp",file.getAbsoluteFile().getParentFile());
        try{
            try(DataOutputStream out=new DataOutputStream(new BufferedOutputStream(new FileOutputStream(tmp)))){
                out.writeInt(MAGIC);out.writeInt(1);out.writeInt(charts.size());
                for(Chart c:charts){
                    out.writeInt(c.mapId);out.writeInt(c.setId);out.writeInt(c.mode);out.writeUTF(c.version);
                    out.writeFloat(c.stars);out.writeFloat(c.difficultyScore);
                    out.writeFloat(c.hp);out.writeFloat(c.cs);out.writeFloat(c.od);out.writeFloat(c.ar);
                    out.writeDouble(c.multiplier);
                    if(c.backing!=null){
                        out.writeInt(c.length);
                        try(RandomAccessFile source=new RandomAccessFile(c.backing,"r")){
                            source.seek(c.offset);
                            byte[] buffer=new byte[Math.min(32768,c.length)];
                            for(int left=c.length;left>0;){
                                int n=Math.min(left,buffer.length);
                                source.readFully(buffer,0,n);out.write(buffer,0,n);left-=n;
                            }
                        }
                        continue;
                    }
                    ByteArrayOutputStream bytes=new ByteArrayOutputStream();
                    DataOutputStream b=new DataOutputStream(bytes);
                    b.writeShort(c.sounds.size());
                    for(Sound s:c.sounds){
                        b.writeUTF(s.bank);b.writeUTF(s.kind);b.writeShort(s.index);b.writeUTF(s.filename);
                    }
                    b.writeInt(c.events.size());
                    for(Event e:c.events){
                        b.writeDouble(e.timeMs);b.writeByte(e.volume);b.writeByte(e.soundIndices.length);
                        for(int id:e.soundIndices)b.writeShort(id);
                    }
                    out.writeInt(bytes.size());bytes.writeTo(out);
                }
            }
            Files.move(tmp.toPath(),file.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
        }finally{tmp.delete();}
    }
    static List<Chart> read(File file)throws IOException{return read(file,-2);}
    static List<Chart> readMeta(File file)throws IOException{return read(file,-1);}
    private static void check(boolean valid)throws IOException{if(!valid)throw new IOException("Invalid hitsound data");}
    static List<Chart> read(File file,int selected)throws IOException{
        List<Chart> result=new ArrayList<>();
        try(DataInputStream in=new DataInputStream(new BufferedInputStream(new FileInputStream(file)))){
            check(in.readInt()==MAGIC&&in.readInt()==1);
            int count=in.readInt();check(count>=0&&count<=4096);
            for(int i=0;i<count;i++){
                Chart c=new Chart();
                c.mapId=in.readInt();c.setId=in.readInt();c.mode=in.readInt();c.version=in.readUTF();
                c.stars=in.readFloat();c.difficultyScore=in.readFloat();
                c.hp=in.readFloat();c.cs=in.readFloat();c.od=in.readFloat();c.ar=in.readFloat();
                c.multiplier=in.readDouble();
                int size=in.readInt();check(size>=6&&size<=3*Maps.MB&&size<=in.available());
                if(selected!=-2&&selected!=i){
                    c.backing=file;c.offset=file.length()-in.available();c.length=size;
                    check(in.skipBytes(size)==size);
                }
                else{
                    int end=in.available()-size;
                    int n=in.readUnsignedShort();check(n<=512);
                    for(int j=0;j<n;j++){
                        Sound s=new Sound(in.readUTF(),in.readUTF(),in.readUnsignedShort(),in.readUTF());
                        check(Arrays.asList(BANK).contains(s.bank)&&Arrays.asList(KIND).contains(s.kind)
                            &&(s.filename.isEmpty()||validSampleName(s.filename)));
                        c.sounds.add(s);
                    }
                    int length=in.readInt();check(length>=0&&length<=LIMIT);
                    for(int j=0;j<length;j++){
                        double t=in.readDouble();int v=in.readUnsignedByte(),k=in.readUnsignedByte();
                        check(t>=0&&t<=86400000&&v<=100&&k>=1&&k<=4);
                        int[] ids=new int[k];
                        for(int x=0;x<k;x++)check((ids[x]=in.readUnsignedShort())<n);
                        c.events.add(new Event(t,v,ids));
                    }
                    check(in.available()==end);
                }
                result.add(c);
            }
        }
        return result;
    }
    static final class Pcm {
        final short[] mono;
        final int sampleRate;
        Pcm(short[] samples,int rate){mono=samples;sampleRate=rate;}
    }
    static short[] resample(short[] data,int n,int rate,int target)throws IOException{
        check(rate>0&&rate<=192000&&target>0&&target<=192000&&n>0&&n<=rate*10);
        if(rate==target)return n==data.length?data:Arrays.copyOf(data,n);
        short[] out=new short[(int)Math.max(1,Math.round(n*(double)target/rate))];
        for(int i=0;i<out.length;i++){
            double pos=i*(double)rate/target;
            int a=(int)pos,b=Math.min(n-1,a+1);
            out[i]=(short)Math.round(data[a]+(data[b]-data[a])*(pos-a));
        }
        return out;
    }
    static Pcm decodeWav(File file,int target)throws IOException{
        if(target<=0)target=44100;
        try(RandomAccessFile f=new RandomAccessFile(file,"r")){
            check(f.length()>=12&&f.readInt()==0x52494646);f.skipBytes(4);check(f.readInt()==0x57415645);
            int fmt=0,channels=0,rate=0,bits=0;
            while(f.getFilePointer()+8<=f.length()){
                int tag=f.readInt();
                long size=Integer.toUnsignedLong(Integer.reverseBytes(f.readInt()));
                long chunkStart=f.getFilePointer();
                long next=chunkStart+size;
                if(tag==0x666d7420){
                    check(size>=16&&next<=f.length());
                    fmt=Short.reverseBytes(f.readShort())&0xffff;
                    channels=Short.reverseBytes(f.readShort())&0xffff;
                    rate=Integer.reverseBytes(f.readInt());f.skipBytes(6);
                    bits=Short.reverseBytes(f.readShort())&0xffff;
                    if(fmt==0xfffe&&size>=40){
                        f.seek(chunkStart+24);
                        fmt=Short.reverseBytes(f.readShort())&0xffff;
                    }
                }else if(tag==0x64617461){
                    check(channels>=1&&channels<=8&&rate>0&&rate<=192000&&
                        (fmt==1&&(bits==8||bits==16||bits==24||bits==32)||fmt==3&&bits==32));
                    long actual=Math.min(size,Math.max(0L,f.length()-chunkStart));
                    int frame=channels*bits/8;
                    int n=(int)Math.min(rate*10L,actual/frame);
                    if(n==0)return new Pcm(new short[0],target);
                    short[] mono=new short[n];
                    byte[] block=new byte[1024*frame];
                    for(int start=0;start<n;start+=1024){
                        int len=Math.min(1024,n-start);
                        f.readFully(block,0,len*frame);
                        int off=0;
                        for(int j=0;j<len;j++){
                            double sum=0;
                            for(int ch=0;ch<channels;ch++){
                                int raw=0;
                                for(int shift=0;shift<bits;shift+=8)raw|=(block[off++]&255)<<shift;
                                sum+=fmt==3?clamp(Float.intBitsToFloat(raw),-1,1)*32768:
                                    bits==8?(raw-128)*256:(raw<<(32-bits))/65536.0;
                            }
                            mono[start+j]=(short)Math.round(clamp(sum/channels,-32768,32767));
                        }
                    }
                    return new Pcm(resample(mono,n,rate,target),target);
                }else if(next>f.length()){
                    break;
                }
                long seekTo=next+(size&1);
                if(seekTo>f.length())break;
                f.seek(seekTo);
            }
            throw new IOException("Missing WAV data");
        }
    }
}
