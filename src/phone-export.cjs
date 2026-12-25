// Local export only. Renderer selections are keys in the last verified scan,
// never paths to read, archive names or paths to write.
const fs=require('node:fs')
const path=require('node:path')
const {fileURLToPath}=require('node:url')
const {Worker,workerData,parentPort}=require('node:worker_threads')
const {track}=require('../mobile/export-library.cjs')
const {charts,volumes}=require('../mobile/export-audio.cjs')
const MB=1048576

function plan(index,{songs,lists}){
  if(!index||!Array.isArray(songs)||!Array.isArray(lists)||lists.length>3000)throw Error('selection')
  const rows=new Map()
  function include(url){
    if(rows.has(url))return rows.get(url).meta
    const t=index.get(url)
    if(!t||t.audio!==url||!['stable','lazer'].includes(t.source)||!url.startsWith('file:///')||
       !t.map?.startsWith('file:///')||!track(t))throw Error('selection')
    const meta=track(t)
    rows.set(url,{meta,audio:url,map:t.map,cover:t.cover,source:t.source,
      sampleIndex:t.sampleIndex,samples:t.samples,
      charts:t.charts?.map(({file,setId,mapId,name,bpm,mode})=>({file,setId,mapId,name,bpm,mode}))||[]})
    return meta
  }
  songs.forEach(include)
  let count=0
  const selected=lists.map(list=>{
    if(typeof list.name!=='string'||!list.name.trim()||!Array.isArray(list.songs)||!list.songs.length||
        (count+=list.songs.length)>50000)throw Error('selection')
    const name=list.name.trim().replace(/[\x00-\x1f]/g,' ').slice(0,90).replace(/[\ud800-\udbff]$/,'')
    return {name,songs:list.songs.map(include)}
  })
  const payload=selected.length?JSON.stringify({format:'osu!wave-library',version:1,lists:selected,favorites:[]}):null
  if(!rows.size||rows.size>50000||payload&&Buffer.byteLength(payload)>24*MB)throw Error('selection')
  return {rows:[...rows.values()],payload}
}

function local(file,limit){
  const stat=fs.lstatSync(file)
  if(!stat.isFile()||stat.size<1||stat.size>limit)throw Error('size')
  return fs.readFileSync(file)
}
const STANDARD_HITSOUND=/^(?:normal|soft|drum)-hit(?:normal|whistle|finish|clap)\d*\.(?:wav|ogg|mp3)$/i
const SAMPLE_EXTS=['.wav','.ogg','.mp3']
function normalizeSampleRef(raw){
  if(typeof raw!=='string')return null
  let s=raw.trim().replaceAll('\\','/')
  while(s.startsWith('./'))s=s.slice(2)
  s=s.toLowerCase()
  if(!s||s.length>180||/[:*?"<>|\x00-\x1f]/.test(s)||s.startsWith('/')||s.endsWith('/'))return null
  const parts=s.split('/')
  if(parts.some(p=>!p||p==='.'||p==='..'))return null
  if(/\.(?:wav|ogg|mp3)$/i.test(s))return {rel:s,hasExt:true}
  const base=parts[parts.length-1]
  return !base.includes('.')?{rel:s,hasExt:false}:null
}
function normalizeAudioName(raw){
  if(typeof raw!=='string')return ''
  let s=raw.trim().replace(/^"|"$/g,'').replaceAll('\\','/')
  while(s.startsWith('./'))s=s.slice(2)
  return s.toLowerCase()
}
function extractChartAudioAndSamples(osuText){
  const audioNames=new Set(),exactRefs=new Set(),stemRefs=new Set()
  let section=''
  for(const rawLine of String(osuText||'').split(/\r?\n/)){
    if(rawLine.length>65536)continue
    const s=rawLine.replace(/^\ufeff/,'').trim()
    if(!s||s.startsWith('//'))continue
    if(s.startsWith('[')){section=s.toLowerCase();continue}
    if(section==='[general]'){
      const m=s.match(/^AudioFilename:[ \t]*(.*)$/i)
      if(m){
        const name=normalizeAudioName(m[1])
        if(name)audioNames.add(name)
      }
    }else if(section==='[hitobjects]'){
      const row=s.split(',',12)
      const type=Number(row[3])
      if(!Number.isFinite(type))continue
      let spec=''
      if(type&2)spec=row[10]||''
      else if(type&8)spec=row[6]||''
      else if(type&128){
        const hold=row[5]||''
        const idx=hold.indexOf(':')
        spec=idx>=0?hold.slice(idx+1):''
      }else if(type&1)spec=row[5]||''
      const ref=normalizeSampleRef((spec.split(':')[4])||'')
      if(ref)(ref.hasExt?exactRefs:stemRefs).add(ref.rel)
    }
  }
  return {audioNames,exactRefs,stemRefs}
}
function resolveCaseInsensitiveInDir(rootDir,relPath){
  const base=path.resolve(rootDir)
  let cur=base
  const parts=relPath.split('/')
  for(let i=0;i<parts.length;i++){
    let entries
    try{entries=fs.readdirSync(cur,{withFileTypes:true})}catch{return null}
    const want=parts[i].toLowerCase()
    const match=entries.find(e=>e.name.toLowerCase()===want)
    if(!match)return null
    const next=path.resolve(cur,match.name)
    if(!next.startsWith(base+path.sep))return null
    let st
    try{st=fs.lstatSync(next)}catch{return null}
    if(st.isSymbolicLink())return null
    if(i<parts.length-1?!st.isDirectory():!st.isFile())return null
    cur=next
  }
  return cur
}
function collectBeatmapSamples(row,rawTexts,mainAudioPath,reservedNames,maxTotalBytes=24*MB){
  if(!row?.map?.startsWith('file:///')||maxTotalBytes<=0)return []
  const audioNames=new Set(),exactRefs=new Set(),stemRefs=new Set()
  for(const text of rawTexts||[]){
    const info=extractChartAudioAndSamples(text)
    for(const n of info.audioNames)audioNames.add(n)
    for(const r of info.exactRefs)exactRefs.add(r)
    for(const r of info.stemRefs)stemRefs.add(r)
  }
  const reserved=new Set([...(reservedNames||[])].map(n=>String(n).toLowerCase()))
  const mainResolved=mainAudioPath?path.resolve(mainAudioPath):null
  const base=fileURLToPath(row.map),folder=path.dirname(base)
  const candidates=[]
  if(row.source==='lazer'){
    const root=path.join(folder,'..','..')
    for(const [name,h] of require('./media-index.cjs').unpack(row.sampleIndex,row.samples)){
      const ref=normalizeSampleRef(name)
      if(!ref||!ref.hasExt||!/^[a-f0-9]{64}$/i.test(h))continue
      const rel=ref.rel
      const stem=rel.replace(/\.(?:wav|ogg|mp3)$/,'')
      if((!rel.includes('/')&&STANDARD_HITSOUND.test(rel))||exactRefs.has(rel)||stemRefs.has(stem))
        candidates.push([rel,path.join(root,h[0],h.slice(0,2),h)])
    }
  }else{
    let entries=[]
    try{entries=fs.readdirSync(folder,{withFileTypes:true})}catch{}
    for(const entry of entries){
      if(entry.isFile()&&!entry.isSymbolicLink()&&STANDARD_HITSOUND.test(entry.name))
        candidates.push([entry.name.toLowerCase(),path.join(folder,entry.name)])
    }
    for(const rel of exactRefs){
      const resolved=resolveCaseInsensitiveInDir(folder,rel)
      if(resolved)candidates.push([rel,resolved])
    }
    for(const stem of stemRefs){
      for(const ext of SAMPLE_EXTS){
        const rel=stem+ext
        const resolved=resolveCaseInsensitiveInDir(folder,rel)
        if(resolved){candidates.push([rel,resolved]);break}
      }
    }
  }
  const written=new Set(),out=[]
  let total=0
  for(const [rel,src] of candidates){
    if(written.size>=512)break
    const key=rel.toLowerCase()
    if(written.has(key)||reserved.has(key)||audioNames.has(key)||Buffer.byteLength(key,'utf8')>180)continue
    if(mainResolved&&path.resolve(src)===mainResolved)continue
    try{
      const stat=fs.lstatSync(src)
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size<1||stat.size>2*MB||total+stat.size>maxTotalBytes)continue
      out.push([key,fs.readFileSync(src)])
      written.add(key)
      total+=stat.size
    }catch{ /* Skip missing, unreadable or duplicate optional sample. */ }
  }
  return out
}
function mapEntriesWithText(row,audio,cover){
  const base=fileURLToPath(row.map),folder=path.dirname(base),out=[],rawTexts=[]
  // Preserve difficulty, timing, notes and beatmap hitsound references.
  // Storyboards and videos are not used by the phone player.
  for(const [i,diff] of (row.charts||[]).entries()){
    let file
    if(row.source==='lazer'&&/^[a-f0-9]{64}$/i.test(diff.file))
      file=path.join(folder,'..','..',diff.file[0],diff.file.slice(0,2),diff.file)
    else if(row.source==='stable'&&/^[^\\/:*?"<>|\0]+\.osu$/i.test(diff.file))
      file=path.join(folder,diff.file)
    else if(!i)file=base
    if(!file)continue
    let text
    try{text=local(file,8*MB).toString('utf8')}catch{continue}
    rawTexts.push(text)
    const lines=['osu file format v14','[General]','AudioFilename: '+audio,'WaveCompact:1']
    let section=''
    for(const line of text.split(/\r?\n/)){
      const s=line.trim()
      if(s.startsWith('[')){
        section=s
        if(['[Metadata]','[Difficulty]','[TimingPoints]','[HitObjects]'].includes(section))lines.push(s)
        if(section==='[Metadata]'&&cover)lines.splice(-1,0,'[Events]','0,0,"'+cover+'",0,0')
      }else if(section==='[General]'&&/^Mode:\s*\d$|^SampleSet:\s*\w+$/i.test(s)||
               section==='[Metadata]'&&/^(Title(Unicode)?|Artist(Unicode)?|Creator|Version|Beatmap(Set)?ID):/.test(s)||
               section==='[Difficulty]'&&/^\w+:\s*[\d.]+$/.test(s)||
               (section==='[TimingPoints]'||section==='[HitObjects]')&&/^-?\d/.test(s))lines.push(s)
    }
    if(lines.includes('[Metadata]'))out.push(['map-'+i+'.osu',Buffer.from(lines.join('\r\n')+'\r\n')])
  }
  if(out.length)return {entries:out,rawTexts}
  const fallback=charts({...row.meta,charts:row.charts},!!cover).map(([name,data])=>
    [name,Buffer.from(data.toString().replace('audio.m4a',audio).replace('cover.jpg',cover||''))])
  return {entries:fallback,rawTexts}
}
function mapEntries(row,audio,cover){
  return mapEntriesWithText(row,audio,cover).entries
}
async function prepare(row){
  const mainAudioPath=fileURLToPath(row.audio)
  let bytes=local(mainAudioPath,192*MB)
  const magic=bytes.toString('latin1',0,4)
  // lazer stores files without extensions. Keep compatible originals lossless.
  let ext=magic.startsWith('ID3')||bytes[0]===255&&(bytes[1]&0xe0)===0xe0?'mp3':
    magic==='RIFF'&&bytes.toString('latin1',8,12)==='WAVE'?'wav':
    magic==='fLaC'?'flac':bytes.toString('latin1',4,8)==='ftyp'?'m4a':null
  let cover,image
  if(!ext||bytes.length>128*MB){
    bytes=null
    const entries=await new Promise((resolve,reject)=>{
      const job=new Worker(path.join(__dirname,'connect-worker.cjs'),{workerData:{
        song:{...row.meta,audio:row.audio,cover:row.cover},rate:128}})
      const timeout=setTimeout(()=>job.terminate(),180000)
      job.once('message',result=>result?resolve(result):reject(Error('audio')))
      job.once('error',reject)
      job.once('exit',()=>{clearTimeout(timeout);reject(Error('audio'))})
    })
    ext='m4a'
    bytes=Buffer.from(entries.find(([key])=>key==='audio.m4a')[1])
    const art=entries.find(([key])=>key==='cover.jpg')
    if(art){image=Buffer.from(art[1]);cover='cover.jpg'}
  }else if(row.cover?.startsWith('file:///'))try{
    image=local(fileURLToPath(row.cover),8*MB)
    if(image[0]===255&&image[1]===216)cover='cover.jpg'
    else if(image.readUInt32BE(0)===0x89504e47)cover='cover.png'
  }catch{}
  const audio='audio.'+ext
  const {entries,rawTexts}=mapEntriesWithText(row,audio,cover)
  entries.push([audio,bytes])
  if(cover)entries.push([cover,image])
  const reserved=new Set(entries.map(([name])=>name.toLowerCase()))
  reserved.add('catalog.waveindex')
  const baseBytes=entries.reduce((sum,[,data])=>sum+data.length,0)
  const sampleBudget=Math.min(24*MB,Math.max(0,180*MB-baseBytes))
  entries.push(...collectBeatmapSamples(row,rawTexts,mainAudioPath,reserved,sampleBudget))
  return entries
}
async function run({rows,payload,out},notify){
  const bundle=volumes(out,payload,176*MB)
  for(const [i,row] of rows.entries()){
    notify({done:i,title:row.meta.title})
    bundle.add(i+1,await prepare(row))
  }
  return bundle.finish()
}
if(parentPort&&workerData?.phoneExport){
  run(workerData,m=>parentPort.postMessage(m)).then(parts=>parentPort.postMessage({parts}),
    e=>parentPort.postMessage({error:e.code==='ENOSPC'?'space':'file'}))
}
function controller(){
  let worker,state={},result
  return {
    result:()=>result,status:()=>state,
    cancel(){if(state.running){state.cancelled=true;worker?.terminate()}},
    async save(index,data,choose,deliver){
      if(state.running)return {error:'busy'}
      state={running:true,done:0}
      result=null
      let out
      try{
        const selection=plan(index,data)
        state.total=selection.rows.length
        const destination=await choose()
        if(!destination)return {cancelled:true}
        out=fs.mkdtempSync(path.join(destination,'osu-wave-'))
        const answer=await new Promise((resolve,reject)=>{
          let outcome
          worker=new Worker(__filename,{workerData:{...selection,phoneExport:true,out}})
          worker.on('message',m=>{
            if(m.parts||m.error)outcome=m
            else Object.assign(state,m)
          })
          worker.once('error',reject)
          worker.once('exit',()=>resolve(state.cancelled?{cancelled:true}:outcome||{error:'file'}))
        })
        worker=null
        if(answer.parts&&deliver)return await deliver(out,answer.parts,state)
        if(answer.parts)result=path.join(out,'Phone-0001.zip')
        return {...answer,title:state.title}
      }catch(e){return {error:e.message==='selection'?'selection':'file'}}
      finally{
        worker=null
        if(out&&!result)try{
          for(const name of fs.readdirSync(out))if(/^Phone-\d{4,5}\.(part|zip)$/.test(name))fs.unlinkSync(path.join(out,name))
          fs.rmdirSync(out)
        }catch{}
        state={running:false}
      }
    }
  }
}
module.exports={plan,run,controller,mapEntriesWithText,collectBeatmapSamples}
