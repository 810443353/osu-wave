const fs=require('node:fs')
const {join}=require('node:path')
const {promisify}=require('node:util')
const gzip=promisify(require('node:zlib').gzip)
const {track}=require('../mobile/export-library.cjs')
const {fileURLToPath}=require('node:url')
const endpoint='https://connect.osuwave.app/api/library'

function installed(rows){
  return new Map([...rows].filter(([url,s])=>s.installed===true&&['stable','lazer'].includes(s.source)&&
    s.audio===url&&url.startsWith('file:///')&&s.map?.startsWith('file:///')&&track(s)?.setId>0&&
    fs.existsSync(fileURLToPath(s.map))&&fs.existsSync(fileURLToPath(url))))
}
function create(dir,storage,library,request=fetch){
  const path=join(dir,'cloud-preview.bin')
  let session,rank=[],version=0,timer,status='login',tail=Promise.resolve(),retryAt=0
  const digest=require('./room-file.cjs').create(library,50000)
  function persist(){
    fs.writeFileSync(path+'.tmp',storage.encryptString(JSON.stringify(session)),{mode:0o600})
    fs.renameSync(path+'.tmp',path)
  }
  function logout(){
    version++;clearTimeout(timer);session=null;status='login';retryAt=0
    fs.rmSync(path,{force:true})
  }
  function login(id,token){
    logout()
    if(!token?.startsWith('pc.')||!storage.isEncryptionAvailable()||
      process.platform==='linux'&&storage.getSelectedStorageBackend?.()==='basic_text')return
    session={id,token}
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
    const order=new Map(rank.map((url,i)=>[url,i]))
    const rows=[...library().values()].sort((a,b)=>(order.get(a.audio)??999)-(order.get(b.audio)??999))
    const songs=[],seen=new Map()
    for(const row of rows){
      if(job!==version)return
      if(!row.installed||!row.audioBytes||row.audioBytes>128<<20)continue
      const hash=await digest(row.audio)
      if(!hash)continue
      const key=row.setId+':'+hash
      const prior=seen.get(key)
      if(prior){
        const id=track(row).mapId
        if(!prior.mapId&&id)prior.mapId=id
        continue
      }
      if(songs.length>=50000)throw Error('limit')
      const entry={...track(row),hash,bytes:row.audioBytes,...(order.has(row.audio)?{popular:true}:{})}
      seen.set(key,entry)
      songs.push(entry)
    }
    const raw=Buffer.from(JSON.stringify({songs}))
    if(raw.length>32<<20)throw Error('limit')
    const stamp=require('node:crypto').createHash('sha256').update(raw).digest('hex')
    if(job!==version)return
    if(user.stamp!==stamp){
      const blob=await gzip(raw)
      if(blob.length>3<<20)throw Error('limit')
      if(job!==version)return
      const r=await request(endpoint,{method:'POST',redirect:'error',signal:AbortSignal.timeout(20000),
        headers:{Authorization:'Bearer '+user.token,'Content-Type':'application/json'},body:JSON.stringify({blob:blob.toString('base64')})})
      if(job!==version)return
      if(r.status===401){status='login';return}
      if(r.status===429){
        const delay=Math.max(1,Math.min(86400,Number(r.headers?.get('Retry-After'))||60))
        retryAt=Date.now()+delay*1000
        schedule()
        return
      }
      if(r.status!==204)throw Error('upload')
      user.stamp=stamp;persist()
    }
    status='✓ '+songs.length
  }
  function schedule(frequent=rank){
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
    },1800)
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
    if(!user)return false
    const response=await request('https://connect.osuwave.app/api/support',{signal:AbortSignal.timeout(8000),
      redirect:'error',headers:{Authorization:'Bearer '+user.token}})
    return response.ok&&(await response.json()).supporter===true&&user===session
  }
  return {login,resume,logout,schedule,remove,supporter,state:()=>status}
}
module.exports={create,installed}
