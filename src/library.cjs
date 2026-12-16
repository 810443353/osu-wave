const {fork}=require('node:child_process')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')
const watchLibrary=require('./watch.cjs')
const fs=require('node:fs/promises')

function readSources(roots){
  return new Promise((resolve,reject)=>{
    const child=fork(join(__dirname,'scan.cjs'),[],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}})
    child.on('error',reject)
    child.on('exit',code=>reject(Error('Ошибка чтения библиотеки '+code)))
    child.once('message',resolve)
    child.send(roots)
  })
}

// Keep the last successful snapshot of each folder independently. A locked
// database must not clear the queue or unload the playing audio element.
function createLibrary(notify,read=readSources,watch=watchLibrary){
  const sources=new Map()
  let closed=false
  function invalidate(root){
    const source=sources.get(root)
    if(!source)return
    source.dirty=true
    notify()
  }
  function forget(root){
    const source=sources.get(root)
    source.stop()
    clearTimeout(source.retry)
    sources.delete(root)
  }
  function sync(roots){
    for(const root of sources.keys())if(!roots.includes(root))forget(root)
    for(const root of roots){
      if(sources.has(root))continue
      sources.set(root,{tracks:[],collections:[],errors:[],dirty:true,stop:watch(root,invalidate),failures:0})
    }
  }
  function snapshot(roots){
    const merged=new Map(),collections=new Map(),errors=[],sourceInfo=[]
    for(const root of roots){
      const source=sources.get(root)
      errors.push(...source.errors)
      sourceInfo.push({root,type:source.tracks[0]?.source,tracks:source.tracks.length,
        maps:source.maps,scanned:source.scanned,errors:source.errors.length})
      for(const t of source.tracks)merged.set(t.audio,t)
      for(const c of source.collections)collections.set(c.id,c)
    }
    return {tracks:[...merged.values()],collections:[...collections.values()],errors,roots,sourceInfo}
  }
  async function restore(roots,filename){
    try{
      const saved=JSON.parse(await fs.readFile(filename,'utf8'))
      if(closed||JSON.stringify(saved.roots)!==JSON.stringify(roots)||
         saved.tracks.length!==roots.length||!saved.tracks.every(Array.isArray))return
      sync(roots)
      roots.forEach((root,i)=>{
        const source=sources.get(root)
        source.tracks=saved.tracks[i].map(t=>t.source==='ozu!wave'?{...t,source:'osu!wave'}:t)
        source.maps=saved.maps?.[i]
        source.scanned=saved.scanned?.[i]
        source.collections=saved.collections?.[i]||[]
        source.errors=[]
      })
      const result=snapshot(roots)
      if(result.tracks.length||result.collections.length)return result
    }catch{ /* Missing or incomplete snapshots are replaced by the initial scan. */ }
  }
  async function save(roots,filename){
    const body=JSON.stringify({roots,tracks:roots.map(root=>sources.get(root).tracks),
      maps:roots.map(root=>sources.get(root).maps),scanned:roots.map(root=>sources.get(root).scanned),
      collections:roots.map(root=>sources.get(root).collections)})
    await fs.writeFile(filename+'.tmp',body)
    await fs.rename(filename+'.tmp',filename)
  }
  async function refresh(roots,automatic,updatedRoot){
    sync(roots)
    if(sources.has(updatedRoot))sources.get(updatedRoot).dirty=true
    const changed=roots.filter(root=>!automatic||sources.get(root).dirty)
    if(automatic && !changed.length)return
    for(const root of changed){
      const source=sources.get(root)
      clearTimeout(source.retry)
      source.dirty=false
    }
    let results
    try{ results=await read(changed) }
    catch(error){ results=changed.map(root=>({errors:[root+' — '+error.message]})) }
    if(closed)return
    changed.forEach((root,index)=>{
      const source=sources.get(root)
      const {tracks,errors,collections=[],warnings=[]}=results[index]
      source.errors=[...errors,...warnings]
      if(source.errors.length){
        // Retry transient Realm copy errors without looping on a missing drive.
        if(++source.failures<=3)source.retry=setTimeout(()=>invalidate(root),4000*source.failures)
        if(errors.length)return
      }else source.failures=0
      const urls=new Map()
      for(const t of tracks){
        const path=t.audio
        t.audio=pathToFileURL(t.audio).href
        urls.set(path,t.audio)
        if(t.cover)t.cover=pathToFileURL(t.cover).href
        if(t.map)t.map=pathToFileURL(t.map).href
      }
      source.tracks=tracks
      source.maps=results[index].maps
      source.scanned=Date.now()
      if(!warnings.length)source.collections=collections.map(c=>({...c,songs:c.songs.map(path=>urls.get(path))}))
    })
    return snapshot(roots)
  }
  return {refresh,restore,save,close:()=>{closed=true;sync([])}}
}

module.exports=createLibrary
