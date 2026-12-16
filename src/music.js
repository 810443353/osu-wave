const music=(()=>{
  // Display preferences are independent of identity, lookup and scrobbling.
  let titles=false,artists=false
  function setNames(originalTitles,originalArtists){
    titles=originalTitles
    artists=originalArtists
  }
  const title=t=>(titles&&t?.titleUnicode)||t?.title||t?.titleUnicode||''
  const artist=t=>(artists&&t?.artistUnicode)||t?.artist||t?.artistUnicode||''
  const matches=(t,q)=>[t.title,t.artist,t.titleUnicode,t.artistUnicode,t.mapper,t.stableCopy?.mapper,
    t.stableCopy?.titleUnicode,t.stableCopy?.artistUnicode].join(' ').toLowerCase().includes(q)||
    !!(t.recordings&&!t.split&&copies(t).some(row=>[row.title,row.titleUnicode,row.artistUnicode,row.mapper].join(' ').toLowerCase().includes(q)))
  const label=t=>[t.artist,t.title].map(s=>String(s||'').trim().toLowerCase()).join('|')
  const key=t=>t?.setId?'set:'+t.setId:t?.audio
  const keys=t=>t?.recordings&&!t.split?[...new Set(copies(t).map(key))]:[key(t)]
  const contains=(set,t)=>keys(t).some(id=>set.has(id))
  function ref(t){
    const {setId,mapId,title,artist,mapper}=t
    const row=setId?{setId,mapId,title,artist,mapper}:{audio:t.audio,title,artist,mapper}
    if(t.titleUnicode)row.titleUnicode=t.titleUnicode
    if(t.artistUnicode)row.artistUnicode=t.artistUnicode
    return row
  }
  // A set may contain several different recordings with identical titles.
  // The two clients can also pick different difficulties for a single file.
  function paired(stable,lazer){
    const pairs=new Map()
    const byId=new Map(lazer.filter(t=>t.mapId>0).map(t=>[t.mapId,t]))
    for(const s of stable){
      let l=byId.get(s.mapId)
      if(!l&&stable.length===1&&lazer.length===1&&s.artist&&s.title&&label(s)===label(lazer[0]))l=lazer[0]
      if(!l||pairs.has(l))continue
      // Older snapshots lack sizes. Never collapse known different files.
      if(s.audioBytes!=null&&l.audioBytes!=null&&s.audioBytes!==l.audioBytes)continue
      pairs.set(l,s)
    }
    return pairs
  }
  function dedupe(tracks,preferences={}){
    const games=new Map(),alias=new Map(),merged=new Map()
    for(const t of tracks){
      if(!t.setId||!['lazer','stable'].includes(t.source))continue
      if(!games.has(t.setId))games.set(t.setId,[])
      games.get(t.setId).push(t)
    }
    for(const group of games.values()){
      if(group.length<2)continue
      const stable=group.filter(t=>t.source==='stable')
      const lazer=group.filter(t=>t.source==='lazer')
      for(const [l,s] of paired(stable,lazer)){
        const song={...l,stableCopy:s,added:Math.max(l.added||0,s.added||0)}
        merged.set(l,song)
        alias.set(s.audio,song)
      }
    }
    for(const t of tracks){
      if(!t.setId||!['osu!wave','превью'].includes(t.source))continue
      const group=games.get(t.setId)
      if(!group)continue
      const choice=group.filter(g=>t.source==='превью'||label(g)===label(t))
      const match=group.find(g=>t.mapId&&g.mapId===t.mapId)||choice.find(g=>g.source==='lazer')||choice[0]
      if(match)alias.set(t.audio,alias.get(match.audio)||merged.get(match)||match)
    }
    const rows=tracks.filter(t=>!alias.has(t.audio)).map(t=>merged.get(t)||t)
    const groups=new Map()
    for(const t of rows){
      const id=t.rate?.id
      if(!id)continue
      if(!groups.has(id))groups.set(id,[])
      groups.get(id).push(t)
    }
    const primary=new Map()
    for(const [id,versions] of groups){
      if(versions.length<2)continue
      versions.sort((a,b)=>a.rate.bpm-b.rate.bpm)
      const preference=preferences[id]
      if(preference==='split'){
        for(const t of versions)primary.set(t.audio,{...t,versions,split:true})
        continue
      }
      const pick=versions.find(t=>preference===(t.mapId||t.audio))||
        versions.find(t=>t.rate.preferred)||versions[0]
      const main={...pick,versions,added:Math.max(...versions.map(t=>t.added||0))}
      if(pick.stableCopy)main.stableCopy={...pick.stableCopy,rate:pick.rate,versions}
      primary.set(pick.audio,main)
      for(const row of versions){
        if(row!==pick)alias.set(row.audio,main)
        if(row.stableCopy)alias.set(row.stableCopy.audio,main)
      }
    }
    for(const [path,t] of alias)alias.set(path,primary.get(t.audio)||alias.get(t.audio)||t)
    const unique=rows.filter(t=>!alias.has(t.audio)).map(t=>primary.get(t.audio)||t)
    return {unique,alias}
  }
  // Apply audio matches after pairing stable/lazer and resolving rate packs.
  // Keep the original rows for mapping playlists, collections and history.
  function mergeRecordings(library,groups,choices={},playing){
    if(!groups.length)return library
    const {unique}=library,alias=new Map(library.alias),replace=new Map()
    for(const group of groups){
      const recordings=group.slice()
      const recordingId='audio:'+recordings[0].audio
      const choice=choices[recordingId]
      recordings.sort((a,b)=>Number(!!b.visuals)-Number(!!a.visuals)||b.seconds-a.seconds||
        Number(b.source==='lazer')-Number(a.source==='lazer'))
      if(choice==='split'){
        for(const row of recordings)replace.set(row.audio,{...row,recordings,recordingId,split:true})
        continue
      }
      const pick=recordings.find(r=>choice===r.audio)||recordings.find(r=>playing&&(r.audio===playing.audio||r.stableCopy?.audio===playing.audio))||recordings[0]
      const root={...pick,recordings,recordingId,added:Math.max(...recordings.map(t=>t.added||0))}
      const raw=copies(root)
      const other=raw.find(t=>t.source!==root.source&&['stable','lazer'].includes(t.source))
      if(other)root[other.source+'Copy']={...other,recordings,recordingId,seconds:other.seconds||pick.seconds}
      replace.set(pick.audio,root)
      for(const row of raw)if(row.audio!==pick.audio)alias.set(row.audio,root)
    }
    for(const [path,t] of alias)alias.set(path,replace.get(t.audio)||alias.get(t.audio)||t)
    return {unique:unique.filter(t=>!alias.has(t.audio)).map(t=>replace.get(t.audio)||t),alias}
  }
  function copies(t){
    if(t.recordings&&!t.split)return t.recordings.flatMap(v=>v.stableCopy?[v,v.stableCopy]:[v])
    if(!t.versions||t.split)return t.stableCopy?[t,t.stableCopy]:[t]
    return t.versions.flatMap(v=>v.stableCopy?[v,v.stableCopy]:[v])
  }
  function distinct(list){
    const seen=new Set()
    return list.filter(t=>{
      const id=t.recordingId||(t.versions&&t.rate.id)
      if(!id||t.split)return true
      if(seen.has(id))return false
      seen.add(id)
      return true
    })
  }
  function forSource(t,source){
    return t.source===source?t:source==='stable'?t.stableCopy:source==='lazer'?t.lazerCopy:undefined
  }
  function sameTrack(a,b){
    return !!a&&!!b&&(a.audio===b.audio||a.stableCopy?.audio===b.audio||b.stableCopy?.audio===a.audio||
      !!a.recordings&&!a.split&&copies(a).some(t=>t.audio===b.audio)||
      !!b.recordings&&!b.split&&copies(b).some(t=>t.audio===a.audio))
  }
  function paths(tracks){
    const result=new Map()
    for(const t of tracks){
      for(const copy of copies(t))result.set(copy.audio,forSource(t,copy.source)||t)
    }
    return result
  }
  function index(tracks){
    const byPath=new Map(),maps=new Map(),sets=new Map(),names=new Map()
    for(const t of tracks){
      if(t.source==='превью')continue
      for(const copy of copies(t)){
        byPath.set(copy.audio,t)
        if(copy.mapId)maps.set(copy.setId+':'+copy.mapId,t)
        if(copy.setId&&!sets.has(copy.setId))sets.set(copy.setId,t)
        names.set((copy.setId||'')+':'+label(copy),t)
      }
      if(t.setId&&(!sets.has(t.setId)||t.source==='lazer'))sets.set(t.setId,t)
      names.set((t.setId||'')+':'+label(t),t)
    }
    return row=>{
      const local=byPath.get(row.audio)||maps.get(row.setId+':'+row.mapId)||
        names.get(row.setId+':'+label(row))||sets.get(row.setId)||
        (row.setId&&names.get(':'+label(row)))
      if(local)return {...local,ref:row}
      if(!row.setId)return null
      return {...row,source:'превью',ref:row,audio:'https://b.ppy.sh/preview/'+row.setId+'.mp3',
        cover:'https://assets.ppy.sh/beatmaps/'+row.setId+'/covers/cover.jpg'}
    }
  }
  function day(date=new Date()){
    return [date.getFullYear(),date.getMonth()+1,date.getDate()].join('-')
  }
  function record(data,t,seconds,played,mode,date){
    const id=key(t)
    if(!id||t.source==='превью'||seconds<=0)return
    const row=data.tracks[id]??={...ref(t),time:0,plays:0}
    row.time+=seconds
    if(played)row.plays++
    data.modes[mode]=(data.modes[mode]||0)+seconds
    const today=day(date)
    data.days[today]=(data.days[today]||0)+seconds
  }
  function sample(state,position,now,speed,duration){
    const delta=position-state.position
    const elapsed=(now-state.now)/1000
    state.position=position
    state.now=now
    const seconds=Math.min(elapsed,delta/speed)
    if(!Number.isFinite(seconds)||seconds<=0||delta/speed>elapsed+0.75)return
    state.seconds+=seconds
    const played=!state.counted&&state.seconds>=Math.min(30,duration/(2*speed))
    if(played)state.counted=true
    return {seconds,played}
  }
  return {ref,key,keys,contains,dedupe,mergeRecordings,index,forSource,sameTrack,paths,day,record,sample,title,artist,setNames,matches,copies,distinct}
})()
if(typeof module!=='undefined')module.exports=music
