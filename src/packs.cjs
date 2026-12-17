// Read bounded ZIP entries for cursor skins and storyboards of older imports.
const {crc32}=require('node:zlib')
const MAX=128*1024*1024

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
async function readEntry(z,e,limit){
  if(e.uncompressedSize>limit || e.compressedSize>MAX || e.isEncrypted())throw Error('size')
  const data=await limited(await z.openReadStreamPromise(e),limit)
  if(data.length!==e.uncompressedSize || crc32(data)!==e.crc32)throw Error('crc')
  return data
}
module.exports={readEntry}
