// The playing sequence owns its order. It never mutates a library view or a playlist.
function createPlayOrder(random=Math.random){
  let entries=[],cursor=-1,mixed=false,stopAtEnd=false,origin
  const active=()=>entries[cursor]?.track
  const remaining=()=>Math.max(0,entries.length-cursor-1)
  const at=i=>entries[cursor+1+i]?.track
  const nextTrack=()=>at(0)||(!mixed&&!stopAtEnd&&entries.length>1?entries[0].track:undefined)
  const valid=i=>Number.isInteger(i)&&i>=0&&i<remaining()
  const same=(a,b)=>a===b||!!a&&!!b&&(
    a.audio===b.audio||a.stableCopy?.audio===b.audio||b.stableCopy?.audio===a.audio
  )&&a.pool===b.pool
  function arrange(){
    const tail=entries.slice(cursor+1)
    const pool=tail.filter(e=>!e.fixed)
    if(mixed){
      for(let i=pool.length-1;i>0;i--){
        const j=Math.floor(random()*(i+1))
        ;[pool[i],pool[j]]=[pool[j],pool[i]]
      }
    }else pool.sort((a,b)=>a.rank-b.rank)
    let k=0
    for(let i=0;i<tail.length;i++)if(!tail[i].fixed)entries[cursor+1+i]=pool[k++]
  }
  function start(tracks,track,from){
    origin=from
    let index=tracks.indexOf(track)
    if(index<0)index=tracks.findIndex(t=>same(t,track))
    entries=tracks.map((track,rank)=>({track,rank,fixed:false}))
    cursor=index
    if(index<0&&track){entries.unshift({track,rank:-1,fixed:false});cursor=0}
    stopAtEnd=false
    if(mixed&&cursor>=0){
      entries=entries.slice(cursor).concat(entries.slice(0,cursor))
      cursor=0
      arrange()
    }
    return active()
  }
  // Share an active playlist in playback order, including earlier songs.
  // An ordinary library view stays private unless the host opts in.
  function roomTracks(includeLibrary=false){
    return includeLibrary||origin?.kind==='playlist'?entries.map(e=>e.track):requested()
  }
  function choose(track){
    const index=entries.findIndex(e=>same(e.track,track))
    const target=index<0?cursor+1:index
    if(index<0)enqueue(track,true,true)
    cursor=target
    return active()
  }
  function requested(){
    const result=[]
    for(let i=cursor+1;i<entries.length;i++)if(entries[i].requested)result.push(entries[i].track)
    return result
  }
  function enqueue(track,first,room=false){
    if(!track)return
    const duplicate=entries.findIndex((e,i)=>i>cursor&&same(e.track,track))
    if(duplicate>=0)entries.splice(duplicate,1)
    let position=first||room?cursor+1:entries.length
    if(room&&!first)while(entries[position]?.requested)position++
    entries.splice(position,0,{track,rank:entries.length,fixed:true,requested:true})
    if(cursor<0)cursor=0
  }
  function move(from,to){
    if(!valid(from)||!valid(to)||from===to)return false
    const [entry]=entries.splice(cursor+1+from,1)
    entry.fixed=true
    entries.splice(cursor+1+to,0,entry)
    return true
  }
  function remove(i){
    if(!valid(i))return
    entries.splice(cursor+1+i,1)
    if(!remaining())stopAtEnd=true
  }
  function clear(){
    entries.length=cursor+1
    stopAtEnd=true
  }
  function step(direction){
    if(!entries.length)return
    if(direction>0&&!remaining()){
      if(stopAtEnd)return
      if(mixed&&entries.length>1){
        const last=entries.pop()
        entries.unshift(last)
        cursor=0
        for(const e of entries)e.fixed=false
        arrange()
      }
    }
    cursor=(cursor+direction+entries.length)%entries.length
    return active()
  }
  function jump(i){
    if(!valid(i))return
    cursor+=1+i
    return active()
  }
  function exclude(predicate){
    const before=entries.slice(0,cursor).filter(e=>!predicate(e.track))
    const following=entries.slice(cursor).filter(e=>!predicate(e.track))
    entries=before.concat(following)
    if(!following.length&&stopAtEnd)entries=[]
    cursor=!entries.length?-1:following.length?before.length:0
    return active()
  }
  function refresh(resolve){
    const oldCursor=cursor
    const next=[]
    for(let i=0;i<entries.length;i++){
      const e=entries[i],track=resolve(e.track)
      if(track)next.push({...e,track})
      else if(i<oldCursor)cursor--
    }
    entries=next
    if(!entries.length)cursor=-1
    else cursor=Math.min(Math.max(0,cursor),entries.length-1)
    return collapseVersions()
  }
  // Old queues can contain one entry per rate. Keep the current occurrence
  // even when an earlier, faster file now points to the same song.
  function collapseVersions(){
    const seen=new Set(),keep=entries[cursor]
    const family=t=>!t?.split&&(t?.recordingId||t?.versions&&t.rate.id)
    const id=family(active())
    if(id)seen.add(id)
    entries=entries.filter(e=>{
      const key=family(e.track)
      if(!key||e===keep)return true
      if(seen.has(key))return false
      seen.add(key)
      return true
    })
    cursor=entries.indexOf(keep)
    return active()
  }
  // Store references only. Never assign an arbitrary saved path or URL to the audio element.
  function snapshot(alternate){
    const rows=entries.map(({track:t,rank,fixed,requested})=>[
      t.setId||0,t.mapId||0,t.setId&&t.mapId?'':t.audio,t.source,rank,+fixed,...(requested?[1]:[])
    ])
    const t=active()
    return {rows,cursor,mixed,stopAtEnd,origin,activeAudio:t?.source==='превью'?undefined:t?.audio,
      alternate:t?.stableCopy?.audio||alternate}
  }
  function restore(saved,library,waitForCurrent=false){
    if(!Array.isArray(saved?.rows)||!Number.isInteger(saved.cursor)||!saved.rows[saved.cursor])return
    const lookup=new Map()
    for(const t of library){
      if(t.source==='превью')continue
      const group=!t.split&&(t.recordings||t.versions)
      const copies=group?group.flatMap(v=>[v,v.stableCopy]):[t,t.stableCopy]
      for(const row of copies){
        if(!row)continue
        const target=t.fileRate?t:row.source==='stable'?t.stableCopy||t:row.source==='lazer'?t.lazerCopy||t:t
        lookup.set(row.audio,target)
        if(!row.setId||!row.mapId)continue
        const id=row.setId+':'+row.mapId
        lookup.set(id+':'+row.source,target)
        lookup.set(id,t)
      }
    }
    const resolved=[]
    let pos=-1
    for(const [i,row] of saved.rows.entries()){
      if(!Array.isArray(row))continue
      const [set,map,path,source,rank,fixed]=row
      const id=set+':'+map
      const exact=i===saved.cursor&&lookup.get(saved.activeAudio)
      const copy=i===saved.cursor&&lookup.get(saved.alternate)
      const t=exact||lookup.get(path)||lookup.get(id+':'+source)||copy||lookup.get(id)
      // A detached drive may come back. Don't replace its queue with the
      // first playable item unless the listener chose to skip this track.
      if(i===saved.cursor&&!t&&waitForCurrent&&source!=='превью')return null
      if(!t)continue
      if(i>=saved.cursor&&pos<0)pos=resolved.length
      resolved.push({track:t,rank:Number.isInteger(rank)?rank:i,fixed:fixed===1,requested:row[6]===1})
    }
    if(!resolved.length)return
    if(pos<0)pos=resolved.length-1
    entries=resolved
    cursor=pos
    origin=saved.origin
    mixed=saved.mixed===true
    stopAtEnd=saved.stopAtEnd===true
    return collapseVersions()
  }
  return {start,active,remaining,at,nextTrack,enqueue,requested,roomTracks,choose,move,remove,clear,step,jump,refresh,exclude,snapshot,restore,origin:()=>origin,
    shuffle(on){mixed=on;arrange()},shuffled:()=>mixed}
}
if(typeof module!=='undefined')module.exports=createPlayOrder
