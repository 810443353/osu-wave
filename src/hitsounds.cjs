// Read object timing for one selected difficulty. No audio files are read during a normal scan.
const fs=require('node:fs/promises'),path=require('node:path')
const {fileURLToPath,pathToFileURL}=require('node:url')
const banks=['','normal','soft','drum']
const kinds=['normal','whistle','finish','clap']
const hash=/^[a-f0-9]{64}$/i
const STANDARD_HITSOUND=/^(?:normal|soft|drum)-hit(?:normal|whistle|finish|clap)\d*\.(?:wav|ogg|mp3)$/i
const SAMPLE_EXTS=['.wav','.ogg','.mp3']
const sampleExtRe=/\.(?:wav|ogg|mp3)$/i
const maxSampleBytes=2*1024*1024
const maxTotalSampleBytes=32*1024*1024
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi))
function normalizeSampleRef(raw){
  if(typeof raw!=='string')return ''
  let s=raw.trim().replaceAll('\\','/')
  while(s.startsWith('./'))s=s.slice(2)
  s=s.toLowerCase()
  if(!s||s.length>180||s.startsWith('/')||s.endsWith('/')||/[:*?"<>|\x00-\x1f]/.test(s))return ''
  const parts=s.split('/')
  if(parts.length>4||parts.some(p=>!p||p==='.'||p==='..'))return ''
  const base=parts[parts.length-1]
  if(base.startsWith('.'))return ''
  if(sampleExtRe.test(base))return s
  return !base.includes('.')?s:''
}
async function resolveCaseInsensitiveInDir(rootDir,relPath){
  const parts=relPath.split('/')
  if(!parts.length||parts.length>4)return null
  const base=path.resolve(rootDir)
  let cur=base
  for(let i=0;i<parts.length;i++){
    const entries=await fs.readdir(cur,{withFileTypes:true}).catch(()=>null)
    if(!entries)return null
    const want=parts[i].toLowerCase()
    const match=entries.find(e=>e.name.toLowerCase()===want)
    if(!match)return null
    const next=path.resolve(cur,match.name)
    if(!next.startsWith(base+path.sep))return null
    const st=await fs.lstat(next).catch(()=>null)
    if(!st||st.isSymbolicLink())return null
    if(i<parts.length-1?!st.isDirectory():!st.isFile())return null
    cur=next
  }
  return cur
}
function parse(text){
  text=String(text||'').replace(/^\ufeff/,'')
  const read=k=>text.match(new RegExp('^'+k+':[ \\t]*(.*)$','mi'))?.[1].trim()
  const section=name=>text.split(new RegExp('^\\['+name+'\\][ \\t]*\\r?$','mi'),2)[1]?.split(/^\[/m,1)[0].split(/\r?\n/)||[]
  const mode=Number(read('Mode'))||0,base=banks.indexOf(read('SampleSet')?.toLowerCase())
  const multiplier=clamp(Number(read('SliderMultiplier'))||1.4,.1,10)
  const timing=[]
  for(const line of section('TimingPoints')){
    const [at,ms,,bank,index,volume,red]=line.split(',').map(Number)
    if(!Number.isFinite(at)||!Number.isFinite(ms)||ms===0)continue
    timing.push({at,ms,bank:banks[bank]?bank:Math.max(base,1),index:index||0,
      volume:Number.isFinite(volume)?clamp(volume,0,100):100,red:red!==0&&ms>0})
    if(timing.length>50000)throw Error('Timing point limit')
  }
  timing.sort((a,b)=>a.at-b.at)
  let beat=500
  for(const p of timing){
    if(p.red)beat=clamp(p.ms,10,60000)
    p.beat=beat
    p.sv=p.ms<0?clamp(-100/p.ms,.1,10):1
  }
  function point(at){
    let lo=0,hi=timing.length
    while(lo<hi){
      const m=(lo+hi)>>1
      if(timing[m].at<=at)lo=m+1
      else hi=m
    }
    return timing[lo-1]||{bank:Math.max(base,1),volume:100,index:0,beat:500,sv:1}
  }
  const sounds=[],ids=new Map(),events=[]
  function hit(at,flags,spec,edge){
    if(!Number.isFinite(at)||at<0||at>24*3600000)return
    if(events.length>=50000)throw Error('Hit limit')
    const p=point(at)
    const [b,a,i,v,f]=spec
    const [n,add]=(edge||'').split(':').map(Number)
    const normal=banks[n]||banks[+b]||banks[p.bank],extra=banks[add]||banks[+a]||normal
    const index=clamp(Math.trunc(+i||p.index),0,10000)
    const volume=clamp(+v||p.volume,0,100)
    if(!volume)return
    const keys=[]
    function push(bank,kind,filename=''){
      const id=[bank,kind,index,filename].join('|')
      if(!ids.has(id)){
        if(sounds.length>=512)return
        ids.set(id,sounds.length)
        sounds.push({bank,kind,index,filename})
      }
      keys.push(ids.get(id))
    }
    const custom=normalizeSampleRef(f)
    if(mode!==3||!flags||(flags&1))push(normal,'normal',custom)
    else if(custom)push(normal,'normal',custom)
    for(let k=1;k<=3;k++)if(flags&(1<<k))push(extra,kinds[k])
    if(keys.length)events.push([at,volume,keys])
  }
  for(const line of section('HitObjects')){
    if(!line||line.startsWith('//')||line.length>65536)continue
    const row=line.split(','),time=Number(row[2]),type=Number(row[3]),flags=+row[4]&15
    if(!Number.isFinite(time))continue
    if(type&2){
      const count=clamp(Math.trunc(+row[6]||1),1,256),p=point(time)
      const span=(+row[7]||0)/(multiplier*100*p.sv)*p.beat
      const flagsByEdge=(row[8]||'').split('|'),sets=(row[9]||'').split('|'),spec=(row[10]||'').split(':')
      for(let j=0;j<=(span>0?count:0);j++){
        hit(time+j*span,flagsByEdge[j]?+flagsByEdge[j]&15:flags,spec,sets[j])
      }
    }else if(type&8)hit(+row[5],flags,(row[6]||'').split(':'))
    else if(type&128)hit(time,flags,(row[5]||'').split(':').slice(1))
    else if(type&1)hit(time,flags,(row[5]||'').split(':'))
  }
  events.sort((a,b)=>a[0]-b[0])
  return {sounds,events}
}
// Resolve skins in the main process. The renderer can only select a name
// returned by the last discovery, never supply a directory or a sample path.
async function installed(roots,lazer=[],extraSkins=null){
  const index=require('./skin-index.cjs')
  const found=new Map(),seen=new Set()
  for(const root of roots){
    const base=path.basename(root).toLowerCase()==='songs'?path.dirname(root):root
    const dir=path.join(base,'Skins')
    if(seen.has(dir))continue
    seen.add(dir)
    if(!(await fs.lstat(dir).catch(()=>null))?.isDirectory())continue
    for(const entry of await fs.readdir(dir,{withFileTypes:true}).catch(()=>[])){
      if(!entry.isDirectory())continue
      const folder=path.join(dir,entry.name)
      const files=new Map()
      for(const f of await fs.readdir(folder,{withFileTypes:true}).catch(()=>[])){
        if(f.isFile()&&index.sample.test(f.name))
          files.set(f.name.toLowerCase(),path.join(folder,f.name))
      }
      if(files.size&&!found.has(entry.name))found.set(entry.name,files)
    }
  }
  for(const item of lazer){
    const files=new Map([...item.files].filter(([key])=>index.sample.test(key)))
    if(!files.size)continue
    const name=index.unique(item.name,found)
    found.set(name,files)
  }
  if(extraSkins instanceof Map)for(const [name,files] of extraSkins){
    if(found.has(name)||!files?.size)continue
    const filtered=new Map([...files].filter(([key])=>index.sample.test(key)))
    if(filtered.size)found.set(name,filtered)
  }
  return found
}
function sample(files,name){
  return files&&(files.get(name+'.wav')||files.get(name+'.ogg')||files.get(name+'.mp3'))
}
async function load(track,index,skin,skinOnly=false){
  if(!track?.map||!Number.isInteger(index)||index<0||index>=track.charts?.length)return
  const chart=track.charts?.[index]
  if(!chart)return
  const map=fileURLToPath(track.map),dir=path.dirname(map),lazer=track.source==='lazer'
  const root=path.dirname(path.dirname(dir))
  const resolve=h=>hash.test(h)?path.join(root,h[0],h.slice(0,2),h):null
  const selected=!chart.file&&index===0?map:lazer?resolve(chart.file):
    /^[^\\/:*?"<>|\0]+\.osu$/i.test(chart.file)?path.join(dir,chart.file):null
  if(!selected)return
  const stat=await fs.lstat(selected)
  if(!stat.isFile()||stat.size>8*1024*1024)return
  const result=parse(await fs.readFile(selected,'utf8'))
  const assets=new Map()
  if(lazer){
    for(const [name,h] of require('./media-index.cjs').unpack(track.sampleIndex,track.samples)){
      const rel=normalizeSampleRef(name)
      if(rel&&sampleExtRe.test(rel)&&hash.test(h))assets.set(rel,resolve(h))
    }
  }else{
    for(const entry of await fs.readdir(dir,{withFileTypes:true})){
      if(!entry.isFile())continue
      const rel=normalizeSampleRef(entry.name)
      if(rel&&sampleExtRe.test(rel))assets.set(rel,path.join(dir,entry.name))
    }
  }
  const notMainAudio=file=>file&&pathToFileURL(file).href!==track.audio
  const pickSample=(files,stem)=>{
    if(!files)return null
    for(const ext of SAMPLE_EXTS){
      const file=files.get(stem+ext)
      if(notMainAudio(file))return file
    }
    return null
  }
  const customCache=new Map()
  async function resolveCustom(filename){
    if(!filename)return null
    if(customCache.has(filename))return customCache.get(filename)
    const candidates=sampleExtRe.test(filename)?[filename]:SAMPLE_EXTS.map(ext=>filename+ext)
    let found=null
    for(const cand of candidates){
      let file=assets.get(cand)
      if(!file&&!lazer&&cand.includes('/'))file=await resolveCaseInsensitiveInDir(dir,cand)
      if(notMainAudio(file)){found={rel:cand,file};break}
    }
    customCache.set(filename,found)
    return found
  }
  async function resolveBeatmapFile(sound){
    const custom=await resolveCustom(sound.filename)
    if(custom)return custom.file
    const name=sound.bank+'-hit'+sound.kind
    if(sound.index>1){
      const indexed=pickSample(assets,name+sound.index)
      if(indexed)return indexed
    }
    return pickSample(assets,name)
  }
  function resolveSkinFile(sound){
    const name=sound.bank+'-hit'+sound.kind
    return (sound.index>1&&pickSample(skin,name+sound.index))||pickSample(skin,name)
  }
  const mapSampleFiles=new Set()
  for(const [rel,file] of assets){
    if(!rel.includes('/')&&STANDARD_HITSOUND.test(rel)&&notMainAudio(file))
      mapSampleFiles.add(rel)
  }
  for(const sound of result.sounds){
    if(!sound.filename)continue
    const custom=await resolveCustom(sound.filename)
    if(!custom)continue
    const info=await fs.lstat(custom.file).catch(()=>null)
    if(info?.isFile()&&info.size<=maxSampleBytes)mapSampleFiles.add(custom.rel)
  }
  result.mapSampleCount=mapSampleFiles.size
  let bytes=0
  const loaded=new Map()
  async function acceptFile(file){
    if(!notMainAudio(file))return null
    if(loaded.has(file))return loaded.get(file)?file:null
    const info=await fs.lstat(file).catch(()=>null)
    if(!info?.isFile()||info.size>maxSampleBytes||bytes+info.size>maxTotalSampleBytes){
      loaded.set(file,false)
      return null
    }
    bytes+=info.size
    loaded.set(file,true)
    return file
  }
  for(const sound of result.sounds){
    const skinFile=await acceptFile(resolveSkinFile(sound))
    if(!skinOnly){
      const mapFile=await acceptFile(await resolveBeatmapFile(sound))
      if(mapFile){
        sound.url=pathToFileURL(mapFile).href
        sound.map=true
        if(skinFile&&skinFile!==mapFile)sound.fallbackUrl=pathToFileURL(skinFile).href
      }else if(skinFile){
        sound.url=pathToFileURL(skinFile).href
        sound.skin=true
      }
    }else if(skinFile){
      sound.url=pathToFileURL(skinFile).href
      sound.skin=true
    }
  }
  return result
}
module.exports={load,parse,installed,normalizeSampleRef}
