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
function mapEntries(row,audio,cover){
  const base=fileURLToPath(row.map),folder=path.dirname(base),out=[]
  // Preserve difficulty, timing and notes. Storyboards, videos and skin samples
  // are not used by the phone player. Give all resources local, fixed names.
  for(const [i,diff] of row.charts.entries()){
    let file
    if(row.source==='lazer'&&/^[a-f0-9]{64}$/i.test(diff.file))
      file=path.join(folder,'..','..',diff.file[0],diff.file.slice(0,2),diff.file)
    else if(row.source==='stable'&&/^[^\\/:*?"<>|\0]+\.osu$/i.test(diff.file))
      file=path.join(folder,diff.file)
    else if(!i)file=base
    if(!file)continue
    let text
    try{text=local(file,8*MB).toString('utf8')}catch{continue}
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
  if(out.length)return out
  return charts({...row.meta,charts:row.charts},!!cover).map(([name,data])=>
    [name,Buffer.from(data.toString().replace('audio.m4a',audio).replace('cover.jpg',cover||''))])
}
async function prepare(row){
  let bytes=local(fileURLToPath(row.audio),192*MB)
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
  const entries=mapEntries(row,audio,cover)
  entries.push([audio,bytes])
  if(cover)entries.push([cover,image])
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
module.exports={plan,run,controller}
