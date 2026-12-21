const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {pathToFileURL}=require('node:url')
const cloud=require('../src/cloud-library.cjs')
const {create}=require('../gateway/library.cjs')
const env={WAVE_LIBRARY_SECRET:'test'.repeat(10),WAVE_SUPABASE_URL:'https://testlibrary.supabase.co',WAVE_SUPABASE_SECRET:'sb_secret_test'}
test('Preview library: indexed maps only, mobile read-only, scoped sessions, delete and expiry',async t=>{
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wavecloud-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const folder=path.join(dir,'Songs','Song')
  fs.mkdirSync(folder,{recursive:true})
  const bytes='[General]\nAudioFilename: test.mp3\n[Metadata]\nTitle:Тест\nArtist:Wave\nBeatmapSetID:22\nBeatmapID:23'
  fs.writeFileSync(path.join(folder,'map.osu'),bytes)
  fs.writeFileSync(path.join(folder,'test.mp3'),'abc')
  function library(){
    const rows=require('../src/scan.cjs')([dir]).tracks
    for(const s of rows){s.audio=pathToFileURL(s.audio).href;s.map=pathToFileURL(s.map).href}
    return cloud.installed(new Map(rows.map(s=>[s.audio,s])))
  }
  assert.equal(library().size,0)
  const hash=require('node:crypto').createHash('md5').update(bytes).digest('hex')
  fs.writeFileSync(path.join(dir,'osu!.db'),Buffer.concat([Buffer.from([11,32]),Buffer.from(hash),Buffer.from([11,7]),Buffer.from('map.osu')]))
  const rows=library()
  assert.equal(rows.size,1)
  const first=[...rows.values()][0]
  for(let i=1;i<7;i++){
    const file=path.join(folder,i+'.mp3')
    fs.copyFileSync(path.join(folder,'test.mp3'),file)
    const audio=pathToFileURL(file).href
    rows.set(audio,{...first,audio,mapId:23+i})
  }
  let now=Date.now(),writes=0
  const store=new Map()
  const server=create({env,now:()=>now,request:async(url,options)=>{
    assert.equal(options.headers.apikey,env.WAVE_SUPABASE_SECRET)
    const {p_owner:owner,p_rows:items,p_action}=JSON.parse(options.body)
    assert.ok(url.endsWith('/rpc/wave_request'))
    if(p_action==='load')return new Response('J'+JSON.stringify({items:store.get(owner)}))
    if(items===null)store.delete(owner)
    else {store.set(owner,items);writes++}
    return new Response('K')
  }})
  async function call(token,method='GET',body){
    const res={setHeader(){},writeHead(status){this.status=status},end(data){this.data=data}}
    await server.handle({method,headers:{authorization:'Bearer '+token},body},res)
    return res
  }
  const pc=server.issue(42,'pc'),phone=server.issue(42,'android'),other=server.issue(41,'android')
  const sync=cloud.create(dir,{isEncryptionAvailable:()=>true,encryptString:s=>Buffer.from(s)},()=>rows,
    (url,o)=>call(o.headers.Authorization.slice(7),o.method,o.body&&JSON.parse(o.body)))
  t.after(()=>sync.logout())
  sync.login(42,pc)
  sync.schedule([[...rows.keys()][6]])
  for(let i=0;i<80&&sync.state()==='…';i++)await new Promise(r=>setTimeout(r,50))
  assert.equal(sync.state(),'✓ 1')
  const result=await call(phone)
  assert.equal(result.status,200)
  const value=JSON.parse(require('node:zlib').gunzipSync(result.data))
  assert.equal(value.songs.length,1)
  assert.equal(value.songs[0].mapId,29)
  assert.equal(value.songs[0].title,'Тест')
  assert.equal(value.songs[0].popular,true)
  assert.equal(value.songs[0].bytes,3)
  assert.ok(!JSON.stringify(value).includes('file:'))
  assert.equal((await call(other)).status,404)
  assert.equal((await call(phone,'DELETE')).status,403)
  assert.equal((await call(phone,'POST')).status,403)
  assert.equal((await call(phone+'x')).status,401)
  assert.equal((await call(pc,'POST',{blob:'abcd'})).status,400)
  assert.equal(writes,1)
  await sync.remove()
  assert.equal((await call(phone)).status,404)
  now+=91*86400000
  assert.equal((await call(phone)).status,401)
})
