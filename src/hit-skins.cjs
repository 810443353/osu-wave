const fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os')
const {sample}=require('./skin-index.cjs')
const {readEntry}=require('./packs.cjs')
const {safeEntries}=require('./zip-entries.cjs')
const MB=1024*1024
const u16=(b,p)=>b.readUInt16LE(p),u32=(b,p)=>b.readUInt32LE(p)
function check(ok){
  if(!ok)throw Error('Invalid CLI resources')
}

// ECMA-335 II.22, II.24.2.6. Widths in metadata table number order.
function widths(rows,heap){
  const s=heap&1?4:2,g=heap&2?4:2,b=heap&4?4:2
  const t=i=>rows[i]<65536?2:4
  const coded=(bits,...ids)=>ids.every(i=>rows[i]<2**(16-bits))?2:4
  const type=coded(2,2,1,27),method=coded(1,6,10),impl=coded(2,38,35,39)
  const attribute=coded(5,6,4,1,2,8,9,10,0,14,23,20,17,26,27,32,35,38,39,40,42,44,43)
  return [
    2+s+3*g,coded(2,0,26,35,1)+2*s,4+2*s+type+t(4)+t(6),t(4),
    2+s+b,t(6),8+s+b+t(8),t(8),
    4+s,t(2)+type,coded(3,2,1,26,6,27)+s+b,2+coded(2,4,8,23)+b,
    attribute+coded(3,6,10)+b,coded(1,4,8)+b,2+coded(2,2,6,32)+b,6+t(2),
    4+t(4),b,t(2)+t(20),t(20),
    2+s+type,t(2)+t(23),t(23),2+s+b,
    2+t(6)+coded(1,20,23),t(2)+2*method,s,b,
    2+coded(1,4,6)+s+t(26),4+t(4),8,4,
    16+b+2*s,4,12,12+2*b+2*s,
    4+t(35),12+t(35),4+s+b,8+2*s+impl,
    8+s+impl,2*t(2),4+coded(1,2,6)+s,method+b,t(42)+type
  ]
}
async function extractDllResources(dllPath,filterFn){
  const fh=await fs.open(dllPath,'r')
  try{
    const {size}=await fh.stat()
    async function read(pos,n){
      check(n>=0&&n<=64*MB&&pos>=0&&pos+n<=size)
      const buf=Buffer.alloc(n)
      for(let i=0;i<n;){
        const {bytesRead}=await fh.read(buf,i,n-i,pos+i)
        check(bytesRead)
        i+=bytesRead
      }
      return buf
    }
    const dos=await read(0,64),pe=u32(dos,60)
    check(u16(dos,0)===0x5a4d)
    const coff=await read(pe,24),count=u16(coff,6),len=u16(coff,20)
    check(u32(coff,0)===0x4550&&count>0&&count<=96)
    const opt=await read(pe+24,len),magic=u16(opt,0)
    const dd=magic===0x10b?96:magic===0x20b?112:0
    check(dd&&len>=dd+120&&u32(opt,dd-4)>14)
    const sections=await read(pe+24+len,count*40)
    function rvaToOffset(rva,n){
      for(let i=0;i<sections.length;i+=40){
        const delta=rva-u32(sections,i+12),raw=u32(sections,i+16)
        if(delta<0||delta>=Math.max(raw,u32(sections,i+8)))continue
        const pos=u32(sections,i+20)+delta
        check(delta+n<=raw&&pos+n<=size&&rva+n<=2**32)
        return pos
      }
      throw Error('Invalid CLI RVA')
    }
    const cliSize=u32(opt,dd+116)
    check(cliSize>=32)
    const cli=await read(rvaToOffset(u32(opt,dd+112),cliSize),32)
    const metaSize=u32(cli,12),resource=u32(cli,24),limit=u32(cli,28)
    check(metaSize>=20&&metaSize<=64*MB)
    const meta=rvaToOffset(u32(cli,8),metaSize)
    const root=await read(meta,Math.min(metaSize,16384))
    check(u32(root,0)===0x424a5342)
    let p=16+Math.ceil(u32(root,12)/4)*4
    const streams=u16(root,p+2),headers=new Map()
    p+=4
    for(let i=0;i<streams;i++){
      const start=u32(root,p),length=u32(root,p+4),end=root.indexOf(0,p+8)
      check(end>=p+8&&end<p+40&&start+length<=metaSize)
      headers.set(root.toString('ascii',p+8,end),[meta+start,length])
      p=Math.ceil((end+1)/4)*4
    }
    const tables=headers.get('#~')||headers.get('#-'),strings=headers.get('#Strings')
    check(tables&&strings&&tables[1]+strings[1]<=metaSize)
    const data=await read(...tables),names=await read(...strings)
    const heap=data[6],valid=data.readBigUInt64LE(8),rows=Array(64).fill(0)
    p=24
    for(let i=0;i<64;i++)if(valid&(1n<<BigInt(i))){
      rows[i]=u32(data,p)
      p+=4
    }
    if(heap&64)p+=4 // ExtraData
    const sizes=widths(rows,heap),stride=sizes[40],s=heap&1?4:2
    for(let i=0;i<40;i++)p+=sizes[i]*rows[i]
    check(p+stride*rows[40]<=data.length&&rows[40]<=100000)
    const result=new Map()
    let bytes=0
    for(let i=0;i<rows[40];i++,p+=stride){
      if(data.readUIntLE(p+8+s,stride-8-s))continue
      const start=data.readUIntLE(p+8,s)
      const end=names.subarray(start,start+4096).indexOf(0)
      check(end>0)
      const name=names.toString('utf8',start,start+end)
      if(!filterFn(name))continue
      const offset=u32(data,p)
      check(offset+4<=limit)
      const pos=rvaToOffset(resource+offset,4),n=u32(await read(pos,4),0)
      check(n>0&&n<=MB&&offset+4+n<=limit&&(bytes+=n)<=64*MB)
      rvaToOffset(resource+offset,4+n)
      result.set(name,await read(pos+4,n))
    }
    return result
  }finally{await fh.close()}
}

const gameplay='osu.Game.Resources.Samples.Gameplay.'
const OFFICIAL_PACKS=[
  {dir:'Classic (Legacy)',prefix:'osu.Game.Resources.Skins.Legacy.'},
  {dir:'Triangles',prefix:gameplay},
  {dir:'Argon',prefix:gameplay+'Argon.'},
  {dir:'Argon Pro',prefix:gameplay+'ArgonPro.'}
]
const wav=name=>sample.test(name)&&/\.wav$/i.test(name)
const stat=file=>fs.lstat(file).catch(err=>{
  if(err.code!=='ENOENT')throw err
})
async function directory(dir){
  await fs.mkdir(dir,{recursive:true})
  if(!(await fs.lstat(dir)).isDirectory())throw Error('Invalid skin directory')
}
async function list(dir){
  if(!(await stat(dir))?.isDirectory())return []
  return fs.readdir(dir,{withFileTypes:true})
}
const syncing=new Map()
function syncOfficialLazerSkins(root,options={}){
  const key=path.resolve(root)
  const task=(syncing.get(key)||Promise.resolve()).catch(()=>{}).then(()=>sync(key,options))
  syncing.set(key,task)
  return task.finally(()=>{if(syncing.get(key)===task)syncing.delete(key)})
}
async function sync(root,options){
  const dll='osu.Game.Resources.dll'
  const paths=options.dllPaths??[
    process.env.LOCALAPPDATA&&path.join(process.env.LOCALAPPDATA,'osulazer','current',dll),
    path.join(os.homedir(),'AppData','Local','osulazer','current',dll),
    '/Applications/osu!.app/Contents/Resources/'+dll
  ]
  let marker
  for(const dllPath of new Set(paths.filter(Boolean))){
    const info=await fs.stat(dllPath).catch(()=>null)
    if(info?.isFile()){
      marker={version:1,dllPath,size:info.size,mtimeMs:info.mtimeMs}
      break
    }
  }
  if(!marker)return {synced:false,packs:[]}
  const cache=path.join(root,'.official-lazer.json'),base=path.join(root,'official')
  const packs=OFFICIAL_PACKS.map(pack=>pack.dir)
  const saved=await fs.readFile(cache,'utf8').then(JSON.parse).catch(()=>null)
  async function complete(dir){
    for(const pack of packs){
      const folder=path.join(dir,pack)
      const files=(await list(folder)).filter(f=>f.isFile()&&wav(f.name))
      if(!files.length)return false
      for(const file of files)if(!(await stat(path.join(folder,file.name)))?.size)return false
    }
    return true
  }
  await directory(base)
  if(Object.keys(marker).every(k=>marker[k]===saved?.[k])&&await complete(base))
    return {synced:false,cached:true,packs}
  const matches=new Map()
  const resources=await extractDllResources(marker.dllPath,name=>{
    for(const {dir,prefix} of OFFICIAL_PACKS){
      const file=name.slice(prefix.length).toLowerCase()
      if(name.startsWith(prefix)&&wav(file)){
        matches.set(name,[dir,file])
        return true
      }
    }
  })
  const stage=await fs.mkdtemp(path.join(base,'.tmp-'))
  try{
    for(const dir of packs)await fs.mkdir(path.join(stage,dir))
    for(const [name,buf] of resources)
      await fs.writeFile(path.join(stage,...matches.get(name)),buf,{flag:'wx'})
    check(await complete(stage))
    await fs.writeFile(path.join(stage,'marker'),JSON.stringify(marker))
    for(const dir of packs){
      const target=path.join(base,dir),old=path.join(stage,'old-'+dir)
      const existing=await stat(target)
      if(existing){
        check(existing.isDirectory())
        await fs.rename(target,old)
      }
      try{await fs.rename(path.join(stage,dir),target)}
      catch(err){
        if(existing)await fs.rename(old,target)
        throw err
      }
    }
    await fs.rename(path.join(stage,'marker'),cache)
    return {synced:true,cached:false,packs}
  }finally{await fs.rm(stage,{recursive:true,force:true})}
}

const imported='imported · '
const device=/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i
function sanitize(name){
  const cleaned=name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').trim().replace(/^\.+/,'')
    .replace(/\.{2,}/g,'.').slice(0,80).replace(/[ .]+$/,'')
  return !cleaned||device.test(cleaned)?'Skin':cleaned
}
async function importHitSkin(source,root){
  const info=await fs.lstat(source),folder=info.isDirectory()
  const candidates=new Map(),files=new Map()
  let zip,bytes=0,title
  function add(file,size,read){
    const parts=file.split('/'),name=parts.at(-1).toLowerCase()
    if(!size||!(name==='skin.ini'?size<=128*1024:sample.test(name)&&size<=MB))return
    if(!candidates.has(name)||parts.length<candidates.get(name).depth)
      candidates.set(name,{depth:parts.length,size,read})
  }
  try{
    if(folder){
      for(const f of await list(source)){
        if(!f.isFile()||!(sample.test(f.name)||/^skin\.ini$/i.test(f.name)))continue
        const file=path.join(source,f.name),meta=await fs.lstat(file)
        if(meta.isFile())add(f.name,meta.size,async()=>{
          const fh=await fs.open(file,'r')
          try{
            const buf=Buffer.alloc(meta.size)
            return (await fh.read(buf)).bytesRead===meta.size?buf:null
          }finally{await fh.close()}
        })
      }
    }else{
      if(!info.isFile()||info.size>256*MB||!/\.osk$/i.test(source))return {ok:false}
      zip=await require('yauzl').openPromise(source,{autoClose:false,decodeStrings:false})
      if(zip.entryCount>8192)return {ok:false}
      for await(const e of safeEntries(zip))
        add(e.fileName,e.uncompressedSize,()=>readEntry(zip,e,e.uncompressedSize))
    }
    for(const [name,{size,read}] of candidates){
      if(name!=='skin.ini'&&(bytes+=size)>16*MB)return {ok:false}
      const buf=await read().catch(()=>null)
      if(!buf)continue
      if(name==='skin.ini')title=buf.toString('utf8').match(/^\s*Name\s*:\s*([^\r\n]+)/im)?.[1]
      else files.set(name,buf)
    }
  }finally{zip?.close()}
  if(!files.size)return {ok:false,error:'empty'}
  const stem=sanitize(title||path.basename(source,folder?'':path.extname(source)))
  const base=path.join(root,'imported')
  await directory(base)
  const stage=await fs.mkdtemp(path.join(root,'.tmp-'))
  try{
    for(const [name,buf] of files)await fs.writeFile(path.join(stage,name),buf,{flag:'wx'})
    for(let i=1;;i++){
      const suffix=i===1?'':' ('+i+')',name=stem.slice(0,80-suffix.length)+suffix
      const target=path.join(base,name)
      if(await stat(target))continue
      try{await fs.rename(stage,target)}
      catch(err){
        if(await stat(target))continue
        throw err
      }
      return {ok:true,name:imported+name,count:files.size}
    }
  }finally{await fs.rm(stage,{recursive:true,force:true})}
}
async function removeHitSkin(name,root){
  if(typeof name!=='string'||!name.startsWith(imported))return {ok:false}
  const folder=name.slice(imported.length)
  if(!folder||folder!==sanitize(folder)||path.dirname(folder)!=='.')return {ok:false}
  const base=path.resolve(root,'imported'),target=path.resolve(base,folder)
  try{
    if(path.dirname(target)!==base||!(await fs.lstat(base)).isDirectory()||
      !(await fs.lstat(target)).isDirectory())return {ok:false}
    await fs.rm(target,{recursive:true,force:false})
    return {ok:true}
  }catch{return {ok:false}}
}
async function discoverManagedSkins(root){
  const found=new Map()
  for(const [kind,prefix] of [['official','osu! · '],['imported',imported]]){
    const base=path.join(root,kind)
    for(const dir of await list(base).catch(()=>[])){
      if(!dir.isDirectory()||dir.name.startsWith('.'))continue
      const folder=path.join(base,dir.name),files=new Map()
      for(const f of await list(folder).catch(()=>[]))
        if(f.isFile()&&sample.test(f.name))files.set(f.name.toLowerCase(),path.join(folder,f.name))
      if(files.size)found.set(prefix+dir.name,files)
    }
  }
  return found
}
module.exports={extractDllResources,syncOfficialLazerSkins,importHitSkin,removeHitSkin,discoverManagedSkins,OFFICIAL_PACKS}
