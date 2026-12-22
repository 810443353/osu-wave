const {fork}=require('node:child_process')
const {join,resolve,sep}=require('node:path')
const {existsSync}=require('node:fs')
const {pathToFileURL,fileURLToPath}=require('node:url')
const watchLibrary=require('./watch.cjs')
const fs=require('node:fs/promises')
const tempos=require('./tempo-index.cjs')

// Cheap startup gate only. Child edits need not touch the parent directory,
// so this is not sufficient to authorize file sharing.
function sourceStamp(root){
  const {statSync}=require('node:fs')
  const {dirname}=require('node:path')
  const db=join(root,'client.realm')
  const songs=join(root,'Songs')
  const collections=require('./collections.cjs').stableFile(root)
  const paths=existsSync(db)?[db,join(root,'files')]:
    [existsSync(songs)?songs:root,collections,join(dirname(collections),'osu!.db')]
  try{
    const times=paths.map(file=>{
      const st=statSync(file,{throwIfNoEntry:false})
      return st?[file,st.dev,st.ino,st.size,st.mtimeMs,st.ctimeMs,st.birthtimeMs]:null
    })
    if(times[0])return JSON.stringify(times)
  }catch{}
}

// A single private scanner retains parsed map sets across filesystem events.
// Explicit refresh discards the old index. Restart on worker failure.
function scanner(){
  let child
  function read(roots,progress,changes,active,indexFile,warm){
    return new Promise((resolve,reject)=>{
      if(!child?.connected){
        child=fork(join(__dirname,'scan.cjs'),[],{env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}})
      }
      const worker=child
      const finish=(error,result)=>{
        worker.off('message',message)
        worker.off('error',finish)
        worker.off('exit',exit)
        if(error){worker.kill();reject(error)}
        else resolve(result)
      }
      const exit=code=>finish(Error('Ошибка чтения библиотеки '+code))
      const message=data=>data.progress?progress?.(data.progress):finish(null,data)
      worker.on('error',finish).on('exit',exit).on('message',message)
      worker.send({roots,active,changes,indexFile,warm,report:!!progress})
    })
  }
  read.close=()=>{if(child?.connected)child.disconnect()}
  return read
}

// Keep the last successful snapshot of each folder independently. A locked
// database must not clear the queue or unload the playing audio element.
function createLibrary(notify,read=scanner(),watch=watchLibrary,storage){
  const sources=new Map()
  let closed=false,indexFile,deferred=false
  const canSeal=()=>storage?.isEncryptionAvailable()&&
    !(process.platform==='linux'&&storage.getSelectedStorageBackend?.()==='basic_text')
  const fingerprint=body=>'osu-wave-library-v1:'+require('node:crypto').createHash('sha256').update(body).digest('hex')
  function trustedIndex(){
    return sources.size>0&&[...sources.values()].every(s=>s.verified)
  }
  function verify(){
    if(!closed&&deferred){
      for(const source of sources.values())source.dirty=true
      notify()
    }
  }
  function fastStart(roots){
    if(closed||!roots.length||!roots.every(root=>{
      const s=sources.get(root)
      return s?.warm&&s.stamp&&!s.changed&&s.stamp===sourceStamp(root)
    }))return false
    deferred=!trustedIndex()
    for(const s of sources.values()){
      s.dirty=false
      s.folders=new Set()
    }
    return true
  }
  let batch,reading=false,saving=Promise.resolve()
  function invalidate(root,folders){
    const source=sources.get(root)
    if(!source)return
    if(!folders)source.folders=null
    else for(const name of folders)source.folders?.add(name)
    source.changed=true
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
        maps:source.maps,reused:source.reused,scanned:source.scanned,errors:source.errors.length,problem:missing?'missing':source.problem,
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
    indexFile=filename+'.sets-v1'
    try{
      const body=await fs.readFile(filename,'utf8')
      const saved=JSON.parse(body)
      let verified=false
      try{
        if(canSeal())verified=storage.decryptString(await fs.readFile(filename+'.proof'))===fingerprint(body)
      }catch{ /* Local display is possible, but sharing requires a fresh scan. */ }
      if(closed||JSON.stringify(saved.roots)!==JSON.stringify(roots)||
         saved.tracks.length!==roots.length||!saved.tracks.every(Array.isArray))return
      sync(roots)
      batch=null
      roots.forEach((root,i)=>{
        const source=sources.get(root)
        source.verified=verified
        source.warm=true
        source.stamp=saved.stamps?.[i]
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
    const body=JSON.stringify({roots,stamps:roots.map(root=>sources.get(root).stamp),tracks:roots.map(root=>sources.get(root).tracks),
      maps:roots.map(root=>sources.get(root).maps),scanned:roots.map(root=>sources.get(root).scanned),
      types:roots.map(root=>sources.get(root).type),counts:roots.map(root=>sources.get(root).count),
      skipped:roots.map(root=>sources.get(root).skipped),
      skins:roots.map(root=>sources.get(root).skins),
      collections:roots.map(root=>sources.get(root).collections)})
    const verified=trustedIndex()
    saving=saving.catch(()=>{}).then(async()=>{
      await fs.writeFile(filename+'.tmp',body)
      await fs.rename(filename+'.tmp',filename)
      if(verified&&canSeal()){
        await fs.writeFile(filename+'.proof.tmp',storage.encryptString(fingerprint(body)),{mode:0o600})
        await fs.rename(filename+'.proof.tmp',filename+'.proof')
      }
    })
    return saving
  }
  async function refresh(roots,automatic,updatedRoot,progress,startup=false){
    if(deferred&&(!automatic||updatedRoot||[...sources.values()].some(s=>s.dirty))){
      deferred=false
      for(const s of sources.values())s.dirty=true
      if(automatic)startup=true
    }
    const removed=sync(roots)
    if(sources.has(updatedRoot))sources.get(updatedRoot).dirty=true
    const changed=roots.filter(root=>{
      const s=sources.get(root)
      if(startup&&s.warm&&s.verified&&!s.changed&&s.stamp&&s.stamp===sourceStamp(root)){
        s.dirty=false
        s.folders=new Set()
        return false
      }
      return !automatic||s.dirty
    })
    if(!roots.length)read.close?.()
    if(!changed.length)return !automatic||removed?snapshot(roots):undefined
    const stamps=changed.map(sourceStamp)
    const warm=changed.map((root,i)=>{
      const s=sources.get(root)
      if(!s.warm||!startup&&!automatic)return false
      // After a trusted restore the watcher identifies the changed directories.
      if(s.verified&&automatic&&s.folders)return 'events'
      if(startup&&s.verified&&s.stamp&&stamps[i]&&!s.changed){
        // A play count can modify the database without touching Songs.
        // Reconcile membership from the DB, not the contents of each folder.
        try{
          const previous=JSON.parse(s.stamp),now=JSON.parse(stamps[i])
          const position=s.type==='lazer'?1:0
          if(previous.length===now.length&&JSON.stringify(previous[position])===JSON.stringify(now[position]))return 'events'
        }catch{}
      }
      return true
    })
    const changes=changed.map(root=>{
      const folders=sources.get(root).folders
      return automatic&&root!==updatedRoot&&folders?[...folders]:null
    })
    for(const root of changed){
      const source=sources.get(root)
      clearTimeout(source.retry)
      source.changed=false
      source.warm=false
      source.folders=new Set()
      source.dirty=false
    }
    let results
    try{ results=await read(changed,progress,changes,roots,indexFile,warm) }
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
      for(let i=0;i<tracks.length;i++){
        const t=tracks[i]
        if(typeof t==='number'){
          const existing=source.tracks[t]
          tracks[i]=existing
          if(collections.length)urls.set(fileURLToPath(existing.audio),existing.audio)
          continue
        }
        const path=t.audio
        t.audio=pathToFileURL(t.audio).href
        urls.set(path,t.audio)
        if(t.cover)t.cover=pathToFileURL(t.cover).href
        if(t.map)t.map=pathToFileURL(t.map).href
      }
      if(source.type==='lazer')tempos.reuse(source.tracks,tracks)
      // The first worker reply after a restart has no previous positions.
      // Keep references for identical verified entries so the UI gets a delta.
      if(warm[index]&&source.verified){
        const previous=new Map(source.tracks.map(t=>[t.audio,t]))
        for(let i=0;i<tracks.length;i++){
          const old=previous.get(tracks[i].audio)
          if(old&&JSON.stringify(old)===JSON.stringify(tracks[i]))tracks[i]=old
        }
      }
      source.verified=true
      source.tracks=tracks
      // Multiple difficulties share audio and a rate pack can have several
      // audio files. Count its base recording once within each source.
      source.count=new Set(tracks.map(t=>t.rate?.id||t.audio)).size
      source.skipped=results[index].skipped
      source.skins=results[index].skins||[]
      source.reused=results[index].reused
      source.maps=results[index].maps
      source.stamp=!source.changed&&!source.errors.length&&!source.skipped?.folders&&!source.skipped?.audio&&
        stamps[index]===sourceStamp(root)?stamps[index]:undefined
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
  // A delta references positions in the immediately preceding response.
  // Never send a second request before applying the first.
  let running
  function enqueue(...args){
    const next=running?running.then(()=>closed?undefined:refresh(...args)):refresh(...args)
    const settled=next.catch(()=>{}).finally(()=>{if(running===settled)running=undefined})
    running=settled
    return next
  }
  return {fastStart,verify,trustedIndex,refresh:enqueue,restore,save,skins,tempoBatch,close:()=>{closed=true;read.close?.();sync([])}}
}

module.exports=createLibrary
