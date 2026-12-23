const test=require('node:test')
const assert=require('node:assert/strict')
const {createApi}=require('../src/local-api.cjs')
const player=require('../sdk/player.cjs')
const {once,EventEmitter}=require('node:events')

function fixture(t){
  const media={artist:'Artist',title:'Song',cover:'private-path',volume:50,playing:true}
  const actions=[]
  const api=createApi(()=>media,(...args)=>actions.push(args))
  t.after(()=>api.stop())
  return {api,media,actions}
}

test('local API permissions, validation and command mapping',async t=>{
  const {api,actions}=fixture(t)
  const reader=await api.issue('Widget',false),owner=await api.issue('Remote',true)
  const remote=player(owner.key)
  const state=await remote.state()
  assert.equal(state.title,'Song')
  assert.equal('cover' in state,false)
  assert.equal('key' in api.list()[0],false)
  await assert.rejects(player(reader.key).command('next'),/403/)
  await assert.rejects(remote.command('volume',101),/400/)
  await assert.rejects(remote.command('window'),/400/)
  for(const name of ['toggle','previous','next','like'])await remote.command(name)
  await remote.command('volume',0)
  assert.deepEqual(actions,[['play',undefined],['prev',undefined],['next',undefined],['like',undefined],['volume',0]])
  const [port,token]=owner.key.split('.')
  const url='http://127.0.0.1:'+port+'/v1/state'
  assert.equal((await fetch(url)).status,401)
  assert.equal((await fetch(url,{headers:{Origin:'https://example.org',Authorization:'Bearer '+token}})).status,401)
  api.revoke(owner.id)
  await assert.rejects(remote.state(),/401/)
  assert.equal((await player(reader.key).state()).volume,50)
  api.revoke(reader.id)
  await assert.rejects(player(reader.key).state())
})

test('local API sends current state and changes, revocation disconnects a live widget',{timeout:5000},async t=>{
  const {api,media}=fixture(t)
  const reader=await api.issue('Widget',false)
  const bus=new EventEmitter()
  const initial=once(bus,'update')
  player(reader.key).subscribe(s=>bus.emit('update',s),()=>bus.emit('end'))
  assert.equal((await initial)[0].title,'Song')
  const next=once(bus,'update')
  media.title='Next'
  api.publish()
  assert.equal((await next)[0].title,'Next')
  const end=once(bus,'end')
  api.revoke(reader.id)
  await end
})

test('seek binds to an active source, projected progress stops at pause and end',async t=>{
  const {api,media,actions}=fixture(t)
  Object.assign(media,{trackId:'first',positionMs:2000,durationMs:8000,canSeek:true,sampledAt:1000,rate:1.5})
  const client=player((await api.issue('controls',true)).key)
  const projected=await client.state()
  assert.equal(projected.positionMs,8000)
  const state={...projected,positionMs:2000,sampledAt:1000}
  assert.equal(client.position(state,2000),3500)
  assert.equal(client.position({...state,rate:.75},2000),2750)
  assert.equal(client.position({...state,playing:false},9000),2000)
  assert.equal(client.position(state,9000),8000)
  for(const ms of [-1,8001,1.2,'12',null])await assert.rejects(client.seek('first',ms),/400/)
  await assert.rejects(client.command('seek',200),/400/)
  await client.seek('first',0)
  media.trackId='second'
  await assert.rejects(client.seek('first',200),/409/)
  media.guest=true
  await assert.rejects(client.seek('second',200),/409/)
  assert.deepEqual(actions,[['seek',{trackId:'first',positionMs:0}]])
})

test('artwork is authenticated, versioned and confined to the active cover',async t=>{
  const media={trackId:'A',audio:'private-path'}
  const api=createApi(()=>media,()=>{},s=>s.cover)
  t.after(()=>api.stop())
  const {key}=await api.issue('display')
  const client=player(key)
  await assert.rejects(client.command('play'),/403/)
  assert.equal(await client.artwork(),null)
  media.cover=require('node:url').pathToFileURL(require.resolve('../src/assets/catch-girl.png')).href
  const state=await client.state()
  assert.ok(!JSON.stringify(state).includes('private-path'))
  const art=await client.artwork()
  assert.equal(art.type,'image/png')
  assert.equal(art.version,state.artworkVersion)
  assert.deepEqual(await client.artwork(art.version),{unchanged:true})
  const [port,token]=key.split('.')
  const url='http://127.0.0.1:'+port+'/v1/artwork'
  assert.equal((await fetch(url)).status,401)
  assert.equal((await fetch(url+'?path=test',{headers:{Authorization:'Bearer '+token}})).status,404)
  media.trackId='B'
  assert.notEqual((await client.state()).artworkVersion,art.version)
  media.cover=require('node:url').pathToFileURL(__filename).href
  assert.equal(await client.artwork(),null)
})

test('in-flight cover cannot cross track changes or revocation',{timeout:5000},async t=>{
  const media={trackId:'A',cover:'image'}
  const bus=new EventEmitter()
  let finish
  const api=createApi(()=>media,()=>{},s=>s.cover,()=>new Promise(resolve=>{
    finish=resolve
    bus.emit('loading')
  }))
  t.after(()=>api.stop())
  const reader=await api.issue('display')
  await api.issue('second')
  const client=player(reader.key)
  for(const status of [409,401]){
    const started=once(bus,'loading')
    const result=assert.rejects(client.artwork(),new RegExp(status))
    await started
    if(status===409)media.trackId='B'
    else api.revoke(reader.id)
    finish(Buffer.from('ffd8ff','hex'))
    await result
  }
})

test('rejects malformed HTTP, untrusted hosts and WebSocket origins, invalidates keys on restart',{timeout:5000},async t=>{
  const {api}=fixture(t)
  const {key}=await api.issue('remote',true)
  const [port,token]=key.split('.')
  const headers={Authorization:'Bearer '+token}
  const base='127.0.0.1:'+port+'/v1/'
  const post=async(body,type='application/json')=>(await fetch('http://'+base+'command',{
    method:'POST',headers:{...headers,'Content-Type':type},body
  })).status
  assert.equal(await post('{'),400)
  assert.equal(await post('{}','text/plain'),415)
  assert.equal(await post('x'.repeat(1025)),413)
  const req=require('node:http').get('http://'+base+'state',{headers:{...headers,Host:'localhost'}})
  const [res]=await once(req,'response')
  res.resume()
  assert.equal(res.statusCode,401)
  const WS=require('ws')
  const socket=new WS('ws://'+base+'events',{headers,origin:'https://example.org'})
  await once(socket,'error')
  api.stop()
  const fresh=await api.issue('remote')
  assert.notEqual(fresh.key.split('.')[1],token)
  await assert.rejects(player(fresh.key.split('.')[0]+'.'+token).state(),/401/)
  assert.equal((await player(fresh.key).state()).title,'Song')
})
