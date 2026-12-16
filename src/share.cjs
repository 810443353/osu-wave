const fs=require('node:fs/promises')
const limit=4*1024*1024
const format='osu!wave-playlist'
const fields=['artist','title','artistUnicode','titleUnicode']
const validId=n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647
function link(id){
  return validId(id)?'https://osu.ppy.sh/beatmapsets/'+id:null
}
function check(ok){
  if(!ok)throw new Error('Invalid osu!wave playlist')
}
function clean(s,max=300){
  check(typeof s==='string'&&s.trim()&&s.length<=max)
  check(!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]|[\\]|(?:\b[a-z][a-z0-9+.-]*:\/)|(?:^|\s)(?:~?\/|\.\.\/)\S/i.test(s))
  return s.trim()
}
function entries(data,importing){
  check(data&&Array.isArray(data.songs)&&data.songs.length>0&&data.songs.length<=5000)
  const name=clean(data.name,54)
  const songs=data.songs.map(song=>{
    check(song&&typeof song==='object'&&!Array.isArray(song))
    if(importing)check(Object.keys(song).every(k=>['setId','mapId',...fields].includes(k)))
    const row={title:clean(song.title),artist:clean(song.artist)}
    for(const k of fields.slice(2))if(song[k])row[k]=clean(song[k])
    if(validId(song.setId)){
      row.setId=song.setId
      if(validId(song.mapId))row.mapId=song.mapId
      else if(importing)check(song.mapId===undefined)
    }else if(importing)check(song.setId===undefined&&song.mapId===undefined)
    if(importing&&!row.setId)row.shared=true
    return row
  })
  return {name,songs}
}
function encode(data){
  const payload=JSON.stringify({format,version:1,...entries(data,false)})
  check(Buffer.byteLength(payload)<=limit)
  return payload
}
function decode(payload){
  check(Buffer.byteLength(payload)<=limit)
  const data=JSON.parse(payload)
  check(data?.format===format&&data.version===1&&Object.keys(data).every(k=>['format','version','name','songs'].includes(k)))
  return entries(data,true)
}
function filename(name){
  const base=clean(name,54).replace(/[<>:"/\\|?*]/g,'-').replace(/[. ]+$/,'')
  return (!base||/^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i.test(base)?'Playlist':base)+'.osuwave'
}
async function read(file){
  check(/\.osuwave$/i.test(file))
  const info=await fs.lstat(file)
  check(info.isFile()&&info.size<=limit)
  return decode(await fs.readFile(file))
}
async function write(file,payload){
  check(/\.osuwave$/i.test(file))
  const info=await fs.lstat(file).catch(e=>{if(e.code!=='ENOENT')throw e})
  check(!info||info.isFile()&&info.nlink===1)
  await fs.writeFile(file,payload,{flag:info?'w':'wx'})
}
module.exports={encode,decode,filename,read,write,link}
