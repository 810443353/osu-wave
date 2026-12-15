const fs=require('node:fs')
const path=require('node:path')

function stableFile(root){
  return path.join(path.basename(root).toLowerCase()==='songs'?path.dirname(root):root,'collection.db')
}

// https://github.com/ppy/osu/wiki/Legacy-database-file-structure#collectiondb-format
function parseStable(data){
  let offset=4 // client version
  function count(){
    const n=data.readInt32LE(offset)
    offset+=4
    if(n<0||n>data.length-offset)throw Error('Invalid collection.db count')
    return n
  }
  function string(){
    const flag=data.readUInt8(offset++)
    if(flag===0)return ''
    if(flag!==11)throw Error('Invalid collection.db string')
    let length=0
    for(let shift=0;shift<=28;shift+=7){
      const byte=data.readUInt8(offset++)
      length+=(byte&127)*2**shift
      if(byte&128)continue
      if(length>data.length-offset)break
      const start=offset
      offset+=length
      return data.toString('utf8',start,offset)
    }
    throw Error('Invalid collection.db length')
  }
  const rows=[]
  for(let n=count();n>0;n--){
    const name=string(),hashes=[]
    for(let i=count();i>0;i--)hashes.push(string())
    rows.push({name,hashes})
  }
  return rows
}

function fromStable(root){
  const file=stableFile(root)
  if(!fs.existsSync(file))return []
  return parseStable(fs.readFileSync(file))
}

function fromLazer(db){
  if(!db.schema.some(s=>s.name==='BeatmapCollection'))return []
  const rows=[]
  for(const item of db.objects('BeatmapCollection')){
    if(item.DeletePending)continue
    rows.push({id:item.ID?.toString(),name:item.Name,hashes:Array.from(item.BeatmapMD5Hashes)})
  }
  return rows
}

// Collection entries are difficulty checksums. Resolve them before collapsing
// multiple difficulties that share an audio file, preserving the game's order.
function collectionIndex(root,db,warnings){
  const source=db?'lazer':'stable'
  let rows
  try{rows=db?fromLazer(db):fromStable(root)}
  catch(e){
    warnings.push(root+' — '+e.message)
    rows=[]
  }
  const byHash=new Map()
  function match(hash,audio,original){
    // Prefer a byte-exact match to a local edit of the same online difficulty.
    if(hash)byHash.set(hash.toLowerCase(),audio)
    if(original&&!byHash.has(original.toLowerCase()))byHash.set(original.toLowerCase(),audio)
  }
  function resolve(row){
    const songs=new Set()
    let missing=0
    for(const hash of row.hashes){
      const audio=byHash.get(hash.toLowerCase())
      if(audio)songs.add(audio)
      else missing++
    }
    const id=JSON.stringify([source,source==='stable'?stableFile(root):root,row.id??row.name])
    return {id,name:row.name,source,count:row.hashes.length,missing,songs:[...songs]}
  }
  return {active:rows.length>0,match,finish:()=>rows.map(resolve)}
}
module.exports={stableFile,collectionIndex}
