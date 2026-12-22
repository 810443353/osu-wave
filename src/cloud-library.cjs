const fs=require('node:fs')
const {join}=require('node:path')
const {promisify}=require('node:util')
const gzip=promisify(require('node:zlib').gzip)
const {track}=require('../mobile/export-library.cjs')
const {fileURLToPath}=require('node:url')
const endpoint='https://connect.osuwave.app/api/library'

function installed(rows,verifiedSnapshot=false){
  return new Map([...rows].filter(([url,s])=>s.installed===true&&['stable','lazer'].includes(s.source)&&
    s.audio===url&&url.startsWith('file:///')&&s.map?.startsWith('file:///')&&track(s)?.setId>0&&
    (verifiedSnapshot||fs.existsSync(fileURLToPath(s.map))&&fs.existsSync(fileURLToPath(url)))))
}
function create(dir,storage,library,request=fetch){
  const path=join(dir,'cloud-preview.bin')
  let personal,session,rank,version=0,timer,status='login',tail=Promise.resolve(),retryAt=0
  const digest=require('./room-file.cjs').create(library,50000)
  function persist(){
    if(session.memoryOnly)return
    fs.writeFileSync(path+'.tmp',storage.encryptString(JSON.stringify(session)),{mode:0o600})
    fs.renameSync(path+'.tmp',path)
  }
  function logout(){
    version++;clearTimeout(timer);session=null;status='login';retryAt=0
    fs.rmSync(path,{force:true})
  }
  function login(id,token){
    logout()
    if(!token?.startsWith('pc.'))return
    const memoryOnly=!storage.isEncryptionAvailable()||
      process.platform==='linux'&&storage.getSelectedStorageBackend?.()==='basic_text'
    session={id,token,memoryOnly}
    persist()
    schedule()
  }
  function resume(id){
    try{
      const data=JSON.parse(storage.decryptString(fs.readFileSync(path)))
      if(data.id===id&&id){session=data;schedule()}
    }catch{}
  }
  async function upload(job,user){
    if(job!==version||!user)return
    // Keep popularity stable between library changes. Reordering every play
    // invalidates all positional references on the phone.
    const top=user.top??rank
    const order=new Map(top.map((url,i)=>[url,i]))
    // The renderer supplies ordering, never arbitrary file access or upload paths.
    const index=library()
    const rows=Array.isArray(personal?.order)&&personal.order.length
      ?[...new Set(personal.order)].map(url=>index.get(url)).filter(Boolean)
      :[...index.values()].sort((a,b)=>(order.get(a.audio)??Infinity)-(order.get(b.audio)??Infinity))
    // Fingerprint the already indexed metadata in memory. An unchanged
    // account must not reopen audio files on every launch.
    const input=require('node:crypto').createHash('sha256')
    input.update(JSON.stringify([user.id,top,personal?.favorites,personal?.lists]))
    for(const row of rows)input.update(JSON.stringify([row.audio,row.audioBytes,row.audioModified,
      row.added,row.installed,track(row),row.charts?.map(c=>c.mapId)]))
    const inputStamp=input.digest('hex')
    if(user.inputStamp===inputStamp&&user.songCount){
      status='✓ '+user.songCount
      return
    }
    const songs=[],seen=new Map(),refs=new Map()
    let incomplete=false
    function remember(key,index){
      refs.set(key,refs.has(key)&&refs.get(key)!==index?-1:index)
    }
    function ids(list){
      return list.map(r=>refs.get(r.setId+':'+r.mapId)??refs.get(String(r.setId))).filter(i=>i>=0)
    }
    for(const row of rows){
      if(job!==version)return
      if(!row.installed||!row.audioBytes||row.audioBytes>128<<20)continue
      const hash=await digest(row.audio)
      if(!hash){incomplete=true;continue}
      const key=row.setId+':'+hash
      const prior=seen.get(key)
      const index=prior?.index??songs.length
      remember(String(row.setId),index)
      for(const chart of [row,...(row.charts||[])])if(chart.mapId)remember(row.setId+':'+chart.mapId,index)
      if(prior){
        const id=track(row).mapId
        if(order.has(row.audio))prior.entry.popular=true
        if(!prior.entry.mapId&&id)prior.entry.mapId=id
        continue
      }
      if(songs.length>=50000)throw Error('limit')
      const entry={...track(row),hash,bytes:row.audioBytes,...(order.has(row.audio)?{popular:true}:{})}
      seen.set(key,{entry,index})
      songs.push(entry)
    }
    if(!songs.length){status='empty';return}
    const data=personal&&{schema:1,favorites:[...new Set(ids(personal.favorites))],
      lists:personal.lists.map(p=>({name:p.name.trim().slice(0,90),songs:ids(p.songs)})).filter(p=>p.name)}
    if(data&&(data.lists.length>3000||data.lists.reduce((n,p)=>n+p.songs.length,data.favorites.length)>100000))throw Error('limit')
    const songText=JSON.stringify(songs)
    const songStamp=require('node:crypto').createHash('sha256').update(songText).digest('hex')
    const raw=Buffer.from(JSON.stringify({songs,personal:data}))
    if(raw.length>32<<20)throw Error('limit')
    const stamp=require('node:crypto').createHash('sha256').update(raw).digest('hex')
    if(job!==version)return
    if(user.stamp!==stamp){
      const send=body=>request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{Authorization:'Bearer '+user.token,'Content-Type':'application/json'},body:JSON.stringify(body)})
      let r
      if(data&&user.catalog&&user.songStamp===songStamp&&Buffer.byteLength(JSON.stringify(data))<=65536){
        r=await send({catalog:user.catalog,count:songs.length,personal:data})
        if(job!==version)return
      }
      if(!r||r.status===409||r.status===400){
        const blob=await gzip(raw)
        if(blob.length>3<<20)throw Error('limit')
        if(job!==version)return
        r=await send({blob:blob.toString('base64')})
        if(job!==version)return
        if(r.status===204){
          user.catalog=r.headers?.get('X-Wave-Catalog')||undefined
          user.songStamp=songStamp
          user.top=top
        }
      }
      if(r.status===401){status='login';return}
      if(r.status===429){
        const delay=Math.max(1,Math.min(86400,Number(r.headers?.get('Retry-After'))||60))
        retryAt=Date.now()+delay*1000
        schedule()
        return
      }
      if(r.status===400||r.status===413)throw Error('limit')
      if(r.status!==204)throw Error('upload')
      user.stamp=stamp
    }
    user.inputStamp=incomplete?undefined:inputStamp
    user.songCount=songs.length
    persist()
    status='✓ '+songs.length
  }
  function schedule(frequent){
    if(frequent===undefined&&rank===undefined)return // Wait for the renderer to supply lists before replacing a snapshot.
    frequent??=rank
    if(frequent&&Array.isArray(frequent.favorites)&&Array.isArray(frequent.lists)){
      personal=frequent
      frequent=frequent.frequent
    }
    rank=Array.isArray(frequent)?frequent.slice(0,50):[]
    if(!session||!library())return
    const job=++version,user=session
    clearTimeout(timer)
    if(retryAt>Date.now()){
      status='cooldown'
      timer=setTimeout(()=>schedule(),retryAt-Date.now()+250)
      return
    }
    status='…'
    timer=setTimeout(()=>{
      tail=tail.then(()=>upload(job,user)).catch(e=>{
        if(job!==version)return
        status=e.message==='limit'?'limit':'offline'
        if(status==='offline')timer=setTimeout(()=>schedule(),120000)
      })
    },session.catalog?5000:1800)
  }
  async function remove(){
    if(!session)return
    const user=session
    version++;clearTimeout(timer)
    await tail
    const response=await request(endpoint,{method:'DELETE',redirect:'error',signal:AbortSignal.timeout(15000),
      headers:{Authorization:'Bearer '+user.token}})
    if(response.status!==204)throw Error('delete')
    if(session===user)logout()
  }
  async function supporter(){
    const user=session
    if(!user)return 'login'
    const response=await request('https://connect.osuwave.app/api/support',{signal:AbortSignal.timeout(8000),
      redirect:'error',headers:{Authorization:'Bearer '+user.token}})
    if(user!==session)return false
    if(response.status===401)return 'login'
    if(!response.ok)return 'offline'
    return (await response.json()).supporter===true&&user===session
  }
  return {login,resume,logout,schedule,remove,supporter,active:()=>!!session,state:()=>status}
}
module.exports={create,installed}
