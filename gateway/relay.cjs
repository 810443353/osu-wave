// An invitation never reaches this service. The first message selects two
// opaque, direction-specific mailboxes, all subsequent frames are ciphertext.
const http=require('node:http')
const {WebSocketServer}=require('ws')
const {randomUUID}=require('node:crypto')
function relay(makeCache){
  const server=http.createServer((_,res)=>{res.writeHead(426);res.end()})
  const sockets=new WebSocketServer({server,path:'/api/room',maxPayload:8192,perMessageDeflate:false})
  const members=new Map(),origins=new Map()
  sockets.on('connection',(ws,req)=>{
    ws.on('error',()=>ws.terminate())
    const ip=(process.env.VERCEL&&req.headers['x-real-ip'])||req.socket.remoteAddress
    const n=origins.get(ip)||0
    if(n>=8||sockets.clients.size>128||req.headers.origin&&req.headers.origin!=='null'&&req.headers.origin!=='file://'){
      return ws.close(1008)
    }
    origins.set(ip,n+1)
    const uid=randomUUID(),cache=makeCache?.()
    let own,other,seq=0,stamp=Date.now(),count=0,last=stamp,connected=false
    let history=[],published=0,seen='',seenSeq=0,busy=false,next=0
    function send(to,frame){
      if(to.readyState!==1)return
      if(to.bufferedAmount>32768)return to.terminate()
      to.send(frame)
    }
    // Same-process pairs go straight from socket to socket. Only separated
    // instances use short-lived, single-writer snapshots in the same region.
    // Repeated snapshots tolerate an evicted item or a missed poll.
    async function exchange(){
      if(busy||!cache||!own||members.has(other)||ws.readyState!==1)return
      busy=true
      try{
        const until=Date.now()
        if(published!==seq){
          const n=seq
          await cache.set(own,{uid,history:history.slice()},{ttl:8})
          published=n
        }
        if(until<next)return
        next=until+(connected?260:850)
        const inbox=await cache.get(other)
        if(!inbox||members.has(other)||ws.readyState!==1)return
        if(seen!==inbox.uid){seen=inbox.uid;seenSeq=0}
        for(const [id,ts,data] of inbox.history){
          if(id<=seenSeq||Date.now()-ts>8000)continue
          seenSeq=id
          connected=true
          send(ws,data)
        }
      }catch{ /* retry on next tick, no contents or room IDs in logs */ }
      finally{busy=false}
    }
    const timer=setInterval(()=>{
      const age=Date.now()-last
      if(!own&&age>6000||age>(connected?45000:620000))return ws.terminate()
      exchange()
    },300)
    ws.on('close',()=>{
      const left=origins.get(ip)-1
      if(left)origins.set(ip,left)
      else origins.delete(ip)
      clearInterval(timer)
      if(own&&members.get(own)===ws)members.delete(own)
    })
    ws.on('message',(packet,binary)=>{
      if(binary)return ws.close(1008)
      const now=Date.now()
      if(now-stamp>=1000){count=0;stamp=now}
      if(++count>15)return ws.close(1008)
      const data=packet.toString('utf8')
      if(!own){
        const m=/^([hg]):(ow-[0-9a-f]{40})$/.exec(data)
        if(!m)return ws.close(1008)
        own=m[1]+':'+m[2]
        other=(m[1]==='h'?'g':'h')+':'+m[2]
        if(members.has(own))return ws.close(4009)
        members.set(own,ws)
        send(ws,'ready')
        return
      }
      if(data==='keep'){send(ws,'ok');return}
      if(!/^[A-Za-z0-9+/]{40,8192}={0,2}$/.test(data))return ws.close(1008)
      last=now
      const partner=members.get(other)
      if(partner){connected=true;return send(partner,data)}
      history.push([++seq,now,data])
      if(history.length>6)history.shift()
      exchange()
    })
  })
  return server
}
module.exports={relay}
