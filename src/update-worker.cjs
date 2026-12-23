// Runs in a separate Electron Node process after the user accepts an update.
// Never unlink the installed executable. Keep a verified copy through first boot.
const fs=require('node:fs/promises')
const path=require('node:path')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const {setTimeout:wait}=require('node:timers/promises')
const {digest}=require('./updates.cjs')

function handoff(file){
  const name=process.env.OSUWAVE_BOOT
  delete process.env.OSUWAVE_BOOT
  if(!file||!/^\.osuwave-update-[a-zA-Z0-9]{6}$/.test(name))return
  const receipt=path.join(path.dirname(file),name,'ready')
  return ()=>fs.writeFile(receipt,'ready',{flag:'wx',mode:0o600})
}
async function start(file,dir){
  const env={...process.env}
  for(const key of ['ELECTRON_RUN_AS_NODE','APPIMAGE','APPDIR','ARGV0','OWD','OSUWAVE_BOOT'])delete env[key]
  if(dir)env.OSUWAVE_BOOT=path.basename(dir)
  const child=spawn(file,[],{cwd:path.dirname(file),env,detached:true,stdio:'ignore',windowsHide:false})
  await once(child,'spawn')
  child.unref()
}
async function confirm(file,dir){
  await start(file,dir)
  for(let i=0;i<480;i++){
    await wait(250)
    try{if(await fs.readFile(path.join(dir,'ready'),'utf8')==='ready')return}catch{}
  }
  throw Error('no startup confirmation')
}
async function replace(from,to){
  for(let i=0;;i++){
    try{return await fs.rename(from,to)}catch(e){
      if(i>=40||!['EPERM','EBUSY','EACCES'].includes(e.code))throw e
      await wait(250)
    }
  }
}
async function swap({file,dir,previous,next},boot=confirm,reopen=start){
  const backup=path.join(dir,'previous'),stage=path.join(dir,'next')
  let switched=false,cleanup=true
  try{
    if(await digest(file)!==previous||(await fs.lstat(file)).isSymbolicLink())throw Error('changed')
    await fs.copyFile(file,backup,fs.constants.COPYFILE_EXCL)
    if(await digest(backup)!==previous||await digest(stage)!==next)throw Error('verification')
    await replace(stage,file)
    switched=true
    await boot(file,dir)
    return true
  }catch{
    if(switched){
      cleanup=false
      if(await digest(backup)!==previous||await digest(file)!==next)throw Error('backup retained')
      await replace(backup,file)
      cleanup=true
    }
    if(await digest(file)===previous)await reopen(file)
    return false
  }finally{
    if(cleanup)await fs.rm(dir,{recursive:true,force:true}).catch(()=>{})
  }
}
if(require.main===module&&process.send){
  process.once('message',job=>{
    if(job.pid!==process.ppid||path.dirname(job.dir)!==path.dirname(job.file)||
       !/^\.osuwave-update-[a-zA-Z0-9]{6}$/.test(path.basename(job.dir)))return process.exit(1)
    process.once('message',async msg=>{
      if(msg!=='install')return
      for(let i=0;i<300;i++){
        await wait(100)
        try{process.kill(job.pid,0)}catch(e){
          if(e.code==='ESRCH')await swap(job)
          return
        }
      }
      // The old application is still running. Leave its executable untouched.
      await fs.rm(job.dir,{recursive:true,force:true})
    })
    process.send('ready')
  })
}
module.exports={swap,handoff}
