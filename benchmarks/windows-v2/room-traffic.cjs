// Encrypted WebSocket payload per guest. No real accounts, maps or external traffic.
const assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const {relay}=require('../../gateway/relay.cjs')
const rules=require('../../src/room.js')
const createLink=require('../../src/room-link.js')
const createRelay=require('../../src/room-relay.js')

async function measure(){
  const server=relay()
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  const url='ws://127.0.0.1:'+server.address().port+'/api/room'
  const code=rules.newCode(),state={}
  let rx=0,tx=0,frames=0,queue
  const started=performance.now()
  class GuestSocket extends WebSocket {
    constructor(){
      super(url)
      this.addEventListener('message',e=>{rx+=Buffer.byteLength(e.data)})
    }
    send(data){tx+=Buffer.byteLength(data);super.send(data)}
  }
  class LocalSocket extends WebSocket {constructor(){super(url)}}
  const song={setId:1,mapId:2,title:'Northern Lights',artist:'Signal'}
  function client(host){
    return createLink({host,code,profile:{id:host?1:2,username:host?'Host':'Guest'},
      peerFactory:(_,id)=>createRelay(host,code,id,host?LocalSocket:GuestSocket),
      change:s=>{state[host?'host':'guest']=s},
      snapshot:()=>({song,hash:'a'.repeat(64),rate:1,preserve:true,tone:0,duration:300,
        playing:true,time:(performance.now()-started)/1000,upcoming:queue}),
      onFrame:f=>{if(f.playing&&f.song?.setId===1)frames++}})
  }
  const host=client(true),guest=client(false)
  const until=async fn=>{
    for(let i=0;i<200;i++){if(fn())return;await wait(50)}
    throw Error(JSON.stringify(state))
  }
  try{
    await host.start()
    await until(()=>state.host==='waiting')
    await guest.start()
    await until(()=>state.host==='request'&&state.guest==='pending')
    assert.equal(frames,0)
    host.accept()
    await until(()=>frames>0)
    for(const count of [0,4]){
      queue=rules.page(Array.from({length:count},(_,i)=>({...song,setId:i+10,title:'Example song '+i})),0)
      rx=tx=frames=0
      const start=performance.now()
      await wait(60000)
      assert.equal(state.guest,'live')
      assert.ok(frames>=55&&frames<=65)
      console.log(JSON.stringify({queueSize:count,elapsedMs:Math.round(performance.now()-start),frames,rx,tx}))
    }
  }finally{guest.finish();host.finish();await wait(400);server.close()}
}
measure().catch(e=>{console.error(e);process.exitCode=1})
