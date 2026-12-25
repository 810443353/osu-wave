// One isolated in-memory FFmpeg filesystem per job. Only the requested inputs are mounted.
const {parentPort,workerData}=require('node:worker_threads')
const fs=require('node:fs')
const {fileURLToPath}=require('node:url')
const {charts,writeZip}=require('../mobile/export-audio.cjs')
const MB=1048576
function local(url,limit){
  const u=new URL(url)
  if(u.protocol!=='file:'||u.host)throw Error('Local files only')
  const file=fileURLToPath(u),stat=fs.statSync(file)
  if(!stat.isFile()||stat.size>limit)throw Error('Input size')
  return fs.readFileSync(file)
}
async function encode({song,rate,dest}){
  global.self={location:{href:'file:///ffmpeg.js'}}
  const core=await require('@ffmpeg/core')({wasmBinary:fs.readFileSync(require.resolve('@ffmpeg/core/wasm')),locateFile:p=>p})
  const convert=(name,input,output,types,options,extra=[])=>{
    core.reset()
    core.setTimeout(150000)
    core.FS.writeFile(name,input)
    if(core.exec('-loglevel','error','-protocol_whitelist','file','-format_whitelist',types,'-i',name,
      '-map_metadata','-1','-map_chapters','-1',...options,output,...extra)!==0)throw Error('Invalid media')
    return Buffer.from(core.FS.readFile(output))
  }
  const audio=convert('source',local(song.audio,192*MB),'audio.m4a','mp3,ogg,wav,flac,aac,mov,mp4,m4a,3gp,3g2,mj2,aiff',
    ['-map','0:a:0','-vn','-sn','-dn','-c:a','aac','-b:a',rate+'k','-ac','2','-ar','44100','-movflags','+faststart'],
    dest ? ['-map','0:a:0','-ac','1','-ar','8000','-t','5400','-f','s16le','levels.pcm'] : [])
  if(!audio.length||audio.length>128*MB)throw Error('Output size')
  let wave
  if(dest){
  // Match surface.js: 8 kHz mono, 1200 RMS windows and the same contrast curve.
  // Send the bytes separately so older clients can keep their 512-byte limit.
  const samples=core.FS.readFile('levels.pcm')
  const energy=new Float64Array(1200)
  const stride=Math.floor(samples.length/(2*energy.length))
  if(stride&&samples.length<5400*16000){
    for(let bin=0;bin<energy.length;bin++){
      for(let j=bin*stride;j<(bin+1)*stride;j+=3){
        const sample=(samples[2*j]|samples[2*j+1]<<8)<<16>>16
        energy[bin]+=sample*sample
      }
    }
    const max=Math.max(stride*(.001*32768)**2,...energy)
    wave=Buffer.from(energy.map(e=>Math.round(255*Math.pow(e/max,.85))))
  }
  core.FS.unlink('levels.pcm')
  }
  let image
  if(song.cover)try{
    // Older Android clients reject images over 1024px or 1 MiB.
    const input=local(song.cover,12*MB)
    for(const [edge,quality] of [[1024,2],[800,4]]){
      const size="scale='min("+edge+",iw)':'min("+edge+",ih)':force_original_aspect_ratio=decrease:force_divisible_by=2"
      const jpg=convert('image',input,'cover'+edge+'.jpg','jpeg_pipe,png_pipe,webp_pipe,mjpeg,image2',
        ['-frames:v','1','-vf',size,'-pix_fmt','yuvj420p','-huffman','default','-threads','1','-q:v',String(quality)])
      if(jpg.length<=MB){image=jpg;break}
    }
  }catch{}
  let entries
  if(dest&&typeof song.map==='string'&&song.map.startsWith('file:///')){
    const {mapEntriesWithText,collectBeatmapSamples}=require('./phone-export.cjs')
    const built=mapEntriesWithText({meta:song,...song},'audio.m4a',image?'cover.jpg':null)
    entries=built.entries
    entries.push(['audio.m4a',audio])
    if(image)entries.push(['cover.jpg',image])
    const reserved=new Set(entries.map(([name])=>name.toLowerCase()))
    reserved.add('catalog.waveindex')
    const baseBytes=entries.reduce((sum,[,data])=>sum+data.length,0)
    const sampleBudget=Math.min(24*MB,Math.max(0,140*MB-baseBytes))
    entries.push(...collectBeatmapSamples(song,built.rawTexts,fileURLToPath(song.audio),reserved,sampleBudget))
  }else{
    entries=charts(song,!!image)
    entries.push(['audio.m4a',audio])
    if(image)entries.push(['cover.jpg',image])
  }
  if(!dest)return parentPort.postMessage(entries)
  const positions={}
  const offset=writeZip(dest,entries,positions)
  parentPort.postMessage({offset,length:audio.length,bytes:fs.statSync(dest).size,wave,
    artOffset:positions.cover,artBytes:image?.length})
}
encode(workerData).catch(()=>parentPort.postMessage(null))
