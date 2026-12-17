// Isolated loopback tests. Neither credentials nor audio leave this process.
const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {once}=require('node:events')
const {create}=require('./service.cjs')
const {relay}=require('./relay.cjs')
async function run(t,server){
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  return '127.0.0.1:'+server.address().port
}
test('relay forwards opaque packets across separate function instances',async t=>{
  const data=new Map(),cache=()=>({get:k=>data.get(k),set:(k,v)=>data.set(k,v)})
  const sockets=[]
  t.after(()=>sockets.forEach(s=>s.close()))
  const room=':ow-'+'b'.repeat(40)
  for(const role of ['h','g']){
    const s=new WebSocket('ws://'+await run(t,relay(cache))+'/api/room')
    sockets.push(s)
    await once(s,'open')
    s.send(role+room)
    assert.equal((await once(s,'message'))[0].data,'ready')
  }
  for(const i of [1,0]){
    const received=once(sockets[1-i],'message',{signal:AbortSignal.timeout(3500)})
    sockets[i].send('a'.repeat(128))
    assert.equal((await received)[0].data,'a'.repeat(128))
  }
  sockets[1].send('file:///not-allowed')
  assert.equal((await once(sockets[1],'close'))[0].code,1008)
})
test('authorized sessions can only call approved methods, scoped to one registered app',async t=>{
  const key='1'.repeat(32),secret='2'.repeat(32),token='3'.repeat(32),sk='z'.repeat(32)
  let time=1000000,calls=0
  const env={OSUWAVE_LASTFM_KEY:key,OSUWAVE_LASTFM_SECRET:secret}
  const handler=create({env,now:()=>time,request:async(url,options)=>{
    calls++
    const q=options.body||new URL(url).searchParams
    assert.equal(q.get('api_key'),key)
    assert.match(q.get('api_sig'),/^[a-f0-9]{32}$/)
    if(q.get('method')==='auth.getToken')return Response.json({token})
    if(q.get('method')==='auth.getSession'){
      assert.equal(q.get('token'),token)
      return Response.json({session:{name:'demo',key:sk}})
    }
    assert.equal(q.get('sk'),sk)
    return Response.json({scrobbles:{'@attr':{accepted:1,ignored:0}}})
  }})
  const url='http://'+await run(t,http.createServer(handler))+'/api/wave'
  const call=async(method,args={})=>{
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({method,args})})
    assert.equal(res.headers.get('cache-control'),'no-store')
    const content=await res.text()
    assert.ok(!content.includes(secret)&&!content.includes(sk))
    return JSON.parse(content)
  }
  const {client,grant}=await call('auth.getToken')
  assert.equal(client,key)
  assert.equal((await call('auth.getSession',{token})).error,6)
  assert.equal((await call('auth.getSession',{grant:'Zz'+grant})).error,15)
  const {session}=await call('auth.getSession',{grant})
  assert.equal(session.name,'demo')
  const row={sk:session.key,artist:'Test',track:'Track',duration:120,timestamp:time}
  assert.equal((await call('track.scrobble',row)).scrobbles['@attr'].accepted,1)
  assert.equal((await call('track.scrobble',{...row,sk:grant})).error,9)
  assert.equal((await call('track.scrobble',{...row,track:'file:///private'})).error,6)
  assert.equal((await call('track.scrobble',{...row,extra:1})).error,6)
  assert.equal((await call('user.getInfo')).error,6)
  time+=3601
  assert.equal((await call('auth.getSession',{grant})).error,15)
  assert.equal(calls,3)
})
