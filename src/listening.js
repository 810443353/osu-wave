// Only resolve saved references against the current library. Never play a stored path directly.
function createListening(storage,music,failed=()=>{}){
  function read(key){
    try{
      const data=JSON.parse(storage[key])
      if(Array.isArray(data))return data.filter(r=>r&&typeof r.title==='string'&&(r.audio||r.setId||r.shared))
    }catch{}
    return []
  }
  function save(key,rows){
    try{storage[key]=JSON.stringify(rows);return true}
    catch{failed();return false}
  }
  let blocked=read('waveHidden'),history=read('waveHistory').filter(r=>Number.isFinite(r.when)).slice(0,1000)
  let library=[],paths,maps,names,hiddenPaths,hiddenSets,portable
  const mapKey=t=>t.setId+':'+t.mapId
  const nameKey=t=>JSON.stringify([t.setId,t.artist,t.title]).toLowerCase()
  function unique(index,key,t){
    // Ambiguous names or map IDs cannot safely identify one recording.
    index.set(key,index.has(key)&&index.get(key)!==t?null:t)
  }
  function sync(songs){
    library=songs
    portable=null
    paths=new Map()
    maps=names=null
    for(const t of songs){
      if(t.source==='превью')continue
      for(const row of music.copies(t)){
        paths.set(row.audio,t)
      }
    }
    rebuild()
  }
  function resolve(r){
    if(r.shared&&!r.setId){
      portable??=music.index(library)
      const local=portable(r)
      if(local?.audio)return paths.get(local.audio)
    }
    const file=paths.get(r.audio)||paths.get(r.alternate)
    if(file)return file
    if(!r.setId)return
    // Most history entries still have an exact path. Only index names and
    // map IDs when resolving a moved track or an imported history.
    if(!maps){
      maps=new Map()
      names=new Map()
      for(const song of library){
        if(song.source==='превью')continue
        for(const row of music.copies(song)){
          if(!row.setId)continue
          if(row.mapId)unique(maps,mapKey(row),song)
          unique(names,nameKey(row),song)
        }
      }
    }
    const t=(r.mapId&&maps.get(mapKey(r)))||names.get(nameKey(r))
    if(t&&(!r.audioBytes||!t.audioBytes||music.copies(t).some(row=>row.audioBytes===r.audioBytes)))return t
  }
  function reference(t){
    const track=paths.get(t.audio)||t
    const row=music.ref(track)
    if(track.source!=='превью'){
      row.audio=track.audio
      if(track.stableCopy)row.alternate=track.stableCopy.audio
      if(track.audioBytes)row.audioBytes=track.audioBytes
    }
    return row
  }
  function rebuild(){
    hiddenPaths=new Set()
    hiddenSets=new Set()
    for(const r of blocked){
      const t=resolve(r)
      if(t){
        hiddenPaths.add(t.audio)
        for(const row of music.copies(t))if(row.setId)hiddenSets.add(music.key(row))
      }
      if(r.setId||r.featureId)hiddenSets.add(music.key(r))
    }
  }
  function hidden(t){
    return t.source==='превью'?hiddenSets.has(music.key(t)):hiddenPaths.has(paths.get(t.audio)?.audio||t.audio)
  }
  function hide(t){
    if(hidden(t))return
    const row=reference(t),next=[row,...blocked]
    if(!save('waveHidden',next))return
    blocked=next
    rebuild()
    return row
  }
  function restore(row){
    const next=blocked.filter(r=>r!==row)
    if(!save('waveHidden',next))return false
    blocked=next
    rebuild()
    return true
  }
  function record(t,when=Date.now()){
    if(!t||t.source==='превью'||hidden(t))return false
    const next=[{...reference(t),when},...history.slice(0,999)]
    if(!save('waveHistory',next))return false
    history=next
    return true
  }
  function clear(){
    if(!save('waveHistory',[]))return false
    history=[]
    return true
  }
  // Combine counts only for display. Splitting a recording restores the
  // original history and statistics for each map.
  function totals(stats){
    const songs=[],groups=new Map()
    for(const row of Object.values(stats.tracks)){
      const t=resolve(row)
      if(!t?.recordings||t.split){songs.push(row);continue}
      let total=groups.get(t.recordingId)
      if(!total){
        total={...music.ref(t),time:0,plays:0}
        groups.set(t.recordingId,total)
        songs.push(total)
      }
      total.plays+=row.plays||0
      total.time+=row.time||0
    }
    return songs
  }
  function mixes(stats,now=Date.now()){
    const songs=library.filter(t=>t.source!=='превью'&&!hidden(t))
    const last=new Map(),plays=new Map()
    for(const r of history){
      const t=resolve(r)
      if(t&&!last.has(t))last.set(t,r.when)
    }
    for(const r of Object.values(stats.tracks)){
      const t=resolve(r)
      if(t&&r.plays>0)plays.set(t,(plays.get(t)||0)+r.plays)
    }
    const recent=(a,b)=>(b.added||0)-(a.added||0)
    const unplayed=songs.filter(t=>!last.has(t)&&!plays.has(t)).sort(recent)
    // Rotate through the back catalogue daily instead of repeating Recently added.
    const offset=unplayed.length>50?Math.floor(now/86400000)%unplayed.length:0
    return {
      frequent:songs.filter(t=>plays.has(t)).sort((a,b)=>plays.get(b)-plays.get(a)||(last.get(b)||0)-(last.get(a)||0)).slice(0,50),
      added:songs.filter(t=>t.added>0).sort(recent).slice(0,50),
      rediscover:songs.filter(t=>last.get(t)<now-14*86400000).sort((a,b)=>last.get(a)-last.get(b)).slice(0,50),
      unplayed:unplayed.slice(offset).concat(unplayed.slice(0,offset)).slice(0,50)
    }
  }
  sync([])
  return {sync,hidden,hide,restore,record,clear,resolve,totals,mixes,history:()=>history,
    list:()=>blocked.map(row=>({...(resolve(row)||row),hiddenRef:row}))}
}
if(typeof module!=='undefined')module.exports=createListening
