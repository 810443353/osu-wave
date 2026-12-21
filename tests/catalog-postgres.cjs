// Run with PGlite 0.3.14 available via NODE_PATH. No network or real user data.
const {PGlite}=require('@electric-sql/pglite')
const fs=require('node:fs'),path=require('node:path')
const {pack,unpack,decodeWire}=require('../gateway/catalog.cjs')
const assert=require('node:assert/strict')
const song={setId:12,title:'音楽 — Тест',artist:'Wave',hash:'ab'.repeat(32),bytes:3123456}
async function run(){
 const db=new PGlite()
 const sql=fs.readFileSync(path.join(__dirname,'../gateway/preview-library.sql'),'utf8')
 const query=async(q,args=[])=> (await db.query(q,args)).rows
 const scalar=async(q,args)=>Object.values((await query(q,args))[0])[0]
 await db.exec('create role anon;create role authenticated;create role service_role bypassrls;')
 await db.exec(sql)
 const legacy='l'.repeat(43)
 await db.exec("alter table wave_shelves alter column packed drop not null;alter table wave_recordings alter column id restart with 65535")
 await db.exec(`insert into wave_recordings(payload) values (decode(repeat('01',42),'hex')),(decode(repeat('02',42),'hex'));
   insert into wave_shelves(owner,recordings,difficulties) values ('${legacy}',array[65536,65535],array[-10,123])`)
 const previous=await scalar('select revision from wave_shelves')
 await db.exec(sql)
 assert.equal(await scalar('select revision from wave_shelves'),previous)
 assert.deepEqual(await scalar('select wave_ids(packed) from wave_shelves'),[65536,65535])
 assert.deepEqual((await scalar('select wave_load($1)',[legacy])).items.map(x=>x[1]),[-10,123])
 assert.deepEqual(await scalar("select wave_ids(decode('047fffffff01000000','hex'))"),[2147483647,16777216])
 await db.exec('truncate wave_recordings,wave_shelves,wave_edits restart identity')
 const ops=fs.readFileSync(path.join(__dirname,'../gateway/preview-ops.sql'),'utf8')
 await db.exec(ops)
 await db.exec(ops)
 const one='a'.repeat(43),two='b'.repeat(43)
 const put=(owner,rows)=>scalar('select public.wave_store($1,$2)',[owner,rows===null?null:JSON.stringify(pack(rows))])
 const sync=(owner,rev=null)=>scalar('select public.wave_sync($1,$2)',[owner,rev])
 const get=owner=>scalar('select public.wave_load($1)',[owner])
 for(const role of ['anon','authenticated']){
   await db.exec('reset role;set role '+role)
   await assert.rejects(sync(one),/permission denied/)
   await assert.rejects(scalar('select wave_wire($1,null)',[one]),/permission denied/)
   await assert.rejects(scalar("select wave_request($1,'load')",[one]),/permission denied/)
   await assert.rejects(scalar('select count(*) from wave_ops.samples'),/permission denied/)
   await assert.rejects(get(one),/permission denied/)
   await assert.rejects(put(one,[]),/permission denied/)
   await assert.rejects(query('select * from public.wave_recordings'),/permission denied/)
 }
 await db.exec('reset role;set role service_role')
 await assert.rejects(scalar('select wave_ops.sample(true)'),/permission denied/)
 const guarded=async (owner,action,rows=null)=>Buffer.from(await scalar('select wave_request($1,$2,null,$3)',
   [owner,action,rows?JSON.stringify(pack(rows)):null])).toString()
 await db.exec('begin')
 assert.equal(await guarded(one,'save',[song]),'K')
 assert.equal(await guarded(two,'save',[song]),'K')
 assert.equal(await scalar('select added from wave_ops.limits where owner=$1',[two]),0)
 await query('update wave_ops.limits set added=75000,sent=33554432 where owner=$1',[one])
 assert.equal(await guarded(one,'load'),'D')
 assert.equal(await guarded(one,'save',[{...song,title:'too many'}]),'D')
 assert.deepEqual(unpack((await get(one)).items),[song])
 assert.equal(await scalar('select count(*) from wave_recordings'),1)
 for(let i=0;i<30;i++)assert.equal((await guarded(two,'load'))[0],'J')
 assert.equal(await guarded(two,'load'),'R')
 for(let i=0;i<7;i++)assert.equal(await guarded(two,'save',[song]),'K')
 assert.equal(await guarded(two,'remove'),'R')
 await db.exec("update wave_ops.limits set minute=minute-interval '2 minutes'")
 assert.equal(await guarded(two,'remove'),'K')
 await db.exec('reset role;select wave_ops.sample(true)')
 assert.equal(await scalar('select count(*) from wave_recordings'),1)
 assert.equal(await scalar('select blocked_today from wave_ops.samples order by hour desc limit 1'),4)
 await put(one,null)
 await db.exec('select wave_ops.sample(true)')
 assert.equal(await scalar('select count(*) from wave_recordings'),0)
 await db.exec('rollback;reset role;set role service_role')
 console.log('PASS shared limits, quota rollback, aggregate counters and orphan-only maintenance')
 await db.exec('begin')
 assert.equal(await guarded(one,'save',[song]),'K')
 const rev=await scalar('select revision from wave_shelves where owner=$1',[one])
 await query("insert into wave_ops.daily(day,shard,sent) values((now() at time zone 'UTC')::date-30,hashtext($1)&15,249999999)",[one])
 assert.equal(await guarded(one,'wire'),'D')
 assert.equal(await scalar('select sent from wave_ops.limits where owner=$1',[one]),0)
 assert.equal(Buffer.from(await scalar("select wave_request($1,'wire',$2)",[one,rev])).toString(),'S')
 await db.exec("update wave_ops.daily set day=day-1 where sent>200000000")
 assert.equal((await guarded(one,'wire'))[0],'F')
 await db.exec("update wave_ops.daily set sent=250000000 where day=(now() at time zone 'UTC')::date")
 assert.equal(await guarded(one,'remove'),'K')
 await db.exec('rollback')
 console.log('PASS rolling traffic guard, revision checks and deletion remain available')
 await query("insert into public.wave_preview_library(owner,blob) values($1,'abcd')",[one])
 assert.deepEqual(await get(one),{legacy:'abcd'})
 const charts=Array.from({length:7},(_,i)=>({...song,mapId:123+i}))
 await put(one,charts)
 assert.deepEqual(unpack((await get(one)).items),[charts[0]])
 assert.deepEqual(await get(two),{})
 await put(two,[{...charts[6],popular:true}])
 assert.equal(await scalar('select count(*) from public.wave_recordings'),1)
 assert.deepEqual(unpack((await get(two)).items),[{...charts[6],popular:true}])
 const alt={...song,hash:'12'.repeat(32),popular:true}
 await put(one,[alt,...charts])
 assert.deepEqual(unpack((await get(one)).items),[alt,charts[0]])
 await assert.rejects(scalar("select public.wave_store($1,'[[\"AA==\",1]]')",[one]))
 assert.deepEqual(unpack((await get(one)).items),[alt,charts[0]])
 await put(one,null)
 assert.deepEqual(await get(one),{})
 await db.exec('reset role')
 assert.equal(await scalar('select public.wave_prune()'),1)
 assert.equal((await get(two)).items.length,1)
 await put(two,[])
 assert.deepEqual(await get(two),{items:[]})
 const big=Array.from({length:3000},(_,i)=>({...song,setId:i+1,mapId:10000+i,title:'曲 '+i}))
 await put(one,big)
 await put(two,big.slice().reverse())
 assert.deepEqual(unpack((await get(two)).items),big.slice().reverse())
 assert.equal(await scalar('select count(*) from public.wave_recordings where id>0'),3001)
 const initial=await sync(one)
 assert.equal(initial.items.length,3000)
 assert.deepEqual(await sync(one,initial.revision),{same:true})
 await put(one,big)
 assert.deepEqual(await sync(one,initial.revision),{same:true})
 const removed=big.slice(1)
 await put(one,removed)
 const minus=await sync(one,initial.revision)
 assert.deepEqual(minus.runs,[2,2999])
 assert.deepEqual(minus.items,[])
 await put(one,[alt,...removed])
 const plus=await sync(one,minus.revision)
 assert.deepEqual(plus.runs,[0,1,1,2999])
 assert.deepEqual(unpack(plus.items),[alt])
 assert.deepEqual((await sync(one,initial.revision)).runs,[0,1,2,2999])
 assert.equal((await sync(two,plus.revision)).base,undefined)
 await put(one,[removed[1],{...removed[0],popular:true},...removed.slice(2)])
 const changed=await sync(one,initial.revision)
 assert.deepEqual(changed.runs,[3,1,0,1,4,2997])
 assert.deepEqual(unpack(changed.items),[{...removed[0],popular:true}])
 await put(one,[])
 assert.deepEqual((await sync(one,initial.revision)).runs,[])
 await put(one,[song])
 assert.deepEqual((await sync(one,initial.revision)).runs,[0,1])
 for(let i=0;i<17;i++)await put(one,[{...song,mapId:i+1}])
 assert.equal((await sync(one,initial.revision)).base,undefined)
 assert.equal(await scalar('select count(*) from public.wave_edits where owner=$1',[one]),16)
 await put(one,null)
 assert.deepEqual(await sync(one,initial.revision),{})
 assert.equal(await scalar('select count(*) from public.wave_edits where owner=$1',[one]),0)
 console.log('PASS unchanged, delete, insert, reorder, popularity, multi-step, expired, owner isolation')
 // Exercise the real gateway wire format with a local PostgreSQL RPC adapter.
 const {gzipSync,gunzipSync}=require('node:zlib')
 const {createHash}=require('node:crypto')
 const hash=n=>createHash('sha256').update(String(n)).digest('hex')
 const env={WAVE_LIBRARY_SECRET:'fixture'.repeat(6),WAVE_SUPABASE_URL:'https://testlibrary.supabase.co',WAVE_SUPABASE_SECRET:'sb_secret_test'}
 let dbBytes=0,useBinary=true
 const server=require('../gateway/library.cjs').create({env,request:async(url,options)=>{
   assert.ok(url.endsWith('/wave_request'))
   const {p_owner,p_rows,p_base,p_action}=JSON.parse(options.body)
   if(!useBinary&&options.headers.Accept==='application/octet-stream')return new Response(null,{status:406})
   const raw=Buffer.from(await scalar('select wave_request($1,$2,$3,$4)',
     [p_owner,p_action,p_base??null,p_rows==null?null:JSON.stringify(p_rows)]))
   dbBytes=raw.length
   if(raw[0]===70)assert.throws(()=>decodeWire(raw.subarray(0,-1)))
   return useBinary?new Response(raw):Response.json('\\x'+raw.toString('hex'))
 }})
 await db.exec('set role service_role')
 const phone=server.issue(77,'android'),pc=server.issue(77,'pc')
 async function call(token,method,revision,songs){
   const headers={authorization:'Bearer '+token,'x-wave-sync':'1','x-wave-revision':revision}
   const body=songs?{blob:gzipSync(JSON.stringify({songs})).toString('base64')}:undefined
   const res={setHeader(){},writeHead(s){this.status=s},end(data){this.bytes=data?.length||0;this.json=data&&JSON.parse(gunzipSync(data))}}
   await server.handle({headers,method,body},res)
   return res
 }
 const send=async songs=>assert.equal((await call(pc,'POST',null,songs)).status,204)
 const library=big.map((s,i)=>({...s,hash:hash(i),title:hash('title'+i).slice(0,20),artist:hash('artist'+i).slice(0,10)}))
 await send(library)
 const full=await call(phone,'GET')
 assert.deepEqual(full.json.songs,library)
 const traffic={full:[dbBytes,full.bytes]}
 const base=full.json.revision
 assert.equal(dbBytes,21+78*3000)
 useBinary=false
 assert.deepEqual((await call(phone,'GET')).json,full.json)
 useBinary=true
 const same=await call(phone,'GET',base)
 assert.equal(same.status,204)
 traffic.unchanged=[dbBytes,same.bytes]
 assert.equal((await call(phone,'GET','bad')).status,400)
 assert.equal((await call(server.issue(78,'android'),'GET',base)).status,404)
 const inserted={...song,setId:7111,hash:hash(10001)}
 await send([inserted,...library])
 const delta=await call(phone,'GET',base)
 assert.deepEqual(delta.json.songs,[inserted])
 assert.deepEqual(delta.json.runs,[0,1,1,3000])
 traffic.addOne=[dbBytes,delta.bytes]
 await send(library)
 const remove=await call(phone,'GET',delta.json.revision)
 assert.deepEqual(remove.json.runs,[2,3000])
 assert.deepEqual(remove.json.songs,[])
 traffic.deleteOne=[dbBytes,remove.bytes]
 const missed=await call(phone,'GET',base)
 assert.deepEqual(missed.json.songs,[])
 assert.deepEqual(missed.json.runs,[1,3000])
 await call(pc,'DELETE')
 assert.equal((await call(phone,'GET',base)).status,404)
 console.log('3000 songs [Postgres wire, gateway gzip bytes]',traffic)
 if(process.argv.includes('--large')){
   const list=Array.from({length:50000},(_,i)=>({...song,setId:i+1,mapId:i+100,
     hash:hash(i),title:'Title '+i,artist:'Artist '+(i%100)}))
   await send(list)
   const snapshot=await call(phone,'GET')
   assert.equal(snapshot.status,200)
   assert.deepEqual(snapshot.json.songs,list)
   const bytes=dbBytes
   const tooMany=await call(pc,'POST',null,[...list,inserted])
   assert.equal(tooMany.status,400)
   assert.equal((await call(phone,'GET',snapshot.json.revision)).status,204)
   await send(list.slice(1))
   const delta=await call(phone,'GET',snapshot.json.revision)
   assert.deepEqual(delta.json.runs,[2,49999])
   assert.deepEqual(delta.json.songs,[])
   console.log('PASS 50000, 50001 rejected without data loss, delta',bytes,dbBytes)
 }
 await db.exec('reset role;truncate public.wave_recordings,public.wave_shelves,public.wave_edits restart identity')
 console.log('PASS grants, seven difficulties, two owners, popularity, distinct audio, rollback, migration, deletion and cleanup')
 if(process.argv.includes('--bench')){
   const size=async table=>Number(await scalar("select pg_total_relation_size('public."+table+"')"))
   const totals=async()=>[await size('wave_recordings'),await size('wave_shelves')]
   const base=await totals()
   await db.exec(`insert into public.wave_recordings(payload,usual)
      select int4send(i)||int4send(3456789)||sha256(int4send(i))||int2send(20::smallint)||convert_to(md5(i::text)||'abc','UTF8'),i+1000000
      from generate_series(1,100000) i`)
   await db.exec('analyze wave_recordings')
   const perTrack=((await size('wave_recordings'))-base[0])/100000
   console.log('bytes/recording',perTrack)
   for(const n of [8359]){
     await db.exec('truncate public.wave_shelves,public.wave_edits')
     const before=await size('wave_shelves')
     await db.exec(`with sample as materialized (
       select * from wave_pack(array(select id from wave_recordings where id%11=0 order by id limit ${n}),
         array(select case when id%10=0 then -id else usual end from wave_recordings where id%11=0 order by id limit ${n})))
       insert into public.wave_shelves(owner,recordings,difficulties,packed,overrides)
       select lpad(i::text,43,'0'),'{}','{}',data,changes from sample,generate_series(1,100) i`)
     const shelf=((await size('wave_shelves'))-before)/100
     const historyBefore=await size('wave_edits')
     await db.exec(`insert into public.wave_edits(owner,base,target,runs)
       select owner,gen_random_uuid(),gen_random_uuid(),array[0,1,1,12,16,11,13,3,27,24,51,8309]
       from wave_shelves cross join generate_series(1,16)`)
     const history=((await size('wave_edits'))-historyBefore)/100
     const perUser=shelf+history
     const bytes=await scalar("select octet_length(public.wave_wire(lpad('1',43,'0'),null))")
     console.log({n,shelf,history,perUser,bytes,users:[0,0.5,0.7,0.8,0.9,0.95,0.99,1].map(r=>
       Math.floor((400000000-n*perTrack*r)/(perUser+n*perTrack*(1-r)))),opens:Math.floor(5000000000/bytes)})
   }
 }
 await db.close()
}
run().catch(e=>{console.error(e.message,e.detail,e.where);process.exit(1)})
