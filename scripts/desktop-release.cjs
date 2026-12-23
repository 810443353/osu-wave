// Prepare both desktop release assets from a successful first-party CI run.
// No publishing and no signing credentials in CI.
const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const {digest,releaseTag}=require('../src/updates.cjs')
const {signFile,releaseKey}=require('./update-signing.cjs')
const repo='tohrumeow/osu-wave'
const packages=[
  ['desktop-windows-latest','osu-wave.exe'],
  ['desktop-ubuntu-22.04','osu-wave-linux-x64.AppImage']
]
function validate(run,head){
  if(run.head_repository?.full_name!==repo||run.head_sha!==head||
    run.path!=='.github/workflows/desktop-preview.yml'||run.conclusion!=='success'||
    !['push','workflow_dispatch'].includes(run.event))throw Error('Expected successful desktop CI for this exact commit')
}
async function prepare(id){
  if(!/^[1-9]\d+$/.test(id))throw Error('Usage: npm run release:desktop -- RUN_ID')
  const exec=(cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8',windowsHide:true}).trim()
  const ref=file=>exec('git','show','HEAD:'+file)
  const meta=JSON.parse(ref('package.json'))
  if(meta.preview)throw Error('Preview builds are not updates')
  if(exec('git','status','--porcelain','--','src','scripts','package.json','package-lock.json','packaging','.github/workflows/desktop-preview.yml'))
    throw Error('Use a clean checkout of the reviewed release commit')
  const head=exec('git','rev-parse','HEAD')
  validate(JSON.parse(exec('gh','api','repos/'+repo+'/actions/runs/'+id)),head)
  const tag=releaseTag(meta.version)
  fs.mkdirSync('dist',{recursive:true})
  const stage=fs.mkdtempSync(path.resolve('dist','prepare-'))
  const out=path.join(stage,'assets')
  fs.mkdirSync(out)
  for(const [artifact,name] of packages){
    const dir=path.join(stage,artifact)
    exec('gh','run','download',id,'--repo',repo,'--name',artifact,'--dir',dir)
    const source=path.join(dir,name)
    const expected=fs.readFileSync(source+'.sha256','utf8').trim()
    if(!fs.lstatSync(source).isFile()||expected!==(await digest(source)).slice(7)+'  '+name)throw Error('Bad checksum: '+name)
    fs.renameSync(source,path.join(out,name))
  }
  const key=releaseKey()
  for(const [,name] of packages)await signFile(path.join(out,name),meta,key)
  const dest=path.resolve('dist','release-'+tag)
  fs.renameSync(out,dest)
  console.log('Ready locally:',dest)
}
if(require.main===module)prepare(process.argv[2]).catch(err=>{console.error(err.message);process.exitCode=1})
module.exports={validate}
