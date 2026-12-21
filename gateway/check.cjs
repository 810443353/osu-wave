// Isolated loopback tests. Neither credentials nor audio leave this process.
const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {once}=require('node:events')
const {create}=require('./service.cjs')
const {relay}=require('./relay.cjs')

test('private catalog streams without Content-Length are bounded and checked against the saved digest',async()=>{
  const {storage,bundle}=require('./bundles.cjs')
  const {pack}=require('./catalog.cjs')
  const rows=pack([{setId:1,bytes:1024,title:'Пример',artist:'Test',hash:'a'.repeat(64)}])
  const data=await bundle(rows)
  let bytes=data.bytes,headers=new Headers()
  const files=storage({BLOB_STORE_ID:'store_example',WAVE_BLOB_ENABLED:'1'},{
    async get(path){
      const stream=new ReadableStream({start(c){
        c.enqueue(bytes.subarray(0,12));c.enqueue(bytes.subarray(12));c.close()
      }})
      return {statusCode:200,stream,headers,blob:{size:0,pathname:path,url:'https://demo.private.blob.vercel-storage.com/'+path}}
    }
  })
  const info={revision:'00000000-0000-4000-8000-000000000001',size:data.bytes.length,hash:data.hash}
  const {items}=await files.read(info)
  assert.deepEqual(items.map(([b,n])=>[b.toString('base64'),n]),rows)
  await assert.rejects(files.read({...info,hash:'b'.repeat(64)}),/corrupt object/)
  await assert.rejects(files.read({...info,size:4194305}),/invalid size/)
  bytes=data.bytes.subarray(0,-1)
  await assert.rejects(files.read(info),/corrupt object/)
  bytes=Buffer.concat([data.bytes,Buffer.alloc(1)])
  await assert.rejects(files.read(info),/oversize object/)
  headers=new Headers({'content-length':'0'})
  await assert.rejects(files.read(info),/invalid object/)
})

test('Blob needs explicit enablement, only accepts private revisions and never uploads to a supplied URL',async()=>{
  const {storage,bundle}=require('./bundles.cjs')
  const id='00000000-0000-4000-8000-000000000001'
  assert.equal(storage({BLOB_STORE_ID:'store_example'},{}).enabled,false)
  assert.equal(storage({WAVE_BLOB_ENABLED:'1'},{}).enabled,false)
  let calls=0
  const files=storage({BLOB_STORE_ID:'store_example',WAVE_BLOB_ENABLED:'1'},{
    async put(path,bytes,opt){
      calls++
      assert.equal(path,'catalog/v1/'+id+'.bin')
      assert.equal(opt.access,'private')
      assert.equal(opt.storeId,'store_example')
      assert.equal(opt.allowOverwrite,false)
      return {url:'https://demo.public.blob.vercel-storage.com/'+path,pathname:path}
    }
  })
  const data=await bundle([])
  await assert.rejects(files.upload('../other',data,null,true),/invalid revision/)
  assert.equal(calls,0)
  await assert.rejects(files.upload(id,data,null,true),/private store required/)
  assert.equal(calls,1)
})

test('Library burst keeps revision checks and deletes moving, releases slots after failures and expiry',async()=>{
  let now=1800000000000,started=0,open
  const stop=new Promise(resolve=>{open=resolve})
  const env={WAVE_LIBRARY_SECRET:'fixture'.repeat(6),WAVE_SUPABASE_URL:'https://testlibrary.supabase.co',WAVE_SUPABASE_SECRET:'sb_secret_test'}
  const gateway=require('./library.cjs').create({env,now:()=>now,request:async(url,options)=>{
    const data=JSON.parse(options.body)
    if(data.p_base)return new Response('S')
    if(data.p_action==='remove')return new Response('K')
    const n=++started
    await stop
    if(n===1)throw Error('offline')
    return new Response('J{}')
  }})
  async function call(id,method='GET',cached=false){
    const token=gateway.issue(id,method==='DELETE'?'pc':'android')
    const headers={authorization:'Bearer '+token,'x-wave-sync':'1'}
    if(cached)headers['x-wave-revision']='00000000-0000-0000-0000-000000000000'
    const res={setHeader(){},writeHead(s){this.status=s},end(){}}
    await gateway.handle({method,headers,socket:{remoteAddress:'sim-'+id}},res)
    return res.status
  }
  const pending=Array.from({length:6},(_,i)=>call(i+1))
  assert.equal(await call(7,'GET',true),204)
  assert.equal(await call(8,'DELETE'),204)
  assert.equal(started,4)
  now+=91*86400000
  open()
  assert.deepEqual(await Promise.all(pending),[502,404,404,404,401,401])
  assert.equal(started,4)
  assert.equal(await call(10),404)
})

test('Preview limits reject bursts before upstream, expire, and respect account-wide limits',async()=>{
  const {create}=require('./library.cjs')
  let time=1800000000000,calls=0,mode='S'
  const env={VERCEL:'1',WAVE_LIBRARY_SECRET:'fixture'.repeat(6),WAVE_SUPABASE_URL:'https://testlibrary.supabase.co',WAVE_SUPABASE_SECRET:'sb_secret_test'}
  const gateway=create({env,now:()=>time,request:async()=>{calls++;return new Response(mode)}})
  async function get(user,ip='192.0.2.1'){
    const res={setHeader(k,v){this[k]=v},writeHead(s){this.status=s},end(){}}
    await gateway.handle({method:'GET',headers:{'x-vercel-forwarded-for':ip,'x-wave-sync':'1',
      'x-wave-revision':'00000000-0000-0000-0000-000000000000',
      authorization:user?'Bearer '+gateway.issue(user,'android'):''}},res)
    return res
  }
  for(let i=0;i<30;i++)assert.equal((await get(7)).status,204)
  assert.equal((await get(7,'192.0.2.2')).status,429)
  assert.equal(calls,30)
  assert.equal((await get(8)).status,204)
  time+=60000
  assert.equal((await get(7)).status,204)
  mode='R'
  assert.equal((await get(7)).status,429)
  mode='D'
  const daily=await get(7)
  assert.equal(daily.status,429)
  assert.ok(+daily['Retry-After']>60)
  for(let i=0;i<180;i++)assert.equal((await get(null,'192.0.2.3')).status,401)
  assert.equal((await get(null,'192.0.2.3')).status,429)
  assert.equal(calls,34)
})

test('browser-only osu! login binds Android and PC returns to the initiating device',async t=>{
  const {create,callback}=require('./osu.cjs')
  const {sharedLogin}=require('../src/oauth.cjs')
  const {createHash}=require('node:crypto')
  let time=Date.now(),calls=0,revoked=0
  const env={OSUWAVE_OSU_CLIENT_ID:'123',OSUWAVE_OSU_CLIENT_SECRET:'fixture-not-a-real-secret'}
  async function request(url,opts){
    if(url.endsWith('/oauth/token')){
      calls++
      assert.equal(opts.body.get('redirect_uri'),callback)
      assert.equal(opts.body.get('code'),'test-code')
      return Response.json({access_token:'token-fixture'})
    }
    assert.equal(opts.headers.Authorization,'Bearer token-fixture')
    if(opts.method==='DELETE'){revoked++;return new Response('')}
    assert.equal(url,'https://osu.ppy.sh/api/v2/me')
    return Response.json({id:42,username:'Player',privateData:'hidden'})
  }
  const local='http://'+await run(t,http.createServer(create({env,request,now:()=>time})))+'/api/osu'
  const client=(url,options)=>{assert.equal(url,callback);return fetch(local,options)}
  const browser=async url=>{
    const u=new URL(url)
    assert.equal(u.origin+u.pathname,'https://osu.ppy.sh/oauth/authorize')
    assert.equal(u.searchParams.get('scope'),'identify')
    assert.equal(u.searchParams.get('redirect_uri'),callback)
    assert.ok(!url.includes(env.OSUWAVE_OSU_CLIENT_SECRET))
    const r=await fetch(local+'?code=test-code&state='+u.searchParams.get('state'),{redirect:'manual'})
    const target=new URL(r.headers.get('location'))
    assert.equal(target.origin,'http://127.0.0.1:42819')
    assert.ok((await fetch(target)).ok)
  }
  const expected={id:42,username:'Player'}
  assert.deepEqual(await sharedLogin(browser,AbortSignal.timeout(6000),null,client),expected)
  const post=payload=>fetch(local,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)})
  const verifier='a'.repeat(43),challenge=createHash('sha256').update(verifier).digest('base64url')
  const {state}=await (await post({action:'begin',platform:'android',challenge})).json()
  const back=s=>fetch(local+'?state='+s+'&code=test-code&redirect_uri=https://example.com',{redirect:'manual'})
  const reply=await back(state)
  assert.ok(reply.headers.get('location').startsWith('osuwave://oauth/callback?'))
  assert.equal((await back(state.replace('android','pc'))).status,400)
  const finish={action:'finish',code:'test-code',state,verifier}
  assert.equal((await post({...finish,verifier:'b'.repeat(43)})).status,400)
  assert.equal((await post({...finish,state:state+'a'})).status,400)
  assert.deepEqual(await (await post(finish)).json(),expected)
  time+=301000
  assert.equal((await back(state)).status,400)
  assert.equal((await post(finish)).status,400)
  assert.equal(calls,2)
  assert.equal(revoked,2)
})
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
test('paired encrypted playback survives a dropped socket across two relay instances',async t=>{
  const createPeer=require('../src/room-relay.js')
  const createLink=require('../src/room-link.js')
  const store=new Map(),cache=()=>({get:k=>store.get(k),set:(k,v)=>store.set(k,v)})
  const packets=[],sockets=[],states=[],frames=[]
  const code='ow2-'+require('node:crypto').randomBytes(16).toString('hex')
  const keep=async f=>{
    for(let i=0;i<130;i++){
      if(f())return
      await new Promise(resolve=>setTimeout(resolve,70))
    }
    assert.fail('timeout '+states)
  }
  const members=[]
  for(const i of [0,1]){
    const url='ws://'+await run(t,relay(cache))+'/api/room'
    class TestSocket extends WebSocket{
      constructor(){super(url);sockets[i]=this}
      send(data){packets.push(data);super.send(data)}
    }
    const link=createLink({host:i===0,code,profile:{id:i+1,username:'Demo '+i},peerFactory:(_,id)=>createPeer(i===0,code,id,TestSocket),
      change:s=>states[i]=s,onFrame:f=>frames.push(f),snapshot:()=>({song:null})})
    members.push(link)
    t.after(()=>link.finish())
    await link.start()
  }
  await keep(()=>states[0]==='request'&&states[1]==='pending')
  assert.equal(frames.length,0)
  members[0].accept()
  await keep(()=>frames.length>0)
  const previous=sockets[1]
  previous.close()
  await keep(()=>sockets[1]!==previous&&sockets[1].readyState===1)
  const n=frames.length
  await keep(()=>frames.length>n)
  assert.ok(packets.every(s=>!s.includes(code)&&!s.includes('challenge')&&!s.includes('song')))
  members[0].finish()
  await keep(()=>states[1]==='ended')
})
test('desktop tokens are opaque strings, independent of the API key format',async t=>{
  const env={OSUWAVE_LASTFM_KEY:'1'.repeat(32),OSUWAVE_LASTFM_SECRET:'2'.repeat(32)}
  let token
  const server=http.createServer(create({env,request:async()=>Response.json({token})}))
  const url='http://'+await run(t,server)+'/api/wave'
  const valid=['Qz7x'.repeat(8),'Test_-19']
  for(const sample of [...valid,'bad&token=other','a'.repeat(129),['12345678'],null]){
    token=sample
    const res=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({method:'auth.getToken',args:{}})})
    const data=await res.json()
    if(valid.includes(sample)){
      assert.equal(data.token,sample)
      assert.ok(data.grant)
    }else assert.deepEqual(data,{error:11})
  }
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
