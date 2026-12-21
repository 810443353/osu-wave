const fs=require('node:fs')
const {fileURLToPath}=require('node:url')
const {createHash}=require('node:crypto')

// Only hash files already in the main process's local library. A peer can never
// request a file path, a file read, or a copy of the guest's fingerprint.
function create(index,capacity=64){
  const cache=new Map()
  let pending=Promise.resolve()
  const limit=256*1024*1024
  async function digest(url){
    if(typeof url!=='string'||!url.startsWith('file:')||!index().has(url))return
    const path=fileURLToPath(url)
    const info=await fs.promises.stat(path)
    if(!info.isFile()||!info.size||info.size>limit)return
    const stamp=[info.size,info.mtimeMs,info.ctimeMs].join('/')
    const hit=cache.get(url)
    if(hit?.stamp===stamp)return hit.hash
    const sum=createHash('sha256')
    let bytes=0
    for await(const part of fs.createReadStream(path)){
      bytes+=part.length
      if(bytes>info.size)return
      sum.update(part)
    }
    if(bytes!==info.size||!index().has(url))return
    const hash=sum.digest('hex')
    if(cache.size>=capacity)cache.delete(cache.keys().next().value)
    cache.set(url,{stamp,hash})
    return hash
  }
  return url=>{
    pending=pending.then(()=>digest(url)).catch(()=>undefined)
    return pending
  }
}
module.exports={create}
