// Compare only installed recordings with matching metadata. Never use titles,
// BPM or file size as evidence that the actual music is the same.
const recordings=(()=>{
  function label(t){
    if(!t?.artist||!t.title||t.versions||t.source==='превью'||!t.audio?.startsWith('file:'))return
    const normalize=s=>s.trim().replace(/\s+/g,' ').toLowerCase()
    // Mappers sometimes name the very same edit "Short ver." or "Cut".
    // This widens the comparison pool only. It never decides a match.
    const title=normalize(t.title).replace(/\s*[(\[]\s*(short|cut)(?:\s+ver(?:sion)?\.?)?\s*[)\]]$/,'')
    if(title)return JSON.stringify([normalize(t.artist),title])
  }
  // 8 kHz mono data from the same decoder as the waveform. Keep low frequencies
  // so that different MP3 bit rates and sub-sample delays remain comparable.
  function sample(pcm){
    if(pcm.length<8000*12||pcm.length>8000*600)return
    const wave=new Float32Array(Math.floor(pcm.length/4))
    let power=0,sum=0
    for(let i=0;i<wave.length;i++){
      const n=i*4
      const x=wave[i]=(pcm[n]+pcm[n+1]+pcm[n+2]+pcm[n+3])*.25
      power+=x*x
      sum+=x
    }
    const mean=sum/wave.length
    if(power/wave.length-mean*mean<1e-8)return
    for(let i=0;i<wave.length;i++)wave[i]-=mean
    for(let i=0;i<wave.length-3;i++)wave[i]=(wave[i]+3*(wave[i+1]+wave[i+2])+wave[i+3])/8
    return wave
  }
  function correlation(a,b,start,offset,length,stride){
    let xx=0,yy=0,xy=0
    for(let i=start;i<start+length;i+=stride){
      const x=a[i],y=b[i+offset]
      xx+=x*x
      yy+=y*y
      xy+=x*y
    }
    return xx>1e-7&&yy>1e-7?xy/Math.sqrt(xx*yy):0
  }
  function same(a,b){
    if(!a||!b)return false
    const len=Math.min(a.length,b.length)
    // A little leading silence and a slightly different fade are common.
    if(Math.abs(a.length-b.length)>Math.min(6000,len*.05))return false
    let best=0,shift=0
    for(const fraction of [.34,.68]){
      const start=Math.floor(len*fraction)
      for(let d=-3000;d<=3000;d++){
        const score=correlation(a,b,start,d,1600,11)
        if(score>best){best=score;shift=d}
      }
      if(best>.9)break
    }
    if(best<.8)return false
    const start=Math.max(0,-shift),end=Math.min(a.length,b.length-shift)
    let good=0,bad=0,total=0
    // A common intro or drop isn't enough. Check the entire overlap in
    // half-second blocks, ignoring only windows where both files are silent.
    for(let i=start;i+1000<=end;i+=1000){
      const score=correlation(a,b,i,shift,1000,7)
      if(!score&&!correlation(a,a,i,0,1000,7)&&!correlation(b,b,i+shift,0,1000,7))continue
      total+=score
      if(score>=.76)good++
      else bad++
    }
    return good>=16&&bad<=Math.max(1,good*.035)&&total/(good+bad)>=.93
  }

  // A signature refers only to the current local scan. Cached data is a list
  // of indices into it, never a playable URL or an audio sample.
  function candidates(tracks){
    const labels=new Map()
    for(const t of tracks){
      const name=label(t)
      if(!name||!t.audioBytes||t.audioBytes>33554432)continue
      if(!labels.has(name))labels.set(name,[])
      labels.get(name).push(t)
    }
    const result=new Map()
    for(const [name,rows] of labels){
      if(rows.length<2||rows.length>16||rows.every(t=>t.setId&&t.setId===rows[0].setId))continue
      rows.sort((a,b)=>a.audio<b.audio?-1:a.audio>b.audio?1:0)
      const stamp=JSON.stringify(rows.map(t=>[t.audio,t.audioBytes,t.audioModified,t.mapId,t.setId]))
      result.set(name,{name,rows,stamp})
    }
    return result
  }
  async function check(group,decode,valid){
    const samples=[],matches=[],seconds=[]
    for(const [i,t] of group.rows.entries()){
      if(!valid())return
      const pcm=await decode(t)
      if(!valid())return
      if(!pcm){seconds.push(0);continue}
      const wave=sample(pcm)
      seconds.push(pcm.length/8000)
      if(wave)samples.push({wave,i})
    }
    // Compare each member directly to the shortest recording in the
    // group. Extra silence often varies between otherwise identical cuts.
    samples.sort((a,b)=>a.wave.length-b.wave.length)
    for(const {wave,i} of samples){
      const match=matches.find(m=>same(wave,m.wave))
      if(match)match.indices.push(i)
      else matches.push({wave,indices:[i]})
    }
    const groups=matches.filter(m=>m.indices.length>1).map(m=>m.indices.sort((a,b)=>a-b))
    return {stamp:group.stamp,seconds,groups}
  }
  function create(storage,decode,changed){
    let cache=new Map()
    try{cache=new Map(JSON.parse(storage.waveRecordings))}catch{}
    let pending=new Map(),timer,running=false
    const priority=new Set()
    function prepare(tracks){
      const matches=[]
      pending=candidates(tracks)
      for(const [name,group] of pending){
        const hit=cache.get(name)
        if(hit?.stamp!==group.stamp||!Array.isArray(hit.groups)||!Array.isArray(hit.seconds))continue
        const seen=new Set()
        for(const indices of hit.groups){
          if(!Array.isArray(indices)||indices.length<2||indices.some(i=>!Number.isInteger(i)||!group.rows[i]||seen.has(i))||
            new Set(indices).size!==indices.length)continue
          const members=indices.map(i=>{
            seen.add(i)
            return {...group.rows[i],seconds:hit.seconds[i]}
          })
          matches.push(members)
        }
        pending.delete(name)
      }
      return matches
    }
    // A library with thousands of songs must not decode them on startup.
    // Only check candidates near the viewport or being played, one at a time.
    function request(t){
      if(!pending.size)return
      const name=label(t)
      if(!pending.has(name))return
      priority.delete(name)
      priority.add(name)
      while(priority.size>12)priority.delete(priority.values().next().value)
      if(!running&&!timer)timer=setTimeout(run,350)
    }
    async function run(){
      timer=null
      if(running)return
      running=true
      try{
        while(priority.size){
          const name=priority.values().next().value
          priority.delete(name)
          const group=pending.get(name)
          if(!group)continue
          const valid=()=>group.stamp===pending.get(name)?.stamp
          const result=await check(group,decode,valid)
          if(!valid())continue
          pending.delete(name)
          if(!result)continue
          cache.delete(name)
          cache.set(name,result)
          while(cache.size>1600)cache.delete(cache.keys().next().value)
          // A temporarily unreadable file should be retried on next launch.
          try{storage.waveRecordings=JSON.stringify([...cache].filter(([,v])=>v?.seconds?.every?.(n=>n>0)))}catch{}
          if(result.groups.length)changed()
          break
        }
      }catch{ /* Unreadable sources stay independent and playable. */ }
      finally{
        running=false
        if(priority.size)timer=setTimeout(run,350)
      }
    }
    return {prepare,request}
  }
  return {create,label,candidates,sample,same,check}
})()
if(typeof module!=='undefined')module.exports=recordings
