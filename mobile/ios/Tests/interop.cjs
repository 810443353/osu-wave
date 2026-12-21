// Real Swift WebSocket client ↔ shipping JS, in both directions. Local by default.
const live = process.argv.includes('--live-room')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const fs=require('node:fs'),vm=require('node:vm')
const assert=require('node:assert/strict')
const rules=require('../../../src/room.js')
const createLink=require('../../../src/room-link.js')
const createRelay=require('../../../src/room-relay.js')
const delay=n=>new Promise(r=>setTimeout(r,n))

async function run(url,iosHosts,android){
  const code=rules.newCode(),member={id:12,username:'Test_User'}
  let proc,output='',status,frame,allowed=false,permit=false,steps=0,picks=0,timer,androidState
  const active={song:{setId:2,mapId:0,title:'空',artist:'Wave'},hash:'a'.repeat(64),playing:false,
    time:4,duration:50,rate:1,preserve:true,tone:0}
  const Socket=class extends WebSocket {constructor(){super(url)}}
  const until=async fn=>{
    for(let i=0;i<140;i++){
      if(fn())return
      if(proc?.exitCode!=null)throw Error('Swift exit '+proc.exitCode+' '+output)
      await delay(80)
    }
    throw Error('Timeout '+fn+' '+status+' '+output)
  }
  let link,invite=rules.displayCode(code)
  function startPhone(){
    proc=spawn('./out/interop',[iosHosts?'host':'guest',url,invite,...(live?['--live-room']:[])],{stdio:['ignore','pipe','inherit']})
    proc.stdout.on('data',v=>{output+=v})
  }
  if(android){
    const ctx=vm.createContext({crypto,performance,TextEncoder,TextDecoder,WebSocket:Socket,setTimeout,clearTimeout,
      setInterval,clearInterval,btoa,atob,queueMicrotask})
    for(const name of ['../../src/room.js','../../src/room-link.js','../../src/room-relay.js','../android/room-client.js'])
      vm.runInContext(fs.readFileSync(name,'utf8'),ctx)
    link=vm.runInContext('mobileRoom',ctx)
    timer=setInterval(()=>{
      androidState=link.tick(iosHosts?null:active)
      status=androidState.state
      if(androidState.delta){assert.equal(androidState.delta,-1);steps++}
      if(androidState.pick){assert.equal(androidState.pick.setId,3);assert.equal(androidState.pick.mapId,4);picks++}
      frame=androidState.now
      allowed=androidState.allowed
    },100)
  }else{
    link=createLink({host:!iosHosts,code,profile:member,
      peerFactory:(_,id)=>createRelay(!iosHosts,code,id,Socket),
      change:value=>{status=value},snapshot:()=>active, canSkip:()=>permit,
      onPick:(set,map)=>{assert.equal(set,3);assert.equal(map,4);picks++},
      onSkip:d=>{assert.equal(d,-1);steps++},
      onFrame:(v,lag,p)=>{frame=v;allowed=p}})
  }
  try{
    if(iosHosts)startPhone()
    if(android)link.begin(member,iosHosts?invite:null)
    else await link.start()
    if(!iosHosts){
      await until(()=>status==='waiting')
      if(android)invite=androidState.invite
      startPhone()
      await until(()=>status==='request')
      assert.equal(output,'')
      link.accept()
      await until(()=>output.includes('received'))
      permit=true
      if(android)link.permit(true)
      else link.pulse()
      await until(()=>steps===1)
      assert.equal(picks,1)
      permit=false
      active.playing=true
      active.time=10
      if(android)link.permit(false)
      else link.pulse()
      await until(()=>output.includes('finished'))
    }else{
      await until(()=>frame?.time===4&&allowed)
      assert.equal(frame.song.title,'空')
      assert.equal(link.pick(3,4),true)
      await until(()=>output.includes('picked'))
      await delay(800)
      assert.equal(link.skip(1),true)
      await until(()=>frame?.playing&&!allowed&&frame.time>=10)
      assert.equal(link.skip(1),false)
      assert.equal(link.pick(3,4),false)
    }
    const exited=once(proc,'exit')
    if(android)link.stop()
    else link.finish()
    const [exit]=await exited
    assert.equal(exit,0)
    console.log('PASS',android?'Android':'desktop',iosHosts?'← iOS':'→ iOS')
  }finally{clearInterval(timer);if(proc?.exitCode==null)proc?.kill();if(android)link.stop();else link.finish()}
}
async function main(){
  if(live){
    for(const android of [false,true])for(const host of [false,true])
      await run('wss://connect.osuwave.app/api/room',host,android)
    return
  }
  const server=require('../../../gateway/relay.cjs').relay()
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  try{
    for(const android of [false,true])for(const host of [false,true])
      await run('ws://127.0.0.1:'+server.address().port+'/api/room',host,android)
  }finally{server.close()}
}
main().catch(e=>{console.error(e);process.exit(1)})
