// Same transport interface as the data-only PeerJS connection. Route by a
// separate HMAC of the invitation. Never send the invitation or plaintext.
async function createRelayPeer(host,code,route,Socket=WebSocket){
  const text=new TextEncoder(),decode=new TextDecoder()
  const mac=await crypto.subtle.importKey('raw',text.encode(code),{name:'HMAC',hash:'SHA-256'},false,['sign'])
  async function direction(role){
    const secret=await crypto.subtle.sign('HMAC',mac,text.encode('osu-wave/relay/v1/'+role))
    return crypto.subtle.importKey('raw',secret,'AES-GCM',false,['encrypt','decrypt'])
  }
  const [sendKey,receiveKey]=await Promise.all([direction(host?'h':'g'),direction(host?'g':'h')])
  const nonce=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('')
  const valid=s=>typeof s==='string'&&/^[a-f0-9]{32}$/.test(s)
  function events(){
    const map=new Map()
    return {on:(name,fn)=>map.set(name,fn),emit:(name,v)=>map.has(name)&&map.get(name)(v)}
  }
  let socket,channel,retry,closed=false,attempt=0,opened=false,last=0,read=Promise.resolve(),write=Promise.resolve()
  // Guests repeat join every second. A new host waits continuously for the
  // first 20 s, then opens short windows until the first authenticated frame.
  // Never park an established room, including during a network reconnect.
  let waitSince=0,probe,paired=false
  function park(ws){
    if(closed||!host||paired||channel||ws!==socket||!peer.open)return
    peer.open=false
    socket=null
    ws.close()
    retry=setTimeout(start,3000)
  }
  const peer={...events(),open:false,connect:()=>connect(''),destroy(){
    closed=true
    stopDirect(direct,false)
    clearTimeout(probe)
    clearTimeout(retry)
    clearInterval(beat)
    if(socket)socket.close()
  }}
  // Signal only inside an approved, encrypted room. No microphone, media
  // tracks or TURN server. Retain the relay until a round trip succeeds.
  let direct=null,attempted=false
  function transport(){
    if(direct&&direct.live)return direct.dc
    return socket&&socket.readyState===1?socket:null
  }
  function stopDirect(d,resume=true){
    if(!d||direct!==d)return
    direct=null
    clearTimeout(d.timer)
    clearTimeout(d.grace)
    if(d.gather)d.gather()
    if(d.dc)d.dc.close()
    if(d.pc)d.pc.close()
    if(d.live&&resume&&!closed){
      peer.emit('route','retry')
      peer.open=false
      clearTimeout(retry)
      start()
    }
  }
  function enable(conn){
    if(attempted||!conn.open||channel!==conn||!code.startsWith('ow2-')||typeof RTCPeerConnection!=='function')return
    attempted=true
    const d=direct={conn,live:false}
    d.fail=()=>stopDirect(d)
    d.timer=setTimeout(d.fail,12000)
    if(!host)post(conn,'pipe','ready')
  }
  function bind(d,dc){
    if(d!==direct||d.dc||dc.label!=='wave-control-v1')return dc.close()
    d.dc=dc
    dc.onclose=dc.onerror=d.fail
    dc.onopen=()=>{if(d===direct)dc.send('hello')}
    dc.onmessage=({data})=>{
      if(d!==direct||typeof data!=='string'||data.length>8192)return
      if(data==='hello'){dc.send('ack');return}
      if(data==='ack'&&!d.live){
        d.live=true
        last=Date.now()
        clearTimeout(d.timer)
        clearTimeout(retry)
        peer.open=true
        const ws=socket
        socket=null
        if(ws)ws.close()
        peer.emit('route','direct')
        return
      }
      if(d.live){
        last=Date.now()
        read=read.then(()=>incoming(data)).catch(()=>{})
      }
    }
  }
  async function signal(d,data){
    if(host&&data==='ready'&&!d.pc){
      // A legacy guest never sends this frame.
    }else if(!data||typeof data.sdp!=='string'||data.sdp.length>4800||
      data.type!==(host?'answer':'offer')||!!d.pc!==host)return
    if(host&&d.pc){
      await d.pc.setRemoteDescription(data)
      return
    }
    const pc=d.pc=new RTCPeerConnection({iceServers:[{urls:'stun:stun.l.google.com:19302'}]})
    pc.onconnectionstatechange=()=>{
      clearTimeout(d.grace)
      if(d!==direct)return
      if(pc.connectionState==='disconnected')d.grace=setTimeout(d.fail,3500)
      else if(['failed','closed'].includes(pc.connectionState))d.fail()
    }
    if(host)bind(d,pc.createDataChannel('wave-control-v1'))
    else{
      pc.ondatachannel=e=>bind(d,e.channel)
      await pc.setRemoteDescription(data)
    }
    await pc.setLocalDescription(host?await pc.createOffer():await pc.createAnswer())
    if(pc.iceGatheringState!=='complete'&&d===direct)await new Promise(resolve=>{
      const timeout=setTimeout(()=>d.gather(),2400)
      d.gather=()=>{clearTimeout(timeout);pc.onicegatheringstatechange=null;resolve()}
      pc.onicegatheringstatechange=()=>{if(pc.iceGatheringState==='complete')d.gather()}
    })
    if(d!==direct)return
    const {type,sdp}=pc.localDescription
    if(text.encode(JSON.stringify(sdp)).length>4800)return d.fail()
    post(d.conn,'pipe',{type,sdp})
  }
  function post(conn,kind,data=null){
    if(closed||!peer.open||!transport())return
    const bytes=text.encode(JSON.stringify([conn.local,conn.remote,++conn.out,kind,data]))
    write=write.then(async()=>{
      if(closed)return
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const packet=await crypto.subtle.encrypt({name:'AES-GCM',iv},sendKey,bytes)
      const target=transport()
      if(!target||closed)return
      target.send(btoa(String.fromCharCode(...iv,...new Uint8Array(packet))))
    }).catch(()=>{if(direct&&direct.live)stopDirect(direct);else if(socket)socket.close()})
  }
  function connect(remote){
    const conn={...events(),open:true,local:nonce(),remote,in:0,out:0,label:'osu-wave-v1',serialization:'json',
      enableDirect:()=>enable(conn),
      send:data=>{if(conn.open&&conn.remote)post(conn,'data',data)},
      close(){
        if(!conn.open)return
        if(conn.remote)post(conn,'close')
        conn.open=false
        stopDirect(direct)
        if(channel===conn)channel=null
        conn.emit('close')
      }}
    channel=conn
    if(host)peer.emit('connection',conn)
    else post(conn,'join')
    Promise.resolve().then(()=>{if(conn.open)conn.emit('open')})
    return conn
  }
  async function incoming(input){
    const packet=Uint8Array.from(atob(input),c=>c.charCodeAt(0))
    const raw=await crypto.subtle.decrypt({name:'AES-GCM',iv:packet.subarray(0,12)},receiveKey,packet.subarray(12))
    const [src,dest,n,kind,data]=JSON.parse(decode.decode(raw))
    if(closed||!valid(src)||!Number.isSafeInteger(n)||n<1)return
    if(kind==='join'&&host&&!dest&&!channel){
      paired=true
      clearTimeout(probe)
      connect(src)
      return
    }
    const c=channel
    if(!c||!c.open||dest!==c.local||n<=c.in||c.remote&&src!==c.remote)return
    if(!c.remote){
      if(host||kind!=='data'||!data||data.type!=='challenge')return
      paired=true
      c.remote=src
    }
    c.in=n
    if(kind==='pipe'&&direct&&direct.conn===c&&!direct.live){
      const d=direct
      signal(d,data).catch(d.fail)
    }else if(kind==='close')c.close()
    else if(kind==='data')c.emit('data',data)
  }
  function start(){
    if(closed)return
    const ws=socket=new Socket('wss://connect.osuwave.app/api/room')
    const timeout=setTimeout(()=>{if(ws===socket&&!peer.open)ws.close()},9000)
    ws.onopen=()=>ws.send((host?'h:':'g:')+route)
    ws.onmessage=e=>{
      if(closed||ws!==socket||typeof e.data!=='string'||e.data.length>8192)return
      last=Date.now()
      if(e.data==='ready'&&!peer.open){
        clearTimeout(timeout)
        peer.open=true
        attempt=0
        opened=true
        if(host&&!paired&&code.startsWith('ow2-')){
          if(!waitSince)waitSince=last
          probe=setTimeout(()=>park(ws),Math.max(1500,20000-(last-waitSince)))
        }
        peer.emit('route','relay')
        peer.emit('open')
      }else if(e.data!=='ok'&&peer.open){
        read=read.then(()=>incoming(e.data)).catch(()=>{})
      }
    }
    ws.onerror=()=>ws.close()
    ws.onclose=e=>{
      clearTimeout(timeout)
      if(closed||ws!==socket)return
      clearTimeout(probe)
      peer.open=false
      if(paired)peer.emit('route','retry')
      if(e.code===1008||e.code===4009&&!opened||++attempt>(paired?10:5))return peer.emit('close')
      retry=setTimeout(start,Math.min(3500,350*2**attempt))
    }
  }
  const beat=setInterval(()=>{
    if(direct&&direct.live){
      if(Date.now()-last>6500)stopDirect(direct)
      return
    }
    if(!peer.open||!socket||socket.readyState!==1)return
    if(Date.now()-last>14000)return socket.close()
    if(!host&&channel&&channel.open&&!channel.remote)post(channel,'join')
    else if(Date.now()-last>4500)socket.send('keep')
  },1000)
  start()
  return peer
}
if(typeof module!=='undefined')module.exports=createRelayPeer
