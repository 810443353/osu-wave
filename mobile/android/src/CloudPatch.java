package com.tohrumeow.osuwave.preview;

import java.io.IOException;
import java.util.ArrayList;
import java.util.List;

// Pairs of (one-based start, count). Start 0 consumes newly downloaded rows.
final class CloudPatch {
    static <T> List<T> merge(List<T> old,List<T> added,int[] runs,int total)throws IOException{
        if(total<0||total>50000||runs.length%2!=0||runs.length>100000)throw new IOException();
        List<T> result=new ArrayList<>(total);
        int next=0;
        for(int i=0;i<runs.length;i+=2){
            int pos=runs[i],count=runs[i+1];
            if(pos<0||count<=0||count>total-result.size())throw new IOException();
            List<T> source=pos==0?added:old;
            int start=pos==0?next:pos-1;
            if(start>source.size()-count)throw new IOException();
            result.addAll(source.subList(start,start+count));
            if(pos==0)next+=count;
        }
        if(next!=added.size()||result.size()!=total)throw new IOException();
        return result;
    }
}
