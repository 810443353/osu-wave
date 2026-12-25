const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {Worker}=require('node:worker_threads')
const {X509Certificate}=require('node:crypto')
const {once}=require('node:events')
const {create}=require('../mobile/connect.cjs')
const {track,encode}=require('../mobile/export-library.cjs')
const MB=1048576
const virtual=/^(docker|br-|veth|virbr|vmnet|vboxnet|tailscale|tun|tap|wg\d|zt|utun|vEthernet|podman)/i

// Only fixed event labels, never addresses, URLs, credentials or exception text.
// The pairing code is part of the HTTP path.
function diagnostic(label){
  if(process.env.OSUWAVE_CONNECT_DEBUG==='1')
    console.error('[Connect]',new Date().toISOString().slice(11,19)+'Z',label)
}
function tracePairing(server,host){
  let seen=new Set(),waiting
  function report(event){
    if(!seen.has(event)){
      seen.add(event)
      diagnostic(event)
    }
  }
  function reset(){
    seen=new Set()
    clearTimeout(waiting)
    diagnostic('waiting for device')
    waiting=setTimeout(()=>report('no incoming TCP connection after 15s'),15000)
    waiting.unref()
  }
  server.once('listening',()=>{
    const adapters=Object.entries(os.networkInterfaces())
    const chosen=adapters.find(([,items])=>items.some(i=>i.address===host))?.[0]
    diagnostic(virtual.test(chosen)?'listening on virtual adapter or VPN':'listening on LAN address')
    reset()
  })
  server.on('connection',()=>{clearTimeout(waiting);report('TCP connected')})
  server.on('secureConnection',()=>report('TLS established'))
  server.on('tlsClientError',()=>report('TLS handshake failed'))
  server.on('request',(req,res)=>{
    const stage=req.url.startsWith('/pair/')?'pair':req.url==='/resume'?'resume':req.url==='/list'?'catalog':null
    if(!stage)return
    clearTimeout(waiting)
    report(stage+' request received')
    res.once('finish',()=>report(stage+(res.statusCode===200?' accepted':res.statusCode===403?' refused':' failed')))
    res.once('close',()=>{if(!res.writableFinished)report(stage+' interrupted')})
  })
  server.once('close',()=>{clearTimeout(waiting);diagnostic('listener closed')})
  return reset
}

function linuxRoutes(){
  if(process.platform==='linux'){
    try{return fs.readFileSync('/proc/net/route','utf8')}catch{}
  }
  return ''
}
function addresses(interfaces=os.networkInterfaces(),routes=linuxRoutes()){
  // Keep alternative networks selectable, but don't advertise a container bridge
  // or tunnel to a phone on the LAN by default.
  const metrics=new Map()
  for(const row of routes.split('\n')){
    const [name,dest,,flags,,,metric,mask]=row.trim().split(/\s+/)
    if(dest==='00000000'&&mask==='00000000'&&(parseInt(flags,16)&1)&&Number.isFinite(+metric))
      metrics.set(name,Math.min(metrics.get(name)??Infinity,+metric))
  }
  const rank=name=>virtual.test(name)?2:
    metrics.has(name)||/wi-?fi|ethernet|^en(?:\d|[opsx])|^eth\d|^wl|беспровод/i.test(name)?0:1
  const network=Object.entries(interfaces).sort(([a],[b])=>
    rank(a)-rank(b)||(metrics.get(a)??Infinity)-(metrics.get(b)??Infinity))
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
  async function background(version,id){
    const row=files.get(id)
    if(version!==db.version||!row?.cover?.startsWith('file:///')||row.cover.startsWith('file:////'))return
    const file=require('node:url').fileURLToPath(row.cover)
    const stat=await fs.promises.lstat(file)
    if(!stat.isFile()||stat.size<12||stat.size>12*MB)return
    const handle=await fs.promises.open(file,'r')
    let stream
    try{
      const header=Buffer.alloc(12)
      await handle.read(header,0,12,0)
      const ext=require('./cover.cjs').format(header)
      if(!['jpg','png','webp'].includes(ext)||db.version!==version)return
      stream=handle.createReadStream({start:0,end:stat.size-1})
      return {stream,size:stat.size,type:'image/'+(ext==='jpg'?'jpeg':ext)}
    }finally{
      if(!stream)await handle.close()
    }
  }
  const db={files,background,refresh,prepare,send,close,restore,id:url=>ids.get(url),get cached(){return total}}
  function refresh({tracks,collections},backup){
    if(closed)throw Error('Closed')
    // stable and lazer may both supply the same beatmap. The mobile identity
    // is set/map, while desktop playback and collections reference either path.
    const rows=[],copies=new Map(),canonical=new Map()
    // Renderer supplies order only. File access is restricted to the verified index.
    const order=Array.isArray(backup?.order)&&backup.order.length?new Set(backup.order):null
    for(const url of order||tracks.keys()){
      const row=tracks.get(url)
      if(!row)continue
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
    let list=JSON.stringify({songs,groups,rate,version,inbox:true,phoneShare:2,backgrounds:true})
    if(Buffer.byteLength(list)>32*MB)list=JSON.stringify({songs:songs.map(({maps,info,...row})=>row),groups,rate,version,inbox:true,phoneShare:2,backgrounds:true})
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
        song:{...track(song),audio:song.audio,cover:song.cover,map:song.map,source:song.source,
          sampleIndex:song.sampleIndex,samples:song.samples,
          charts:song.charts?.map(c=>({file:c.file,setId:c.setId,mapId:c.mapId,name:c.name,bpm:c.bpm,mode:c.mode}))},rate,dest}})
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
      diagnostic('track preparation failed')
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

const linuxLanPort=28471
async function listenLan(server,host,port,fixed){
  try{
    server.listen(fixed?linuxLanPort:port,host)
    await once(server,'listening')
  }catch(e){
    if(!fixed||e.code!=='EADDRINUSE')throw e
    diagnostic('preferred LAN port busy, using temporary port')
    server.listen(0,host)
    await once(server,'listening')
  }
}
// Restrict even broad LAN masks to at most the host's private /24.
function lanPermit({host,port,zone},interfaces=os.networkInterfaces()){
  if(!require('node:net').isIPv4(host)||!/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host)||
    !Number.isInteger(port)||port<1024||port>65535||!zone||!/^[a-zA-Z0-9_-]+$/.test(zone))return
  const nic=Object.keys(interfaces).find(name=>interfaces[name].some(i=>i.address===host))
  if(!nic||virtual.test(nic))return
  const info=interfaces[nic].find(i=>i.address===host)
  if(info.internal||!info.cidr?.startsWith(host+'/'))return
  const bits=Number(info.cidr.split('/')[1])
  if(!Number.isInteger(bits)||bits<1||bits>30)return
  const prefix=Math.max(bits,24),octets=host.split('.')
  octets[3]&=256-2**(32-prefix)
  const subnet=octets.join('.')+'/'+prefix
  const rule='rule family="ipv4" source address="'+subnet+'" destination address="'+host+'/32" port port="'+port+'" protocol="tcp" accept'
  return {subnet,nic,rule}
}
function deviceRule(s,ip,interfaces){
  const plan=lanPermit(s,interfaces)
  if(!plan||!require('node:net').isIPv4(ip)||ip===s.host)return
  const [base,bits]=plan.subnet.split('/')
  const n=addr=>addr.split('.').reduce((a,b)=>a*256+Number(b),0)
  const offset=n(ip)-n(base)
  if(offset<=0||offset>=2**(32-Number(bits))-1)return
  return 'rule family="ipv4" source address="'+ip+'/32" destination address="'+s.host+'/32" port port="'+s.port+'" protocol="tcp" accept'
}
async function rememberLan(s,current,store,lang){
  const ru=lang==='ru',zh=lang==='zh'
  const remove=!!s.grant
  const ip=s.grant?.ip||s.device
  const zone=s.grant?.zone||s.zone
  const rule=deviceRule({...s,zone},ip)
  if(!rule||s.asking||!s.app.state().remembered||!current())return
  const run=require('node:util').promisify(require('node:child_process').execFile)
  const valid=()=>current()&&s.app.state().remembered&&(remove||s.device===ip)
  s.asking=true
  s.grantError=false
  try{
    const {response}=await require('electron').dialog.showMessageBox({
      type:'question',title:'osu!wave Connect',defaultId:0,cancelId:0,
      buttons:zh?['取消',remove?'删除':'允许']:ru?['Отмена',remove?'Удалить':'Разрешить']:['Cancel',remove?'Remove':'Allow'],
      message:remove?(zh?'删除永久规则？':ru?'Удалить постоянное правило?':'Remove the permanent rule?'):
        (zh?'今后允许此 IP 地址再次连接？':ru?'Разрешить повторное подключение с этого IP?':'Allow future connections from this IP?'),
      detail:ip+'/32 → '+s.host+':'+s.port+' (TCP, '+zone+')\n\n'+
        (zh?'即使退出播放器或取消配对，此 firewalld 规则也会持续生效，直到手动删除。该 IP 地址可能会分配给其他设备。访问音乐仍需密钥。请在取消配对前在此删除规则。':
        ru?'Правило firewalld действует до удаления, даже после выхода или удаления привязки. Адрес может перейти другому устройству. Для доступа к музыке нужен ключ. Удалите правило здесь перед отвязкой.':
        'This firewalld rule persists even after quitting or unpairing. The IP may be reassigned. Music still requires authentication. Remove the rule here before unpairing.')
    })
    if(response!==1||!valid())return
    const plan=lanPermit(s)
    if(!plan||deviceRule({...s,zone},ip)!==rule)throw Error('Network changed')
    if(!remove){
      const result=await run('/usr/bin/firewall-cmd',['--get-zone-of-interface='+plan.nic],{timeout:3000})
      if(result.stdout.trim()!==zone||!valid())throw Error('Zone changed')
    }
    const change=async(permanent,add)=>{
      const args=['/usr/bin/firewall-cmd','--zone='+zone,'--'+(add?'add':'remove')+'-rich-rule='+rule]
      if(permanent)args.push('--permanent')
      const result=await run(args[0],args.slice(1),{timeout:90000})
      if(add&&/ALREADY_ENABLED/.test(result.stderr))throw Error('Rule exists')
    }
    // Runtime first. A cancelled second prompt must never silently persist access.
    if(!valid())return
    await change(false,!remove)
    try{
      if(!valid())throw Error('Session changed')
      await change(true,!remove)
    }catch(error){
      if(!remove)await change(false,false)
      throw error
    }
    if(!valid())throw Error('Session changed')
    const data=store.load()
    s.grant=remove?undefined:{ip,zone}
    store.save({...data,grant:s.grant})
    diagnostic(remove?'device rule removed':'device rule saved')
  }catch{
    s.grantError=true
    diagnostic('check device firewall rule')
  }finally{s.asking=false}
}
const firecmd=require('node:util').promisify(require('node:child_process').execFile)
async function lanState(s,plan){
  const check=async permanent=>{
    const args=['--zone='+s.zone,'--query-rich-rule='+plan.rule]
    if(permanent)args.push('--permanent')
    try{
      await firecmd('/usr/bin/firewall-cmd',args,{timeout:5000})
      return true
    }catch(e){if(e.code===1&&!e.stderr?.trim())return false;throw e}
  }
  const [runtime,permanent]=await Promise.all([check(false),check(true)])
  s.home=runtime&&permanent?'saved':runtime||permanent?'partial':'off'
  return {runtime,permanent}
}
async function allowLan(s,current,lang,remove){
  const ru=lang==='ru',zh=lang==='zh'
  const plan=lanPermit(s)
  if(!plan||s.asking||!current())return
  s.asking=true
  s.failed=false
  try{
    const target=plan.subnet+' → '+s.host+':'+s.port+' (TCP, '+s.zone+')'
    const {response}=await require('electron').dialog.showMessageBox({
      type:'question',title:'osu!wave Connect',defaultId:0,cancelId:0,
      buttons:zh?['取消',remove?'删除':'始终允许']:ru?['Отмена',remove?'Удалить':'Разрешить постоянно']:['Cancel',remove?'Remove':'Always allow'],
      message:remove?(zh?'删除家庭网络规则？':ru?'Удалить правило домашней сети?':'Remove home network rule?'):
        (zh?'允许在家庭网络中使用 Connect？':ru?'Разрешить Connect в домашней сети?':'Allow Connect on your home network?'),
      detail:target+'\n\n'+(remove?(zh?'已保存的配对信息将保留。':ru?'Это не удалит ключ привязки.':'Your saved pairing will remain.'):
        zh?'此子网内的任何设备都能访问该端口。重启或取消配对后，规则仍然有效，也适用于地址和防火墙区域相同的其他网络。仅在受信任的网络上允许此操作。访问音乐需要密钥或配对码。':
        ru?'Любое устройство в этой подсети сможет обратиться к порту. Правило сохранится после перезагрузки и отвязки, включая сети с теми же адресами и зоной. Разрешайте только в доверенной сети. Для музыки нужен ключ или код.':
        'Any device in this subnet can reach the port. The rule survives restart and unpairing, including other networks with the same addresses and zone. Use only on trusted networks. Music requires a key or code.')
    })
    if(response!==1||!current())return
    const before=await lanState(s,plan)
    for(const permanent of [true,false]){
      if((permanent?before.permanent:before.runtime)===!remove)continue
      const {stdout}=await firecmd('/usr/bin/firewall-cmd',['--get-zone-of-interface='+plan.nic],{timeout:5000})
      const fresh=lanPermit(s)
      if(!current()||stdout.trim()!==s.zone||fresh?.nic!==plan.nic||fresh?.rule!==plan.rule)throw Error('Network changed')
      const args=['/usr/bin/firewall-cmd','--zone='+s.zone,'--'+(remove?'remove':'add')+'-rich-rule='+plan.rule]
      if(permanent)args.push('--permanent')
      await firecmd(args[0],args.slice(1),{timeout:90000})
    }
    await lanState(s,plan)
    if(s.home!==(remove?'off':'saved'))throw Error('Incomplete rule')
    diagnostic(remove?'home network rule removed':'home network rule saved')
  }catch{
    s.failed=true
    await lanState(s,plan).catch(()=>{s.home='unknown'})
    diagnostic('check home network rule')
  }finally{s.asking=false}
}
function desktop(snapshot,mute,store,profile=async()=>0,presence,platform=process.platform){
  diagnostic('desktop bridge ready')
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
    if(action==='addresses'){
      const hosts=addresses()
      diagnostic(!hosts.length?'no LAN address available':hosts.length===1?'one local address':'multiple local addresses')
      return hosts
    }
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
      if(starting||!addresses().includes(p.host)){
        diagnostic(starting?'listener already starting':'selected address unavailable')
        throw Error('Invalid address')
      }
      diagnostic(saved?'restoring saved connection':'preparing invitation')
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
        const trace=process.env.OSUWAVE_CONNECT_DEBUG==='1'?tracePairing(app.server,p.host):null
        const port=saved?.port||(remote?+p.port:0)
        if(remote&&(!Number.isInteger(port)||port<1024||port>65535))throw Error('Invalid port')
        const linuxLan=platform==='linux'&&!remote
        await listenLan(app.server,p.host,port,linuxLan&&!saved)
        if(epoch!==version)throw Error('Cancelled')
        const s=active={db,app,owner,trace,ca:cert.tls.cert,p2p:share,
          peer:()=>credential&&require('node:crypto').createHash('sha256').update('wave-connect-v1/'+credential).digest('hex'),
          check:cert.pin.slice(0,12),remote:false,host:p.host,endpoint:remote,port:app.server.address().port}
        if(linuxLan){
          s.lanStarted=Date.now()
          s.tcpSeen=false
          app.server.once('connection',()=>{s.tcpSeen=true})
          s.grant=saved?.grant
          if(p.remember)trust.authenticated=ip=>{s.device=ip}
          if(trust.clear){
            const clear=trust.clear
            trust.clear=()=>{s.device=s.grant=undefined;clear()}
          }
          // Some distributions prompt via polkit even for zone/rule queries.
          // A normal Connect session must never contact firewalld.
          const plan=lanPermit({...s,zone:'unchecked'})
          if(plan){s.subnet=plan.subnet;s.home='unchecked'}
        }
        s.guard=setInterval(()=>{
          if(s.remote&&(!app.state().online||Date.now()-s.heartbeat>5000))local(s)
        },1000)
        app.server.on('error',()=>{diagnostic('listener error');if(active===s)stop()})
      }catch(e){
        diagnostic(({EADDRINUSE:'port already in use',EACCES:'permission denied',EADDRNOTAVAIL:'address unavailable'})[e.code]||'setup failed')
        app?.server.close();db?.close();throw e
      }
      finally{starting=false}
    }
    const s=active
    if(!s)return {}
    const {app,db}=s
    if(action==='inspectLan'){
      if(platform==='linux'&&s.lanStarted&&s.subnet&&!s.asking){
        s.asking=true
        try{
          const plan=lanPermit({...s,zone:'unchecked'})
          if(!plan||plan.subnet!==s.subnet)throw Error('Network changed')
          const {stdout}=await firecmd('/usr/bin/firewall-cmd',['--get-zone-of-interface='+plan.nic],{timeout:10000})
          if(active!==s||!/^[a-zA-Z0-9_-]+$/.test(stdout.trim()))throw Error('Invalid zone')
          s.zone=stdout.trim()
          await lanState(s,plan)
          s.failed=false
        }catch{s.home='unknown';s.failed=true}
        finally{s.asking=false}
      }
      return {}
    }
    if(action==='rememberLan'){
      if(process.platform==='linux'&&s.lanStarted&&s.subnet)
        await rememberLan(s,()=>active===s&&app.server.listening,store,p?.language)
      return {}
    }
    if(action==='allowLan'){
      if(process.platform!=='linux'||!s.lanStarted||!s.subnet)return {}
      await allowLan(s,()=>active===s&&app.server.listening,p?.language,p?.remove===true)
      return {}
    }
    if(action==='phoneCovers')return app.device.covers(p.version,p.ids)
    if(action==='phoneTracks')return app.device.tracks(p.version)
    if(action==='phoneAudio')return app.device.audio(p.version,p.id)
    if(action==='peerRead')return peerRead(s,p)
    if(action==='peer')return s.p2p?s.peer():null
    if(action==='sharing'){
      const data=store?.load()
      if(!data||!app.state().remembered)throw Error('No pairing')
      store.save({...data,p2p:!!p.enabled})
      s.p2p=!!p.enabled
    }
    if(action==='new'){local(s);app.renew();s.device=s.grant=undefined;s.trace?.()}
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
    const lan=s.lanStarted?{zone:s.zone,subnet:s.subnet,device:s.grant?.ip||(s.device&&s.subnet&&deviceRule(s,s.device)?s.device:undefined),grant:!!s.grant,grantError:s.grantError,asking:s.asking,home:s.home,failed:s.failed,waiting:!s.tcpSeen&&Date.now()-s.lanStarted>=15000}:undefined
    return {...app.state(action!=='heartbeat'&&action!=='summary'),phoneVersion:app.device.status(),phoneProgress:app.device.progress(),lan,host:s.host,port:s.port,p2p:s.p2p,check:s.check,nearby:!!s.owner,endpoint:s.endpoint,remote:s.remote,count:db.files.size,bytes:db.cached}
  }
  return {handle,stop,receiver:()=>active?.app.receiver()}
}
module.exports={deviceRule,lanPermit,desktop,liveLibrary,certificate,addresses,vault,remoteAddress}
