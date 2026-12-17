// lazer's database contains one BPM per difficulty. Read timing points only
// when requested, in small batches, using hashes from the active library.
const fs=require('node:fs/promises')
const {join}=require('node:path')
const {tempo}=require('./rates.cjs')
const hash=/^[a-f0-9]{64}$/i
const valid=c=>c.noTiming===true||Number.isFinite(c.low)&&Number.isFinite(c.high)&&c.low>0&&c.high>=c.low&&c.high<=5000

function reuse(previous,tracks){
  const known=new Map()
  for(const t of previous)for(const c of t.charts||[])if(valid(c)&&hash.test(c.file))known.set(c.file,c)
  if(!known.size)return
  for(const t of tracks)for(const c of t.charts||[]){
    const old=known.get(c.file)
    if(old?.noTiming)c.noTiming=true
    else if(old){c.low=old.low;c.high=old.high}
  }
}

async function read(root,id){
  const file=join(root,'files',id[0],id.slice(0,2),id)
  const stat=await fs.lstat(file)
  if(!stat.isFile()||stat.size>8*1024*1024)return
  const text=await fs.readFile(file,'utf8')
  const info=tempo(text)
  if(info.bpm)return [info.low??info.bpm,info.high??info.bpm]
  // Valid charts without timing points still have lazer's reported BPM.
  if(/^\s*osu file format v\d+/i.test(text)&&!/^\[TimingPoints\]/mi.test(text))return []
}

function create(sources){
  const queue=[]
  for(const [root,source] of sources){
    if(source.type!=='lazer'||source.problem==='missing')continue
    for(const t of source.tracks)for(const c of t.charts||[]){
      if(!valid(c)&&typeof c.file==='string'&&hash.test(c.file))queue.push([root,c])
    }
  }
  let done=0,skipped=0
  return async function step(){
    const changes=[]
    let cursor=done
    const end=Math.min(done+128,queue.length)
    async function worker(){
      while(cursor<end){
        const [root,c]=queue[cursor++]
        const range=await read(root,c.file).catch(()=>null)
        if(!range){skipped++;continue}
        if(!range.length){c.noTiming=true;changes.push([c.file]);continue}
        c.low=range[0]
        c.high=range[1]
        changes.push([c.file,c.low,c.high])
      }
    }
    await Promise.all([worker(),worker(),worker(),worker()])
    done=end
    return {changes,done,skipped,total:queue.length}
  }
}
module.exports={create,reuse}
