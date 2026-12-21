// Use the very same JavaScript shipped in Android's asset bundle. No Android
// login, user account, actual song or external service is needed by default.
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const root=path.resolve(__dirname,'../../..')
const wire=require('../../../src/room.js')
const createLink=require('../../../src/room-link.js')
const createRelay=require('../../../src/room-relay.js')
const wait=n=>new Promise(r=>setTimeout(r,n))
async function until(fn){
  for(let i=0;i<320;i++){if(fn())return;await wait(60)}
  throw Error('Timed out waiting for '+fn)
}
async function run(Socket,phoneHosts){
  const ctx=vm.createContext({crypto,performance,TextEncoder,TextDecoder,WebSocket:Socket,setTimeout,clearTimeout,
    setInterval,clearInterval,btoa,atob,queueMicrotask})
  for(const name of ['src/room.js','src/room-link.js','src/room-relay.js','mobile/android/room-client.js'])
    vm.runInContext(fs.readFileSync(path.join(root,name),'utf8'),ctx)
  const phone=vm.runInContext('mobileRoom',ctx)
  const profile={id:123,username:'PhoneTest'}
  const song={setId:1,title:'Test song',artist:'Test artist'}
  const playing={song,time:4,duration:20,rate:1,preserve:true,playing:false,tone:0,hash:'a'.repeat(64)}
  let state,other,desktop,frame,mobile
  let allowed=false,permission=false
  const steps=[],picks=[]
  const beat=setInterval(()=>{
    const entries=Array.from({length:6},(_,i)=>({...song,setId:i+10}))
    mobile=phone.tick(phoneHosts?{...playing,upcoming:wire.page(entries,mobile?.requestedPage||0)}:null)
    if(mobile.pick)picks.push([mobile.pick.setId,mobile.pick.mapId])
    if(mobile.delta)steps.push(mobile.delta)
  },100)
  try{
    let code
    if(phoneHosts){
      phone.begin(profile,null)
      await until(()=>mobile?.state==='waiting')
      code=wire.parseCode(mobile.invite)
    }else code=wire.newCode()
    desktop=createLink({host:!phoneHosts,code,profile:{id:45,username:'DesktopTest'},
      peerFactory:(_,id)=>createRelay(!phoneHosts,code,id,Socket),
      change:(next,digits,member)=>{state=next;other=member},
      snapshot:()=>({...playing,upcoming:wire.page([{...song,setId:2}],0)}),
      canSkip:()=>permission,onSkip:d=>steps.push(d),onPick:(set,map)=>picks.push([set,map]),
      onFrame:(data,delay,canSkip)=>{frame=data;allowed=canSkip}})
    await desktop.start()
    if(!phoneHosts){
      await until(()=>state==='waiting')
      phone.begin(profile,wire.displayCode(code))
    }
    await until(()=>state===(phoneHosts?'pending':'request')&&mobile?.state===(phoneHosts?'request':'pending'))
    assert.equal(other.username,'PhoneTest')
    assert.equal(mobile.member.username,'DesktopTest')
    assert.ok(!frame&&!mobile.now)
    if(phoneHosts)phone.accept()
    else desktop.accept()
    const received=()=>phoneHosts?frame:mobile.now
    await until(()=>received()?.song?.setId===1)
    if(!phoneHosts)assert.equal(mobile.now.upcoming.items[0].setId,2)
    else {
      assert.equal(frame.upcoming.items[0].setId,10)
      desktop.requestPage(1)
      await until(()=>frame?.upcoming?.start===4)
      assert.equal(frame.upcoming.items[0].setId,14)
    }
    const guest=phoneHosts?desktop:phone
    const permit=on=>{if(phoneHosts)phone.permit(on);else{permission=on;desktop.pulse()}}
    const enabled=()=>phoneHosts?allowed:mobile.allowed
    assert.equal(guest.skip(1),false)
    assert.equal(guest.pick(123,456),false)
    permit(true)
    await until(enabled)
    assert.equal(guest.skip(4),false)
    assert.equal(guest.skip(1),true)
    await until(()=>steps.length===1)
    await wait(550)
    assert.equal(guest.skip(-1),true)
    await until(()=>steps.length===2)
    await wait(550)
    assert.equal(guest.pick('file:///track.mp3',456),false)
    assert.equal(guest.pick(123,456),true)
    await until(()=>picks.length===1)
    assert.deepEqual(picks,[[123,456]])
    permit(false)
    await until(()=>!enabled())
    assert.equal(guest.skip(1),false)
    assert.equal(guest.pick(123,456),false)
    assert.deepEqual(steps,[1,-1])
    playing.time=8
    playing.playing=true
    await until(()=>received()?.playing&&received().time>=8)
    playing.playing=false
    playing.time=12
    await until(()=>received()?.time===12&&!received().playing)
    console.log('PASS ·',phoneHosts?'Android JS → desktop':'desktop → Android JS','approval, username, playback, seek, pause')
  }finally{clearInterval(beat);desktop?.finish();phone.stop();await wait(450)}
}
async function test(){
  let server
  const online=process.argv.includes('--online')
  let Socket=WebSocket
  if(!online){
    const data=new Map()
    server=require('../../../gateway/relay.cjs').relay(()=>data)
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
    Socket=class extends WebSocket{constructor(){super('ws://127.0.0.1:'+server.address().port+'/api/room')}}
  }
  try{await run(Socket,false);await run(Socket,true)}
  finally{if(!online)server.close()}
}
test().catch(error=>{console.error(error);process.exitCode=1})
