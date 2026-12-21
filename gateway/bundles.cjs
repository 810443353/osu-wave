// Private, immutable storage objects. Neither a storage key nor an object URL
// is accepted from a client. Keep the existing wire format on both phones.
const {createHash}=require('node:crypto')
const {gzip,gunzip}=require('node:zlib')
const {promisify}=require('node:util')
const compress=promisify(gzip),inflate=promisify(gunzip)
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/
const digest=b=>createHash('sha256').update(b).digest('hex')

// Group like columns before compression. In particular full 32-byte audio
// hashes stay binary and do not disrupt compression of titles or ids.
async function bundle(rows){
  const n=rows.length
  const head=Buffer.alloc(4+n*48),labels=[],blocks=[]
  head.writeUInt32BE(n)
  // Local minima anchor the same runs after an insertion, even when
  // adjacent items have the same audio or the same leading hash byte.
  const markers=rows.map(([text])=>{
    const row=Buffer.from(text.slice(0,16),'base64')
    return (row.readUInt32BE(8)^Math.imul(row.readUInt32BE(0),0x9e3779b1))>>>0
  })
  function landmark(i){
    for(let j=Math.max(i-32,0);j<Math.min(n,i+33);j++){
      if(markers[j]<markers[i]||(j<i&&markers[j]===markers[i]))return false
    }
    return true
  }
  let block=createHash('sha256'),start=0
  for(let i=0;i<n;i++){
    const [encoded,code]=rows[i],item=Buffer.from(encoded,'base64')
    const offset=4+4*i
    head.writeInt32BE(code,offset)
    item.copy(head,offset+n*4,0,4)
    item.copy(head,offset+n*8,4,8)
    head.writeUInt16BE(item.length,offset+n*12)
    head.writeUInt16BE(item.readUInt16BE(40),offset+n*12+2)
    item.copy(head,4+n*16+i*32,8,40)
    labels.push(item.subarray(42))
    block.update(head.subarray(offset,offset+4)).update(head.subarray(offset+n*12,offset+n*12+2)).update(item)
    const length=i+1-start
    // Content boundaries keep subsequent blocks stable after insertion/removal.
    if(i===n-1||length>=256||landmark(i)){
      blocks.push([block.digest('base64url'),length])
      start=i+1
      block=createHash('sha256')
    }
  }
  const bytes=await compress(Buffer.concat([head,...labels]),{level:3})
  return {bytes,blocks,hash:digest(bytes)}
}

async function restore(bytes,info){
  if(bytes.length!==info.size||digest(bytes)!==info.hash)throw Error('catalog mismatch')
  const b=await inflate(bytes,{maxOutputLength:40<<20}),n=b.readUInt32BE(0)
  let offset=4+n*48
  if(n>50000||offset>b.length)throw Error('catalog length')
  const items=[]
  for(let i=0;i<n;i++){
    const p=4+i*4,length=b.readUInt16BE(p+n*12)
    if(length<42||length>2442||offset+length-42>b.length)throw Error('catalog row')
    const row=Buffer.allocUnsafe(length)
    b.copy(row,0,p+n*4,p+n*4+4)
    b.copy(row,4,p+n*8,p+n*8+4)
    b.copy(row,8,4+n*16+i*32,4+n*16+(i+1)*32)
    b.copy(row,40,p+n*12+2,p+n*12+4)
    b.copy(row,42,offset,offset+length-42)
    offset+=length-42
    items.push([row,b.readInt32BE(p)])
  }
  if(offset!==b.length)throw Error('catalog tail')
  return {items,revision:info.revision}
}

function append(runs,pos,length){
  const i=runs.length-2
  if(i>=0&&(pos===0?runs[i]===0:runs[i]>0&&runs[i]+runs[i+1]===pos))runs[i+1]+=length
  else runs.push(pos,length)
}
function changes(old,blocks,rows){
  if(!old)return null
  let pos=1,at=0
  const offsets=new Map(),items=[],runs=[]
  for(const [hash,n] of old){offsets.set(hash,pos);pos+=n}
  for(const [hash,n] of blocks){
    const from=offsets.get(hash)||0
    append(runs,from,n)
    if(!from)items.push(...rows.slice(at,at+n))
    if(items.length>256||runs.length>512)return null
    at+=n
  }
  const result={items,runs,total:at}
  return Buffer.byteLength(JSON.stringify(result))<=24576?result:null
}
// Runs in SQL contain only positions. The inserted rows live in a small
// private object for the latest edit. Older clients can skip multiple versions
// without seeing a song removed between them.
function positions(chain){
  let previous
  for(const patch of chain){
    const next=[]
    for(let i=0;i<patch.runs.length;i+=2){
      const start=patch.runs[i],count=patch.runs[i+1]
      if(!Number.isInteger(start)||start<0||!Number.isInteger(count)||count<=0||next.length+count>50000)throw Error('bad run')
      for(let j=0;j<count;j++){
        const pos=!start?0:previous?previous[start-1+j]:start+j
        if(pos===undefined)throw Error('bad source')
        next.push(pos)
      }
    }
    if(next.length!==patch.total)throw Error('bad edit')
    previous=next
  }
  if(!previous)throw Error('empty chain')
  const runs=[],added=[]
  previous.forEach((value,i)=>{
    append(runs,value,1)
    if(!value)added.push(i)
  })
  return {runs,added,total:previous.length}
}

function storage(env,client){
  const credentials=env.BLOB_STORE_ID?{storeId:env.BLOB_STORE_ID}:
    env.BLOB_READ_WRITE_TOKEN?{token:env.BLOB_READ_WRITE_TOKEN}:null
  const sdk=client||require('@vercel/blob')
  function name(id,part){
    if(!uuid.test(id))throw Error('invalid revision')
    return 'catalog/v1/'+id+(part?'.diff':'.bin')
  }
  function options(abortSignal){
    if(!credentials||env.WAVE_BLOB_ENABLED!=='1')throw Error('Blob is disabled')
    return {...credentials,abortSignal}
  }
  function check(file,path){
    if(!file||file.pathname!==path||!new URL(file.url).hostname.endsWith('.private.blob.vercel-storage.com'))throw Error('private store required')
  }
  async function get(id,part,size,hash,signal){
    const path=name(id,part)
    if(!Number.isSafeInteger(size)||size<=0||size>(part?24576:4194304))throw Error('invalid size')
    const result=await sdk.get(path,{...options(signal),access:'private'})
    if(result?.statusCode!==200||!result.stream||!result.blob)throw Error('invalid object')
    check(result.blob,path)
    // @vercel/blob returns 0 for a streamed response without Content-Length.
    // Bound the actual stream by the verified SQL size even when no header exists.
    const unknown=result.blob.size===0&&result.headers?.has('content-length')===false
    if(!unknown&&result.blob.size!==size)throw Error('invalid object')
    const bytes=Buffer.allocUnsafe(size)
    let offset=0
    for await(const chunk of result.stream){
      if(chunk.byteLength>size-offset)throw Error('oversize object')
      bytes.set(chunk,offset)
      offset+=chunk.byteLength
    }
    if(offset!==size||digest(bytes)!==hash)throw Error('corrupt object')
    return bytes
  }
  async function put(id,part,bytes,signal){
    const path=name(id,part)
    const result=await sdk.put(path,bytes,{...options(signal),access:'private',contentType:'application/octet-stream',
      addRandomSuffix:false,allowOverwrite:false,multipart:false})
    check(result,path)
    const head=await sdk.head(path,options(signal))
    check(head,path)
    if(head.size!==bytes.length||head.etag!==result.etag)throw Error('incomplete object')
  }
  async function read(info,signal){
    return restore(await get(info.revision,false,info.size,info.hash,signal),info)
  }
  return {
    enabled:!!credentials&&env.WAVE_BLOB_ENABLED==='1',
    async upload(id,data,patch,verify,signal){
      await put(id,false,data.bytes,signal)
      // Read back the first upload before replacing a Postgres catalog.
      if(verify)await read({revision:id,size:data.bytes.length,hash:data.hash},signal)
      let delta=null
      if(patch?.items.length){
        const bytes=await compress(JSON.stringify(patch.items))
        if(bytes.length>24576)throw Error('oversize delta')
        await put(id,true,bytes,signal)
        delta={size:bytes.length,hash:digest(bytes)}
      }
      return {size:data.bytes.length,hash:data.hash,delta}
    },
    read,
    async diff(info,base,signal){
      const {added,runs,total}=positions(info.chain)
      let items=[]
      if(added.length){
        if(info.chain.length===1&&info.delta_size){
          const bytes=await get(info.revision,true,info.delta_size,info.delta_hash,signal)
          items=JSON.parse(await inflate(bytes,{maxOutputLength:32768}))
        }else{
          const full=await read(info,signal)
          if(full.items.length!==total)throw Error('catalog mismatch')
          items=added.map(index=>full.items[index])
        }
      }
      if(!Array.isArray(items)||items.length!==added.length)throw Error('invalid delta')
      return {base,revision:info.revision,total,runs,items}
    },
    async remove(ids,signal){
      await sdk.del(ids.flatMap(id=>[name(id,false),name(id,true)]),options(signal))
    }
  }
}
module.exports={bundle,restore,changes,positions,storage}
