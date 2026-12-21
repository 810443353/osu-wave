const test=require('node:test')
const assert=require('node:assert/strict')
const {EventEmitter}=require('node:events')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const rules=require('../src/room.js')
const createLink=require('../src/room-link.js')
test('a playlist shares all pages and keeps its order after guest choices, ordinary libraries remain private',()=>{
  const queue=require('../src/play-order.js')()
  const list=Array.from({length:11},(_,i)=>({audio:'file:///'+i,setId:i+1}))
  assert.equal(queue.choose(list[0]),list[0])
  queue.start(list,list[6])
  assert.deepEqual(queue.roomTracks(),[])
  assert.deepEqual(queue.roomTracks(true),list)
  queue.start(list,list[6],{kind:'playlist',name:'test'})
  assert.equal(queue.choose(list[1]),list[1])
  assert.deepEqual(queue.roomTracks(),list)
  assert.deepEqual(rules.page(queue.roomTracks(),2).items,list.slice(8))
  const extra={audio:'file:///extra',setId:12}
  assert.equal(queue.choose(extra),extra)
  assert.equal(queue.nextTrack(),list[2])
})
test('room downloads reject mismatched recordings, validate host charts and reuse verified audio',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'room-mirror-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const archive=path.join(dir,'fixture.osz'),data=Buffer.from('test music')
  require('../mobile/export-audio.cjs').writeZip(archive,[
    ['track.ogg',data],['map.osu',Buffer.from('AudioFilename: track.ogg\nBeatmapSetID:5\nBeatmapID:10\nTitle:Demo')]])
  const hash=require('node:crypto').createHash('sha256').update(data).digest('hex')
  let requests=0
  const mirror=require('../src/room-mirror.cjs').create(dir,async url=>{
    requests++
    assert.ok(url.endsWith('/5n'))
    return new Response(await fs.readFile(archive))
  })
  const ref={setId:5,mapId:10}
  assert.equal(await mirror.fetch({setId:'bad'}),undefined)
  assert.equal(requests,0)
  assert.equal(await mirror.fetch(ref,'0'.repeat(64)),undefined)
  assert.equal(await mirror.fetch({...ref,mapId:20}),undefined)
  assert.deepEqual(await fs.readdir(dir),['fixture.osz'])
  const result=await mirror.fetch(ref)
  assert.equal(result.title,'Demo')
  const before=requests
  assert.equal((await mirror.fetch(ref,hash)).audio,result.audio)
  assert.equal(requests,before)
  assert.deepEqual(await fs.readFile(new URL(result.audio)),data)
})
test('TURN overrides are local to a single room and relay-only excludes direct candidates',()=>{
  const config={iceServers:[{urls:'stun:example.org'},{urls:['turn:relay.example.org:3478']}]}
  const custom={url:'turns:my.example.org:443?transport=tcp',user:'sample',password:'private'}
  const normal=rules.ice(config)
  assert.equal(normal.iceTransportPolicy,'all')
  assert.deepEqual(normal.iceServers,[{urls:['stun:example.org']}])
  assert.equal(config.iceServers[1].urls.length,1)
  assert.equal(rules.ice(config,{only:true}),null)
  const relay=rules.ice(config,{...custom,only:true})
  assert.equal(relay.iceTransportPolicy,'relay')
  assert.deepEqual(relay.iceServers,[{urls:custom.url,username:'sample',credential:'private'}])
  for(const url of ['turns:host?transport=udp','https://example.org','turn:a@b','turn:x:99999','turn:x/path','']){
    assert.equal(rules.ice(config,{...custom,url}),null)
  }
})
const {create}=require('../src/room-file.cjs')
const code='ow1-'+'a'.repeat(32)
test('compact room codes round trip through clipboard, old invitations and both transports',()=>{
  for(const direct of [false,true]){
    const generated=rules.newCode(direct)
    const copy=rules.displayCode(generated)
    assert.ok(rules.validCode(generated))
    assert.equal(generated.slice(0,4),direct?'ow1-':'ow2-')
    assert.match(copy,/^(P-)?([A-HJ-NP-Z2-9]{4}-){3}[A-HJ-NP-Z2-9]{4}$/)
    for(const input of [copy,copy.toLowerCase(),copy.replaceAll('-',' '),copy.replaceAll('-',''),generated]){
      assert.equal(rules.parseCode(input),generated)
    }
  }
  assert.equal(rules.parseCode(code.toUpperCase()),code)
  assert.equal(rules.displayCode(code),code)
  for(const bad of [null,code+'-', 'ABCD-2345','ABCD-1234-EFGH-2345','ABCD-2345-IOAB-2345','https://foo.test']){
    assert.equal(rules.parseCode(bad),'')
  }
})
const song={setId:1,mapId:13,artist:'Test',title:'Song',audio:'file:///C:/private',cover:'/private'}
test('room picks resolve only local recordings, including grouped charts and unambiguous sets',()=>{
  const alt={...song,audio:'file:///other',mapId:8,charts:[{mapId:14},{setId:2,mapId:21}]}
  const list=[{...song,audio:'https://example.com'},{...song,source:'превью'},song,alt]
  for(const [setId,mapId,expected] of [[1,13,song],[1,14,alt],[2,21,alt],[2,0,alt],
    [1,0],[1,77],[0,13],[1,-1],[1,'13'],[1,'file:///other'],[3,21]]){
    assert.equal(rules.pickTrack(list,{setId,mapId}),expected)
  }
  assert.equal(rules.pickTrack(list.slice(0,2),song),undefined)
})
const state={seq:0,song,next:{...song,setId:2},time:20,duration:50,rate:1.5,preserve:true,
  tone:2,playing:true,hash:'9'.repeat(64),volume:.4,queue:[song],user:'private'}
const wait=n=>new Promise(r=>setTimeout(r,n))
async function until(fn,timeout=2000){
  const limit=Date.now()+timeout
  while(!fn()&&Date.now()<limit)await wait(10)
  assert.ok(fn())
}

test('Listen Together transmits only a strict allowlist, including the actual next recording',()=>{
  const data=rules.frame(state)
  assert.equal(data.next.setId,2)
  assert.deepEqual(Object.keys(data.song),['setId','mapId','artist','title'])
  assert.doesNotMatch(JSON.stringify(data),/private|volume|queue|user|file:/)
  for(const field of ['file:///C:/Users/Example','C:\\Users\\Me','/home/user','https://example.com','x\u202e']){
    assert.equal(rules.ref({...song,title:field}).title,'')
  }
  for(const bad of [{song:{setId:-1}},{hash:'fake'},{time:51},{rate:2.1},{tone:13},{tone:null},{preserve:'no'},{duration:Infinity},{playing:1}]){
    assert.equal(rules.frame({...state,...bad}),undefined)
  }
  assert.ok(rules.validCode(code))
  assert.ok(rules.validCode(code.replace('ow1-','ow2-')))
  for(const bad of [code+'x',code+'\n','file:///tmp','ow1-111',42])assert.ok(!rules.validCode(bad))
  assert.deepEqual(rules.frame({...state,song:null}),{song:null,seq:0})
})
test('manual queue pages share bounded map references, never paths, user data or remote links',()=>{
  const songs=Array.from({length:9},(_,i)=>({...song,setId:i+1,artist:'夢'.repeat(160),title:'星'.repeat(160)}))
  assert.equal(rules.page([],0),undefined)
  assert.equal(rules.page(songs,-1).start,0)
  assert.equal(rules.page(songs,88).start,8)
  const data=rules.frame({...state,song:songs[0],upcoming:rules.page(songs,1)})
  assert.deepEqual(data.upcoming.items.map(t=>t.setId),[5,6,7,8])
  const payload=JSON.stringify({type:'sync',frame:data})
  assert.doesNotMatch(payload,/private|file:|cover|audio/)
  assert.ok(payload.length<4096&&Buffer.byteLength(payload)<5900)
  for(const invalid of [{start:-4},{start:12},{start:.5},{total:0},{total:'9'},{items:songs},{items:[song,{},song,song]}]){
    const bad=rules.frame({...state,upcoming:{...data.upcoming,...invalid}})
    assert.ok(!bad.upcoming&&bad.song)
  }
})
test('latency compensation follows the host clock, rate, pause and song limits',()=>{
  assert.equal(rules.position(state,200),20.3)
  assert.equal(rules.position(state,-50),20)
  assert.equal(rules.position({...state,playing:false},5000),20)
  assert.equal(rules.position(state,90000),50)
})
test('one delayed relay reply cannot undo a seek or distort the next clock estimate',()=>{
  const clock=createLink.roomClock()
  const pulse={...state,rate:1,time:41,seq:0}
  const tick={...pulse,seq:1}
  clock({...tick,time:10},1000,90)
  clock({...tick,time:11},2000,90)
  assert.equal(clock(pulse,3000).frame.time,41)
  const late=clock({...tick,time:41.2},4000,850)
  assert.equal(late.latency,90)
  assert.equal(late.frame.time,42)
  assert.equal(clock({...tick,time:43},5000,90).frame.time,43)
  assert.equal(clock({...tick,time:43.4},6000,90).frame.time,44)
  assert.equal(clock({...tick,time:44.4},7000,90).frame.time,44.4)
  assert.equal(clock({...pulse,time:44.8},8000).frame.time,44.8)
  assert.equal(clock({...tick,time:45.1,playing:false},8800,90).frame.time,45.1)
  assert.equal(clock({...tick,time:45.1,playing:true},9800,90).frame.time,45.1)
})
test('matching prefers exact map and alternate sets, never previews or remote URLs',()=>{
  const list=[{...song,mapId:4,setId:7},{...song,mapId:5},song,{...song,source:'превью'},
    {...song,audio:'https://example.com'},{...song,title:'Remix',mapId:8,setId:9}]
  assert.deepEqual(rules.candidates(list,song).map(t=>t.mapId),[13,5,4])
  assert.equal(rules.candidates([],song).length,0)
})
test('only approved library files can be fingerprinted and mismatched versions are distinct',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wave-room-'))
  const files=['stable','lazer','cut'].map(file=>path.join(dir,file))
  t.after(async()=>{for(const file of files)await fs.unlink(file);await fs.rmdir(dir)})
  await Promise.all(files.map((file,i)=>fs.writeFile(file,i===2?'short version':'full version')))
  const [a,b,c]=files.map(file=>pathToFileURL(file).href)
  const allow=new Set([a,b,c])
  const digest=create(()=>allow)
  assert.ok(rules.hash(await digest(a)))
  assert.equal(await digest(a),await digest(b))
  assert.notEqual(await digest(b),await digest(c))
  await fs.writeFile(files[1],'replacement')
  assert.notEqual(await digest(a),await digest(b))
  allow.delete(a)
  assert.equal(await digest(a),undefined)
  assert.equal(await digest('https://example.com'),undefined)
})

function fixture(t,otherCode=code){
  const peers=new Map(),events=[[],[]],frames=[],packets=[]
  let wire
  const factory=id=>{
    const peer=Object.assign(new EventEmitter(),{open:true,destroy(){peers.delete(id)}})
    peers.set(id,peer)
    setImmediate(()=>peer.emit('open',id))
    peer.connect=(target,options)=>{
      const host=peers.get(target)
      if(!host)throw Error('Missing host')
      function conn(){
        return Object.assign(new EventEmitter(),options,{open:true,
          send(data){
            packets.push(data)
            setImmediate(()=>{if(this.other.open)this.other.emit('data',data)})
          },
          close(){
            if(!this.open)return
            this.open=this.other.open=false
            this.emit('close')
            this.other.emit('close')
          }})
      }
      const a=conn(),b=conn()
      a.other=b;b.other=a
      wire=a
      setImmediate(()=>{host.emit('connection',b);a.emit('open');b.emit('open')})
      return a
    }
    return peer
  }
  const [owner,listener]=[0,1].map(i=>createLink({host:i===0,code:i?otherCode:code,peerFactory:factory,
    profile:{id:i+1,username:i?'Guest':'Host',token:'private'},snapshot:()=>state,
    onFrame:s=>frames.push(s),change:(name,digits,member)=>events[i].push([name,digits,member])}))
  t.after(()=>{owner.finish();listener.finish()})
  return {owner,listener,events,frames,packets,drop:()=>wire.close(),status:i=>events[i].at(-1)?.[0]}
}
test('room sign-in requires a valid profile and only uses the osu! ID and name',()=>{
  for(const profile of [null,{}, {id:0,username:'A'}, {id:1,username:' '},{id:1,username:'<img>'}]){
    assert.throws(()=>createLink({host:true,code,profile}),/Sign in/)
  }
})
test('approval gates state, temporary disconnect recovers the same listener, room ends on exit',async t=>{
  const f=fixture(t)
  await f.owner.start()
  await f.listener.start()
  await until(()=>f.status(1)==='pending')
  assert.equal(f.status(0),'request')
  assert.equal(f.events[0].at(-1)[1],f.events[1].at(-1)[1])
  assert.deepEqual(f.events[0].at(-1)[2],{id:2,username:'Guest'})
  assert.deepEqual(f.events[1].at(-1)[2],{id:1,username:'Host'})
  f.owner.pulse()
  assert.equal(f.frames.length,0)
  assert.doesNotMatch(JSON.stringify(f.packets),/Song|private|ow1-/)
  f.owner.accept()
  await until(()=>f.frames.length)
  assert.equal(f.status(1),'live')
  assert.equal(f.frames[0].song.title,'Song')
  f.drop()
  assert.equal(f.status(1),'reconnecting')
  await until(()=>f.frames.length>1&&f.status(0)==='live'&&f.status(1)==='live',5200)
  f.owner.finish()
  await until(()=>f.status(1)==='ended')
})
test('a refused request receives no playback state and the host can still invite',async t=>{
  const f=fixture(t)
  await f.owner.start()
  await f.listener.start()
  await until(()=>f.status(1)==='pending')
  f.owner.reject()
  assert.equal(f.status(0),'waiting')
  assert.equal(f.frames.length,0)
})
