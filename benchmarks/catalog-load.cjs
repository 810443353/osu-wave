// Synthetic private catalogs only. Entry point: catalog-local-pg.cjs. No fetch(), remote URL or production keys.
const {Pool}=require('pg')
const {Worker,workerData,parentPort}=require('node:worker_threads')
const {createHash}=require('node:crypto')
const {gzipSync,gunzipSync}=require('node:zlib')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
const {create}=require('../gateway/library.cjs')
const users=1000,tracks=8359,workers=4
// Calibrate the share of repeated entries across the whole catalog, after account 1.
const repeat=workerData?.repeat??Number(process.argv.find(arg=>arg.startsWith('--repeat='))?.split('=')[1]||80)
assert.ok([0,70,80,90].includes(repeat))
const storage=workerData?.storage??process.argv.includes('--storage')
const shared=repeat===80?6694:Math.round(tracks*repeat/100*users/(users-1))
const env={...require('./catalog-bucket.cjs').config,WAVE_LIBRARY_SECRET:'load-only-'.repeat(5),WAVE_SUPABASE_URL:'https://testlibrary.supabase.co',WAVE_SUPABASE_SECRET:'sb_secret_fixture'}
function song(id){
  const hash=createHash('sha256').update('test/'+id).digest()
  const label=createHash('sha256').update('title/'+id).digest('base64url')
  return {setId:id,mapId:id*10,title:label.slice(0,22+(id%5<2?1:0)),artist:label.slice(24,36),hash:hash.toString('hex'),bytes:2500000+hash.readUIntBE(0,3)}
}
function idAt(u,i){
  return i<shared?1+(i+u*19)%shared:1+shared+u*(tracks-shared)+i-shared
}
function newTrackId(u){return (repeat===0?9000000:repeat===70?3000000:2000000)+u}
function catalog(u){
  const songs=Array.from({length:tracks},(_,i)=>{
    const row=song(idAt(u,i))
    if(i<shared && (i+u*3)%10===0)row.mapId++
    if(i<50)row.popular=true
    return row
  })
  return songs
}
function quantiles(samples){
  samples.sort((a,b)=>a-b)
  return [0.5,0.95,0.99,1].map(q=>Math.round(samples[Math.ceil(samples.length*q)-1]*10)/10)
}
const tick=()=>performance.now()
async function worker({db,idx,phase,count,parallel,versions,start}){
  assert.equal(db.host,'127.0.0.1')
  const pool=new Pool({...db,max:2,options:'-c role=service_role -c statement_timeout=10000'})
  const result=[],issues=[],lanes=Math.min(parallel,count)
  const {AsyncLocalStorage}=require('node:async_hooks')
  const scope=new AsyncLocalStorage()
  const store=storage&&require('./catalog-bucket.cjs').local(pool,workerData.root,(ms,size,backend)=>{
    const stat=scope.getStore()
    stat.rpcMs+=ms
    if(backend==='blob')stat.blobBytes+=size
    else stat.rpcBytes+=size
  })
  const gateway=create({env,privateCatalog:storage,blobClient:store?.blobClient,request:storage?
    store.request:async(url,options)=>{
    assert.equal(url,env.WAVE_SUPABASE_URL+'/rest/v1/rpc/wave_request')
    const {p_owner,p_action,p_base,p_rows}=JSON.parse(options.body)
    const stat=scope.getStore()
    const begin=tick()
    try{
      const answer=await pool.query('select public.wave_request($1,$2,$3,$4) as body',
        [p_owner,p_action,p_base||null,p_rows?JSON.stringify(p_rows):null])
      stat.rpcMs=tick()-begin
      const buf=answer.rows[0].body
      stat.rpcBytes=buf.length
      if(options.signal.aborted||stat.rpcMs>=10000)throw Error('RPC deadline')
      return new Response(buf)
    }catch(error){stat.error=error.code||error.message;throw error}
  }})
  const login=phase==='loginBurst'?require('./catalog-login.cjs')(env):null
  let next=idx
  const post=phase==='upload'||phase==='edit'
  try{
    await Promise.all([pool.query('select current_user'),pool.query('select current_user')])
    while(Date.now()<start)await new Promise(r=>setTimeout(r,Math.max(1,start-Date.now())))
    const t0=tick()
    async function lane(){
      while(next<count){
        const u=next;next+=workers
        const stat={u,phase,bytes:0,rpcBytes:0,blobBytes:0,rpcMs:0}
        const entered=tick()
        const token=login?await login(u+1):gateway.issue(u+1,post?'pc':'android')
        if(login)stat.loginMs=tick()-entered
        const headers={authorization:'Bearer '+token,'x-wave-sync':'1'}
        const cached=phase.startsWith('same')||phase.startsWith('mix')&&u%10!==0
        if(versions&&(cached||phase==='delta'))headers['x-wave-revision']=versions[u]
        let body
        if(post){
          const songs=catalog(u)
          if(phase==='edit')songs.push(song(newTrackId(u)))
          body={blob:gzipSync(JSON.stringify({songs})).toString('base64')}
        }
        const res={setHeader(){},writeHead(s){stat.status=s},end(data){this.data=data;stat.bytes=data?.length||0}}
        const t=login?entered:tick()
        await scope.run(stat,()=>gateway.handle({method:post?'POST':'GET',headers,body,socket:{remoteAddress:'sim-'+u}},res))
        stat.ms=tick()-t
        if(stat.status!==((post||cached)?204:200)){
          stat.error=stat.error||'HTTP '+stat.status
        }else if(res.data){
          const {songs,base,revision,total,runs}=JSON.parse(gunzipSync(res.data))
          stat.rev=revision
          assert.ok(revision)
          if(phase==='delta'){
            assert.equal(base,versions[u])
            assert.equal(total,tracks+1)
            if(storage){
              assert.ok(songs.length<=256)
              let a=0,b=0
              for(let j=0;j<runs.length;j+=2){
                const start=runs[j],n=runs[j+1]
                if(start)assert.equal(start,a+1)
                else for(let k=0;k<n;k++)assert.equal(songs[b++].setId,a+k===tracks?newTrackId(u):idAt(u,a+k))
                a+=n
              }
              assert.equal(a,total)
              assert.equal(b,songs.length)
              assert.deepEqual(songs.at(-1),song(newTrackId(u)))
            }else{
              assert.deepEqual(runs,[1,tracks,0,1])
              assert.deepEqual(songs,[song(newTrackId(u))])
            }
          }else{
            assert.equal(songs.length,tracks)
            for(let i=0;i<tracks;i++)assert.equal(songs[i].setId,idAt(u,i))
            if(!u)assert.deepEqual(songs,catalog(u))
          }
        }
        if(stat.error)issues.push([u,stat.error])
        result.push(stat)
        if(idx===0&&result.length%50===0)console.log(phase, result.length*workers,'approx.',Math.round(tick()-t0),'ms',issues.slice(0,2))
      }
    }
    await Promise.all(Array.from({length:lanes},lane))
    return result
  }finally{await pool.end()}
}
if(parentPort)worker(workerData).then(data=>parentPort.postMessage(data))
  .catch(error=>{console.error(error.message.slice(0,300));process.exitCode=1})
async function run(admin,db,root){
  const data={users,tracks,shared,repeat,workers,pool:workers*2,stages:{},sizes:{}}
  const out=path.join(root,'results.json')
  const record=()=>fs.writeFileSync(out,JSON.stringify(data,null,2))
  const query=async(sql,args)=>(await admin.query(sql,args)).rows
  const measure=async tag=>{
    const row=storage?(await query(`select pg_database_size(current_database())::int as db,
      (select count(*)::int from wave_ops.cloud) as accounts,
      (select coalesce(sum(tracks),0)::int from wave_ops.cloud) as recordings,
      (select coalesce(sum(bytes+delta_bytes),0)::int from wave_ops.files) as storage_bytes,
      (select coalesce(sum(bytes+delta_bytes),0)::int from wave_ops.files where state='active') as active_bytes,
      (select coalesce(max(t),0)::int from (select sum(sent) t from wave_ops.daily group by shard) q) as peak_shard`))[0]:
      (await query("select pg_database_size(current_database())::int as db, pg_total_relation_size('wave_recordings')::int as catalog, pg_total_relation_size('wave_shelves')::int as shelves,pg_total_relation_size('wave_edits')::int as history,(select count(*)::int from wave_shelves) as accounts,(select count(*)::int from wave_recordings) as recordings,pg_wal_lsn_diff(pg_current_wal_insert_lsn(),'0/0')::bigint as wal"))[0]
    if(storage){
      const files=fs.readdirSync(path.join(root,'objects'))
      assert.equal(row.storage_bytes,files.reduce((total,file)=>total+fs.statSync(path.join(root,'objects',file)).size,0))
    }
    console.log(tag,JSON.stringify(row));data.sizes[tag]=row;record()
  }
  async function stage(phase,parallel=2,versions=null,count=users){
    const start=Date.now()+600
    const jobs=Array.from({length:workers},(_,idx)=>new Promise((resolve,reject)=>{
      const w=new Worker(__filename,{workerData:{db,idx,phase,count,parallel,versions,start,repeat,storage,root}})
      w.once('message',resolve);w.once('error',reject);w.once('exit',code=>{if(code)reject(Error('worker '+code))})
    }))
    const rows=(await Promise.all(jobs)).flat().sort((a,b)=>a.u-b.u)
    const elapsed=Date.now()-start
    assert.equal(rows.length,count)
    const errors={},codes={}
    rows.forEach((s,i)=>{assert.equal(s.u,i);codes[s.status]=(codes[s.status]||0)+1
      if(s.error)errors[s.error]=(errors[s.error]||0)+1})
    const stats={count,concurrency:Math.min(count,parallel*workers),elapsed,codes,errors,ms:quantiles(rows.map(x=>x.ms)),
      ...(phase==='loginBurst'?{loginMs:quantiles(rows.map(x=>x.loginMs))}:{}),
      rpcMs:quantiles(rows.map(x=>x.rpcMs)),rpcBytes:rows.reduce((s,x)=>s+x.rpcBytes,0),blobBytes:rows.reduce((s,x)=>s+x.blobBytes,0),bytes:rows.reduce((s,x)=>s+x.bytes,0),
      over10s:rows.filter(x=>x.ms>=10000).length,over30s:rows.filter(x=>x.ms>=30000).length}
    console.log(phase,JSON.stringify(stats));data.stages[phase]=stats;record()
    return rows.map(x=>x.rev)
  }
  await measure('empty')
  await stage('upload')
  await measure('seeded')
  assert.equal(data.sizes.seeded.recordings,storage?tracks*users:shared+(tracks-shared)*users)
  if(process.argv.includes('--size-only'))return
  await admin.query('analyze wave_recordings;analyze wave_shelves;')
  if(process.argv.includes('--burst')){
    // Read revision tokens out of band to avoid warming all full responses.
    const gw=create({env,request:()=>{throw Error('local only')}})
    const revisions=new Map((await query('select owner,revision from '+(storage?'wave_ops.cloud':'wave_shelves'))).map(row=>[row.owner,row.revision]))
    const known=Array.from({length:users},(_,u)=>revisions.get(gw.issue(u+1,'android').split('.')[2]))
    assert.ok(known.every(Boolean))
    await stage('sameBurst',250,known)
    await stage('mixBurst',250,known)
    await stage('coldBurst',250)
    if(process.argv.includes('--login'))await stage('loginBurst',250)
    await measure('read')
    if(!process.argv.includes('--baseline')){
      await stage('edit',2,null,100)
      await stage('delta',25,known,100)
      await measure('edited')
      if(process.argv.includes('--maintenance')){
        const start=tick()
        await admin.query("set statement_timeout='45s'")
        try{
          await admin.query('select wave_ops.sample(true)')
          data.cleanupMs=Math.round(tick()-start)
          console.log('cleanup',data.cleanupMs,'ms')
          record()
        }finally{await admin.query("reset statement_timeout")}
      }
      for(const s of Object.values(data.stages)){
        assert.deepEqual(s.errors,{})
        assert.equal(s.over30s,0)
      }
    }
    return
  }
  if(process.argv.includes('--compare')){
    assert.equal(repeat,80)
    const gateway=create({env,request:()=>{throw Error('local only')}})
    const versions=new Map((await query('select owner,revision from wave_shelves')).map(row=>[row.owner,row.revision]))
    const before=Array.from({length:users},(_,u)=>versions.get(gateway.issue(u+1,'android').split('.')[2]))
    assert.ok(before.every(Boolean))
    await stage('mixBaseline',250,before)
    // Take measurements on the same local shelves with the current and trial function.
    const probes="select sha256(wave_wire(owner,null)) as digest from wave_shelves order by owner limit 8"
    const start=tick(),expected=await query(probes)
    const mid=tick()
    await admin.query(fs.readFileSync(path.join(__dirname,'catalog-read-candidate.sql'),'utf8'))
    const after=tick()
    assert.deepEqual(await query(probes),expected)
    data.candidate={baselineMs:mid-start,trialMs:tick()-after}
    record();console.log('trial',data.candidate)
    const ok=await query("select wave_ids(decode('047fffffff01000000','hex')) a, wave_ids(decode('020001ffff','hex')) b,wave_ids(decode('02','hex')) c")
    assert.deepEqual(ok,[{a:[2147483647,16777216],b:[1,65535],c:[]}])
    await stage('mixTrial',250,before)
    if(data.candidate.trialMs>data.candidate.baselineMs){console.log('Trial slower, stop here');return}
  }
  const rev=await stage('full')
  await stage('sameBurst',250,rev)
  await stage('coldBurst',250)
  await measure('read')
  await stage('edit',2,null,100)
  await stage('delta',2,rev,100)
  await measure('edited')
  await require('./catalog-stress-phases.cjs')({query,admin,measure,data,record,rev,db,users,tracks,env})
}
module.exports={run}
