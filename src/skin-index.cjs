// Read the small subset of lazer skin resources the player can use while the
// scanner already has a read-only snapshot. Never store user-provided paths.
const path=require('node:path')
const {pack,unpack}=require('./media-index.cjs')
const sample=/^(?:normal|soft|drum)-hit(?:normal|whistle|finish|clap)\.(?:wav|ogg|mp3)$/i
const cursor=/^(?:cursor(?:middle|trail)?(?:@2x)?\.png|skin\.ini)$/i
const hash=/^[a-f0-9]{64}$/i
function collect(db){
  const found=[]
  const schema=db.schema.find(s=>!s.embedded&&['Skin','SkinInfo'].includes(s.name))
  if(!schema)return found
  for(const skin of db.objects(schema.name)){
    if(skin.DeletePending||typeof skin.Name!=='string'||!skin.Name.trim())continue
    const files=new Map()
    for(const usage of skin.Files||[]){
      const name=usage?.Filename
      if(typeof name!=='string'||!(sample.test(name)||cursor.test(name)))continue
      const id=usage.File?.Hash
      if(typeof id==='string'&&hash.test(id))files.set(name.toLowerCase(),id)
    }
    if([...files.keys()].some(n=>sample.test(n)||/^cursor(?:@2x)?\.png$/.test(n)))
      found.push({name:skin.Name.trim().slice(0,200),assets:pack([...files])})
  }
  return found
}
// Reconstruct only under the current configured root, also for cached indexes.
function resolve(root,rows){
  const out=[]
  if(!Array.isArray(rows))return out
  for(const row of rows){
    if(typeof row?.name!=='string'||!row.name.trim()||typeof row.assets!=='string'||row.assets.length>8192)continue
    const files=new Map()
    for(const [name,id] of unpack(row.assets)){
      if(!(cursor.test(name)||sample.test(name))||!hash.test(id))continue
      files.set(name.toLowerCase(),path.join(root,'files',id[0],id.slice(0,2),id))
    }
    if(files.size)out.push({name:row.name.trim().slice(0,200),files})
  }
  return out
}
function unique(name,used){
  const base='lazer · '+name
  let label=base,n=1
  while(used.has(label))label=base+' ('+(++n)+')'
  return label
}
module.exports={collect,resolve,unique,sample}
