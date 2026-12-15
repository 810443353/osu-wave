// Read the ZIP directory once, then fetch only the chosen .osz from packs.ppy.sh.
// Neither archive is ever extracted by pathname. Only fixed output names are used.
const fs=require('node:fs/promises')
const {join,extname,basename}=require('node:path')
const {Readable}=require('node:stream')
const {crc32}=require('node:zlib')
const zip=require('yauzl')
const MB=1024*1024,MAX=128*MB

async function range(url,start,end){
  const res=await fetch(url,{headers:{Range:'bytes='+start+'-'+(end-1),'Accept-Encoding':'identity'},
    signal:AbortSignal.timeout(60000),redirect:'error'})
  if(res.status!==206 || !res.headers.get('content-range')?.startsWith('bytes '+start+'-'+(end-1)+'/')){
    await res.body?.cancel()
    throw Error('range')
  }
  return limited(res.body,end-start)
}
async function limited(stream,max){
  const chunks=[]
  let size=0
  for await(const buf of stream){
    size+=buf.length
    if(size>max)throw Error('size')
    chunks.push(buf)
  }
  return Buffer.concat(chunks,size)
}
class PackReader extends zip.RandomAccessReader{
  constructor(url,size,tail){
    super()
    this.url=url
    this.offset=size-tail.length
    this.tail=tail
  }
  _readStreamForRange(start,end){
    const {url,offset,tail}=this
    return Readable.from((async function*(){
      if(end-start>MAX)throw Error('size')
      yield start>=offset?tail.subarray(start-offset,end-offset):await range(url,start,end)
    })(),{objectMode:false})
  }
}
async function readEntry(z,e,limit){
  if(e.uncompressedSize>limit || e.compressedSize>MAX || e.isEncrypted())throw Error('size')
  const data=await limited(await z.openReadStreamPromise(e),limit)
  if(data.length!==e.uncompressedSize || crc32(data)!==e.crc32)throw Error('crc')
  return data
}
const tails=new Map()
async function download(url,id){
  if(!/^https:\/\/packs\.ppy\.sh\/[^/]+\.zip(?:\?\d+)?$/i.test(url))throw Error('pack')
  url=url.replaceAll('!','%21')
  if(!tails.has(url)){
    // HEAD can refer to an older revision of a tournament pack on the CDN.
    // Get the current size and ZIP index together from a single suffix request.
    const info=await fetch(url,{headers:{Range:'bytes=-131072','Accept-Encoding':'identity'},
      redirect:'error',signal:AbortSignal.timeout(20000)})
    const bounds=info.headers.get('content-range')?.match(/^bytes (\d+)-(\d+)\/(\d+)$/)
    const size=Number(bounds?.[3])
    if(info.status!==206 || !Number.isSafeInteger(size) || size<22 || size>1024*MB ||
        Number(bounds[2])!==size-1 || Number(bounds[1])!==Math.max(0,size-131072)){
      await info.body?.cancel()
      throw Error('pack')
    }
    const tail=await limited(info.body,131072)
    if(tail.length!==size-Number(bounds[1]))throw Error('truncated')
    tails.set(url,{size,tail})
  }
  const {size,tail}=tails.get(url)
  const archive=await zip.fromRandomAccessReaderPromise(new PackReader(url,size,tail),size)
  try{
    if(archive.entryCount>512)throw Error('pack')
    for await(const entry of archive.eachEntry()){
      if(basename(entry.fileName).match(/^(\d+)\b.*\.osz$/i)?.[1]===String(id))
        return await readEntry(archive,entry,MAX)
    }
    throw Error('missing')
  }finally{archive.close()}
}
async function unpack(data,target,wanted){
  if(!data.length || data.length>MAX)throw Error('size')
  const pack=await zip.fromBufferPromise(data,{autoClose:false})
  try{
    if(pack.entryCount>4096)throw Error('size')
    const files=new Map()
    let map,info,scanned=0
    for await(const entry of pack.eachEntry()){
      const name=entry.fileName.toLowerCase()
      files.set(name,entry)
      if(!name.endsWith('.osu') || (map&&!wanted))continue
      scanned+=entry.uncompressedSize
      if(scanned>48*MB)throw Error('size')
      const body=(await readEntry(pack,entry,10*MB)).toString('utf8')
      const get=k=>body.match(new RegExp('^'+k+':\\s*(.+)$','mi'))?.[1].trim()
      const setId=Number(get('BeatmapSetID')),mapId=Number(get('BeatmapID'))
      if(!Number.isSafeInteger(setId)||setId<=0||!get('AudioFilename'))continue
      if(wanted && (setId!==wanted.setId || mapId!==wanted.mapId))continue
      map=body
      info={setId,mapId,audio:get('AudioFilename').replace(/^"|"$/g,'').toLowerCase(),
        cover:body.match(/^(?:0|Background),\s*0,\s*"([^"]+)"/mi)?.[1].toLowerCase()}
    }
    if(!map)throw Error('map')
    const ext=extname(info.audio)
    if(!['.mp3','.ogg','.wav','.flac','.m4a','.opus'].includes(ext)||!files.has(info.audio))throw Error('audio')
    const audio=await readEntry(pack,files.get(info.audio),64*MB)
    const song='track'+ext
    map=map.replace(/^AudioFilename:.*$/mi,'AudioFilename: '+song)
    let cover,image
    if(info.cover && files.has(info.cover) && /\.(jpe?g|png|webp)$/i.test(info.cover)){
      cover='cover'+extname(info.cover)
      image=await readEntry(pack,files.get(info.cover),16*MB)
      map=map.replace(/^((?:0|Background),\s*0,\s*")[^"]+"/mi,'$1'+cover+'"')
    }
    await fs.mkdir(target,{recursive:true})
    const dest=join(target,String(info.setId))
    const temp=await fs.mkdtemp(target+'-import-')
    try{
      await fs.writeFile(join(temp,song),audio)
      if(cover)await fs.writeFile(join(temp,cover),image)
      await fs.writeFile(join(temp,'map.osu'),map)
      await fs.writeFile(join(temp,info.setId+'.osz'),data)
      try{await fs.rename(temp,dest)}
      catch(e){
        if(!['EEXIST','ENOTEMPTY','EPERM'].includes(e.code))throw e
        await fs.access(join(dest,'map.osu'))
      }
    }finally{await fs.rm(temp,{recursive:true,force:true})}
    return info.setId
  }finally{pack.close()}
}
async function importFile(file,target){
  if((await fs.stat(file)).size>MAX)throw Error('size')
  return unpack(await fs.readFile(file),target)
}
module.exports={download,unpack,importFile,readEntry}
