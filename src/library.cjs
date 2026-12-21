const {fork}=require('node:child_process')
const {join,resolve,sep}=require('node:path')
const {existsSync}=require('node:fs')
const {pathToFileURL}=require('node:url')
const watchLibrary=require('./watch.cjs')
const fs=require('node:fs/promises')
const tempos=require('./tempo-index.cjs')

function readSources(roots,progress){
  return new Promise((resolve,reject)=>{
    const child=fork(join(__dirname,'scan.cjs'),progress?['--report-scan']:[],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}})
    child.on('error',reject)
    child.on('exit',code=>reject(Error('Ошибка чтения библиотеки '+code)))
    child.on('message',data=>data.progress?progress?.(data.progress):resolve(data))
    child.send(roots)
  })
}

// Keep the last successful snapshot of each folder independently. A locked
// database must not clear the queue or unload the playing audio element.
function createLibrary(notify,read=readSources,watch=watchLibrary){
  const sources=new Map()
  let closed=false
  let batch,reading=false,saving=Promise.resolve()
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
    if(roots.length!==sources.size||roots.some(root=>!sources.has(root)))batch=null
    let removed=false
    for(const root of sources.keys())if(!roots.includes(root)){forget(root);removed=true}
    for(const root of roots){
      if(sources.has(root))continue
      sources.set(root,{tracks:[],collections:[],errors:[],dirty:true,stop:watch(root,invalidate),failures:0})
    }
    return removed
  }
  function snapshot(roots,warm=false){
    const merged=new Map(),collections=new Map(),errors=[],sourceInfo=[],offlineRoots=[]
    for(const root of roots){
      const source=sources.get(root)
      const missing=source.problem==='missing'||(warm&&!existsSync(root))
      errors.push(...source.errors)
      sourceInfo.push({root,type:source.type||source.tracks[0]?.source,tracks:source.count??source.tracks.length,
        maps:source.maps,scanned:source.scanned,errors:source.errors.length,problem:missing?'missing':source.problem,
        details:source.errors,skipped:source.skipped})
      // Retain the last good scan for diagnostics, but never offer its stale
      // files to the audio element, even during the first cached render.
      if(missing)offlineRoots.push(pathToFileURL(resolve(root)+sep).href)
      else for(const t of source.tracks)merged.set(t.audio,t)
      for(const c of source.collections)collections.set(c.id,c)
    }
    return {tracks:[...merged.values()],collections:[...collections.values()],errors,roots,sourceInfo,offlineRoots}
  }
  async function restore(roots,filename){
    try{
      const saved=JSON.parse(await fs.readFile(filename,'utf8'))
      if(closed||JSON.stringify(saved.roots)!==JSON.stringify(roots)||
         saved.tracks.length!==roots.length||!saved.tracks.every(Array.isArray))return
      sync(roots)
      batch=null
      roots.forEach((root,i)=>{
        const source=sources.get(root)
        source.tracks=saved.tracks[i].map(t=>t.source==='ozu!wave'?{...t,source:'osu!wave'}:t)
        source.maps=saved.maps?.[i]
        source.count=saved.counts?.[i]
        source.type=saved.types?.[i]
        source.skipped=saved.skipped?.[i]
        source.skins=saved.skins?.[i]||[]
        source.problem=undefined
        source.scanned=saved.scanned?.[i]
        source.collections=saved.collections?.[i]||[]
        source.errors=[]
      })
      const result=snapshot(roots,true)
      if(result.tracks.length||result.collections.length||result.offlineRoots.length)return result
    }catch{ /* Missing or incomplete snapshots are replaced by the initial scan. */ }
  }
  async function save(roots,filename){
    const body=JSON.stringify({roots,tracks:roots.map(root=>sources.get(root).tracks),
      maps:roots.map(root=>sources.get(root).maps),scanned:roots.map(root=>sources.get(root).scanned),
      types:roots.map(root=>sources.get(root).type),counts:roots.map(root=>sources.get(root).count),
      skipped:roots.map(root=>sources.get(root).skipped),
      skins:roots.map(root=>sources.get(root).skins),
      collections:roots.map(root=>sources.get(root).collections)})
    saving=saving.catch(()=>{}).then(async()=>{
      await fs.writeFile(filename+'.tmp',body)
      await fs.rename(filename+'.tmp',filename)
    })
    return saving
  }
  async function refresh(roots,automatic,updatedRoot,progress){
    const removed=sync(roots)
    if(sources.has(updatedRoot))sources.get(updatedRoot).dirty=true
    const changed=roots.filter(root=>!automatic||sources.get(root).dirty)
    if(!changed.length)return !automatic||removed?snapshot(roots):undefined
    for(const root of changed){
      const source=sources.get(root)
      clearTimeout(source.retry)
      source.dirty=false
    }
    let results
    try{ results=await read(changed,progress) }
    catch(error){ results=changed.map(root=>({errors:[root+' — '+error.message]})) }
    if(closed)return
    batch=null
    changed.forEach((root,index)=>{
      const source=sources.get(root)
      const {tracks,errors,collections=[],warnings=[]}=results[index]
      source.errors=[...errors,...warnings]
      source.problem=errors.length?results[index].problem||'read':warnings.length?'collections':undefined
      if(!errors.length||!source.type&&results[index].type==='lazer')source.type=results[index].type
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
      if(source.type==='lazer')tempos.reuse(source.tracks,tracks)
      source.tracks=tracks
      // Multiple difficulties share audio and a rate pack can have several
      // audio files. Count its base recording once within each source.
      source.count=new Set(tracks.map(t=>t.rate?.id||t.audio)).size
      source.skipped=results[index].skipped
      source.skins=results[index].skins||[]
      source.maps=results[index].maps
      source.scanned=Date.now()
      if(!warnings.length)source.collections=collections.map(c=>({...c,songs:c.songs.map(path=>urls.get(path))}))
    })
    return snapshot(roots)
  }
  // Keep the hashed skin index out of the renderer's library snapshot.
  function skins(){
    const result=[]
    for(const [root,source] of sources){
      if(source.type!=='lazer'||!existsSync(join(root,'client.realm')))continue
      for(const row of require('./skin-index.cjs').resolve(root,source.skins))result.push(row)
    }
    return result
  }
  async function tempoBatch(action,filename){
    if(closed||reading||!['start','next','stop'].includes(action))return
    if(action==='start')batch=tempos.create(sources)
    if(!batch)return
    const current=batch
    reading=true
    try{
      const progress=action==='stop'?{stopped:true}:await current()
      if(batch!==current||closed)return
      if(progress.stopped||progress.done===progress.total){
        batch=null
        if([...sources.values()].some(s=>s.errors.length))progress.unsaved=true
        else await save([...sources.keys()],filename).catch(()=>{progress.unsaved=true})
      }
      return progress
    }finally{reading=false}
  }
  return {refresh,restore,save,skins,tempoBatch,close:()=>{closed=true;sync([])}}
}

module.exports=createLibrary
