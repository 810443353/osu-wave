const http=require('node:http')
const {randomBytes}=require('node:crypto')
const {WebSocketServer}=require('ws')

const {format}=require('./cover.cjs')
const types={png:'image/png',jpg:'image/jpeg',webp:'image/webp',gif:'image/gif'}
const limit=8*1024*1024

// Resolve only the active library entry. Never fetch network previews.
async function readArtwork(cover){
  if(cover.startsWith('data:image/jpeg;base64,')){
    if(cover.length<=limit*4/3+24)return Buffer.from(cover.slice(23),'base64')
    return
  }
  if(!cover.startsWith('file:///')||cover.startsWith('file:////'))return
  const path=require('node:url').fileURLToPath(cover)
  if(path.startsWith('\\\\'))return
  const file=await require('node:fs/promises').open(path,'r')
  try{
    const stat=await file.stat()
    if(!stat.isFile()||stat.size>limit||stat.size<12)return
    const bytes=Buffer.alloc(stat.size)
    let offset=0
    while(offset<bytes.length){
      const {bytesRead}=await file.read(bytes,offset,bytes.length-offset,offset)
      if(!bytesRead)return
      offset+=bytesRead
    }
    if(types[format(bytes)])return bytes
  }finally{await file.close()}
}

function snapshot(media,artworkVersion,project){
  let {sampledAt=0,positionMs=0}=media
  if(project&&media.playing&&sampledAt&&media.durationMs>0){
    const now=Date.now()
    positionMs=Math.min(media.durationMs,Math.round(positionMs+Math.max(0,now-sampledAt)*(media.rate??1)))
    sampledAt=now
  }
  const text=value=>typeof value==='string'?value.slice(0,512):null
  return JSON.stringify({
    title:text(media.title),artist:text(media.artist),playing:!!media.playing,
    trackId:media.trackId??null,artworkVersion,
    durationMs:media.durationMs||0,positionMs,sampledAt,
    canSeek:!!media.canSeek,guest:!!media.guest,
    preservesPitch:!!media.preservesPitch,tone:media.tone??0,
    volume:media.volume??0,speed:text(media.speed),rate:media.rate??1,
    liked:typeof media.liked==='boolean'?media.liked:null
  })
}

function createApi(current,dispatch,resolveCover=()=>null,loadCover=readArtwork){
  const grants=new Map(),clients=new Map()
  let server,ws,port,last,serial=0
  let art
  function artwork(media){
    const cover=media.trackId&&resolveCover(media)
    if(!cover){art=null;return}
    if(art?.trackId!==media.trackId||art.cover!==cover)
      art={trackId:media.trackId,cover,version:randomBytes(16).toString('hex')}
    return art
  }
  function state(project=false){
    const media=current()
    return snapshot(media,artwork(media)?.version??null,project)
  }
  async function image(req,res,grant,reply){
    const entry=artwork(current())
    if(!entry)return reply(404)
    entry.pending??=loadCover(entry.cover).catch(()=>null)
    const bytes=await entry.pending
    if(res.destroyed)return
    if(authenticate(req)!==grant)return reply(401)
    if(entry!==artwork(current()))return reply(409)
    const type=bytes&&types[format(bytes)]
    if(!type)return reply(404)
    const tag='"'+entry.version+'"'
    res.setHeader('ETag',tag)
    res.setHeader('Cache-Control','private, no-cache')
    res.setHeader('Connection','close')
    if(req.headers['if-none-match']===tag){res.writeHead(304);return res.end()}
    res.writeHead(200,{'Content-Type':type,'Content-Length':bytes.length,'X-Content-Type-Options':'nosniff'})
    res.end(bytes)
  }
  function authenticate(req){
    if(req.headersDistinct.host?.length!==1||req.headersDistinct.authorization?.length!==1)return
    if(req.headers.host!=='127.0.0.1:'+port||req.headers.origin!==undefined)return
    const token=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization)?.[1]
    return grants.get(token)
  }
  function request(req,res){
    function reply(code,body='{}'){
      res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store','Connection':'close'})
      res.end(body)
    }
    const grant=authenticate(req)
    if(!grant)return reply(401)
    const now=Date.now()
    if(now-grant.start>=1000){grant.start=now;grant.count=grant.requests=0}
    if(++grant.requests>90)return reply(429)
    if(req.method==='GET'&&req.url==='/v1/state')return reply(200,state(true))
    if(req.method==='GET'&&req.url==='/v1/artwork')return image(req,res,grant,reply)
    if(req.method!=='POST'||req.url!=='/v1/command')return reply(404)
    if(!grant.control)return reply(403)
    if(req.headers['content-type']?.split(';')[0]!=='application/json')return reply(415)
    let size=0,body=''
    req.on('data',chunk=>{
      size+=chunk.length
      if(size<=1024)body+=chunk
      else if(!res.writableEnded)reply(413)
    })
    req.on('end',()=>{
      if(res.writableEnded)return
      if(authenticate(req)!==grant)return reply(401)
      let command
      try{command=JSON.parse(body)}catch{return reply(400)}
      const {action,value,trackId}=command||{}
      if(action!=='seek'&&trackId!==undefined)return reply(400)
      if(action==='seek'){
        const media=current()
        if(typeof trackId!=='string'||!Number.isSafeInteger(value)||value<0)return reply(400)
        if(trackId!==media.trackId||!media.canSeek||media.guest)return reply(409)
        if(value>media.durationMs)return reply(400)
      }else if(action==='volume'){
        if(!Number.isInteger(value)||value<0||value>100)return reply(400)
      }else if(!['toggle','previous','next','like','play','pause'].includes(action)||value!==undefined)return reply(400)
      if(++grant.count>30)return reply(429)
      const id={toggle:'play',previous:'prev',play:'apiPlay',pause:'apiPause'}[action]||action
      dispatch(id,action==='seek'?{trackId,positionMs:value}:value)
      reply(202)
    })
  }
  async function start(){
    const socketServer=new WebSocketServer({noServer:true,maxPayload:1024,perMessageDeflate:false})
    const listener=http.createServer({requestTimeout:10000,headersTimeout:5000},request)
    listener.maxConnections=64
    listener.setTimeout(10000)
    listener.on('upgrade',(req,socket,head)=>{
      socket.on('error',()=>socket.destroy())
      const grant=authenticate(req)
      if(!grant||req.url!=='/v1/events'||clients.size>=16)return socket.destroy()
      socketServer.handleUpgrade(req,socket,head,client=>{
        clients.set(client,grant)
        client.on('close',()=>clients.delete(client))
        client.on('error',()=>client.terminate())
        client.on('message',()=>client.close(1008))
        socket.setTimeout(0)
        if(clients.size===1)last=state()
        client.send(state(true))
      })
    })
    await new Promise((resolve,reject)=>{
      listener.once('error',reject)
      listener.listen(0,'127.0.0.1',resolve)
    })
    server=listener
    ws=socketServer
    port=listener.address().port
  }
  function stop(){
    grants.clear()
    for(const client of clients.keys())client.terminate()
    clients.clear()
    ws?.close()
    server?.close()
    server?.closeAllConnections()
    art=server=ws=port=last=undefined
  }
  function revoke(id){
    for(const [key,grant] of grants){
      if(grant.id!==id)continue
      grants.delete(key)
      for(const [client,owner] of clients)if(owner===grant)client.terminate()
    }
    if(!grants.size)stop()
  }
  let starting
  async function issue(name,control=false){
    if(typeof name!=='string'||!name.trim()||name.length>40||typeof control!=='boolean')throw Error('Invalid grant')
    if(!server)await (starting??=start().finally(()=>{starting=null}))
    if(grants.size>=16)throw Error('Grant limit')
    const token=randomBytes(32).toString('hex')
    const grant={id:++serial,name:name.trim(),control,count:0,requests:0,start:0}
    grants.set(token,grant)
    return {id:grant.id,key:port+'.'+token}
  }
  function publish(){
    if(!grants.size)return
    const data=state()
    if(data===last)return
    last=data
    for(const client of clients.keys()){
      if(client.bufferedAmount>65536)client.terminate()
      else if(client.readyState===1)client.send(data)
    }
  }
  return {issue,revoke,stop,publish,active:()=>grants.size>0,list:()=>Array.from(grants.values(),({id,name,control})=>({id,name,control}))}
}
module.exports={createApi}
