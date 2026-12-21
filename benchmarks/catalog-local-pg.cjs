// Windows, local-only. Node 24 + pg 8, unzipped PostgreSQL 17 in .mobile-tools/load1000/pgsql.
const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process'), {randomBytes}=require('node:crypto')
const {Pool}=require('pg')
const dir=path.resolve(__dirname,'../.mobile-tools/load1000')
const root=fs.mkdtempSync(path.join(dir,'cluster-'))
const data=path.join(root,'data')
const db={host:'127.0.0.1',user:'wave_bench',password:randomBytes(32).toString('hex'),
  database:'postgres',port:51000+Math.floor(Math.random()*13000),ssl:false}
const run=(exe,args,input)=>execFileSync(path.join(dir,'pgsql/bin',exe+'.exe'),args,{stdio:exe==='pg_ctl'?'ignore':'pipe',input,cwd:root,windowsHide:true,encoding:'utf8',timeout:60000})
async function main(){
  const pw=path.join(root,'init.pw')
  fs.writeFileSync(pw,db.password+'\n',{mode:0o600,flag:'wx'})
  try{run('initdb',['-D','data','--no-locale','--encoding=UTF8','-U',db.user,'-A','scram-sha-256','--pwfile=init.pw'])}finally{fs.unlinkSync(pw)}
  fs.appendFileSync(path.join(data,'postgresql.conf'),"\nlisten_addresses='127.0.0.1'\nport="+db.port+"\nmax_connections=60\nshared_buffers=224MB\nwork_mem=2184kB\nlog_min_error_statement=panic\n")
  const pool=new Pool({...db,max:2})
  try{
    run('pg_ctl',['start','-D','data','-l','pg.log','-w'])
    const row=(await pool.query("select current_setting('data_directory') as dir,version()")).rows[0]
    assert.equal(path.resolve(row.dir),data)
    console.log(root,row.version)
    await pool.query('create role anon;create role authenticated;create role service_role bypassrls;')
    for(const f of ['preview-library','preview-ops'])await pool.query(fs.readFileSync(path.resolve(__dirname,'../gateway/'+f+'.sql'),'utf8'))
    if(process.argv.includes('--storage')){
      await require('./catalog-bucket.cjs').schema(pool,root)
      let timer
      try{
        await Promise.race([require('../tests/catalog-storage.cjs')(pool,db,root),
          new Promise((_,fail)=>{timer=setTimeout(()=>fail(Error('storage test timed out')),30000)})])
      }finally{clearTimeout(timer)}
    }
    if(!process.argv.includes('--check'))await require('./catalog-load.cjs').run(pool,db,root)
  }finally{
    await pool.end()
    if(fs.existsSync(path.join(data,'postmaster.pid')))run('pg_ctl',['stop','-m','fast','-D','data','-w'])
  }
}
main().catch(e=>{console.error(e.message,e.stack?.slice(0,800));process.exitCode=1})
