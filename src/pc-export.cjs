// Portable PC library export. Renderer selections are keys in the last
// verified scan, never filesystem paths or archive names.
const fs=require('node:fs')
const fsp=require('node:fs/promises')
const path=require('node:path')
const {fileURLToPath}=require('node:url')
const {track}=require('../mobile/export-library.cjs')
const {unpack}=require('./media-index.cjs')
const {sample:skinSample}=require('./skin-index.cjs')
const MB=1048576
const hash=/^[a-f0-9]{64}$/i
const reserved=/^(?:CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:\..*)?$/i
const audioExts=new Set(['mp3','ogg','wav','flac','m4a','opus','aac'])

function sanitizeFolder(text,fallback='Track'){
  const cleaned=String(text||'').replace(/[<>:"/\\|?*\x00-\x1f]/g,' ')
    .replace(/\s+/g,' ').trim().replace(/^\.+/,'').slice(0,90).replace(/[ .]+$/,'')
  return !cleaned||reserved.test(cleaned)?fallback:cleaned
}
function safeSampleRel(name){
  if(typeof name!=='string')return false
  const rel=name.replaceAll('\\','/').replace(/^(?:\.\/)+/,'')
  if(!rel||rel.length>180||rel.startsWith('/')||rel.endsWith('/')||/[:*?"<>|\x00-\x1f]/.test(rel))return false
  if(!/\.(?:wav|ogg|mp3)$/i.test(rel))return false
  const parts=rel.split('/')
  if(parts.length>4)return false
  for(let i=0;i<parts.length;i++){
    const p=parts[i]
    if(!p||p==='.'||p==='..'||p.startsWith('.')||/[ .]$/.test(p)||reserved.test(p))return false
    if(i===parts.length-1){
      const stem=p.slice(0,-4)
      if(!stem||/[ .]$/.test(stem))return false
      if(parts.length===1&&/^(?:audio|cover)\./i.test(p))return false
    }
  }
  return true
}
function detectAudioExt(buf,fallbackExt){
  if(buf&&buf.length>=4){
    const magic=buf.toString('latin1',0,4)
    if(magic.startsWith('ID3')||buf[0]===255&&(buf[1]&0xe0)===0xe0)return 'mp3'
    if(magic==='OggS')return 'ogg'
    if(buf.length>=12&&magic==='RIFF'&&buf.toString('latin1',8,12)==='WAVE')return 'wav'
    if(magic==='fLaC')return 'flac'
    if(buf.length>=8&&buf.toString('latin1',4,8)==='ftyp')return 'm4a'
  }
  const clean=String(fallbackExt||'').replace(/^\./,'').toLowerCase()
  return audioExts.has(clean)?clean:'mp3'
}
function detectImageExt(buf){
  if(!buf||buf.length<4)return null
  if(buf[0]===255&&buf[1]===216)return 'jpg'
  if(buf.readUInt32BE(0)===0x89504e47)return 'png'
  if(buf.length>=12&&buf.toString('latin1',0,4)==='RIFF'&&buf.toString('latin1',8,12)==='WEBP')return 'webp'
  return null
}
function uniqueName(stem,used,fallback='Track'){
  const base=sanitizeFolder(stem,fallback)
  for(let i=1;;i++){
    const suffix=i===1?'':' ('+i+')'
    const candidate=base.slice(0,90-suffix.length).replace(/[ .]+$/,'')+suffix
    const key=candidate.toLowerCase()
    if(!used.has(key)){
      used.add(key)
      return candidate
    }
  }
}
function plan(index,{songs,lists}){
  if(!index||!Array.isArray(songs)||!Array.isArray(lists)||lists.length>3000)throw Error('selection')
  const rows=new Map()
  function include(url){
    if(rows.has(url))return
    const t=index.get(url)
    if(!t||t.audio!==url||!['stable','lazer'].includes(t.source)||!url.startsWith('file:///')||
       !t.map?.startsWith('file:///')||!track(t))throw Error('selection')
    const meta=track(t)
    rows.set(url,{
      meta,audio:url,map:t.map,cover:t.cover,source:t.source,
      setId:Number.isInteger(t.setId)&&t.setId>0?t.setId:0,
      artist:t.artistUnicode||t.artist||meta.artist,
      title:t.titleUnicode||t.title||meta.title,
      sampleIndex:t.sampleIndex,samples:t.samples,
      charts:t.charts?.map(({file,setId,mapId,name,bpm,mode,stars})=>({file,setId,mapId,name,bpm,mode,stars}))||[]
    })
  }
  songs.forEach(include)
  let count=0
  for(const list of lists){
    if(typeof list?.name!=='string'||!list.name.trim()||!Array.isArray(list.songs)||!list.songs.length||
       (count+=list.songs.length)>50000)throw Error('selection')
    list.songs.forEach(include)
  }
  if(!rows.size||rows.size>50000)throw Error('selection')
  return {rows:[...rows.values()]}
}
async function readBounded(file,limit){
  const stat=await fsp.lstat(file)
  if(!stat.isFile()||stat.size<1||stat.size>limit)throw Error('size')
  return fsp.readFile(file)
}
function rewriteChart(text,audioName,coverName,stars){
  let out=text
  if(/^AudioFilename:[ \t]*[^\r\n]*/mi.test(out))
    out=out.replace(/^AudioFilename:[ \t]*[^\r\n]*/mi,'AudioFilename: '+audioName)
  else
    out=out.replace(/^\[General\][ \t]*\r?$/mi,'[General]\r\nAudioFilename: '+audioName)
  if(Number.isFinite(stars)&&stars>0&&!/^WaveStars:/mi.test(out)){
    const rounded=Math.round(stars*100)/100
    out=out.replace(/^(AudioFilename:[ \t]*[^\r\n]*)/mi,'$1\r\nWaveStars: '+rounded)
  }
  if(coverName){
    out=out.replace(/^((?:0|Background),\s*0,\s*")([^"]+)"/mi,'$1'+coverName+'"')
  }
  return out
}
function fallbackChart(row,audioName,coverName){
  const lines=['osu file format v14','[General]','AudioFilename: '+audioName]
  const stars=row.charts?.[0]?.stars
  if(Number.isFinite(stars)&&stars>0)lines.push('WaveStars: '+Math.round(stars*100)/100)
  lines.push('Mode: '+(Number(row.charts?.[0]?.mode)||0))
  lines.push('[Metadata]','Title:'+row.meta.title,'Artist:'+row.meta.artist)
  if(row.setId)lines.push('BeatmapSetID:'+row.setId)
  if(coverName)lines.push('[Events]','0,0,"'+coverName+'",0,0')
  return lines.join('\r\n')+'\r\n'
}
async function exportTrackSamples(row,targetDir,mainAudioPath){
  const written=new Set()
  let bytes=0
  const candidates=[]
  const base=fileURLToPath(row.map),dir=path.dirname(base)
  if(row.source==='lazer'){
    const root=path.dirname(path.dirname(dir))
    for(const [name,h] of unpack(row.sampleIndex,row.samples)){
      const rel=String(name||'').replaceAll('\\','/').replace(/^(?:\.\/)+/,'')
      if(safeSampleRel(rel)&&hash.test(h))
        candidates.push([rel,path.join(root,h[0],h.slice(0,2),h)])
    }
  }else{
    async function walk(cur,prefix,depth){
      if(depth>4)return
      const entries=await fsp.readdir(cur,{withFileTypes:true}).catch(()=>[])
      for(const entry of entries){
        if(entry.isSymbolicLink())continue
        const rel=prefix?prefix+'/'+entry.name:entry.name
        const full=path.join(cur,entry.name)
        const st=await fsp.lstat(full).catch(()=>null)
        if(!st||st.isSymbolicLink())continue
        if(st.isDirectory())await walk(full,rel,depth+1)
        else if(st.isFile()&&safeSampleRel(rel))candidates.push([rel,full])
      }
    }
    await walk(dir,'',0)
  }
  const mainResolved=path.resolve(mainAudioPath)
  const destRoot=path.resolve(targetDir)
  for(const [rawName,src] of candidates){
    if(written.size>=512)break
    const rel=rawName.replaceAll('\\','/').replace(/^(?:\.\/)+/,'')
    const key=rel.toLowerCase()
    if(!safeSampleRel(rel)||written.has(key)||path.resolve(src)===mainResolved)continue
    const dest=path.join(destRoot,...rel.split('/'))
    if(!path.resolve(dest).startsWith(destRoot+path.sep))continue
    try{
      const stat=await fsp.lstat(src)
      if(!stat.isFile()||stat.isSymbolicLink()||stat.size<1||stat.size>MB||bytes+stat.size>24*MB)continue
      if(rel.includes('/'))await fsp.mkdir(path.dirname(dest),{recursive:true})
      await fsp.copyFile(src,dest,fs.constants.COPYFILE_EXCL)
      written.add(key)
      bytes+=stat.size
    }catch{ /* Skip missing, unreadable or duplicate optional sample. */ }
  }
}
async function exportSkins(skins,out,signal){
  if(!(skins instanceof Map)||!skins.size)return 0
  const skinsDir=path.join(out,'Skins')
  const used=new Set()
  let count=0
  for(const [rawName,files] of skins){
    signal?.throwIfAborted()
    if(!(files instanceof Map)||!files.size)continue
    const clean=String(rawName).replace(/^(?:osu!|imported|lazer) · /,'')
    const folderName=uniqueName(clean,used,'Skin')
    const target=path.join(skinsDir,folderName)
    let bytes=0,copied=0
    const written=new Set()
    for(const [name,src] of files){
      if(typeof name!=='string'||typeof src!=='string'||!skinSample.test(name))continue
      const key=name.toLowerCase()
      if(written.has(key))continue
      try{
        const stat=await fsp.lstat(src)
        if(!stat.isFile()||stat.size<1||stat.size>MB||bytes+stat.size>16*MB)continue
        if(!copied)await fsp.mkdir(target,{recursive:true})
        await fsp.copyFile(src,path.join(target,key),fs.constants.COPYFILE_EXCL)
        written.add(key)
        bytes+=stat.size
        copied++
      }catch{}
    }
    if(copied)count++
  }
  return count
}
async function run({rows,out,skins},notify=()=>{},signal){
  const songsDir=path.join(out,'Songs')
  await fsp.mkdir(songsDir,{recursive:true})
  const usedFolders=new Set()
  for(const [i,row] of rows.entries()){
    signal?.throwIfAborted()
    notify({done:i,total:rows.length,title:row.meta.title})
    const audioPath=fileURLToPath(row.audio)
    const audioBytes=await readBounded(audioPath,192*MB)
    const audioExt=detectAudioExt(audioBytes,path.extname(audioPath))
    const audioName='audio.'+audioExt
    const stem=(row.setId?row.setId+' ':'')+row.artist+' - '+row.title
    const targetDir=path.join(songsDir,uniqueName(stem,usedFolders))
    await fsp.mkdir(targetDir,{recursive:true})
    await fsp.writeFile(path.join(targetDir,audioName),audioBytes,{flag:'wx'})
    let coverName=null
    if(row.cover?.startsWith('file:///')){
      try{
        const image=await readBounded(fileURLToPath(row.cover),24*MB)
        const imgExt=detectImageExt(image)
        if(imgExt){
          coverName='cover.'+imgExt
          await fsp.writeFile(path.join(targetDir,coverName),image,{flag:'wx'})
        }
      }catch{}
    }
    const base=fileURLToPath(row.map),mapDir=path.dirname(base)
    let chartCount=0
    for(const [j,diff] of (row.charts||[]).entries()){
      let file
      if(row.source==='lazer'&&hash.test(diff.file))
        file=path.join(mapDir,'..','..',diff.file[0],diff.file.slice(0,2),diff.file)
      else if(row.source==='stable'&&/^[^\\/:*?"<>|\0]+\.osu$/i.test(diff.file))
        file=path.join(mapDir,diff.file)
      else if(j===0)file=base
      if(!file)continue
      try{
        const raw=(await readBounded(file,8*MB)).toString('utf8')
        const updated=rewriteChart(raw,audioName,coverName,diff.stars)
        await fsp.writeFile(path.join(targetDir,j+'.osu'),updated,{flag:'wx'})
        chartCount++
      }catch{}
    }
    if(!chartCount){
      await fsp.writeFile(path.join(targetDir,'0.osu'),fallbackChart(row,audioName,coverName),{flag:'wx'})
    }
    await exportTrackSamples(row,targetDir,audioPath)
  }
  const exportedSkins=await exportSkins(skins,out,signal)
  return {folder:out,tracks:rows.length,skins:exportedSkins}
}
function stampName(){
  const d=new Date(),p=n=>String(n).padStart(2,'0')
  return 'osu-wave-library-'+d.getFullYear()+p(d.getMonth()+1)+p(d.getDate())+'-'+p(d.getHours())+p(d.getMinutes())+p(d.getSeconds())
}
function controller(){
  let abort,state={},result
  return {
    result:()=>result,status:()=>state,
    cancel(){if(state.running){state.cancelled=true;abort?.abort()}},
    async save(index,data,choose,getSkins){
      if(state.running)return {error:'busy'}
      state={running:true,done:0}
      result=null
      let out
      try{
        const selection=plan(index,data)
        state.total=selection.rows.length
        const destination=await choose()
        if(!destination)return {cancelled:true}
        const base=path.join(destination,stampName())
        for(let i=1;;i++){
          const candidate=i===1?base:base+'-'+i
          if(!fs.existsSync(candidate)){
            await fsp.mkdir(candidate)
            out=candidate
            break
          }
        }
        abort=new AbortController()
        const skins=getSkins?await getSkins().catch(()=>null):null
        const answer=await run({...selection,out,skins},m=>Object.assign(state,m),abort.signal)
        result=out
        return {...answer,title:state.title}
      }catch(e){
        if(out)await fsp.rm(out,{recursive:true,force:true}).catch(()=>{})
        if(state.cancelled||e?.name==='AbortError')return {cancelled:true}
        return {error:e?.message==='selection'?'selection':e?.code==='ENOSPC'?'space':'file',...(state.title?{title:state.title}:{})}
      }finally{
        abort=null
        state={running:false}
      }
    }
  }
}
module.exports={plan,run,controller,sanitizeFolder,detectAudioExt,detectImageExt}
