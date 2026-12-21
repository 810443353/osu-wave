// File-backed stand-in for @vercel/blob inside a loopback-only PG benchmark.
// No HTTP calls, deployment credentials or real user libraries.
const assert=require('node:assert/strict')
const fs=require('node:fs/promises'),path=require('node:path')
const {createHash}=require('node:crypto')
const config={WAVE_BLOB_ENABLED:'1',BLOB_READ_WRITE_TOKEN:'local-only'}
async function schema(admin,root){
  await fs.mkdir(path.join(root,'objects'))
  const sql=await fs.readFile(path.join(__dirname,'../gateway/catalog-storage.sql'),'utf8')
  await admin.query(sql)
  await admin.query(sql)
}
function local(pool,root,step=()=>{}){
  const file=name=>{
    assert.match(name,/^catalog\/v1\/[a-f0-9-]{36}\.(bin|diff)$/)
    return path.join(root,'objects',path.basename(name))
  }
  function record(name,body){
    return {pathname:name,size:body.length,url:'https://demo.private.blob.vercel-storage.com/'+name,
      etag:createHash('sha256').update(body).digest('hex')}
  }
  const check=opt=>{
    assert.equal(opt.token,config.BLOB_READ_WRITE_TOKEN)
    opt.abortSignal.throwIfAborted()
  }
  const blobClient={
    async put(name,body,opt){
      check(opt)
      assert.equal(opt.access,'private')
      assert.equal(opt.allowOverwrite,false)
      assert.equal(opt.addRandomSuffix,false)
      await fs.writeFile(file(name),body,{flag:'wx'})
      return record(name,body)
    },
    async head(name,opt){
      check(opt)
      return record(name,await fs.readFile(file(name)))
    },
    async get(name,opt){
      check(opt)
      assert.equal(opt.access,'private')
      const body=await fs.readFile(file(name))
      step(0,body.length,'blob')
      return {blob:record(name,body),statusCode:200,stream:new Response(body).body}
    },
    async del(names,opt){
      check(opt)
      await Promise.all(names.map(name=>fs.rm(file(name),{force:true})))
    }
  }
  const request=async(url,opt)=>{
    const start=performance.now()
    assert.equal(opt.headers.apikey,'sb_secret_fixture')
    assert.equal(opt.redirect,'error')
    assert.equal(url,'https://testlibrary.supabase.co/rest/v1/rpc/wave_blob_catalog')
    const {p_owner,p_action,p_base,p_rows}=JSON.parse(opt.body)
    const r=await pool.query('select public.wave_blob_catalog($1,$2,$3,$4) as body',
      [p_owner,p_action,p_base||null,p_rows?JSON.stringify(p_rows):null])
    const value=r.rows[0].body
    step(performance.now()-start,value.length,'sql')
    opt.signal.throwIfAborted()
    return new Response(value)
  }
  return {request,blobClient}
}
module.exports={schema,local,config}
