// The PC orders most-played tracks first. Collapse duplicate difficulties
// before upload, preserving a representative chart to check on download.
function pack(songs){
  const found=new Map()
  for(const s of songs){
    const key=s.setId+':'+s.hash
    const old=found.get(key)
    if(old){
      if(s.popular)old.popular=true
      if(!old.mapId&&s.mapId)old.mapId=s.mapId
    }else found.set(key,{...s})
  }
  return [...found.values()].map(s=>{
    const title=Buffer.from(s.title),artist=Buffer.from(s.artist)
    const head=Buffer.alloc(42)
    head.writeUInt32BE(s.setId)
    head.writeUInt32BE(s.bytes,4)
    head.write(s.hash,8,32,'hex')
    head.writeUInt16BE(title.length,40)
    const map=s.mapId||0
    return [Buffer.concat([head,title,artist]).toString('base64'),s.popular?~map:map]
  })
}
function unpack(items){
  return items.map(([encoded,code])=>{
    const buf=Buffer.isBuffer(encoded)?encoded:Buffer.from(encoded,'base64')
    const split=42+buf.readUInt16BE(40)
    if(split>buf.length||!Number.isInteger(code))throw Error('invalid recording')
    const mapId=code<0?~code:code
    return {setId:buf.readUInt32BE(),...(mapId?{mapId}:{}),
      title:buf.toString('utf8',42,split),artist:buf.toString('utf8',split),
      hash:buf.toString('hex',8,40),bytes:buf.readUInt32BE(4),...(code<0?{popular:true}:{})}
  })
}
function decodeWire(buf){
  if(buf[0]===83&&buf.length===1)return {same:true}
  if(buf[0]===74)return JSON.parse(buf.toString('utf8',1))
  if(buf[0]!==70||buf.length<21)throw Error('invalid library')
  const revision=buf.toString('hex',1,17).replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/,'$1-$2-$3-$4-$5')
  const count=buf.readUInt32BE(17),items=[]
  if(count>50000)throw Error('oversize library')
  let pos=21
  for(let i=0;i<count;i++){
    const length=buf.readUInt16BE(pos),code=buf.readInt32BE(pos+2)
    pos+=6
    if(length<42||length>2442||pos+length>buf.length)throw Error('invalid recording length')
    items.push([buf.subarray(pos,pos+length),code])
    pos+=length
  }
  if(pos!==buf.length)throw Error('invalid library length')
  return {revision,items}
}
module.exports={pack,unpack,decodeWire}
