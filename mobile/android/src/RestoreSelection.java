package com.tohrumeow.osuwave.preview;

import java.util.*;

// Keep selection independent of the current list positions and search results.
final class RestoreSelection<T extends RestoreSelection.Row> {
    interface Row {
        boolean popular();
        String label();
    }
    final List<T> shown=new ArrayList<>();
    final Set<T> selected=new LinkedHashSet<>();
    final Set<T> local=new HashSet<>();
    final List<T> available=new ArrayList<>();
    boolean frequent,missingOnly;

    void filter(List<T> songs,String search){
        String query=search.trim().toLowerCase(Locale.ROOT);
        shown.clear();
        available.clear();
        for(T item:songs){
            if(missingOnly&&local.contains(item))continue;
            if(frequent&&!item.popular())continue;
            if(!query.isEmpty()&&!item.label().toLowerCase(Locale.ROOT).contains(query))continue;
            shown.add(item);
            if(!local.contains(item))available.add(item);
        }
    }
    boolean all(){return !available.isEmpty()&&selected.containsAll(available);}
    void toggleAll(){
        if(all())available.forEach(selected::remove);
        else selected.addAll(available);
    }
}
