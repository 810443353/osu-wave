// The client never chooses a database row or receives a database key.
const bundles=require('./bundles.cjs')
const {createHmac,timingSafeEqual}=require('node:crypto')
const {gunzipSync,gzip}=require('node:zlib')
const compress=require('node:util').promisify(gzip)
const {pack,unpack,decodeWire}=require('./catalog.cjs')
const {limiter,address}=require('./limits.cjs')
const max=3*1024*1024
// Bound both simultaneous database work and the number of large JSON
// responses in memory per instance. Revision checks have a separate lane.
function readLane(capacity){
  let active=0
  const queue=new Set()
  function release(){
    const next=queue.values().next().value
    if(next)next()
    else active--
  }
  return function enter(){
    if(active<capacity){active++;return release}
    if(queue.size>=1024)return null
    return new Promise(resolve=>{
      const admit=()=>{clearTimeout(timer);queue.delete(admit);resolve(release)}
      const timer=setTimeout(()=>{queue.delete(admit);resolve(null)},22000)
      queue.add(admit)
    })
  }
}
async function encode(value){
  const json=JSON.stringify(value)
  if(json.length<65536)return compress(json)
  const fast=await compress(json,{level:1})
  // A list accepted with normal gzip must still fit the phone's size cap.
  return fast.length<=max?fast:compress(json)
}
function create({env=process.env,request=fetch,now=Date.now,privateCatalog=false,blobClient}={}){
  const origin=env.WAVE_SUPABASE_URL,key=env.WAVE_SUPABASE_SECRET,secret=env.WAVE_LIBRARY_SECRET
  const files=privateCatalog?bundles.storage(env,blobClient):null
  const full=readLane(4),changes=readLane(8)
  const byIP=limiter(180,now),byReader=limiter(30,now),byWriter=limiter(8,now)
  const ready=/^https:\/\/[a-z0-9]{10,40}\.supabase\.co$/.test(origin||'')&&key?.startsWith('sb_secret_')&&secret?.length>=32
  const sign=value=>createHmac('sha256',secret).update('wave-preview/1/'+value).digest('base64url')
  function issue(id,platform){
    if(!ready)return
    const text=[platform,now()+90*86400000,sign('owner/'+id)].join('.')
    return text+'.'+sign(text)
  }
  function ownerOf(authorization){
    if(!ready)return
    const token=(authorization||'').match(/^Bearer ((pc|android)\.(\d{13})\.([\w-]{43}))\.([\w-]{43})$/)
    if(token&&+token[3]>now()&&timingSafeEqual(Buffer.from(token[5]),Buffer.from(sign(token[1]))))return token[4]
  }
  async function handle(req,res){
    res.setHeader('Cache-Control','private, no-store')
    const finish=code=>{res.writeHead(code);res.end()}
    if(!ready||(files&&!files.enabled))return finish(503)
    if(!byIP(address(req,env),res))return
    const owner=ownerOf(req.headers.authorization)
    if(!owner)return finish(401)
    const method=req.method
    if(!['GET','POST','DELETE'].includes(method)||method!=='GET'&&!req.headers.authorization.startsWith('Bearer pc.'))return finish(403)
    const sync=method==='GET'&&req.headers['x-wave-sync']==='1'
    if(!(method==='GET'?byReader:byWriter)(owner,res))return
    const path=origin+'/rest/v1/rpc/'+(files?'wave_blob_catalog':'wave_request')
    const payload={p_owner:owner,p_action:method==='GET'?(sync?'wire':'load'):method==='DELETE'?'remove':'save'}
    if(sync){
      payload.p_base=req.headers['x-wave-revision']||null
      if(payload.p_base&&!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/.test(payload.p_base))return finish(400)
    }
    if(method==='DELETE')payload.p_rows=null
    if(method==='POST'){
      try{
        const blob=req.body?.blob
        if(typeof blob!=='string'||blob.length>max*4/3||!/^[A-Za-z0-9+/]+={0,2}$/.test(blob))return finish(413)
        const bytes=Buffer.from(blob,'base64')
        const data=JSON.parse(gunzipSync(bytes,{maxOutputLength:32<<20}))
        const id=n=>Number.isInteger(n)&&n>0&&n<=2147483647
        const label=s=>typeof s==='string'&&s.length<=300
        if(!Array.isArray(data.songs)||data.songs.length>50000||!data.songs.every(s=>
          id(s.setId)&&(s.mapId===undefined||id(s.mapId))&&label(s.title)&&label(s.artist)&&
          typeof s.hash==='string'&&/^[a-f0-9]{64}$/.test(s.hash)&&id(s.bytes)&&s.bytes<=128<<20&&
          (s.popular===undefined||s.popular===true)&&Object.keys(s).every(k=>['setId','mapId','title','artist','hash','bytes','popular'].includes(k)))
          ||Object.keys(data).length!==1)return finish(400)
        payload.p_rows=pack(data.songs)
        // Reject oversize canonical output before replacing a usable snapshot.
        if((await compress(JSON.stringify({songs:unpack(payload.p_rows)}))).length>max)return finish(413)
      }catch{return finish(400)}
    }
    let release
    try{
      let timeout=10000
      if(method==='GET'){
        const start=performance.now()
        release=await (payload.p_base?changes:full)()
        // The mobile client allows 30s including queueing, transfer and decode.
        timeout=Math.min(timeout,Math.floor(26000-(performance.now()-start)))
        if(!release||timeout<1){
          res.setHeader('Retry-After','5')
          return finish(503)
        }
        if(req.aborted||res.destroyed)return
        if(ownerOf(req.headers.authorization)!==owner)return finish(401)
      }
      const signal=AbortSignal.timeout(method==='GET'?timeout:16000)
      async function rpc(data){
        const send=accept=>request(path,{method:'POST',redirect:'error',signal,
          headers:{apikey:key,'Content-Type':'application/json',Accept:accept},body:JSON.stringify(data)})
        let response=await send('application/octet-stream')
        if(response.status===406)response=await send('application/json')
        if(!response.ok)throw Error('catalog rpc')
        const raw=Buffer.from(await response.arrayBuffer())
        if(raw[0]!==34)return raw
        const hex=JSON.parse(raw.toString('utf8'))
        if(typeof hex!=='string'||!hex.startsWith('\\x'))throw Error('invalid rpc')
        return Buffer.from(hex.slice(2),'hex')
      }
      const parse=b=>JSON.parse(b.toString('utf8',1))
      async function cleanup(){
        const ids=parse(await rpc({p_action:'collect',p_owner:owner}))
        if(ids.length){
          await files.remove(ids,signal)
          await rpc({p_action:'ack',p_owner:owner,p_rows:ids})
        }
      }
      let savedRevision
      async function save(rows,source=null){
        const data=await bundles.bundle(rows)
        if(data.bytes.length>4194304)return Buffer.from('L')
        const lease=await rpc({p_owner:owner,p_action:'prepare',p_base:source,p_rows:{hash:data.hash,size:data.bytes.length}})
        if(lease[0]!==80)return lease
        const {id,previous,blocks}=parse(lease)
        const patch=bundles.changes(blocks,data.blocks,rows)
        const verified=await files.upload(id,data,patch,!previous,signal)
        const committed=await rpc({p_owner:owner,p_action:'commit',p_base:id,
          p_rows:{previous,verified,blocks:data.blocks,patch:patch&&{runs:patch.runs,total:patch.total},count:rows.length}})
        if(committed[0]===75)savedRevision=id
        return committed
      }
      const raw=files&&method==='POST'?await save(payload.p_rows):await rpc(payload)
      if(raw.length===1&&raw[0]===76)return finish(413)
      // A cleanup error must not roll back a successful commit. The SQL
      // reservation survives and a subsequent write retries deletion.
      if(files&&method!=='GET'&&(raw[0]===75||raw[0]===67)){
        try{await cleanup()}catch{if(method==='DELETE')return finish(503)}
      }
      if(raw.length===1&&raw[0]===67){
        res.setHeader('Retry-After','300')
        return finish(429)
      }
      if(raw.length===1&&(raw[0]===82||raw[0]===68)){
        const seconds=Math.floor(now()/1000),period=raw[0]===68?86400:60
        res.setHeader('Retry-After',String(period-seconds%period))
        return finish(429)
      }
      if(method!=='GET')return finish(raw.length===1&&raw[0]===75?204:502)
      const row=files&&raw[0]===66?await files.read(parse(raw),signal):
        files&&raw[0]===84?await files.diff(parse(raw),payload.p_base,signal):decodeWire(raw)
      if(sync&&payload.p_base&&row?.same)return finish(204)
      if(!row?.items&&!row?.legacy)return finish(404)
      if(files&&raw[0]===70&&row.revision&&row.items){
        // Migrate only the verified account, preserving the old read on any failure.
        // The database checks this exact source revision again during commit.
        try{
          const migrated=await save(row.items.map(([buf,code])=>[buf.toString('base64'),code]),row.revision)
          if(savedRevision)row.revision=savedRevision
          if(migrated[0]===75)await cleanup()
        }catch{/* Leave the existing snapshot available for a later attempt. */}
      }
      const update=sync&&row.revision?{revision:row.revision,...(row.base?{base:row.base,runs:row.runs,total:row.total}:{})}:{}
      const bytes=row.legacy?Buffer.from(row.legacy,'base64'):await encode({...update,songs:unpack(row.items)})
      if(bytes.length>max)return finish(502)
      res.writeHead(200,{'Content-Type':'application/json','Content-Encoding':'gzip'})
      res.end(bytes)
    }catch{return finish(502)}finally{release?.()}
  }
  return {issue,handle,ownerOf,ownerFor:id=>ready?sign('owner/'+id):undefined}
}
module.exports={create}
