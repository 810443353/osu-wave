// Run from the repository root with Node 24 after npm ci --prefix gateway.
// Uses two loopback servers and an in-memory cache. Never targets a live service.
const {relay}=require('../gateway/relay.cjs')
const createPeer=require('../src/room-relay.js')
const createLink=require('../src/room-link.js')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const cache=new Map(),servers=[],peers=[]
let reads=0,writes=0,frames=0
async function wait(condition,timeout=16000){
  const limit=Date.now()+timeout
  while(!condition()){
    if(Date.now()>limit)throw Error('Timed out waiting for all rooms')
    await delay(100)
  }
}
async function run(){
  for(let i=0;i<2;i++){
    const server=relay(()=>({get:key=>{reads++;return cache.get(key)},set:(key,value)=>{writes++;cache.set(key,value)}}))
    servers.push(server)
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
  }
  const pairs=[]
  for(let setId=1;setId<=8;setId++){
    const code='ow2-'+crypto.randomUUID().replaceAll('-','')
    const pair={states:[],count:0,wrong:0,last:0}
    pairs.push(pair)
    for(let i=0;i<2;i++){
      const host=i===0
      class Local extends WebSocket{
        constructor(){super('ws://127.0.0.1:'+servers[i].address().port+'/api/room')}
      }
      const link=createLink({host,code,profile:{id:i+1,username:'Demo '+i},peerFactory:(_,id)=>createPeer(host,code,id,Local),
        change:value=>pair.states[i]=value,
        snapshot:()=>({song:{setId,title:'Room '+setId},hash:'a'.repeat(64),time:pair.time||0,
          duration:3600,rate:1,tone:0,preserve:false,playing:true}),
        onFrame:f=>{
          if(f.song?.setId!==setId||f.time<pair.last)pair.wrong++
          pair.count++
          pair.last=f.time
          frames++
        }})
      peers.push(link)
      if(host)pair.host=link
      await link.start()
    }
  }
  await wait(()=>pairs.every(p=>p.states[0]==='request'&&p.states[1]==='pending'))
  assert.equal(frames,0)
  for(const p of pairs)p.host.accept()
  await wait(()=>pairs.every(p=>p.count))
  const seconds=Number(process.argv[2]||60)
  assert.ok(Number.isInteger(seconds)&&seconds>=10&&seconds<=1800)
  for(let i=1;i<=seconds;i++){
    for(const p of pairs){p.time=i;p.host.pulse()}
    await delay(1000)
  }
  await wait(()=>pairs.every(p=>p.last===seconds))
  assert.ok(pairs.every(p=>!p.wrong&&p.states.every(s=>s==='live')))
  console.log({rooms:pairs.length,seconds,frames,reads,writes,heapMiB:Math.round(process.memoryUsage().heapUsed/2**20)})
}
run().catch(err=>{console.error(err);process.exitCode=1}).finally(()=>{
  for(const p of peers)p.finish()
  for(const s of servers)s.close()
})
