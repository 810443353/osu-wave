const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {once}=require('node:events')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {create}=require('../src/lastfm.cjs')
const service=require('../gateway/service.cjs')
test('last.fm shared sign-in has no client API secret, scopes sessions and survives restart',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wave-auth-'))
  const key='1'.repeat(32),secret='2'.repeat(32),token='x9Za'.repeat(8),sk='z'.repeat(32)
  const env={OSUWAVE_LASTFM_KEY:key,OSUWAVE_LASTFM_SECRET:secret}
  const actions=[]
  let approval=false,opened,client
  const now=()=>1000000
  const server=http.createServer(service.create({env,now,request:async(url,opt)=>{
    const params=opt.body||new URL(url).searchParams
    actions.push(params.get('method'))
    if(actions.at(-1)==='auth.getToken')return Response.json({token})
    if(actions.at(-1)==='auth.getSession')return Response.json(approval?{session:{name:'demo',key:sk}}:{error:14})
    assert.equal(params.get('sk'),sk)
    return Response.json({scrobbles:{'@attr':{accepted:1,ignored:0}}})
  }}))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(async()=>{client?.stop();server.close();await fs.rm(dir,{recursive:true,force:true})})
  const options={dir,env:{},now,storage:{isEncryptionAvailable:()=>true,getSelectedStorageBackend:()=>'kwallet6',
    encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()},sharedAccess:true,open:url=>{opened=url},
    request:async(url,opt)=>{
      assert.equal(url,'https://connect.osuwave.app/api/wave')
      assert.equal(opt.redirect,'error')
      assert.ok(!opt.body.includes(secret)&&!opt.body.includes(sk))
      return fetch('http://127.0.0.1:'+server.address().port+'/api/wave',opt)
    }}
  client=create(options)
  const call=(...args)=>client.handle(...args)
  assert.ok((await call('status')).shared)
  assert.ok((await call('personal',true)).setup)
  await call('personal',false)
  const session=await call('connect')
  assert.ok(session.pending&&!session.setup&&!session.canSwitch)
  assert.equal(opened,'https://www.last.fm/api/auth/?api_key='+key+'&token='+token)
  assert.equal((await call('confirm')).failure,'approve')
  approval=true
  const linked=await call('confirm')
  assert.ok(linked.name==='demo'&&!linked.live&&!linked.save&&linked.shared)
  const file=await fs.readFile(path.join(dir,'lastfm.bin'),'utf8')
  for(const value of [secret,sk,token])assert.ok(!file.includes(value))
  client.stop()
  client=create(options)
  assert.equal((await call('status')).name,'demo')
  await call('live',true)
  const row={artist:'Test',track:'Title',timestamp:999900,duration:75}
  await call('now',row)
  await call('save',true)
  await call('scrobble',row)
  for(let i=0;i<100&&(await call('status')).queued;i++)await new Promise(r=>setTimeout(r,20))
  assert.equal((await call('status')).queued,0)
  assert.deepEqual(actions,['auth.getToken','auth.getSession','auth.getSession','track.updateNowPlaying','track.scrobble'])
  assert.ok((await call('disconnect')).canSwitch)
  assert.deepEqual(await fs.readdir(dir),[])
})
test('only the Preview 49 alias can migrate a shared session to connect.osuwave.app',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wave-alias-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  const file=path.join(dir,'lastfm.bin')
  const options={dir,env:{},sharedAccess:true,storage:{isEncryptionAvailable:()=>true,
    getSelectedStorageBackend:()=>'kwallet6',encryptString:s=>Buffer.from(s),decryptString:b=>b.toString()}}
  for(const gateway of ['https://osu-wave-connect.vercel.app.evil.invalid/api/wave','https://osu-wave-connect.vercel.app/api/wave']){
    const saved={client:'1'.repeat(32),gateway,name:'guest',sk:'sealed',live:true,save:false,queue:[]}
    await fs.writeFile(file,JSON.stringify(saved))
    const client=create(options)
    const state=await client.handle('status')
    if(gateway.includes('.invalid'))assert.equal(state.name,'')
    else{
      assert.equal(state.name,'guest')
      assert.ok(state.shared&&state.live&&!state.save)
      await client.handle('live',false)
      assert.equal(JSON.parse(await fs.readFile(file,'utf8')).gateway,'https://connect.osuwave.app/api/wave')
    }
    client.stop()
  }
})
test('unconfigured shared sign-in never opens a browser and offers a direct path',async()=>{
  let opened=false
  const client=create({env:{},dir:'.',storage:{isEncryptionAvailable:()=>false},sharedAccess:true,
    open:()=>{opened=true},request:async()=>Response.json({error:10})})
  const failed=await client.handle('connect')
  assert.ok(!opened&&failed.canSwitch&&failed.failure==='unconfigured')
  assert.ok((await client.handle('personal',true)).setup)
})
