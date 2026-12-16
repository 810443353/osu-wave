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
    t.stableCopy?.titleUnicode,t.stableCopy?.artistUnicode].join(' ').toLowerCase().includes(q)
  const label=t=>[t.artist,t.title].map(s=>String(s||'').trim().toLowerCase()).join('|')
  const key=t=>t?.setId?'set:'+t.setId:t?.audio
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
  function dedupe(tracks){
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
    const unique=tracks.filter(t=>!alias.has(t.audio)).map(t=>merged.get(t)||t)
    return {unique,alias}
  }
  function forSource(t,source){
    return t.source===source?t:source==='stable'?t.stableCopy:undefined
  }
  function sameTrack(a,b){
    return !!a&&!!b&&(a.audio===b.audio||a.stableCopy?.audio===b.audio||b.stableCopy?.audio===a.audio)
  }
  function paths(tracks){
    const result=new Map()
    for(const t of tracks){
      result.set(t.audio,t)
      if(t.stableCopy)result.set(t.stableCopy.audio,t.stableCopy)
    }
    return result
  }
  function index(tracks){
    const byPath=new Map(),maps=new Map(),sets=new Map(),names=new Map()
    for(const t of tracks){
      if(t.source==='превью')continue
      byPath.set(t.audio,t)
      if(t.mapId)maps.set(t.setId+':'+t.mapId,t)
      if(t.stableCopy){
        byPath.set(t.stableCopy.audio,t)
        if(t.stableCopy.mapId)maps.set(t.setId+':'+t.stableCopy.mapId,t)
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
  return {ref,key,dedupe,index,forSource,sameTrack,paths,day,record,sample,title,artist,setNames,matches}
})()
if(typeof module!=='undefined')module.exports=music
