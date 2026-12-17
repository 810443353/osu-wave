const fs=require('node:fs/promises')
const path=require('node:path')
const {readEntry}=require('./packs.cjs')
const maxPNG=2*1024*1024
const maxIni=128*1024
function png(bytes){
  if(!bytes||bytes.length<33||bytes.length>maxPNG||
     bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.toString('ascii',12,16)!=='IHDR')
    throw Error('png')
  for(const offset of [16,20]){
    const n=bytes.readUInt32BE(offset)
    if(n===0||n>1024)throw Error('size')
  }
  return 'data:image/png;base64,'+bytes.toString('base64')
}
async function local(file,max){
  const stat=await fs.lstat(file)
  if(!stat.isFile()||stat.size>max)throw Error('size')
  return fs.readFile(file)
}
async function skinParts(name,read,cursor){
  async function part(key){
    for(const suffix of ['@2x.png','.png']){
      const file=key+suffix
      const bytes=await read(file,maxPNG).catch(()=>null)
      if(!bytes)continue
      try{return {data:png(bytes),scale:suffix.startsWith('@')?2:1}}catch{}
    }
  }
  const base=cursor||await part('cursor')
  if(!base)throw Error('cursor')
  const middle=await part('cursormiddle')
  const trail=await part('cursortrail')
  const ini=await read('skin.ini',maxIni).catch(()=>null)
  const centered=!/^\s*CursorCentre\s*:\s*0\b/im.test(ini?.toString('utf8')||'')
  return {name,base,middle,trail,centered}
}
async function readCursor(file){
  const name=path.basename(file)
  if(/\.png$/i.test(file)){
    const base={data:png(await local(file,maxPNG)),scale:/@2x\.png$/i.test(name)?2:1}
    if(!/^cursor(?:@2x)?\.png$/i.test(name))return {name,base,centered:true}
    const folder=path.dirname(file)
    return skinParts(path.basename(folder),(key,max)=>local(path.join(folder,key),max),base)
  }
  if(!/\.osk$/i.test(file))throw Error('type')
  const stat=await fs.lstat(file)
  if(!stat.isFile()||stat.size>256*1024*1024)throw Error('size')
  const zip=await require('yauzl').openPromise(file,{autoClose:false})
  try{
    if(zip.entryCount>8192)throw Error('size')
    const files=new Map()
    // Only read cursor assets. No entry is extracted to the file system.
    for await(const entry of zip.eachEntry()){
      const key=entry.fileName.toLowerCase()
      if(!/^(?:[^/]+\/)?(?:cursor(?:trail|middle)?(?:@2x)?\.png|skin\.ini)$/.test(key))continue
      if(entry.compressedSize<=maxPNG+4096)files.set(key,entry)
    }
    const cursor=Array.from(files.keys()).find(key=>/^cursor(?:@2x)?\.png$/.test(key))||
      Array.from(files.keys()).find(key=>/\/cursor(?:@2x)?\.png$/.test(key))
    if(!cursor)throw Error('cursor')
    const folder=cursor.slice(0,cursor.lastIndexOf('/')+1)
    return await skinParts(name,async(key,max)=>{
      const entry=files.get(folder+key)
      return entry&&readEntry(zip,entry,max)
    })
  }finally{zip.close()}
}
async function readInstalled(item){
  if(item.path)return readCursor(item.path)
  return skinParts(item.name,async(key,max)=>item.files.has(key)?local(item.files.get(key),max):null)
}
async function installedCursors(roots,lazer=[]){
  const found=[],seen=new Set()
  for(const root of roots){
    if(typeof root!=='string')continue
    const base=path.basename(root).toLowerCase()==='songs'?path.dirname(root):root
    const skins=path.join(base,'Skins')
    if(seen.has(skins))continue
    seen.add(skins)
    const folders=await fs.readdir(skins,{withFileTypes:true}).catch(()=>[])
    for(const dir of folders){
      if(!dir.isDirectory())continue
      const folder=path.join(skins,dir.name)
      const files=await fs.readdir(folder).catch(()=>[])
      const file=files.find(n=>/^cursor@2x\.png$/i.test(n))||files.find(n=>/^cursor\.png$/i.test(n))
      if(file)found.push({name:dir.name,path:path.join(folder,file)})
    }
  }
  const used=new Set(found.map(r=>r.name))
  for(const item of lazer){
    if(!item.files.has('cursor.png')&&!item.files.has('cursor@2x.png'))continue
    const name=require('./skin-index.cjs').unique(item.name,used)
    used.add(name)
    found.push({name,files:item.files})
  }
  return found.sort((a,b)=>Number(!!b.path)-Number(!!a.path)||a.name.localeCompare(b.name))
}
const labels=items=>items.map(item=>item.path?'stable · '+item.name:item.name)
module.exports={readCursor,installedCursors,readInstalled,labels}
