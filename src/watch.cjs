const fs = require('node:fs')
const {join} = require('node:path')
const {stableFile}=require('./collections.cjs')

// One watcher per source. A large import can produce thousands of events.
function watchLibrary(root, changed, {quiet=1600, maxWait=10000, poll=12000}={}){
  const database = join(root,'client.realm')
  const songs = join(root,'Songs')
  let timer, deadline, watcher, target, closed=false, stamp, observed
  let folders=new Set()
  function modifiedTime(){
    try{return fs.statSync(observed).mtimeMs}
    catch{return undefined}
  }
  function flush(){
    clearTimeout(deadline)
    clearTimeout(timer)
    timer=deadline=undefined
    stamp=modifiedTime()
    const changes=folders && [...folders]
    folders=new Set()
    if(!closed)changed(root,changes)
  }
  function mark(name){
    if(name===undefined)folders=null
    else if(name)folders?.add(name.split(/[\\/]/)[0])
    if(closed)return
    clearTimeout(timer)
    timer=setTimeout(flush,quiet)
    deadline??=setTimeout(flush,maxWait)
  }
  function attach(){
    const lazer=fs.existsSync(database)
    const folder=lazer ? root : fs.existsSync(songs) ? songs : root
    const next=folder+'|'+lazer
    // A drive can disappear without its watcher emitting another event.
    observed=lazer?database:folder
    const modified=modifiedTime()
    if(stamp!==undefined && modified!==stamp && !timer)mark()
    stamp=modified
    if(watcher && modified!==undefined && next===target)return
    watcher?.close()
    watcher=null
    if(modified===undefined)return
    try{
      watcher=fs.watch(folder,{recursive:true},(event,name)=>{
        if(!name)return mark()
        if(lazer){
          // Windows may not update the mtime of a memory-mapped Realm until osu! exits.
          if(name==='client.realm')mark('')
          else if(event==='rename' && /^files[\\/]/i.test(name)){
            const hash=require('node:path').basename(name)
            mark(/^[a-f0-9]{64}$/i.test(hash)?hash:'files')
          }
        }else if((event==='rename'&&!/[\\/]/.test(name))||/\.(osu|mp3|ogg|flac|wav|m4a|aac|opus|jpg|jpeg|png|webp)$/i.test(name)){
          mark(name)
        }
      })
      watcher.on('error',()=>{
        watcher?.close()
        watcher=null
        mark()
      })
      target=next
    }catch{ /* Retry if this drive is disconnected or unavailable. */ }
  }
  // collection.db is next to Songs and is often replaced with a new file.
  const collections=fs.existsSync(database)?null:stableFile(root)
  const onCollections=(now,before)=>{if(now.nlink||before.nlink)mark('')}
  const beatmaps=collections&&join(require('node:path').dirname(collections),'osu!.db')
  if(beatmaps)fs.watchFile(beatmaps,{interval:Math.min(poll,1500)},onCollections)
  if(collections)fs.watchFile(collections,{interval:Math.min(poll,1500)},onCollections)
  attach()
  const check=setInterval(()=>{
    const previous=watcher
    attach()
    if(previous!==watcher)mark()
  },poll)
  return ()=>{
    closed=true
    if(beatmaps)fs.unwatchFile(beatmaps,onCollections)
    if(collections)fs.unwatchFile(collections,onCollections)
    watcher?.close()
    clearInterval(check)
    clearTimeout(timer)
    clearTimeout(deadline)
  }
}

module.exports=watchLibrary
