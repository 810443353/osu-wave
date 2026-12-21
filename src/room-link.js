// One invitation, one listener. No discovery, account, audio or media tracks.
function createRoomLink({host,code,profile,peerFactory,change,onFrame,snapshot,canSkip=()=>false,onSkip,onPick,onPickFailed,random=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')}){
  const rules=typeof module!=='undefined'&&module.exports?require('./room.js'):waveRoom
  if(!rules.validCode(code))throw Error('Invalid invitation')
  const self=rules.member(profile)
  if(!self)throw Error('Sign in to osu! first')
  let member
  let peer,remote,link,status='connecting',closed=false,approved='',candidate='',challenge='',last=0
  let seq=0,pings=new Map(),clock=roomClock(),waiting=0,token=0,deadline=Date.now()+25000
  let expiry=Date.now()+600000,beat,attempt=0,connectAt=0,lastPush=0
  const visitor=random(),enc=new TextEncoder()
  let page=0
  let allowed=false,lastSkip=-Infinity
  const permitsSkip=()=>!!onSkip&&canSkip()===true
  let selectable=false
  function pick(setId,mapId=0){
    if(closed||host||status!=='live'||!allowed||!selectable||!rules.ref({setId}))return false
    if(mapId!==0&&!rules.ref({setId,mapId}).mapId)return false
    send({type:'pick',setId,mapId})
    return true
  }
  function skip(delta){
    if(closed||host||status!=='live'||!allowed||(delta!==-1&&delta!==1))return false
    send({type:'skip',delta})
    return true
  }
  const key=crypto.subtle.importKey('raw',enc.encode(code),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  async function proof(label){
    const value=await crypto.subtle.sign('HMAC',await key,enc.encode(label))
    return Array.from(new Uint8Array(value),x=>x.toString(16).padStart(2,'0')).join('')
  }
  function state(next){
    if(closed)return
    status=next
    if(next!=='live')allowed=selectable=false
    change(next,candidate.slice(0,6).toUpperCase(),member)
  }
  function send(data){
    if(!closed&&link&&link.open)try{link.send(data)}catch(ignored){lost(link)}
  }
  function finish(reason='left'){
    if(closed)return
    closed=true
    clearInterval(beat)
    const active=link
    link=null
    if(active&&active.open)try{active.send({type:'bye'})}catch(ignored){}
    // Allow the reliable data channel to flush the last notification.
    const old=peer
    setTimeout(()=>{if(active)active.close();if(old)old.destroy()},150)
    change(reason)
  }
  function lost(conn){
    if(closed||!conn||conn!==link)return
    link=null
    ++token
    conn.close()
    if(approved){
      if(status!=='reconnecting')deadline=Date.now()+25000
      connectAt=Date.now()+1200
      state('reconnecting')
    }else if(host){
      candidate=''
      state('waiting')
    }else finish('failed')
  }
  function pulse(){
    if(!host||status!=='live'||closed)return
    lastPush=performance.now()
    const frame=rules.frame({...snapshot(page),seq:0})
    if(frame)send({type:'sync',frame,skip:permitsSkip(),pick:!!onPick})
  }
  function ping(){
    if(pings.size>=8)pings.delete(pings.keys().next().value)
    pings.set(++seq,performance.now())
    send({type:'ping',seq,page})
  }
  function live(){
    last=Date.now()
    pings.clear()
    clock=roomClock()
    state('live')
    if(!host)ping()
    else pulse()
  }
  function accept(){
    if(!host||closed||status!=='request'||!candidate||!(link&&link.open))return
    approved=candidate
    send({type:'accept'})
    live()
  }
  async function receive(conn,msg){
    if(closed||link!==conn||!msg||typeof msg!=='object')return
    const id=token
    if(msg.type==='bye')return approved||!host?finish('ended'):lost(conn)
    if(status==='live'){
      if(host&&msg.type==='ping'&&Number.isSafeInteger(msg.seq)&&msg.seq>0){
        last=Date.now()
        if(performance.now()-lastPush<40)return
        lastPush=performance.now()
        page=Number.isSafeInteger(msg.page)&&msg.page>0?msg.page:0
        const frame=rules.frame({...snapshot(page),seq:msg.seq})
        if(frame)send({type:'sync',frame,skip:permitsSkip(),pick:!!onPick})
      }else if(host&&msg.type==='skip'&&permitsSkip()&&(msg.delta===1||msg.delta===-1)){
        const now=performance.now()
        if(now-lastSkip>=500){lastSkip=now;onSkip(msg.delta)}
      }else if(host&&msg.type==='pick'&&onPick&&permitsSkip()){
        const ref=rules.ref(msg)
        const now=performance.now()
        if(!ref||now-lastSkip<500||!ref.mapId&&msg.mapId!==0)return send({type:'pickFailed'})
        lastSkip=now
        // A missing song may take seconds to fetch. Keep answering sync pings.
        Promise.resolve(onPick(ref.setId,ref.mapId)).catch(()=>false).then(ok=>{
          if(!closed&&conn===link&&ok===false)send({type:'pickFailed'})
        })
      }else if(!host&&msg.type==='pickFailed'){
        if(onPickFailed)onPickFailed()
      }else if(!host&&msg.type==='sync'){
        const frame=rules.frame(msg.frame)
        if(!frame||frame.seq&&!pings.has(frame.seq))return
        const now=performance.now()
        let sample
        if(frame.seq){
          sample=(now-pings.get(frame.seq))/2
          pings.delete(frame.seq)
          if(sample>2000)return
        }
        last=Date.now()
        allowed=msg.skip===true
        selectable=msg.pick===true
        const reading=clock(frame,now,sample)
        onFrame(reading.frame,reading.latency,allowed,selectable)
      }
      return
    }
    const nonce=x=>typeof x==='string'&&/^[a-f0-9]{32}$/.test(x)
    if(!host&&msg.type==='challenge'&&nonce(msg.value)&&!challenge){
      challenge=msg.value
      const signature=await proof('guest/'+challenge+'/'+visitor+'/'+JSON.stringify(self))
      if(!closed&&token===id)send({type:'hello',visitor,signature,member:self})
    }else if(host&&msg.type==='hello'&&nonce(msg.visitor)&&challenge&&!candidate){
      const guest=rules.member(msg.member)
      if(!guest||approved&&guest.id!==(member&&member.id))return lost(conn)
      const expected=await proof('guest/'+challenge+'/'+msg.visitor+'/'+JSON.stringify(guest))
      if(token!==id||closed||candidate)return
      if(msg.signature!==expected||approved&&approved!==msg.visitor)return lost(conn)
      candidate=msg.visitor
      member=guest
      const signature=await proof('host/'+challenge+'/'+candidate+'/'+JSON.stringify(self))
      if(token!==id||closed)return
      send({type:'verified',signature,member:self})
      if(approved){send({type:'accept'});live()}
      else state('request')
    }else if(!host&&msg.type==='verified'&&challenge&&!candidate){
      const owner=rules.member(msg.member)
      if(!owner||approved&&owner.id!==(member&&member.id))return finish('failed')
      const expected=await proof('host/'+challenge+'/'+visitor+'/'+JSON.stringify(owner))
      if(token!==id||closed)return
      if(msg.signature!==expected)return finish('failed')
      candidate=visitor
      member=owner
      if(!approved)state('pending')
    }else if(!host&&msg.type==='accept'&&candidate===visitor){
      approved=visitor
      live()
    }
  }
  function attach(conn){
    if(!conn)return finish('failed')
    if(closed||link||conn.label!=='osu-wave-v1'||conn.serialization!=='json')return conn.close()
    link=conn
    challenge=candidate=''
    token++
    waiting=Date.now()
    let chain=Promise.resolve(),count=0,windowStart=Date.now()
    conn.on('open',()=>{
      if(link!==conn||closed)return
      if(host){challenge=random();send({type:'challenge',value:challenge})}
    })
    conn.on('data',msg=>{
      if(closed||link!==conn)return
      if(Date.now()-windowStart>1000){count=0;windowStart=Date.now()}
      try{
        if(++count>40||(JSON.stringify(msg)||"").length>4096)return lost(conn)
      }catch(ignored){return lost(conn)}
      // Preserve packet order across asynchronous authentication.
      chain=chain.then(()=>receive(conn,msg)).catch(()=>lost(conn))
    })
    conn.on('close',()=>lost(conn))
    conn.on('error',()=>lost(conn))
  }
  function connect(){
    if(!peer||!peer.open||closed||link||host)return
    try{attach(peer.connect(remote,{label:'osu-wave-v1',serialization:'json',reliable:true}))}
    catch(ignored){finish('failed')}
  }
  function check(){
    const now=Date.now()
    if(closed)return
    if(!approved&&now>expiry)return finish('expired')
    if((status==='connecting'||status==='reconnecting')&&now>deadline)return finish('failed')
    if(status==='live'){
      if(now-last>7500)return lost(link)
      if(!host)ping()
    }else if(status==='reconnecting'&&now>=connectAt&&!link)connect()
    if(link&&!candidate&&now-waiting>15000)lost(link)
    if(peer&&peer.disconnected&&!peer.destroyed&&now>attempt){
      attempt=now+4000
      try{peer.reconnect()}catch(ignored){}
    }
  }
  async function start(){
    state('connecting')
    beat=setInterval(check,1000)
    try{
      remote='ow-'+(await proof('peer-id')).slice(0,40)
      if(closed)return
      peer=await peerFactory(host?remote:'ow-'+random(),remote)
      if(closed)return peer.destroy()
      peer.on('call',call=>call.close())
      peer.on('connection',conn=>host?attach(conn):conn.close())
      peer.on('open',()=>{
        if(closed)return
        if(host&&status==='connecting')state('waiting')
        if(!host)connect()
      })
      peer.on('error',err=>{
        if(closed||status==='live'&&err.type==='network')return
        if(status==='reconnecting'&&err.type==='peer-unavailable')return lost(link)
        if(err.type==='webrtc'&&link)return lost(link)
        finish('failed')
      })
      peer.on('close',()=>finish('failed'))
    }catch(ignored){finish('failed')}
  }
  function requestPage(index){
    if(closed||host||status!=='live'||!Number.isSafeInteger(index)||index<0)return
    page=index
    ping()
  }
  return {start,finish,accept,pulse,requestPage,skip,pick,reject:()=>lost(link)}
}
// A queued relay response can arrive late enough to undo a recent seek.
// Explicit host changes (seq 0) always win. For periodic replies confirm a
// sudden clock shift once before asking a decoder to seek a second time.
function roomClock(){
  const samples=[]
  let previous,at,confirm=false
  return (frame,now,sample)=>{
    if(sample!==undefined){
      samples.push(sample)
      if(samples.length>5)samples.shift()
    }
    const latency=samples.length?samples.slice().sort((a,b)=>a-b)[Math.floor((samples.length-1)/2)]:0
    const sent=now-latency
    let suspect=false
    if(frame.seq&&frame.playing&&previous&&previous.playing&&frame.hash===previous.hash&&
       frame.rate===previous.rate&&now-at<3500&&!confirm){
      const expected=previous.time+(sent-at)*frame.rate/1000
      const offset=Math.abs(frame.time-expected)/frame.rate
      if(offset>.16&&offset<1.25&&expected>=0&&expected<frame.duration){
        frame={...frame,time:expected}
        suspect=true
      }
    }
    confirm=suspect
    previous=frame
    at=sent
    return {frame,latency}
  }
}
if(typeof module!=='undefined')module.exports=Object.assign(createRoomLink,{roomClock})
