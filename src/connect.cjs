const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {Worker}=require('node:worker_threads')
const {X509Certificate}=require('node:crypto')
const {once}=require('node:events')
const {create}=require('../mobile/connect.cjs')
const {track,encode}=require('../mobile/export-library.cjs')
const MB=1048576

function addresses(){
  const network=Object.entries(os.networkInterfaces()).sort(([a],[b])=>{
    const rank=name=>/wi-?fi|ethernet|^en\d|^wl|беспровод/i.test(name)?0:1
    return rank(a)-rank(b)
  })
  return [...new Set(network.flatMap(([,items])=>items).filter(i=>!i.internal&&i.family==='IPv4')
    .map(i=>i.address).filter(ip=>/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/.test(ip)))]
}
function remoteAddress(value){
  const host=String(value||'').trim().toLowerCase()
  if(!host)return ''
  if(require('node:net').isIPv4(host)){
    const [a,b]=host.split('.').map(Number)
    if(a>0&&a<224&&a!==127&&!(a===169&&b===254))return host
  }else if(host.length<=253&&host.includes('.')&&/\.[a-z]{2,63}$/.test(host)&&
      host.split('.').every(part=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part)))return host
  throw Error('Invalid remote host')
}
// Bit 0 osu!, 1 taiko, 2 catch, 3 mania. Keep all difficulties for one recording.
function modeMask(row){
  let bits=0
  for(const entry of [row,row.stableCopy])for(const chart of entry?.charts||[]){
    if(Number.isInteger(chart.mode)&&chart.mode>=0&&chart.mode<=3)bits|=1<<chart.mode
  }
  return bits
}
function vault(dir,storage){
  const file=path.join(dir,'connect-device.bin')
  function available(){
    try{return storage.isEncryptionAvailable()&&
      (process.platform!=='linux'||storage.getSelectedStorageBackend()!=='basic_text')}catch{return false}
  }
  function load(){
    if(!available()||!fs.existsSync(file))return null
    const saved=JSON.parse(storage.decryptString(fs.readFileSync(file)))
    if(saved.schema!==1||!Number.isInteger(saved.port)||saved.port<1024||saved.port>65535||
       !/^[a-f0-9]{48}$/.test(saved.binding.key)||!saved.tls?.cert||!saved.tls?.key)throw Error('Invalid pairing')
    return saved
  }
  function save(data){
    if(!available())throw Error('Device storage unavailable')
    const bytes=storage.encryptString(JSON.stringify({...data,schema:1}))
    fs.writeFileSync(file+'.tmp',bytes,{mode:0o600})
    fs.renameSync(file+'.tmp',file)
  }
  function clear(){fs.rmSync(file,{force:true});fs.rmSync(file+'.tmp',{force:true})}
  return {available,load,save,clear,exists:()=>fs.existsSync(file)}
}
async function certificate(host,remote=''){
  const altNames=[{type:7,ip:host}]
  if(remote&&remote!==host)altNames.push(require('node:net').isIPv4(remote)?{type:7,ip:remote}:{type:2,value:remote})
  const pair=await require('selfsigned').generate([{name:'commonName',value:'osu!wave Connect'}],{
    // A phone can scan the QR before its own clock reaches the PC's current second.
    // Keep normal certificate validity and fingerprint checks on both clients.
    algorithm:'sha256',keySize:2048,notBeforeDate:new Date(Date.now()-120000),
    notAfterDate:new Date(Date.now()+365*86400000),
    extensions:[{name:'basicConstraints',cA:false},{name:'extKeyUsage',serverAuth:true},
      {name:'subjectAltName',altNames}]})
  return {tls:{key:pair.private,cert:pair.cert,minVersion:'TLSv1.2'},ca:pair.cert,
    pin:new X509Certificate(pair.cert).fingerprint256.replaceAll(':','').toLowerCase()}
}

// A session-local mapping, never populated from renderer-provided file paths.
function liveLibrary(rate,limit=512*MB){
  if(![64,96,128].includes(rate))throw Error('Rate')
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'osuwave-connect-'))
  const files=new Map(),ready=new Map(),jobs=new Map()
  let ids=new Map(),next=0,total=0,running,closed=false,tail=Promise.resolve()
  const digest=require('./room-file.cjs').create(()=>ids,50000)
  let restoreRows=[]
  async function restore(version,offset){
    if(closed||version!==db.version||offset<0||offset>restoreRows.length)return
    const songs=[]
    let cursor=offset
    const started=Date.now()
    while(cursor<restoreRows.length&&cursor-offset<24&&Date.now()-started<1800){
      const row=restoreRows[cursor++]
      const hash=await digest(row.audio)
      if(closed||db.version!==version)return
      const modes=modeMask(row)
      if(hash)songs.push({...track(row),...(modes?{modes}:{}),hash,...(row.audioBytes?{bytes:row.audioBytes}:{}),...(row.popular?{popular:true}:{})})
    }
    return {version,cursor,total:restoreRows.length,songs,installedOnly:true}
  }
  const db={files,refresh,prepare,send,close,restore,id:url=>ids.get(url),get cached(){return total}}
  function refresh({tracks,collections},backup){
    if(closed)throw Error('Closed')
    // stable and lazer may both supply the same beatmap. The mobile identity
    // is set/map, while desktop playback and collections reference either path.
    const rows=[],copies=new Map(),canonical=new Map()
    for(const row of tracks.values()){
      if(!row.audio?.startsWith('file:///'))continue
      const meta=track(row)
      if(!meta)continue
      const key=meta.mapId?meta.setId+'/'+meta.mapId:row.audio
      const first=canonical.get(key)
      if(first){
        copies.set(row.audio,first.audio)
        const known=new Set(first.charts.map(c=>(c.setId||first.setId)+'/'+c.mapId))
        for(const c of row.charts||[])if(c.mapId&&!known.has((c.setId||row.setId)+'/'+c.mapId))first.charts.push(c)
      }else{
        const entry={...row,charts:[...(row.charts||[])]}
        canonical.set(key,entry)
        rows.push(entry)
      }
    }
    const normalized=collections.map(c=>({...c,songs:[...new Set(c.songs.map(url=>copies.get(url)||url))]}))
    const payload=rows.length?encode({tracks:[rows],collections:[normalized]},backup).payload:
      JSON.stringify({format:'osu!wave-library',version:1,lists:[],favorites:[]})
    const {favorites,lists}=JSON.parse(payload)
    const updated=new Map(),byKey=new Map(),byMap=new Map()
    const label=s=>JSON.stringify([s.artist,s.title,s.setId,s.mapId])
    function unique(map,key,id){map.set(key,map.has(key)&&map.get(key)!==id?null:id)}
    const songs=rows.map(row=>{
      const old=files.get(ids.get(row.audio))
      const id=old&&old.audio===row.audio&&old.audioBytes===row.audioBytes&&old.audioModified===row.audioModified?ids.get(row.audio):++next
      if(id>999999)throw Error('Too many files')
      updated.set(row.audio,id)
      const s=track(row)
      unique(byKey,label(s),id)
      if(s.setId){
        unique(byMap,String(s.setId),id)
        for(const c of [s,...(row.charts||[])])if(c.mapId)unique(byMap,(c.setId||s.setId)+'/'+c.mapId,id)
      }
      const maps=[...new Set((row.charts||[]).filter(c=>c.mapId>0&&c.mapId!==s.mapId&&(c.setId||s.setId)===s.setId).map(c=>c.mapId))].slice(0,256)
      const chart=row.charts?.find(c=>c.mapId===s.mapId)
      const info=chart?{name:String(chart.name||'').slice(0,100),bpm:Number(chart.bpm)||0,stars:Number(chart.stars)||0}:undefined
      const modes=modeMask(row)
      return {...s,id,...(modes?{modes}:{}),length:0,bytes:Math.max(1,Math.min(144*MB,row.audioBytes||5*MB)),...(maps.length?{maps}:{}),info}
    })
    const resolve=s=>byKey.get(label(s))||byMap.get(s.mapId?s.setId+'/'+s.mapId:String(s.setId))
    const extra=backup?.frequent
    const frequent=Array.isArray(extra?.songs)?[{name:String(extra.name).slice(0,90),songs:extra.songs.slice(0,50)}]:[]
    const groups=[{name:'♥',songs:favorites},...frequent,...lists].map(g=>({name:g.name,ids:g.songs.map(resolve).filter(Boolean)})).filter(g=>g.ids.length)
    if(groups.length>3001)groups.splice(1,1)
    const version=(db.version||0)+1
    let list=JSON.stringify({songs,groups,rate,version,inbox:true})
    if(Buffer.byteLength(list)>32*MB)list=JSON.stringify({songs:songs.map(({maps,info,...row})=>row),groups,rate,version,inbox:true})
    if(Buffer.byteLength(list)>32*MB)throw Error('Catalog too large')
    const priority=new Map((frequent[0]?.songs||[]).map((s,i)=>[resolve(s),i]))
    restoreRows=rows.filter(s=>track(s)?.setId>0&&(!s.audioBytes||s.audioBytes<=128*MB))
      .map(s=>({...s,rank:priority.get(updated.get(s.audio))??999,popular:priority.has(updated.get(s.audio))}))
      .sort((a,b)=>a.rank-b.rank)
    db.version=version
    db.catalog=payload
    db.list=list
    for(const [copy,first] of copies)updated.set(copy,updated.get(first))
    ids=updated
    files.clear()
    for(const row of rows)files.set(ids.get(row.audio),row)
  }
  async function convert(id){
    if(closed||!files.has(id))throw Error('Unavailable')
    const song=files.get(id)
    const dest=path.join(root,id+'.zip')
    const record=await new Promise((resolve,reject)=>{
      const job=running=new Worker(path.join(__dirname,'connect-worker.cjs'),{workerData:{
        song:{...track(song),audio:song.audio,cover:song.cover,charts:song.charts?.map(c=>({setId:c.setId,mapId:c.mapId,mode:c.mode}))},rate,dest}})
      const timeout=setTimeout(()=>job.terminate(),180000)
      job.once('message',result=>result?resolve(result):reject(Error('Encoding failed')))
      job.once('error',reject)
      job.once('exit',()=>{clearTimeout(timeout);reject(Error('Worker stopped'))})
    }).finally(()=>{running=null})
    if(closed||!files.has(id))throw Error('Closed')
    for(const [key,entry] of ready){
      if(total+record.bytes<=limit)break
      if(entry.users)continue
      try{fs.unlinkSync(entry.dest)}catch{continue}
      ready.delete(key)
      total-=entry.bytes
    }
    const value={...record,dest,users:0}
    total+=value.bytes
    ready.set(id,value)
    return value
  }
  function prepare(id){
    if(closed||!files.has(id))return
    const hit=ready.get(id)
    if(hit){ready.delete(id);ready.set(id,hit);return hit}
    if(jobs.has(id))return jobs.get(id)
    if(jobs.size>=4)throw Error('Queue full')
    const task=tail.then(()=>convert(id)).catch(err=>{
      try{fs.unlinkSync(path.join(root,id+'.zip'))}catch{}
      throw err
    }).finally(()=>jobs.delete(id))
    jobs.set(id,task)
    tail=task.catch(()=>{})
    return task
  }
  function send(res,record,start,end,type){
    if(closed||res.destroyed)return
    record.users++
    const stream=fs.createReadStream(record.dest,{start,end})
    res.setHeader('Content-Type',type)
    res.setHeader('Content-Length',end-start+1)
    stream.on('error',()=>res.destroy()).pipe(res)
    res.on('close',()=>{stream.destroy();record.users--})
  }
  function close(){
    if(closed)return
    closed=true
    running?.terminate()
    return tail.then(()=>fs.promises.rm(root,{recursive:true,force:true,maxRetries:4})).catch(()=>{})
  }
  return db
}

// Forward only the existing mobile read API to this process's pinned TLS listener.
// The caller supplies its normal bearer token. No arbitrary URLs, files or headers.
function peerRead(s,{path:route,token}){
  if(!s.p2p||!s.app.state().remembered||typeof route!=='string'||typeof token!=='string'||
    !/^[a-f0-9]{48}$/.test(token)||
    !/^\/(?:resume|disconnect|version|list|catalog|inbox(?:\/[a-f0-9]{24}\/(?:ok|declined|failed|\d{1,5}\/\d{1,9}))?|presence\/\d{1,6}\/\d{1,9}\/\d{1,9}|restore\/\d{1,10}\/\d{1,6}|(?:prepare|art|wave)\/\d{1,6}|control\/\d{1,10}\/\d{1,10}|(?:audio|zip)\/\d{1,6}\/\d{1,9})$/.test(route))return null
  return new Promise((resolve,reject)=>{
    const req=require('node:https').get({hostname:s.host,port:s.port,ca:s.ca,agent:false,path:route,
      headers:{authorization:'Bearer '+token}},res=>{
      if(res.statusCode!==200){res.resume();return resolve(null)}
      const blocks=[]
      let size=0
      res.on('data',chunk=>{
        if((size+=chunk.length)>32*MB)return res.destroy(Error('Oversize'))
        blocks.push(chunk)
      }).on('end',()=>resolve(Buffer.concat(blocks))).on('error',reject)
    })
    req.setTimeout(route.startsWith('/prepare/')?185000:30000,()=>req.destroy())
    req.on('error',reject)
  })
}

function desktop(snapshot,mute,store,profile=async()=>0,presence){
  let active,starting=false,epoch=0
  function stop(){
    epoch++
    const old=active
    active=null
    if(!old)return
    clearInterval(old.guard)
    old.app.revoke()
    old.app.server.close()
    old.db.close()
    if(old.remote||old.returning)mute(false)
  }
  function local(s){
    if(s.remote){
      s.remote=false
      s.app.control(0,0,false)
      s.returning=Date.now()
      const check=()=>{
        if(s!==active||!s.returning)return
        const state=s.app.state()
        if(!state.online||state.rev===state.acknowledged||Date.now()-s.returning>=1800){
          s.returning=0
          mute(false)
        }else setTimeout(check,80)
      }
      check()
    }
  }
  async function handle(action,p={}){
    if(action==='addresses')return addresses()
    if(action==='options')return {secure:!!store?.available(),saved:!!store?.exists()}
    if(action==='logout'){
      let bound=!!active?.owner
      try{bound ||= !!store?.load()?.binding.owner}catch{bound=true}
      if(bound||starting){stop();store?.clear()}
      return {}
    }
    if(action==='stop'){stop();store?.clear();return {}}
    let saved
    if(action==='restore'){
      if(active)return handle('state')
      if(starting||!store?.exists())return {}
      saved=store.load()
      if(!saved||!saved.enabled)return {}
      if(Date.parse(new X509Certificate(saved.tls.cert).validTo)<=Date.now())throw Error('Certificate expired')
      if(saved.binding.owner&&saved.binding.owner!==await profile())throw Error('Different account')
      p={host:saved.host,rate:saved.rate,backup:p.backup,remember:true,remote:saved.binding.remote,p2p:saved.p2p}
      action='start'
    }
    if(action==='start'){
      if(starting||!addresses().includes(p.host))throw Error('Invalid address')
      stop()
      starting=true
      const version=epoch
      let db,app
      try{
        const owner=saved?.binding.owner||(p.nearby?await profile():0)
        if(p.nearby&&!owner)throw Error('Sign in before enabling profile discovery')
        if(!saved&&store?.exists())throw Error('Forget the existing pairing first')
        const remote=remoteAddress(p.remote)
        if(remote&&!p.remember)throw Error('Remote access needs a paired device')
        if(p.remember&&!store?.available())throw Error('Secure storage unavailable')
        const cert=saved?{tls:saved.tls,pin:new X509Certificate(saved.tls.cert).fingerprint256.replaceAll(':','').toLowerCase()}:await certificate(p.host,remote)
        if(epoch!==version)throw Error('Cancelled')
        db=liveLibrary(p.rate)
        db.refresh(snapshot(),p.backup)
        let credential=saved?.binding.key
        const share=!!(p.remember&&p.p2p)
        const trust=p.remember?{
          remote,existing:saved?.binding,
          save:(binding,port)=>{
            store.save({enabled:true,host:p.host,rate:p.rate,port,tls:cert.tls,binding,p2p:active?.p2p??share})
            credential=binding.key
          },
          clear:()=>{credential=null;store.clear()}
        }:{}
        trust.owner=owner
        trust.presence=presence
        app=create(db,p.host,null,cert,trust)
        const port=saved?.port||(remote?+p.port:0)
        if(remote&&(!Number.isInteger(port)||port<1024||port>65535))throw Error('Invalid port')
        app.server.listen(port,p.host)
        await once(app.server,'listening')
        if(epoch!==version)throw Error('Cancelled')
        const s=active={db,app,owner,ca:cert.tls.cert,p2p:share,
          peer:()=>credential&&require('node:crypto').createHash('sha256').update('wave-connect-v1/'+credential).digest('hex'),
          check:cert.pin.slice(0,12),remote:false,host:p.host,endpoint:remote,port:app.server.address().port}
        s.guard=setInterval(()=>{
          if(s.remote&&(!app.state().online||Date.now()-s.heartbeat>5000))local(s)
        },1000)
        app.server.on('error',()=>{if(active===s)stop()})
      }catch(e){app?.server.close();db?.close();throw e}
      finally{starting=false}
    }
    const s=active
    if(!s)return {}
    const {app,db}=s
    if(action==='peerRead')return peerRead(s,p)
    if(action==='peer')return s.p2p?s.peer():null
    if(action==='sharing'){
      const data=store?.load()
      if(!data||!app.state().remembered)throw Error('No pairing')
      store.save({...data,p2p:!!p.enabled})
      s.p2p=!!p.enabled
    }
    if(action==='new'){local(s);app.renew()}
    if(action==='answer'){
      app.answer(/^\d{6}$/.test(p.code)?p.code:'no')
      // The HTTPS handler installs the binding after awaiting consent.
      await Promise.resolve()
      if(s!==active)return {}
    }
    if(action==='refresh')db.refresh(snapshot(),p.backup)
    if(action==='local')local(s)
    if(action==='route'||action==='heartbeat'){
      const id=db.id(p.audio)
      const state=app.state()
      if(!id||!state.online||!Number.isFinite(p.ms)||p.ms<0||p.ms>2147483647||p.rate!==1||
          !Number.isFinite(p.volume)||p.volume<0||p.volume>1){
        local(s)
        return {remote:false}
      }
      if(action==='route'||s.remote){
        const ms=Math.round(p.ms)
        s.heartbeat=Date.now()
        if(!s.remote){s.returning=0;s.id=null;mute(true);s.remote=true}
        if(id!==s.id||s.play!==p.play||s.volume!==p.volume||p.seek||
          (state.acknowledged===state.rev&&p.play&&Math.abs(state.position-ms)>2100&&Date.now()-s.sent>3500)){
          app.control(id,ms,!!p.play,p.volume)
          s.sent=Date.now()
        }
        Object.assign(s,{id,play:p.play,volume:p.volume})
      }
    }
    if(!s.remote)s.id=null
    return {...app.state(action!=='heartbeat'&&action!=='summary'),host:s.host,port:s.port,p2p:s.p2p,check:s.check,nearby:!!s.owner,endpoint:s.endpoint,remote:s.remote,count:db.files.size,bytes:db.cached}
  }
  return {handle,stop,receiver:()=>active?.app.receiver()}
}
module.exports={desktop,liveLibrary,certificate,addresses,vault,remoteAddress}
