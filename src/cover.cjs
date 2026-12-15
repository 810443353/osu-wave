const fs=require('node:fs/promises')
const path=require('node:path')
const {fileURLToPath}=require('node:url')

function format(bytes){
  if(bytes.subarray(0,3).toString('hex')==='ffd8ff')return 'jpg'
  if(bytes.subarray(0,8).toString('hex')==='89504e470d0a1a0a')return 'png'
  if(bytes.toString('ascii',0,4)==='RIFF'&&bytes.toString('ascii',8,12)==='WEBP')return 'webp'
  if(/^GIF8[79]a/.test(bytes.toString('ascii',0,6)))return 'gif'
}
async function save(track,cover,choose){
  if(!track?.cover||track.cover!==cover||!cover.startsWith('file:///'))return 'error'
  const source=fileURLToPath(cover)
  const handle=await fs.open(source,'r')
  const header=Buffer.alloc(12)
  try{await handle.read(header,0,12,0)}finally{await handle.close()}
  const ext=format(header)
  if(!ext)return 'error'
  const title=[track.artist,track.title].filter(Boolean).join(' - ').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,130)
  const destination=await choose((title||'osu!wave')+' - cover.'+ext,ext)
  if(!destination)return 'cancel'
  if(path.extname(destination).toLowerCase()!=='.'+ext)return 'error'
  if(path.resolve(destination).toLowerCase()!==source.toLowerCase())await fs.copyFile(source,destination)
  return 'saved'
}
module.exports={save,format}
