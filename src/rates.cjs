const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')

// Different audio files in a set are normal (e.g. compilations). Read the
// actual charts for ambiguous groups only, in the scanner process.
function tempo(text){
  const timing=text.match(/^\[TimingPoints\][^\S\r\n]*\r?\n([^\[]*)/mi)?.[1]||''
  const points=[]
  for(const line of timing.split('\n')){
    const [offset,length,,,,,red]=line.split(',')
    if(+red===0||!(+length>0)||!Number.isFinite(+offset))continue
    const bpm=60000/+length
    if(bpm>=1&&bpm<=5000)points.push(Math.round(bpm*100)/100)
  }
  if(!points.length)return {}
  const bpm=points[0]
  let low=bpm,high=bpm
  for(const n of points){low=Math.min(low,n);high=Math.max(high,n)}
  return low===high?{bpm}:{bpm,low,high}
}
function signature(t){
  const file=String(t.map).startsWith('file:')?new URL(t.map):t.map
  if(!file||fs.statSync(file).size>12*1024*1024)return
  const text=fs.readFileSync(file,'utf8')
  const start=text.search(/^\[HitObjects\]\s*$/mi)
  if(start<0)return
  const times=[],pattern=[]
  for(const line of text.slice(start).split('\n')){
    const [x,y,ms,type]=line.split(',',4)
    if(!Number.isFinite(+ms)||!Number.isFinite(+x)||!Number.isFinite(+y)||!+type)continue
    times.push(+ms)
    pattern.push(x+','+y+','+(+type&139))
  }
  const span=times.at(-1)-times[0]
  if(times.length<16||!(span>5000))return
  const get=k=>text.match(new RegExp('^'+k+':[ \\t]*(.*)$','mi'))?.[1].trim()||''
  const version=get('Version'),audio=get('AudioFilename').replace(/^"|"$/g,'')
  const bpm=t.charts?.[0]?.bpm||tempo(text).bpm
  if(!bpm)return
  const rateText=(version+' '+audio+' '+t.title).replace(/(\d),(\d)/g,'$1.$2')
  const speed=rateText.match(/(?:^|[\s([_-])(?:(\d(?:\.\d+)?)\s*[x×]|[x×]\s*(\d(?:\.\d+)?))(?=[\s)\]._-]|$)/i)
  const ratio=Number(speed?.[1]||speed?.[2])
  const original=/\b(?:original|normal speed|standard speed)\b/i.test(version)||/^original\.\w+$/i.test(audio)
  const base=original||/^(?:audio|song)\.\w+$/i.test(audio)
  const stem=audio.toLowerCase().replace(/\.\w+$/,'').replace(/(?:[ _-]+\d+(?:[.,]\d+)?x(?: \(pitch (?:raised|lowered)\))?)+$/,'')
  const collection=/^various\b/i.test(t.artist)||/\b(pack|compilation)\b/i.test(t.title)
  const song=collection?version.toLowerCase().replace(/(?:\d+[.,]?\d*\s*(?:x|bpm)|\bx\d+[.,]?\d*|\bar\d+(?:\.\d+)?|\b\d+\b)/g,'').replace(/[^\p{L}\p{N}]+/gu,''):''
  return {t,bpm,version,span,base,original,stem,song,ratio:ratio>=.25&&ratio<=3?ratio:undefined,
    hash:createHash('sha256').update(pattern.join(';')).digest('hex').slice(0,24),
    times:times.map(time=>(time-times[0])/span)}
}
function scaled(a,b){
  if(a.song!==b.song)return false
  // osu!trainer outputs can include edits to the notes. Require both the
  // original audio stem and matching tempo after undoing explicit rates.
  if(a.stem&&a.stem===b.stem&&(a.ratio||b.ratio)&&
      Math.abs((a.bpm/(a.ratio||1))/(b.bpm/(b.ratio||1))-1)<.005)return true
  if(a.hash!==b.hash)return false
  if(Math.abs(a.span*a.bpm/(b.span*b.bpm)-1)>.006)return false
  const tolerance=12/Math.min(a.span,b.span)
  let errors=0
  for(let i=0;i<a.times.length;i++){
    const gap=Math.abs(a.times[i]-b.times[i])
    if(gap>.003||gap>tolerance&&++errors>a.times.length*.01)return false
  }
  return true
}
function choose(group){
  const stated=group.find(r=>r.ratio===1)||group.find(r=>!r.ratio&&r.original)
  if(stated)return stated
  const marked=group.filter(r=>r.ratio)
  if(marked.length){
    const normal=marked[0].bpm/marked[0].ratio
    if(marked.every(r=>Math.abs(r.bpm/r.ratio/normal-1)<.015)){
      const closest=group.reduce((a,b)=>Math.abs(a.bpm-normal)<=Math.abs(b.bpm-normal)?a:b)
      if(Math.abs(closest.bpm/normal-1)<.005)closest.original=true
      return closest
    }
  }
  const base=group.filter(r=>r.base)
  if(base.length===1)return base[0]
  // BPM ladders without a labelled original have a preferred file, not a
  // guaranteed studio tempo. The user can choose a different reference.
  return group[0]
}
// The scanner retains the first chart object only while its set is current.
const signatures=new WeakMap()
function annotate(tracks){
  const groups=new Map()
  for(const t of tracks){
    if(!t.map||!t.title||!t.artist)continue
    const name=t.title.replace(/\s*[(\[]\s*(?:\d+(?:\.\d+)?\s*(?:bpm|x|×)|x\d+(?:\.\d+)?)\s*[\])]\s*$/i,'').trim()
    const key=JSON.stringify([t.setId||t.localSet||path.dirname(t.map),t.artist.trim(),name]).toLowerCase()
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push(t)
  }
  for(const [key,candidates] of groups){
    if(candidates.length<2)continue
    const families=[]
    for(const t of candidates){
      let r
      try{
        const chart=t.charts?.[0]
        if(chart&&signatures.has(chart)){
          const saved=signatures.get(chart)
          if(saved)r={...saved,t}
        }else{
          r=signature(t)
          if(chart)signatures.set(chart,r&&{...r,t:undefined})
        }
      }catch{continue}
      if(!r)continue
      const family=families.find(g=>scaled(g[0],r))
      if(family)family.push(r)
      else families.push([r])
    }
    const seen=new Set()
    for(const group of families){
      if(group.length<2)continue
      group.sort((a,b)=>a.bpm-b.bpm)
      if(group.at(-1).bpm/group[0].bpm<1.005)continue
      const chosen=choose(group)
      let id=createHash('sha256').update(key+chosen.hash+chosen.song+Math.round(chosen.bpm*chosen.span/60000)).digest('hex').slice(0,24)
      if(seen.has(id))id+='-'+chosen.bpm
      seen.add(id)
      for(const row of group){
        row.t.rate={id,bpm:row.bpm,version:row.version,preferred:row===chosen}
        if(row===chosen&&(row.ratio===1||!row.ratio&&row.original))row.t.rate.original=true
        if(row.ratio)row.t.rate.ratio=row.ratio
      }
    }
  }
  return tracks
}
function saveSignature(chart){
  if(signatures.has(chart))return signatures.get(chart)??null
}
function restoreSignature(chart,value){
  if(value!==undefined)signatures.set(chart,value??undefined)
}
module.exports={tempo,annotate,saveSignature,restoreSignature}
