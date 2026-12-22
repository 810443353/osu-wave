// Import only chart text and the media it references. No archive paths on disk.
const fs=require('node:fs/promises')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {readEntry}=require('./packs.cjs')
const MB=1024*1024
const limit=256*MB
const audio=/\.(mp3|ogg|wav|flac|m4a|opus|aac)$/i
const image=/\.(jpg|jpeg|png|webp)$/i
const key=name=>name.replaceAll('\\','/').replace(/^\.\//,'').toLowerCase()

async function importSet(file,root,hasSet,expected){
  if((await fs.stat(file)).size>limit)throw Error('size')
  const zip=await require('yauzl').openPromise(file,{autoClose:false})
  let stage
  try{
    if(zip.entryCount>8192)throw Error('entries')
    const entries=new Map(),charts=[],assets=new Map(),hash=createHash('sha256')
    let bytes=0,setId=0
    for await(const e of zip.eachEntry()){
      if(/\.osu$/i.test(e.fileName))charts.push(e)
      if(audio.test(e.fileName)||image.test(e.fileName))entries.set(key(e.fileName),e)
    }
    const maps=[]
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
    if(setId&&hasSet(setId))return 'exists'
    const target=path.join(root,String(setId||hash.digest('hex')))
    if(await fs.stat(target).catch(()=>false))return 'exists'
    await fs.mkdir(root,{recursive:true})
    stage=await fs.mkdtemp(path.join(path.dirname(root),'.wave-import-'))
    for(const [e,name] of assets){
      if((bytes+=e.uncompressedSize)>limit)throw Error('size')
      await fs.writeFile(path.join(stage,name),await readEntry(zip,e,image.test(name)?24*MB:128*MB),{flag:'wx'})
    }
    for(const [i,map] of maps.entries())await fs.writeFile(path.join(stage,i+'.osu'),map,{flag:'wx'})
    await fs.rename(stage,target)
    stage=null
    return 'added'
  }finally{
    zip.close()
    if(stage)await fs.rm(stage,{recursive:true,force:true})
  }
}
module.exports={importSet,limit}
