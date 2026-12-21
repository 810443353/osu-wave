// Connect Preview. The encrypted room socket only carries the SDP handshake.
// All application requests and binary responses use an ordered WebRTC channel.
const WavePeer=(()=>{
  const defaults={iceServers:[{urls:'stun:stun.l.google.com:19302'}]}
  const sleep=ms=>new Promise(r=>setTimeout(r,ms))
  async function hash(s){
    const value=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(s))
    return Array.from(new Uint8Array(value),x=>x.toString(16).padStart(2,'0')).join('')
  }
  async function signal(code,host,options){
    return createRelayPeer(host,code,'ow-'+(await hash('wave-p2p-route-v1/'+code)).slice(0,40),options.Socket)
  }
  async function describe(pc,description){
    await pc.setLocalDescription(description)
    // Non-trickle: bound the wait for unreachable STUN on an offline LAN.
    for(let i=0;i<80&&pc.iceGatheringState!=='complete';i++)await sleep(50)
    const sdp=pc.localDescription.sdp
    if(!sdp||sdp.length>4400)throw Error('SDP')
    return sdp
  }
  function serve(dc,read){
    let active=0,queue=Promise.resolve()
    dc.onmessage=event=>{
      if(typeof event.data!=='string'||event.data.length>256||active>=12)return dc.close()
      let req
      try{req=JSON.parse(event.data)}catch{return dc.close()}
      if(!Number.isSafeInteger(req?.id))return dc.close()
      active++
      const result=Promise.resolve().then(()=>read(req)).catch(()=>null)
      // Requests run concurrently. Keep each response's header and chunks together.
      result.then(data=>{
        queue=queue.then(async()=>{
          if(dc.readyState!=='open')return
          const ok=data instanceof Uint8Array&&data.length<=32*1024*1024
          dc.send(JSON.stringify({id:req.id,size:ok?data.length:-1}))
          if(ok)for(let i=0;i<data.length;i+=16384){
            while(dc.bufferedAmount>262144&&dc.readyState==='open')await sleep(15)
            if(dc.readyState!=='open')return
            dc.send(data.subarray(i,i+16384))
          }
        }).catch(()=>dc.close()).finally(()=>active--)
      })
    }
  }
  function host(code,read,options={}){
    let relay,closed=false,retry,active,negotiating
    async function listen(){
      if(closed)return
      try{
        const peer=await signal(code,true,options)
        if(closed)return peer.destroy()
        relay=peer
        peer.on('close',()=>{peer.destroy();if(!closed)retry=setTimeout(listen,5000)})
        peer.on('connection',conn=>{
          const pc=new RTCPeerConnection(options.config||defaults)
          negotiating?.close()
          negotiating=pc
          let started=false
          const stop=()=>{conn.close();if(pc!==active)pc.close()}
          const timer=setTimeout(stop,18000)
          pc.ondatachannel=e=>{
            const dc=e.channel
            if(closed||dc.label!=='wave-v1'||pc!==negotiating)return pc.close()
            clearTimeout(timer)
            active?.close()
            active=pc
            negotiating=null
            serve(dc,read)
            dc.onclose=()=>pc.close()
            conn.close()
          }
          conn.on('data',async msg=>{
            if(started||msg?.type!=='offer'||typeof msg.sdp!=='string')return
            started=true
            try{
              await pc.setRemoteDescription({type:'offer',sdp:msg.sdp})
              conn.send({type:'answer',sdp:await describe(pc,await pc.createAnswer())})
            }catch{stop()}
          })
          conn.send({type:'challenge'})
        })
      }catch{if(!closed)retry=setTimeout(listen,5000)}
    }
    listen()
    return ()=>{closed=true;clearTimeout(retry);relay?.destroy();negotiating?.close();active?.close()}
  }
  function dial(code,options){
    return new Promise((resolve,reject)=>{
      const pc=new RTCPeerConnection(options.config||defaults)
      const dc=pc.createDataChannel('wave-v1')
      dc.binaryType='arraybuffer'
      let relay,done=false
      const timer=setTimeout(fail,21000)
      function fail(){
        if(done)return
        done=true;clearTimeout(timer);relay?.destroy();pc.close();reject(Error('P2P unavailable'))
      }
      dc.onclose=fail
      dc.onopen=()=>{
        if(done)return
        done=true;clearTimeout(timer)
        relay?.destroy()
        resolve({pc,dc})
      }
      signal(code,false,options).then(peer=>{
        if(done)return peer.destroy()
        relay=peer
        peer.on('close',fail)
        peer.on('open',()=>{
          const conn=peer.connect()
          conn.on('data',async msg=>{
            try{
              if(msg?.type==='challenge')conn.send({type:'offer',sdp:await describe(pc,await pc.createOffer())})
              if(msg?.type==='answer')await pc.setRemoteDescription({type:'answer',sdp:msg.sdp})
            }catch{fail()}
          })
        })
      }).catch(fail)
    })
  }
  function client(code,options={}){
    let current,opening,closed=false,seq=0
    const requests=new Map()
    function drop(link){
      if(!link||link!==current)return
      current=null
      link.pc.close()
      for(const task of requests.values())task.fail(true)
      requests.clear()
    }
    async function open(){
      const link=await dial(code,options)
      if(closed){link.pc.close();throw Error('Closed')}
      current=link
      const {dc,pc}=link
      dc.onclose=dc.onerror=()=>drop(link)
      pc.onconnectionstatechange=()=>{
        if(pc.connectionState==='failed')drop(link)
        if(pc.connectionState==='disconnected')setTimeout(()=>{
          if(pc.connectionState==='disconnected')drop(link)
        },3000)
      }
      let receiving
      dc.onmessage=event=>{
        if(link!==current)return
        try{
          if(typeof event.data==='string'){
            const {id,size}=JSON.parse(event.data)
            receiving=requests.get(id)
            if(!receiving||!Number.isInteger(size)||size>receiving.limit)return drop(link)
            if(size<0){receiving.fail();receiving=null;return}
            receiving.data=new Uint8Array(size)
          }else{
            const bytes=new Uint8Array(event.data)
            receiving.data.set(bytes,receiving.offset)
            receiving.offset+=bytes.length
          }
          if(receiving.offset===receiving.data.length){receiving.finish();receiving=null}
        }catch{drop(link)}
      }
      return link
    }
    async function read(path,token,limit,retry=true){
      if(closed)throw Error('Closed')
      if(!current&&!opening)opening=open().finally(()=>{opening=null})
      const link=current||await opening
      if(!link||closed)throw Error('Closed')
      return new Promise((resolve,reject)=>{
        const id=++seq
        const timer=setTimeout(()=>drop(link),path.startsWith('/prepare/')?185000:path.startsWith('/control/')?4500:30000)
        function end(){clearTimeout(timer);requests.delete(id)}
        requests.set(id,{offset:0,limit,finish(){end();resolve(this.data)},fail(lost){
          end()
          if(lost&&retry&&!closed&&path!=='/disconnect'&&path!=='/resume'&&!path.startsWith('/control/')){
            resolve(sleep(300).then(()=>read(path,token,limit,false)))
          }else reject(Error('Transfer failed'))
        }})
        try{link.dc.send(JSON.stringify({id,path,token}))}catch{drop(link)}
      })
    }
    return {read,close(){closed=true;drop(current)}}
  }
  return {host,client,hash}
})()

// Only the packaged phone page uses this bridge. Bound each native message.
let waveClient
function waveReply(id,bytes){
  const msg=JSON.stringify([id,bytes])
  if(window.WaveAndroid)window.WaveAndroid.receive(msg)
  else window.webkit.messageHandlers.wave.postMessage(msg)
}
async function waveRequest(id,path,token,limit){
  try{
    if(!waveClient){
      if(path!=='/resume')throw Error()
      waveClient=WavePeer.client(await WavePeer.hash('wave-connect-v1/'+token))
    }
    const data=await waveClient.read(path,token,limit)
    for(let i=0;i<data.length;i+=24576)
      waveReply(id,btoa(String.fromCharCode(...data.subarray(i,i+24576))))
    waveReply(id,'')
  }catch{waveReply(id,null)}
}
