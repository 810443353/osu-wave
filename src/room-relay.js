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
  const peer={...events(),open:false,connect:()=>connect(''),destroy(){
    closed=true
    clearTimeout(retry)
    clearInterval(beat)
    if(socket)socket.close()
  }}
  function post(conn,kind,data=null){
    if(closed||!peer.open||socket.readyState!==1)return
    const transport=socket
    const bytes=text.encode(JSON.stringify([conn.local,conn.remote,++conn.out,kind,data]))
    write=write.then(async()=>{
      if(transport!==socket||closed)return
      const iv=crypto.getRandomValues(new Uint8Array(12))
      const packet=await crypto.subtle.encrypt({name:'AES-GCM',iv},sendKey,bytes)
      if(transport!==socket||transport.readyState!==1||closed)return
      transport.send(btoa(String.fromCharCode(...iv,...new Uint8Array(packet))))
    }).catch(()=>transport.close())
  }
  function connect(remote){
    const conn={...events(),open:true,local:nonce(),remote,in:0,out:0,label:'osu-wave-v1',serialization:'json',
      send:data=>{if(conn.open&&conn.remote)post(conn,'data',data)},
      close(){
        if(!conn.open)return
        if(conn.remote)post(conn,'close')
        conn.open=false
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
      connect(src)
      return
    }
    const c=channel
    if(!c||!c.open||dest!==c.local||n<=c.in||c.remote&&src!==c.remote)return
    if(!c.remote){
      if(host||kind!=='data'||!data||data.type!=='challenge')return
      c.remote=src
    }
    c.in=n
    if(kind==='close')c.close()
    else if(kind==='data')c.emit('data',data)
  }
  function start(){
    if(closed)return
    const ws=socket=new Socket('wss://connect.osuwave.app/api/room')
    const timeout=setTimeout(()=>{if(!peer.open)ws.close()},9000)
    ws.onopen=()=>ws.send((host?'h:':'g:')+route)
    ws.onmessage=e=>{
      if(closed||ws!==socket||typeof e.data!=='string'||e.data.length>8192)return
      last=Date.now()
      if(e.data==='ready'&&!peer.open){
        clearTimeout(timeout)
        peer.open=true
        attempt=0
        opened=true
        peer.emit('open')
      }else if(e.data!=='ok'&&peer.open){
        read=read.then(()=>incoming(e.data)).catch(()=>{})
      }
    }
    ws.onerror=()=>ws.close()
    ws.onclose=e=>{
      clearTimeout(timeout)
      if(closed||ws!==socket)return
      peer.open=false
      if(e.code===1008||e.code===4009&&!opened||++attempt>5)return peer.emit('close')
      retry=setTimeout(start,Math.min(3500,350*2**attempt))
    }
  }
  const beat=setInterval(()=>{
    if(!peer.open||socket.readyState!==1)return
    if(Date.now()-last>14000)return socket.close()
    if(!host&&channel&&channel.open&&!channel.remote)post(channel,'join')
    else if(Date.now()-last>4500)socket.send('keep')
  },1000)
  start()
  return peer
}
if(typeof module!=='undefined')module.exports=createRelayPeer
