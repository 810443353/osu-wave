// Only a public set number leaves the PC. Never unpack paths from a map archive.
const fs=require('node:fs/promises'),path=require('node:path')
const {pathToFileURL}=require('node:url')
const {createHash}=require('node:crypto')
const {readEntry}=require('./packs.cjs')
const rules=require('./room.js')
const MB=1048576,limit=128*MB
const mirrors=['https://mirror.hinamizawa.ai/api/v1/hinai/d/','https://catboy.best/d/']
const digest=b=>createHash('sha256').update(b).digest('hex')
const audio=/\.(mp3|ogg|wav|m4a|flac|opus|aac)$/i
async function extract(file,ref,hash,signal){
  const zip=await require('yauzl').openPromise(file,{autoClose:false})
  try{
    if(zip.entryCount>4096)throw Error('archive too large')
    const songs=[],charts=[]
    for await(const e of zip.eachEntry()){
      signal.throwIfAborted()
      if(audio.test(e.fileName))songs.push(e)
      if(/\.osu$/i.test(e.fileName))charts.push(e)
    }
    let bytes=0
    // A guest has the host's exact recording digest. A host receiving a new
    // guest choice must instead verify the chart and its referenced audio.
    let metadata
    if(!hash){
      const names=new Set()
      for(const chart of charts){
        signal.throwIfAborted()
        if((bytes+=chart.uncompressedSize)>32*MB)throw Error('chart limit')
        const data=(await readEntry(zip,chart,8*MB)).toString('utf8')
        const get=k=>new RegExp('^'+k+'[ \\t]*:([^\\r\\n]*)','mi').exec(data)?.[1].trim()||''
        if(+get('BeatmapSetID')!==ref.setId||ref.mapId&&+get('BeatmapID')!==ref.mapId)continue
        const name=get('AudioFilename').replace(/^"|"$/g,'').toLowerCase()
        if(!name)continue
        names.add(name)
        metadata=rules.ref({setId:ref.setId,mapId:+get('BeatmapID'),title:get('Title'),artist:get('Artist')})
        if(ref.mapId)break
      }
      if(names.size!==1)throw Error('ambiguous selection')
      songs.splice(0,songs.length,...songs.filter(e=>names.has(e.fileName.toLowerCase())))
    }
    for(const entry of songs){
      signal.throwIfAborted()
      if(!entry.uncompressedSize||(bytes+=entry.uncompressedSize)>limit)break
      const data=await readEntry(zip,entry,64*MB),sum=digest(data)
      if(!hash||sum===hash)return {data,sum,ext:path.extname(entry.fileName).toLowerCase(),metadata}
    }
    throw Error('recording mismatch')
  }finally{zip.close()}
}
async function download(url,file,signal,request){
  const res=await request(url,{signal,redirect:'error',headers:{'User-Agent':'osu!wave/2.1'}})
  if(res.status!==200||Number(res.headers.get('content-length'))>limit){
    await res.body?.cancel()
    throw Object.assign(Error('mirror unavailable'),{stop:[410,429,451].includes(res.status)})
  }
  let size=0
  async function* chunks(){
    for await(const buf of res.body){
      if((size+=buf.length)>limit)throw Error('archive too large')
      yield buf
    }
  }
  await fs.writeFile(file,chunks(),{signal})
}
function create(dir,request=fetch){
  const saved=new Map()
  let active,tail=Promise.resolve()
  const cancel=()=>{active?.abort();active=null}
  async function run(ref,hash,controller){
    const signal=controller.signal
    signal.throwIfAborted()
    await fs.mkdir(dir,{recursive:true})
    const files=await fs.readdir(dir)
    const cached=hash&&files.find(f=>path.parse(f).name===hash&&audio.test(f))
    if(cached){
      const f=path.join(dir,cached)
      if((await fs.stat(f)).size<=64*MB&&digest(await fs.readFile(f))===hash){
        saved.set(pathToFileURL(f).href,f)
        return {...ref,audio:pathToFileURL(f).href,source:'room'}
      }
    }
    const tmp=await fs.mkdtemp(path.join(dir,'fetch-')),file=path.join(tmp,'set.osz')
    try{
      for(const base of mirrors){
        signal.throwIfAborted()
        try{
          const attempt=AbortSignal.any([signal,AbortSignal.timeout(30000)])
          await download(base+ref.setId+'n',file,attempt,request)
          const {data,sum,ext,metadata}=await extract(file,ref,hash,attempt)
          attempt.throwIfAborted()
          const target=path.join(dir,sum+ext)
          await fs.writeFile(path.join(tmp,'audio'),data)
          signal.throwIfAborted()
          await fs.rename(path.join(tmp,'audio'),target)
          const url=pathToFileURL(target).href
          saved.set(url,target)
          // Prune only our own named cache files, never osu! installation files.
          const older=[]
          for(const name of files){
            if(!/^[a-f0-9]{64}\.[a-z0-9]+$/.test(name)||!audio.test(name)||name===sum+ext)continue
            const f=path.join(dir,name),stat=await fs.stat(f).catch(()=>null)
            if(stat)older.push({f,stat})
          }
          let size=data.length
          for(const {f,stat} of older.sort((a,b)=>b.stat.mtimeMs-a.stat.mtimeMs)){
            if((size+=stat.size)>512*MB){
              await fs.unlink(f).catch(()=>{})
              saved.delete(pathToFileURL(f).href)
            }
          }
          return {...(metadata||ref),audio:url,source:'room'}
        }catch(e){if(e.stop||signal.aborted)break}
      }
    }finally{await fs.rm(tmp,{recursive:true,force:true})}
  }
  return {cancel,saved,fetch(song,hash){
    const ref=rules.ref(song)
    if(!ref||hash!==undefined&&!rules.hash(hash)||song.mapId&&!ref.mapId)return Promise.resolve()
    cancel()
    const controller=active=new AbortController()
    tail=tail.then(()=>run(ref,hash,controller)).catch(()=>undefined)
    return tail
  }}
}
module.exports={create}
