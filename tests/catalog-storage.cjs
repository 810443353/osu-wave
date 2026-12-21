// Called by benchmarks/catalog-local-pg.cjs --storage --check
const assert=require('node:assert/strict')
const {Pool}=require('pg')
const {gzipSync,gunzipSync}=require('node:zlib')
const {pack}=require('../gateway/catalog.cjs')
const {create}=require('../gateway/library.cjs')
const {local,config}=require('../benchmarks/catalog-bucket.cjs')
const env={...config,WAVE_LIBRARY_SECRET:'load-only-'.repeat(5),WAVE_SUPABASE_URL:'https://testlibrary.supabase.co',WAVE_SUPABASE_SECRET:'sb_secret_fixture'}
module.exports=async function test(admin,db,root){
  assert.equal(db.host,'127.0.0.1')
  const pool=new Pool({...db,max:2,options:'-c role=service_role'})
  const bucket=local(pool,root)
  const scalar=async(sql,params)=>Object.values((await admin.query(sql,params)).rows[0])[0]
  let fault,wait,resume
  let now=Date.now()
  const client=bucket.blobClient
  const gw=create({env,now:()=>now,privateCatalog:true,request:bucket.request,blobClient:{...client,
    async put(...args){
      if(fault==='write')throw Error('offline')
      if(fault==='wait'){fault='blocked';wait();await new Promise(r=>resume=r)}
      const result=await client.put(...args)
      if(fault==='public')result.url=result.url.replace('.private.','.public.')
      return result
    },
    async get(...args){
      const result=await client.get(...args)
      if(fault==='read')result.stream=new Response('damaged object').body
      return result
    }
  }})
  const owner=gw.ownerFor(9999999)
  const call=async(method,old,songs,id=9999999)=>{
    const headers={authorization:'Bearer '+gw.issue(id,method==='GET'?'android':'pc'),'x-wave-sync':'1'}
    if(old)headers['x-wave-revision']=old
    const res={setHeader(){},writeHead(s){this.status=s},end(bytes){if(bytes)this.data=JSON.parse(gunzipSync(bytes))}}
    await gw.handle({method,headers,body:songs?{blob:gzipSync(JSON.stringify({songs})).toString('base64')}:null},res)
    return res
  }
  const get=rev=>call('GET',rev)
  const put=async(songs,status=204)=>assert.equal((await call('POST',null,songs)).status,status)
  const song=i=>({title:'星 · Пример '+i,artist:'作者',setId:i+1,hash:i.toString(16).padStart(64,'0'),bytes:12345,
    ...(i%3?{mapId:i,popular:true}:{})})
  const songs=Array.from({length:450},(_,i)=>song(i))
  try{
    for(const role of ['anon','authenticated']){
      const conn=await admin.connect()
      await conn.query('set role '+role)
      try{
        await assert.rejects(conn.query("select public.wave_blob_catalog($1,'wire')",[owner]),/permission denied/)
        await assert.rejects(conn.query('select * from wave_ops.files'),/permission denied/)
      }finally{await conn.query('reset role');conn.release()}
    }
    await admin.query('select wave_store($1,$2)',[owner,JSON.stringify(pack(songs))])
    const expire=()=>admin.query("update wave_ops.files set expires=now()-interval '5 minutes'")
    for(const mode of ['write','public','read']){
      fault=mode
      assert.deepEqual((await get()).data.songs,songs)
      assert.equal(await scalar('select count(*)::int from wave_shelves'),1)
      await expire()
    }
    fault=null
    const oldRevision=await scalar('select revision from wave_shelves')
    const migrated=(await get(oldRevision)).data
    assert.deepEqual(migrated.songs,songs)
    assert.notEqual(migrated.revision,oldRevision)
    assert.equal((await get(migrated.revision)).status,204)
    assert.equal(await scalar('select count(*)::int from wave_shelves'),0)
    const first=(await get()).data
    assert.deepEqual(first.songs,songs)
    assert.equal((await call('GET',null,null,9999998)).status,404)
    await put(songs)
    assert.equal((await get(first.revision)).status,204)
    fault='read'
    assert.equal((await get()).status,502)
    fault=null
    await put([song(900),...songs])
    assert.ok((await get(first.revision)).data.songs.length<256)
    assert.equal(await scalar("select count(*)::int from wave_ops.patches where patch::jsonb ? 'items'"),0)
    const final=[song(901),song(900),...songs.slice(0,432)]
    await put(final)
    const patch=(await get(first.revision)).data
    assert.equal(patch.base,first.revision)
    assert.ok(patch.songs.length<final.length)
    let k=0,rebuilt=[]
    for(let i=0;i<patch.runs.length;i+=2){
      const p=patch.runs[i],n=patch.runs[i+1]
      rebuilt.push(...(p?first.songs.slice(p-1,p-1+n):patch.songs.slice(k,k+=n)))
    }
    assert.deepEqual(rebuilt,final)
    assert.deepEqual((await get()).data.songs,final)
    now+=61000
    await admin.query("update wave_ops.limits set writes=0")
    const waiting=new Promise(r=>wait=r)
    fault='wait'
    const firstWrite=put(songs)
    const timeout=setTimeout(()=>wait(),5000)
    await waiting
    clearTimeout(timeout)
    assert.equal(typeof resume,'function','the first writer did not reach Blob')
    await put([],429)
    assert.deepEqual((await get()).data.songs,final)
    resume()
    await firstWrite
    fault=null
    await admin.query("update wave_ops.daily set sent=250000000")
    assert.equal((await get()).status,429)
    await admin.query('update wave_ops.daily set sent=0')
    assert.deepEqual((await get()).data.songs,songs)
    now+=61000
    await admin.query('update wave_ops.daily set blob_puts=80000')
    await put([],429)
    await admin.query('update wave_ops.daily set blob_puts=0,blob_transfer=8000000000')
    assert.equal((await get()).status,429)
    await admin.query('update wave_ops.daily set blob_transfer=0')
    await admin.query("insert into wave_ops.files(owner,state,digest,bytes,backend) select repeat('q',43),'retired',repeat('1',64),4000000,'vercel' from generate_series(1,375)")
    await put([],429)
    assert.deepEqual((await get()).data.songs,songs)
    await admin.query("delete from wave_ops.files where owner=repeat('q',43)")
    await admin.query('select wave_ops.sample(false)')
    assert.equal(await scalar('select accounts::int from wave_ops.samples order by hour desc limit 1'),1)
    await put([])
    assert.deepEqual((await get()).data.songs,[])
    assert.equal((await call('DELETE')).status,204)
    assert.equal((await get()).status,404)
    await admin.query("update wave_ops.files set expires=now()-interval '1 minute'")
    assert.equal((await call('DELETE')).status,204)
    assert.deepEqual(require('node:fs').readdirSync(require('node:path').join(root,'objects')),[])
    assert.equal(await scalar('select count(*)::int from wave_ops.files'),0)
    await admin.query('select wave_prune();truncate wave_ops.limits,wave_ops.daily;')
    console.log('Private catalog tests passed')
  }finally{await pool.end()}
}