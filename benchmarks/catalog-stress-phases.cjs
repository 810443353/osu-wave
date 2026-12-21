// Isolate PostgreSQL from gateway CPU. All jobs enter the same queue at once.
// This measures DB time plus pool queueing. No HTTP, cloud or network transfer.
const {Pool}=require('pg')
const assert=require('node:assert/strict')
module.exports=async({query,admin,measure,data,record,rev,db,users,tracks})=>{
  const owners=(await query('select owner,revision from wave_shelves order by owner')).map(row=>row.owner)
  assert.equal(owners.length,users)
  const metadata=await query("select count(*)::int as accounts,sum((octet_length(packed)-1)/get_byte(packed,0))::int as links, (select count(*)::int from wave_edits) as edits from wave_shelves")
  data.afterEdits=metadata[0]
  assert.equal(data.afterEdits.links,tracks*users+100)
  // Compare the raw plan with a forced lookup per ID, without changing SQL functions or data.
  data.plans={}
  for(const lookup of [false,true]){
    const join=lookup?'join lateral (select payload from public.wave_recordings where id=x.id limit 1) c on true':'join public.wave_recordings c on c.id=x.id'
    const plan=await query("explain (analyze,buffers,format json) select string_agg(int2send(octet_length(c.payload)::smallint)||int4send(x.code)||c.payload,''::bytea order by x.n) from public.wave_shelves s cross join lateral public.wave_rows(s.packed,s.overrides) x "+join+" where s.owner=$1",[owners[0]])
    data.plans[lookup?'lookup':'current']=plan[0]['QUERY PLAN'][0]
    console.log('plan',lookup,data.plans[lookup?'lookup':'current']['Execution Time'])
  }
  record()
  async function burst(n){
    const pool=new Pool({...db,max:n,options:'-c role=service_role -c statement_timeout=10000'})
    try{
      await Promise.all(Array.from({length:n},()=>pool.query('select 1')))
      const begin=performance.now()
      const a=await Promise.all(owners.map(async owner=>{
        const res=await pool.query("select octet_length(public.wave_request($1,'wire')) as size",[owner])
        assert.ok(res.rows[0].size>600000)
        return performance.now()-begin
      }))
      a.sort((x,y)=>x-y)
      const result={connections:n,count:a.length,ms:[.50,.95,.99,1].map(q=>Math.round(a[Math.ceil(q*a.length)-1])),over10s:a.filter(ms=>ms>10000).length}
      console.log('SQL burst',JSON.stringify(result))
      data['pool'+n]=result;record()
    }finally{await pool.end()}
  }
  await burst(8)
  await burst(2)
  const maintenance=await admin.connect()
  await maintenance.query("set statement_timeout='45s'")
  const begin=performance.now()
  try{
    await maintenance.query('select wave_ops.sample(true)')
    data.maintenance={ms:Math.round(performance.now()-begin),...(await query('select level,pruned from wave_ops.samples order by hour desc limit 1'))[0]}
  }catch(e){data.maintenance={ms:Math.round(performance.now()-begin),error:e.code}}
  maintenance.release()
  console.log('cleanup',data.maintenance)
  await measure('final')
  data.counters=(await query('select sum(reads) as reads,sum(writes) as writes,sum(blocked) as blocked,sum(sent) as sent from wave_ops.daily'))[0]
  record()
}
