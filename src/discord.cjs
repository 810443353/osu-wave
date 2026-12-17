// Discord desktop RPC uses only local named pipes / Unix sockets.
const net=require('node:net')
const path=require('node:path')
const {randomUUID}=require('node:crypto')
const {validCode}=require('./room.js')
function ipcPath(index,platform=process.platform,env=process.env){
  if(platform==='win32')return '\\\\?\\pipe\\discord-ipc-'+index
  const dir=env.XDG_RUNTIME_DIR||env.TMPDIR||env.TMP||env.TEMP||'/tmp'
  return path.posix.join(dir,'discord-ipc-'+index)
}
const rates={nm:1,ht:.75,dc:.75,dt:1.5,nc:1.5}
function clean(value){
  if(typeof value!=='string'||/^(file:|[a-z]:[\\/]|\\\\|\/)/i.test(value.trim()))return ''
  return value.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g,' ').replace(/\s+/g,' ').trim()
}
function field(text,suffix=''){
  const value=text.slice(0,128-suffix.length).replace(/[\ud800-\udbff]$/,'').trim()+suffix
  return value.length===1?value+'\u200b':value
}

function activityFor(track,now=Date.now()){
  const title=clean(track?.title)
  if(!title)return null
  const speed=Object.hasOwn(rates,track.speed)?track.speed:'nm'
  const artist=clean(track.artist)
  const custom=track.speed==='custom'&&Number.isFinite(track.rate)&&track.rate>=.25&&track.rate<=2
  const rate=custom?Math.round(track.rate*100)/100:rates[speed]
  const mod=custom?' · '+rate+'×':speed==='nm'?'':' · '+speed.toUpperCase()
  const activity={type:2,status_display_type:2,details:field(title)}
  if(artist||mod)activity.state=field(artist||'osu!wave',mod)
  // Discord fetches the square thumbnail. Never forward a local path or a renderer-supplied URL.
  if(Number.isSafeInteger(track.setId)&&track.setId>0){
    activity.assets={large_image:'https://assets.ppy.sh/beatmaps/'+track.setId+'/covers/list@2x.jpg'}
    activity.buttons=[{label:'Open beatmap',url:'https://osu.ppy.sh/beatmapsets/'+track.setId}]
  }
  const {duration,position}=track
  if(validCode(track.room)){
    // Let Discord render its native Join action. Do not expose a URL or
    // put the join secret into the visible party identifier.
    delete activity.buttons
    activity.party={id:require('node:crypto').createHash('sha256').update(track.room).digest('hex'),size:[1,2]}
    activity.secrets={join:track.room}
    activity.instance=true
  }
  if(Number.isFinite(duration)&&duration>0&&duration<86400&&Number.isFinite(position)&&position>=0&&position<duration){
    const ms=1000/rate
    activity.timestamps={start:Math.round(now-position*ms),end:Math.round(now+(duration-position)*ms)}
  }
  return activity
}

function frame(op,data){
  const body=Buffer.isBuffer(data)?data:Buffer.from(JSON.stringify(data))
  const header=Buffer.alloc(8)
  header.writeUInt32LE(op)
  header.writeUInt32LE(body.length,4)
  return Buffer.concat([header,body])
}
function command(activity,nonce=randomUUID()){
  return frame(1,{cmd:'SET_ACTIVITY',args:{pid:process.pid,activity},nonce})
}

function createPresence(clientId,notify,{connect=net.createConnection,retryMs=15000,timeoutMs=8000,debounceMs=200,onJoin}={}){
  let session,desired,retry,flushTimer,state='idle',listening=false
  // Coalesce quick switches and scrubbing without sending playback ticks.
  const sent=[]
  function status(next){
    if(next===state)return
    state=next
    notify(next)
  }
  function stop(){
    listening=false
    desired=null
    clearTimeout(retry)
    clearTimeout(flushTimer)
    retry=flushTimer=null
    const old=session
    session=null
    if(old){
      clearTimeout(old.timeout)
      if(old.ready&&old.socket.writable){
        old.socket.end(command(null))
        old.socket.unref()
        setTimeout(()=>old.socket.destroy(),1000).unref()
      }else old.socket.destroy()
    }
    status('idle')
  }
  function schedule(){
    clearTimeout(flushTimer)
    if(!session?.ready||session.pending)return
    const now=Date.now()
    while(sent.length&&sent[0]<=now-20000)sent.shift()
    const delay=sent.length>=5?Math.max(debounceMs,20000-(now-sent[0])):debounceMs
    flushTimer=setTimeout(()=>{
      const s=session
      if(!s?.ready||s.pending||desired===s.last)return
      if(desired?.timestamps?.end<=Date.now())return update(null,listening)
      s.last=desired
      s.pending=randomUUID()
      sent.push(Date.now())
      s.timeout=setTimeout(()=>s.fail('error'),timeoutMs)
      s.socket.write(command(desired,s.pending))
    },delay)
  }
  function open(index){
    if(!desired&&!listening)return
    let socket
    try{socket=connect({path:ipcPath(index)})}
    catch{
      status('offline')
      retry=setTimeout(()=>{retry=null;open(0)},retryMs)
      return
    }
    const s=session={socket,ready:false,pending:null,last:null,fail}
    let buffer=Buffer.alloc(0)
    function fail(reason){
      if(session!==s)return
      session=null
      clearTimeout(s.timeout)
      socket.destroy()
      if(!desired&&!listening)return
      if(!s.ready&&reason==='offline'&&index<9)return open(index+1)
      status(reason)
      retry=setTimeout(()=>{retry=null;open(0)},retryMs)
    }
    s.timeout=setTimeout(()=>fail('offline'),timeoutMs)
    socket.once('connect',()=>{
      if(session===s)socket.write(frame(0,{v:1,client_id:clientId}))
    })
    socket.on('error',()=>fail('offline'))
    socket.once('close',()=>fail('offline'))
    socket.on('data',chunk=>{
      if(session!==s)return
      buffer=Buffer.concat([buffer,chunk])
      while(buffer.length>=8&&session===s){
        const op=buffer.readUInt32LE(),len=buffer.readUInt32LE(4)
        if(len>1024*1024)return fail('error')
        if(buffer.length<8+len)return
        const body=buffer.subarray(8,8+len)
        buffer=buffer.subarray(8+len)
        if(op===3){socket.write(frame(4,body));continue}
        if(op===4)continue
        if(op!==1)return fail('error')
        let payload
        try{payload=JSON.parse(body.toString('utf8'))}catch{return fail('error')}
        if(!payload)return fail('error')
        if(s.ready&&payload.cmd==='DISPATCH'&&payload.evt==='ACTIVITY_JOIN'){
          const value=payload.data?.secret
          if(listening&&validCode(value))onJoin(value)
          continue
        }
        if(payload.evt==='ERROR'){
          if(payload.cmd==='SUBSCRIBE'&&payload.nonce===s.subscription)continue
          // Retry without unsupported extras. Do not retry a stale activity after a skip.
          const image=s.last?.assets?.large_image
          if(!s.pending||payload.nonce!==s.pending||payload.cmd!=='SET_ACTIVITY')return fail('error')
          if(s.last===desired){
            if(desired?.secrets){
              s.noJoin=true
              delete desired.secrets
              delete desired.party
              delete desired.instance
              notify('joinUnsupported')
            }else if(desired?.buttons&&(!image||!/asset|image/i.test(payload.data?.message||''))){
              s.noButtons=true
              delete desired.buttons
            }else if(image){
              s.rejected=image
              delete desired.assets
            }else return fail('error')
          }
          clearTimeout(s.timeout)
          s.pending=null
          s.last=null
          schedule()
          continue
        }
        if(!s.ready&&payload.evt==='READY'){
          s.ready=true
          clearTimeout(s.timeout)
          if(listening){
            s.subscription=randomUUID()
            socket.write(frame(1,{cmd:'SUBSCRIBE',evt:'ACTIVITY_JOIN',args:{},nonce:s.subscription}))
          }
          schedule()
        }else if(s.pending&&payload.cmd==='SET_ACTIVITY'&&payload.nonce===s.pending){
          clearTimeout(s.timeout)
          s.pending=null
          if(s.last===desired)status(desired?'connected':'idle')
          else schedule()
        }
      }
    })
  }
  function update(track,receive=false){
    listening=!!onJoin&&receive===true
    const next=activityFor(track)
    if(!next&&!listening)return stop()
    if(next?.assets&&next.assets.large_image===session?.rejected)delete next.assets
    if(next&&session?.noButtons)delete next.buttons
    if(next&&session?.noJoin){delete next.party;delete next.secrets;delete next.instance}
    if(typeof clientId!=='string'||!/^[1-9]\d{16,19}$/.test(clientId))return status('error')
    desired=next
    if(!session&&!retry){
      status(next?'connecting':'idle')
      open(0)
    }else schedule()
  }
  return {update,stop}
}
module.exports={activityFor,createPresence,ipcPath}
