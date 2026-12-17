// https://www.last.fm/api/desktopauth and https://www.last.fm/api/scrobbling
// App credentials stay on the signing service or in an explicit local setup. Never
// return credentials, tokens or the session key in a renderer notification.
const {createHash}=require('node:crypto')
const path=require('node:path')
const fs=require('node:fs')
const api='https://ws.audioscrobbler.com/2.0/'
const gateway='https://connect.osuwave.app/api/wave'
function parameters(key,secret,method,args){
  const values={api_key:key,method,...args}
  const text=Object.keys(values).sort().map(k=>k+values[k]).join('')
  // Last.fm's method signature, not a password hashing scheme.
  const api_sig=createHash('md5').update(text+secret,'utf8').digest('hex')
  return new URLSearchParams({...values,api_sig,format:'json'})
}
function track(input,now){
  const label=s=>typeof s==='string'&&s.trim().length<=256&&!/[\\\x00-\x1f]|:\/\//.test(s)&&!s.startsWith('/')?s.trim():''
  const artist=label(input?.artist),title=label(input?.track)
  const duration=Math.round(input?.duration),timestamp=input?.timestamp
  if(!artist||!title||!Number.isSafeInteger(duration)||duration<1||duration>86400||
     !Number.isSafeInteger(timestamp)||timestamp>now+5||timestamp<now-14*86400)return
  return {artist,track:title,duration,timestamp}
}
const same=(a,b)=>a.timestamp===b.timestamp&&a.artist===b.artist&&a.track===b.track
function create({dir,storage,open,notify=()=>{},env=process.env,request=fetch,sharedAccess=false,platform=process.platform,now=()=>Math.floor(Date.now()/1000)}){
  const valid=s=>typeof s==='string'&&/^[a-f0-9]{32}$/i.test(s)
  const managed=valid(env.OSUWAVE_LASTFM_KEY)&&valid(env.OSUWAVE_LASTFM_SECRET)
  let shared=sharedAccess&&!managed
  let key=managed?env.OSUWAVE_LASTFM_KEY:'',secret=managed?env.OSUWAVE_LASTFM_SECRET:''
  const file=path.join(dir,'lastfm.bin')
  let persistent=false,user=null,token='',busy=false,failure='',timer,sending=false,wait=15000
  let epoch=0
  const requests=new Set()
  try{
    persistent=storage.isEncryptionAvailable()&&(platform!=='linux'||['gnome_libsecret','kwallet','kwallet5','kwallet6'].includes(storage.getSelectedStorageBackend()))
    if(persistent&&fs.existsSync(file)){
      const data=JSON.parse(storage.decryptString(fs.readFileSync(file)))
      // Preview 49 used a second hostname on this same signing service.
      if(shared&&data.gateway==='https://osu-wave-connect.vercel.app/api/wave')data.gateway=gateway
      if(!managed&&!data.gateway&&valid(data.client)&&valid(data.secret)){
        shared=false
        key=data.client
        secret=data.secret
      }else if(shared&&data.gateway===gateway&&valid(data.client)){
        key=data.client
      }
      if(key&&data.client===key&&(shared?data.gateway===gateway:!data.gateway)&&typeof data.name==='string'&&typeof data.sk==='string'&&data.sk){
        user={name:data.name,sk:data.sk,save:data.save===true,live:data.live===true,
          queue:data.queue.map(t=>track(t,now())).filter(Boolean).slice(-1000)}
      }
    }
  }catch{persistent=false}
  const state=()=>({name:user?.name||'',save:!!user?.save,live:!!user?.live,queued:user?.queue.length||0,
    shared,canSwitch:sharedAccess&&!managed&&!token&&!user&&!busy,
    setup:!shared&&!managed&&!token&&!user&&!busy,pending:!!token,persistent,busy,failure})
  const signal=()=>notify(state())
  function persist(){
    if(!persistent)return
    try{
      const data=storage.encryptString(JSON.stringify({client:key,gateway:shared?gateway:undefined,secret:managed||shared?undefined:secret,...user}))
      fs.writeFileSync(file+'.tmp',data,{mode:0o600})
      fs.renameSync(file+'.tmp',file)
    }catch{
      persistent=false
      // Never restore an older opt-in after someone has turned it off.
      try{fs.unlinkSync(file)}catch{}
      failure='disk'
    }
  }
  function stop(){
    epoch++
    clearTimeout(timer)
    for(const c of requests)c.abort()
    requests.clear()
    sending=busy=false
  }
  function forget(reason=''){
    stop()
    token=''
    if(!managed)key=secret=''
    user=null
    failure=reason
    try{if(fs.existsSync(file))fs.unlinkSync(file)}catch{failure='disk'}
    signal()
  }
  async function call(method,args){
    const c=new AbortController()
    requests.add(c)
    const timeout=setTimeout(()=>c.abort(),12000)
    try{
      if(shared){
        const result=await request(gateway,{method:'POST',headers:{'Content-Type':'application/json'},
          body:JSON.stringify({method,args}),redirect:'error',signal:c.signal})
        const data=await result.json()
        if(!result.ok||data.error)throw Number(data.error)||11
        return data
      }
      const body=parameters(key,secret,method,args)
      const get=method.startsWith('auth.')
      const result=await request(api+(get?'?'+body:''),{
        method:get?'GET':'POST',body:get?undefined:body,redirect:'error',signal:c.signal,
        headers:{'User-Agent':'osu!wave/2.0 (https://github.com/tohrumeow/osu-wave)'}
      })
      const data=await result.json()
      if(!result.ok||data.error)throw Number(data.error)||11
      return data
    }catch(e){throw typeof e==='number'?e:11}
    finally{clearTimeout(timeout);requests.delete(c)}
  }
  function schedule(ms){
    clearTimeout(timer)
    if(user?.save&&user.queue.length)timer=setTimeout(flush,ms)
  }
  async function flush(){
    if(sending||!user?.save||!user.queue.length)return
    sending=true
    const id=epoch,first=user.queue[0]
    let retry=false
    try{
      if(first.timestamp>=now()-14*86400){
        const result=await call('track.scrobble',{...first,sk:user.sk})
        if(id!==epoch)return
        const status=result?.scrobbles?.['@attr']
        if(!status||Number(status.accepted)+Number(status.ignored)!==1)throw 11
        failure=Number(status.ignored)?'ignored':''
      }
      user.queue.shift()
      persist()
    }catch(code){
      if(id!==epoch)return
      if(code===9)return forget('expired')
      if(code===6){
        // A malformed item cannot be fixed by retrying it ahead of the whole queue.
        user.queue.shift()
        failure='ignored'
        persist()
      }else{
        retry=true
        failure='retry'
      }
    }finally{
      if(id===epoch){
        sending=false
        schedule(retry?wait:1200)
        wait=retry?Math.min(wait*2,15*60000):15000
        signal()
      }
    }
  }
  async function handle(action,value){
    if(action==='register'&&!shared&&!managed&&!user){
      try{await open('https://www.last.fm/api/account/create')}catch{failure='auth'}
      return state()
    }
    if(action==='disconnect'||action==='cancel'&&!user){forget();return state()}
    if(busy)return state()
    if(action==='personal'&&state().canSwitch&&typeof value==='boolean'){
      shared=!value
      key=secret=failure=''
      return state()
    }
    if(action==='connect'&&!shared&&!managed&&!user&&!token){
      if(!valid(value?.key)||!valid(value?.secret)){
        failure='keys'
        return state()
      }
      key=value.key
      secret=value.secret
    }
    if(!key&&!shared)return state()
    if(!user&&(action==='connect'||action==='confirm'&&token)){
      const id=epoch
      busy=true
      failure=''
      signal()
      try{
        if(action==='connect'){
          const response=await call('auth.getToken',{})
          if(id!==epoch)return state()
          if(typeof response.token!=='string'||!/^[a-z0-9_-]{8,128}$/i.test(response.token))throw 4
          if(shared){
            if(!valid(response.client)||typeof response.grant!=='string'||!/^[a-zA-Z0-9_-]{40,1024}$/.test(response.grant))throw 4
            key=response.client
          }
          token=shared?response.grant:response.token
          await open('https://www.last.fm/api/auth/?'+new URLSearchParams({api_key:key,token:response.token}))
        }else{
          const {session}=await call('auth.getSession',shared?{grant:token}:{token})
          if(id!==epoch)return state()
          if(!session?.name||!session?.key)throw 4
          user={name:session.name,sk:session.key,queue:[],save:false,live:false}
          token=''
          persist()
        }
      }catch(code){
        if(id===epoch){
          if([4,15].includes(code)||action==='connect')token=''
          if(!token&&!managed)key=secret=''
          failure=code===14?'approve':[10,13,26].includes(code)?(shared?'unconfigured':'keys'):'auth'
        }
      }finally{if(id===epoch){busy=false;signal()}}
    }else if(user){
      if(['save','live'].includes(action)&&typeof value==='boolean'){
        stop()
        user[action]=value
        if(!user.save)user.queue=[]
        failure=''
        persist()
        schedule(1500)
        signal()
      }else if(action==='retry')schedule(0)
      else if(action==='scrobble'&&user.save){
        const t=track(value,now())
        if(t&&value.duration>30&&!user.queue.some(q=>same(q,t))){
          if(user.queue.length>=1000)failure='limit'
          else{
            user.queue.push(t)
            persist()
            if(user.queue.length===1)schedule(0)
          }
          signal()
        }
      }else if(action==='now'&&user.live){
        const t=track(value,now()),id=epoch
        if(t)try{
          await call('track.updateNowPlaying',{artist:t.artist,track:t.track,duration:t.duration,sk:user.sk})
          if(id===epoch&&failure==='live'){failure='';signal()}
        }catch(code){
          if(id===epoch){
            if(code===9)forget('expired')
            else{failure='live';signal()}
          }
        }
      }
    }
    return state()
  }
  schedule(3000)
  return {handle,stop}
}
module.exports={parameters,track,create}
