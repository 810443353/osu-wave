// Only indexed songs may request visuals. Never resolve a pathname from
// storyboard text: look it up in a map of local image and video files.
const fs=require('node:fs'),io=fs.promises,path=require('node:path')
const {fileURLToPath,pathToFileURL}=require('node:url')
const {tmpdir}=require('node:os')
const MB=1024*1024
const media=/\.(jpg|jpeg|png|gif|webp|mp4|m4v|avi|mkv|webm|mov|mpg|wmv)$/i
const script=/\.osb$/i
const normalize=s=>s.toLowerCase().replaceAll('\\','/').replace(/^\.\//,'')
let temp
const clear=()=>{
  try{if(temp)fs.rmSync(temp,{recursive:true,force:true,maxRetries:2})}catch{}
  archives.clear()
  temp=null
}
function events(text){
  return text.split(/^\[Events\][ \t]*\r?$/im)[1]?.split(/^\[/m)[0]||''
}
async function small(file){
  if((await io.stat(file)).size>18*MB)return ''
  return io.readFile(file,'utf8')
}
async function sources(t,dir){
  const files=new Map()
  if(t.source==='lazer'){
    const root=path.dirname(path.dirname(dir))
    for(const [name,h] of require('./media-index.cjs').unpack(t.assetIndex,t.assets)){
      if(/^[a-f0-9]{64}$/i.test(h))files.set(normalize(name),path.join(root,h[0],h.slice(0,2),h))
    }
  }else{
    let remaining=8000
    async function walk(base,depth){
      for(const entry of await io.readdir(base,{withFileTypes:true})){
        if(--remaining<0)return
        const local=path.join(base,entry.name)
        if(depth<8&&entry.isDirectory())await walk(local,depth+1)
        if(!entry.isFile()||!(script.test(entry.name)||media.test(entry.name)))continue
        files.set(normalize(path.relative(dir,local)),local)
      }
    }
    await walk(dir,0)
  }
  return files
}
async function archived(archive,load,files){
  const zip=require('yauzl'),{readEntry}=require('./packs.cjs')
  const z=await zip.openPromise(archive,{autoClose:false})
  let board='',bytes=0
  try{
    if(z.entryCount>4096)throw Error('size')
    const entries=[]
    for await(const e of z.eachEntry()){
      if(!load&&script.test(e.fileName)&&!board)board=(await readEntry(z,e,18*MB)).toString('utf8')
      if(!load&&media.test(e.fileName)&&e.uncompressedSize>0)files.set(normalize(e.fileName),null)
      if(script.test(e.fileName)||media.test(e.fileName))entries.push(e)
    }
    if(load){
      temp??=await io.mkdtemp(path.join(tmpdir(),'osu-wave-board-'))
      const folder=await io.mkdtemp(path.join(temp,'set-'))
      for(const e of entries){
        bytes+=e.uncompressedSize
        if(bytes>192*MB)throw Error('size')
        const dest=path.join(folder,String(files.size)+'-'+e.relativeOffsetOfLocalHeader+path.extname(e.fileName))
        await io.writeFile(dest,await readEntry(z,e,128*MB))
        files.set(normalize(e.fileName),dest)
      }
    }
  }finally{z.close()}
  return board
}
const archives=new Map()
async function get(t,load){
  if(!t?.map)return null
  const map=fileURLToPath(t.map),dir=path.dirname(map)
  const base=await small(map)
  const inline=events(base)
  const embedded=/^(?:Sprite|Animation|Video|1|4|6),/im.test(inline)
  const files=await sources(t,dir)
  let board=''
  const archive=path.join(dir,Number(t.setId)+'.osz')
  if(t.source==='osu!wave'&&fs.existsSync(archive)){
    if(archives.has(archive))return load?archives.get(archive):true
    board=await archived(archive,load,files)
  }
  const osb=[...files.keys()].find(name=>script.test(name))
  const text=board||(osb?await small(files.get(osb)):'')
  if(!load){
    if(!embedded&&!text)return false
    const sb=require('./storyboard.js')
    const {sprites,video}=sb.parse(text+'\n[Events]\n'+inline)
    const present=name=>{
      const file=files.get(name)
      return media.test(name)&&(file===null||!!file&&fs.existsSync(file))
    }
    return !!(video&&present(video.name))||sprites.some(s=>s.end>s.start&&present(sb.frame(s,s.start)))
  }
  if(!text&&!embedded)return null
  const urls={}
  for(const [name,file] of files)if(media.test(name))urls[name]=pathToFileURL(file).href
  const result={text:text+'\n[Events]\n'+inline,urls,wide:/^WidescreenStoryboard:\s*1/m.test(base),
    warning:/^EpilepsyWarning:\s*1/m.test(base)}
  if(t.source==='osu!wave'&&temp){
    if(archives.size>=5)archives.delete(archives.keys().next().value)
    archives.set(archive,result)
  }
  return result
}
module.exports={get,clear,events}
