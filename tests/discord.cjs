const test=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const {activityFor,createPresence,ipcPath}=require('../src/discord.cjs')
const song={title:'Humble Mumble',artist:'Outkast',duration:291,position:24,speed:'dt'}
const client='123456789012345678'
const delay=n=>new Promise(resolve=>setTimeout(resolve,n))

test('Discord listening activity shares only metadata and adjusts progress for mods',()=>{
  const now=1000000
  for(const [speed,rate] of [['dt',1.5],['nc',1.5],['ht',.75],['dc',.75],['nm',1]]){
    const value=activityFor({...song,speed,audio:'file:///secret',cover:'file:///cover',user:'private'},now)
    assert.deepEqual(value,{
      type:2,status_display_type:2,details:'Humble Mumble',
      state:speed==='nm'?'Outkast':'Outkast · '+speed.toUpperCase(),
      timestamps:{start:now-24000/rate,end:now+267000/rate}
    })
  }
})
test('Discord shows the custom rate and scales timestamps without trusting arbitrary labels',()=>{
  const track={...song,speed:'custom',rate:1.38,position:13.8,duration:138}
  const activity=activityFor(track,100000)
  assert.equal(activity.state,'Outkast · 1.38×')
  assert.deepEqual(activity.timestamps,{start:90000,end:190000})
  assert.equal(activityFor({...track,rate:'1.38 or anything'}).state,'Outkast')
})
test('Discord only uses public osu! cover URLs made from a positive numeric beatmap set ID',()=>{
  const track={...song,cover:'file:///C:/Users/private.jpg',mapId:8,assets:{large_image:'https://example.com'}}
  for(const setId of [undefined,null,0,-1,'1','1/../../',Infinity,1.5,Number.MAX_SAFE_INTEGER+1]){
    assert.equal(activityFor({...track,setId}).assets,undefined)
    assert.equal(activityFor({...track,setId}).buttons,undefined)
  }
  const a=activityFor({...track,setId:295647})
  assert.deepEqual(a.assets,{large_image:'https://assets.ppy.sh/beatmaps/295647/covers/list@2x.jpg'})
  assert.deepEqual(a.buttons,[{label:'Open beatmap',url:'https://osu.ppy.sh/beatmapsets/295647'}])
  assert.doesNotMatch(JSON.stringify(a),/private|example|file:|mapId|setId/)
})
test('Discord activity never sends invalid durations, file URLs or unbounded fields',()=>{
  assert.equal(activityFor(null),null)
  assert.equal(activityFor({title:'file:///C:/Users/Example'}),null)
  assert.equal(activityFor({title:'C:\\Music\\song.mp3'}),null)
  const value=activityFor({...song,title:'a'.repeat(127)+'🎵',artist:'x'.repeat(150),duration:Infinity})
  assert.equal(value.details,'a'.repeat(127))
  assert.equal(value.state.length,128)
  assert.ok(value.state.endsWith(' · DT'))
  assert.ok(!value.timestamps)
  assert.equal(activityFor({title:'  a\nb ',artist:'',speed:'other'}).details,'a b')
})
function frame(op,data){
  const body=Buffer.from(JSON.stringify(data))
  const header=Buffer.alloc(8)
  header.writeUInt32LE(op)
  header.writeUInt32LE(body.length,4)
  return Buffer.concat([header,body])
}
function harness(t,options={}){
  const sockets=[],states=[]
  function connect({path}){
    const socket=new EventEmitter()
    socket.path=path
    socket.sent=[]
    socket.writable=true
    socket.write=b=>{
      assert.equal(b.readUInt32LE(4),b.length-8)
      socket.sent.push([b.readUInt32LE(),JSON.parse(b.subarray(8).toString())])
    }
    socket.destroy=()=>{socket.writable=false;socket.emit('close')}
    socket.end=b=>{socket.write(b);socket.destroy()}
    socket.unref=()=>{}
    socket.ready=()=>{socket.emit('connect');socket.emit('data',frame(1,{evt:'READY'}))}
    socket.ack=()=>socket.emit('data',frame(1,{cmd:'SET_ACTIVITY',nonce:socket.sent.at(-1)[1].nonce}))
    sockets.push(socket)
    return socket
  }
  const rpc=createPresence(client,s=>states.push(s),{connect,debounceMs:0,...options})
  t.after(()=>rpc.stop())
  return {rpc,sockets,states}
}
test('one-time Discord Join is opt-in, subscribes while paused and rejects non-room data',async t=>{
  const joins=[],room='ow1-'+'a'.repeat(32)
  const {rpc,sockets}=harness(t,{onJoin:id=>joins.push(id)})
  rpc.update(null,true)
  const s=sockets[0]
  s.ready()
  await delay(15)
  assert.equal(s.sent[1][1].cmd,'SUBSCRIBE')
  assert.equal(s.sent[1][1].evt,'ACTIVITY_JOIN')
  assert.equal(s.sent.length,2)
  for(const secret of ['http://example.org','file:///audio',room+'/x',room])
    s.emit('data',frame(1,{cmd:'DISPATCH',evt:'ACTIVITY_JOIN',data:{secret}}))
  assert.deepEqual(joins,[room])
  rpc.update({...song,setId:1,room},true)
  await delay(15)
  const activity=s.sent.at(-1)[1].args.activity
  assert.deepEqual(activity.secrets,{join:room})
  assert.deepEqual(activity.party.size,[1,2])
  assert.ok(!activity.buttons&&!activity.party.id.includes(room))
  s.ack()
  rpc.update(null,true)
  await delay(15)
  assert.equal(s.sent.at(-1)[1].args.activity,null)
  s.ack()
  rpc.update(null,false)
  assert.equal(s.writable,false)
  assert.ok(!activityFor({...song,room:'not a code'}).secrets)
})
test('unsupported Discord Join does not break ordinary listening presence',async t=>{
  const {rpc,sockets}=harness(t,{onJoin:()=>{}})
  rpc.update({...song,room:'ow1-'+'f'.repeat(32)},true)
  const s=sockets[0]
  s.ready()
  s.emit('data',frame(1,{cmd:'SUBSCRIBE',evt:'ERROR',nonce:s.sent.at(-1)[1].nonce}))
  await delay(15)
  s.emit('data',frame(1,{cmd:'SET_ACTIVITY',evt:'ERROR',nonce:s.sent.at(-1)[1].nonce}))
  await delay(15)
  assert.equal(s.writable,true)
  assert.deepEqual(s.sent.at(-1)[1].args.activity.details,song.title)
  assert.ok(!s.sent.at(-1)[1].args.activity.secrets)
})
test('Discord IPC waits for READY, reads split frames and PING, removes activity on pause',async t=>{
  const {rpc,sockets,states}=harness(t)
  assert.equal(sockets.length,0)
  rpc.update(song)
  const s=sockets[0]
  assert.ok(s.path.endsWith('discord-ipc-0'))
  s.emit('connect')
  assert.deepEqual(s.sent,[[0,{v:1,client_id:client}]])
  const ready=frame(1,{evt:'READY',data:{user:{username:'not retained'}}})
  s.emit('data',ready.subarray(0,5))
  assert.equal(s.sent.length,1)
  s.emit('data',Buffer.concat([ready.subarray(5),frame(3,{ping:3})]))
  await delay(15)
  assert.deepEqual(s.sent[1],[4,{ping:3}])
  assert.equal(s.sent[2][1].cmd,'SET_ACTIVITY')
  assert.equal(s.sent[2][1].args.pid,process.pid)
  assert.equal(s.sent[2][1].args.activity.details,song.title)
  assert.equal(states.at(-1),'connecting')
  s.ack()
  assert.equal(states.at(-1),'connected')
  rpc.update(null)
  assert.equal(states.at(-1),'idle')
  assert.equal(s.sent.at(-1)[1].args.activity,null)
  assert.equal(s.writable,false)
})
test('Discord IPC coalesces rapid track changes and replays the latest track on reconnect',async t=>{
  const {rpc,sockets,states}=harness(t,{retryMs:10})
  rpc.update(song)
  sockets[0].emit('error',new Error('not found'))
  assert.ok(sockets[1].path.endsWith('discord-ipc-1'))
  const s=sockets[1]
  s.ready()
  await delay(10)
  rpc.update({...song,title:'skipped'})
  rpc.update({...song,title:'current',position:70})
  s.ack()
  await delay(10)
  assert.equal(s.sent.length,3)
  assert.equal(s.sent.at(-1)[1].args.activity.details,'current')
  s.ack()
  s.destroy()
  assert.equal(states.at(-1),'offline')
  await delay(25)
  const next=sockets[2]
  next.ready()
  await delay(10)
  assert.equal(next.sent.at(-1)[1].args.activity.details,'current')
  next.ack()
  assert.equal(states.at(-1),'connected')
  rpc.stop()
  await delay(25)
  assert.equal(sockets.length,3)
})
test('Discord uses the platform IPC path and excludes Unix file paths',()=>{
  assert.equal(ipcPath(1,'win32',{}),'\\\\?\\pipe\\discord-ipc-1')
  assert.equal(ipcPath(0,'linux',{XDG_RUNTIME_DIR:'/run/user/5',TMPDIR:'/tmp'}),'/run/user/5/discord-ipc-0')
  assert.equal(ipcPath(0,'darwin',{TMPDIR:'/tmp/foo/'}),'/tmp/foo/discord-ipc-0')
  assert.equal(ipcPath(0,'linux',{}),'/tmp/discord-ipc-0')
  assert.equal(activityFor({title:'/home/user/track'}),null)
})
test('Discord retries without the button when the client cannot accept it',async t=>{
  const {rpc,sockets,states}=harness(t)
  rpc.update({...song,setId:1})
  const s=sockets[0]
  s.ready()
  await delay(15)
  const first=s.sent.at(-1)[1]
  s.emit('data',frame(1,{cmd:'SET_ACTIVITY',nonce:first.nonce,evt:'ERROR'}))
  await delay(15)
  const {buttons,...old}=first.args.activity
  assert.ok(buttons)
  assert.deepEqual(s.sent.at(-1)[1].args.activity,old)
  s.ack()
  assert.equal(states.at(-1),'connected')
})
test('Discord falls back to the app icon on a cover error, preserving playback and subsequent covers',async t=>{
  const {rpc,sockets,states}=harness(t)
  const track={...song,setId:295647}
  rpc.update(track)
  const s=sockets[0]
  s.ready()
  await delay(15)
  const first=s.sent.at(-1)[1]
  assert.ok(first.args.activity.assets)
  s.emit('data',frame(1,{cmd:'SET_ACTIVITY',nonce:first.nonce,evt:'ERROR',data:{code:4000,message:'invalid image'}}))
  await delay(15)
  const {assets,...textOnly}=first.args.activity
  assert.deepEqual(s.sent.at(-1)[1].args.activity,textOnly)
  s.ack()
  assert.equal(states.at(-1),'connected')
  rpc.update({...track,speed:'ht'})
  await delay(15)
  assert.equal(s.sent.at(-1)[1].args.activity.assets,undefined)
  s.ack()
  rpc.update({...song,setId:2658342})
  await delay(15)
  assert.match(s.sent.at(-1)[1].args.activity.assets.large_image,/\/2658342\//)
  s.ack()
  rpc.update(song)
  await delay(15)
  assert.equal(s.sent.at(-1)[1].args.activity.assets,undefined)
})
test('A rejected previous cover does not replace a newly selected track',async t=>{
  const {rpc,sockets}=harness(t)
  rpc.update({...song,setId:1})
  const s=sockets[0]
  s.ready()
  await delay(15)
  const first=s.sent.at(-1)[1]
  rpc.update({...song,setId:2,title:'next'})
  s.emit('data',frame(1,{cmd:'SET_ACTIVITY',nonce:first.nonce,evt:'ERROR'}))
  await delay(15)
  const value=s.sent.at(-1)[1].args.activity
  assert.equal(value.details,'next')
  assert.match(value.assets.large_image,/\/2\//)
})
test('Discord IPC handles missing Discord, oversized frames and cancelled retries',async t=>{
  const {rpc,sockets,states}=harness(t,{retryMs:10})
  rpc.update(song)
  for(let i=0;i<10;i++)sockets[i].emit('error',new Error('missing'))
  assert.equal(states.at(-1),'offline')
  await delay(20)
  sockets[10].emit('data',Buffer.alloc(8,255))
  assert.equal(states.at(-1),'error')
  rpc.stop()
  await delay(25)
  assert.equal(sockets.length,11)
  assert.equal(states.at(-1),'idle')
})
