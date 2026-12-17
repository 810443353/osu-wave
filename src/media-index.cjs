// Keep large lazer resource lists out of the object graph until a specific
// chart or storyboard needs them. 32-byte hashes take 43 base64url characters.
function pack(rows){
  return rows.map(([name,hash])=>Buffer.from(hash,'hex').toString('base64url')+name.replaceAll('%','%25').replaceAll('\n','%0A')).join('\n')
}
function unpack(data,legacy){
  if(typeof data!=='string')return Array.isArray(legacy)?legacy:[]
  const rows=[]
  for(const entry of data.split('\n')){
    if(entry.length<=43||!/^[a-zA-Z0-9_-]{43}/.test(entry))continue
    const name=entry.slice(43).replaceAll('%0A','\n').replaceAll('%25','%')
    rows.push([name,Buffer.from(entry.slice(0,43),'base64url').toString('hex')])
  }
  return rows
}
function media(assets,samples){
  const result={}
  if(assets.length){
    result.visuals=assets.find(([name])=>name.endsWith('.osb'))?.[1]||assets.length
    result.assetIndex=pack(assets)
  }
  if(samples.length)result.sampleIndex=pack(samples)
  return result
}
function visible({assets,samples,assetIndex,sampleIndex,...track}){
  if(Array.isArray(assets))track.visuals=assets.find(([name])=>name.endsWith('.osb'))?.[1]||assets.length
  return track
}
// Send one string across Electron's isolated bridge instead of cloning every
// difficulty twice. Source status can change even when no song has changed.
function transport({tracks,collections,...status},previous){
  const data=JSON.stringify({tracks,collections})
  const revision=require('node:crypto').createHash('sha256').update(data).digest('hex')
  return revision===previous?{...status,revision}:{...status,revision,data}
}
module.exports={media,visible,pack,unpack,transport}
