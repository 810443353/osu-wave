// Portable Windows wrapper / Linux AppImage. All inputs except the selected
// revision come from the main process and authenticated GitHub release metadata.
const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {spawn}=require('node:child_process')
const {digest}=require('./updates.cjs')
const {handoff}=require('./update-worker.cjs')
const {verifySignature}=require('./update-signature.cjs')
const hosts=['github.com','release-assets.githubusercontent.com','objects.githubusercontent.com']

function target(platform,env){
  const file=platform==='win32'?env.OSUWAVE_LAUNCHER:platform==='linux'?env.APPIMAGE:null
  if(!file||!path.isAbsolute(file)||!(platform==='win32'?/\.exe$/i:/\.AppImage$/i).test(file))return null
  return file
}
function artifact(release,name){
  const asset=release.assets?.find(a=>a.name===name&&a.state==='uploaded')
  if(!asset||!/^sha256:[a-f0-9]{64}$/.test(asset.digest)||!Number.isSafeInteger(asset.size)||
    asset.size<1024||asset.size>1024**3||!/^v?\d+(\.\d+){0,2}$/.test(release.tag_name))return
  const url='https://github.com/tohrumeow/osu-wave/releases/download/'+release.tag_name+'/'+name
  const sig=release.assets.find(a=>a.name===name+'.sig'&&a.state==='uploaded')
  if(asset.browser_download_url!==url||sig?.size!==64||sig.browser_download_url!==url+'.sig')return
  return {url,tag:release.tag_name,name,digest:asset.digest,size:asset.size}
}
async function response(source,signal,request){
  let url=new URL(source),res
  for(let i=0;i<5;i++){
    if(url.protocol!=='https:'||!hosts.includes(url.hostname)||url.port||url.username||url.password)throw Error('origin')
    res=await request(url,{signal,redirect:'manual',credentials:'omit',headers:{'User-Agent':'osu-wave','Accept-Encoding':'identity'}})
    if(![301,302,303,307,308].includes(res.status))break
    await res.body?.cancel()
    url=new URL(res.headers.get('location'),url)
  }
  if(res.status!==200||!res.body)throw Error('download')
  return res.body
}
async function authenticate(asset,signal,request=fetch){
  const body=await response(asset.url+'.sig',signal,request)
  const sig=Buffer.alloc(64)
  let length=0
  for await(const chunk of body){
    signal.throwIfAborted()
    if(length+chunk.length>64)throw Error('signature')
    sig.set(chunk,length)
    length+=chunk.length
  }
  verifySignature(asset,sig.subarray(0,length))
}
async function download(asset,file,platform,signal,progress,request=fetch){
  const body=await response(asset.url,signal,request)
  const fd=await fs.open(file,'wx',0o700)
  try{
    let size=0,last=0
    const hash=createHash('sha256')
    for await(const bytes of body){
      signal.throwIfAborted()
      size+=bytes.length
      if(size>asset.size)throw Error('size')
      hash.update(bytes)
      await fd.writeFile(bytes)
      const percent=Math.floor(size*100/asset.size)
      if(percent!==last)progress(last=percent)
    }
    if(size!==asset.size)throw Error('size')
    if('sha256:'+hash.digest('hex')!==asset.digest)throw Error('digest')
    await fd.sync()
  }finally{await fd.close()}
  await checkFormat(file,platform)
}
async function checkFormat(file,platform){
  if(!(await fs.lstat(file)).isFile())throw Error('target')
  const fd=await fs.open(file,'r')
  try{
    const b=Buffer.alloc(64)
    if((await fd.read(b,0,64,0)).bytesRead!==64)throw Error('format')
    if(platform==='win32'){
      const pe=Buffer.alloc(4)
      await fd.read(pe,0,4,b.readUInt32LE(60))
      if(b.toString('ascii',0,2)!=='MZ'||pe.readUInt32LE()!==0x4550)throw Error('format')
    }else if(b.readUInt32BE()!==0x7f454c46||b.readUInt16LE(18)!==62||b.toString('hex',8,11)!=='414902')throw Error('format')
  }finally{await fd.close()}
}
async function worker(job){
  const child=spawn(process.execPath,[require.resolve('./update-worker.cjs')],{
    detached:true,windowsHide:true,stdio:['ignore','ignore','ignore','ipc'],
    env:{...process.env,ELECTRON_RUN_AS_NODE:'1'}
  })
  const timer=setTimeout(()=>child.kill(),15000)
  try{
    const ready=new Promise((resolve,reject)=>{
      child.once('error',reject)
      child.once('exit',()=>reject(Error('worker')))
      child.once('message',msg=>msg==='ready'?resolve():reject(Error('worker')))
    })
    child.send(job)
    await ready
    child.send('install')
    child.disconnect()
    child.unref()
  }finally{clearTimeout(timer)}
}
function installer({file,platform,quit,progress,launch=worker}){
  let active
  return {
    cancel(){active?.abort()},
    async install(asset){
      if(active||!file||!asset)return 'failed'
      const controller=active=new AbortController()
      let dir
      try{
        await checkFormat(file,platform)
        dir=await fs.mkdtemp(path.join(path.dirname(file),'.osuwave-update-'))
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(600000)])
        await authenticate(asset,signal)
        await download(asset,path.join(dir,'next'),platform,signal,progress)
        const previous=await digest(file)
        if(previous===asset.digest)throw Error('identical')
        signal.throwIfAborted()
        await launch({dir,file,previous,next:asset.digest,pid:process.pid})
        dir=null
        quit()
        return 'restart'
      }catch{
        const result=controller.signal.aborted?'cancelled':'failed'
        if(dir)await fs.rm(dir,{recursive:true,force:true}).catch(()=>{})
        active=null
        return result
      }
    }
  }
}
module.exports={target,artifact,authenticate,download,installer,handoff}
