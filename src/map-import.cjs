// Import only chart text and the media it references. No archive paths on disk.
const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {readEntry}=require('./packs.cjs')
const {safeEntries}=require('./zip-entries.cjs')
const MB=1024*1024
const limit=256*MB
const audio=/\.(mp3|ogg|wav|flac|m4a|opus|aac)$/i
const image=/\.(jpg|jpeg|png|webp)$/i
const bank=/^(?:normal|soft|drum)-hit(?:normal|whistle|finish|clap)(?:[1-9]\d{0,3})?\.(?:wav|ogg|mp3)$/i
const reserved=/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9]) *(?:\..*)?$/i
function safeSampleRel(rel){
  if(typeof rel!=='string'||!rel||rel.length>180||rel.startsWith('/')||rel.endsWith('/'))return false
  if(/[\\:*?"<>|\x00-\x1f]/.test(rel)||!/\.(?:wav|ogg|mp3)$/i.test(rel))return false
  const parts=rel.split('/')
  if(parts.length>4)return false
  for(let i=0;i<parts.length;i++){
    const p=parts[i]
    if(!p||p==='.'||p==='..'||p.startsWith('.')||/[ .]$/.test(p)||reserved.test(p))return false
    if(i===parts.length-1){
      const stem=p.slice(0,-4)
      if(!stem||/[ .]$/.test(stem))return false
      if(parts.length===1&&/^media-\d+\./i.test(p))return false
    }
  }
  return true
}
const key=name=>name.replaceAll('\\','/').replace(/^\.\//,'').toLowerCase()

async function importSet(file,root,hasSet,expected){
  return (await importSetDetailed(file,root,hasSet,expected)).state
}
async function importSetDetailed(file,root,hasSet,expected){
  if((await fs.stat(file)).size>limit)throw Error('size')
  const zip=await require('yauzl').openPromise(file,{autoClose:false,decodeStrings:false})
  let stage
  try{
    if(zip.entryCount>8192)throw Error('entries')
    const entries=new Map(),charts=[],assets=new Map(),hash=createHash('sha256')
    let bytes=0,setId=0
    for await(const e of safeEntries(zip)){
      if(/\.osu$/i.test(e.fileName))charts.push(e)
      if(audio.test(e.fileName)||image.test(e.fileName))entries.set(key(e.fileName),e)
    }
    const maps=[],samples=new Map()
    for(const entry of charts){
      if((bytes+=entry.uncompressedSize)>48*MB)throw Error('charts')
      const body=await readEntry(zip,entry,12*MB)
      hash.update(body)
      const text=body.toString('utf8')
      if(!/osu file format v\d+/i.test(text.slice(0,100)))continue
      const dir=entry.fileName.slice(0,entry.fileName.lastIndexOf('/')+1)
      const resolve=name=>entries.get(key(dir+name))
      const sound=resolve(text.match(/^AudioFilename:[ \t]*([^\r\n]+)/mi)?.[1].trim().replace(/^"|"$/g,'')||'')
      if(!sound||!audio.test(sound.fileName))continue
      const folder=key(dir)
      if(!samples.has(folder))samples.set(folder,{exact:new Set(),stems:new Set()})
      const bucket=samples.get(folder)
      if(/:[^:\r\n]*:[^:\r\n]*:[^:\r\n]*:[^:\r\n,\s]/m.test(text)){
        try{
          for(const {filename} of require('./hitsounds.cjs').parse(text).sounds){
            if(!filename)continue
            if(/\.(?:wav|ogg|mp3)$/i.test(filename)){
              if(safeSampleRel(filename))bucket.exact.add(filename)
            }else if(safeSampleRel(filename+'.wav'))bucket.stems.add(filename)
          }
        }catch{ /* Optional custom sounds may exceed the playback parser's limits. */ }
      }
      const id=Number(text.match(/^BeatmapSetID:[ \t]*(\d+)/mi)?.[1])||0
      if(id>0){
        if(!Number.isSafeInteger(id)||setId&&id!==setId)throw Error('mixed')
        setId=id
      }
      function asset(e){
        if(!assets.has(e))assets.set(e,'media-'+assets.size+path.extname(e.fileName).toLowerCase())
        return assets.get(e)
      }
      const updated=text.replace(/^AudioFilename:[^\r\n]*/mi,'AudioFilename: '+asset(sound))
        .replace(/^((?:0|Background),\s*0,\s*")([^"]+)"/mi,(line,prefix,name)=>{
          const bg=resolve(name)
          return bg&&image.test(bg.fileName)?prefix+asset(bg)+'"':line
        })
      maps.push(updated)
    }
    if(!maps.length||expected&&setId!==expected)throw Error('map')
    const target=path.join(root,String(setId||hash.digest('hex')))
    if(setId&&hasSet(setId)||await fs.stat(target).catch(()=>false))return {state:'exists',setId,dir:target}
    await fs.mkdir(root,{recursive:true})
    stage=await fs.mkdtemp(path.join(path.dirname(root),'.wave-import-'))
    for(const [e,name] of assets){
      if((bytes+=e.uncompressedSize)>limit)throw Error('size')
      await fs.writeFile(path.join(stage,name),await readEntry(zip,e,image.test(name)?24*MB:128*MB),{flag:'wx'})
    }
    const written=new Set(),stageRoot=path.resolve(stage)
    const folders=[...samples.keys()].sort((a,b)=>b.length-a.length)
    let sampleBytes=0
    for(const [file,e] of entries){
      if(written.size>=512)break
      const folder=folders.find(f=>file.startsWith(f))
      if(folder===undefined||assets.has(e))continue
      const rel=file.slice(folder.length),custom=samples.get(folder)
      if(!custom||written.has(rel)||!safeSampleRel(rel))continue
      const isStandard=!rel.includes('/')&&bank.test(rel)
      const stem=rel.replace(/\.(?:wav|ogg|mp3)$/i,'')
      if(!(isStandard||custom.exact.has(rel)||custom.stems.has(stem)))continue
      const n=e.uncompressedSize
      if(!n||n>MB||sampleBytes+n>24*MB||bytes+n>limit)continue
      bytes+=n
      sampleBytes+=n
      const buf=await readEntry(zip,e,MB).catch(()=>null)
      if(!buf)continue
      const dest=path.join(stage,...rel.split('/'))
      if(!path.resolve(dest).startsWith(stageRoot+path.sep))continue
      if(rel.includes('/'))await fs.mkdir(path.dirname(dest),{recursive:true})
      try{await fs.writeFile(dest,buf,{flag:'wx'})}
      catch(err){
        if(err.code==='EEXIST'||err.code==='ENAMETOOLONG')continue
        throw err
      }
      written.add(rel)
    }
    for(const [i,map] of maps.entries())await fs.writeFile(path.join(stage,i+'.osu'),map,{flag:'wx'})
    await fs.rename(stage,target)
    stage=null
    return {state:'added',setId,dir:target}
  }finally{
    zip.close()
    if(stage)await fs.rm(stage,{recursive:true,force:true})
  }
}
module.exports={importSet,importSetDetailed,limit}
