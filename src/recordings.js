// Compare only installed recordings with matching metadata. Never use titles,
// BPM or file size as evidence that the actual music is the same.
const recordings=(()=>{
  // Only strip a complete suffix. Keep artist, remix names and other edits.
  const suffix=/\s*[(\[]\s*(?:(?:sped\s*up|speed\s*up|slowed(?:\s*down)?|nightcore|daycore|double time|half time|dt|ht|nc|original|normal speed)(?:\s*(?:&|\+)\s*cut)?|short|cut|\d+(?:[.,]\d+)?\s*(?:bpm|x|×)|[x×]\s*\d+(?:[.,]\d+)?)(?:\s+ver(?:sion)?\.?)?\s*[)\]]$/i
  const bareRate=/\s+(?:[-–—]\s+)?(?:\d(?:[.,]\d+)?\s*[x×]|[x×]\s*\d(?:[.,]\d+)?|\d{2,3}(?:[.,]\d+)?\s*bpm|sped\s*up|speed\s*up|slowed(?:\s*down)?|nightcore|daycore)(?:\s+ver(?:sion)?\.?)?$/i
  function info(t){
    const text=[t.title,t.rate?.version,t.charts?.[0]?.name].join(' ')
    const number=text.match(/(?:^|[\s([_-])(?:(\d(?:[.,]\d+)?|[.,]\d+)\s*[x×]|[x×]\s*(\d(?:[.,]\d+)?))(?=[\s)\]_-]|$)/i)
    const value=t.rate?.ratio||Number((number?.[1]||number?.[2]||'').replace(',','.'))
    const ratio=value>=.25&&value<=3?value:undefined
    const bpm=t.rate?.bpm||t.charts?.[0]?.bpm
    const normal=ratio===1||!ratio&&(t.rate?.original||/\b(original|normal speed|standard speed)\b/i.test(text))
    const slow=ratio?ratio<1:/\b(slowed|daycore|half time|ht)\b/i.test(text)
    const altered=!!ratio||slow||/\b(sped\s*up|speed\s*up|nightcore|double time|dt|nc)\b/i.test(text)
    const rank=normal?0:altered?3:t.versions||/\d\s*bpm\b/i.test(text)?2:1
    return {ratio,bpm,rank,slow}
  }
  function label(t){
    if(!t?.artist||!t.title||t.versions&&(t.split||!t.rate)||t.source==='превью'||!t.audio?.startsWith('file:'))return
    const normalize=s=>s.normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
    // Mappers sometimes name the very same edit "Short ver." or "Cut".
    // This widens the comparison pool only. It never decides a match.
    const title=normalize(t.title).replace(suffix,'').replace(suffix,'').replace(bareRate,'').trim()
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
  function same(a,b,scaled=false){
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
    let good=0,bad=0,total=0,divergent=0
    // A common intro or drop isn't enough. Check the entire overlap in
    // half-second blocks, ignoring only windows where both files are silent.
    for(let i=start;i+1000<=end;i+=1000){
      const score=correlation(a,b,i,shift,1000,7)
      if(!score&&!correlation(a,a,i,0,1000,7)&&!correlation(b,b,i+shift,0,1000,7))continue
      total+=score
      // Short edits in a long recording can pass the whole-song average.
      // Keep versions separate if an interior passage actually diverges.
      if(score<.35&&i>=start+2000&&i+3000<=end){
        if(++divergent>=3)return false
      }else divergent=0
      if(score>=.76)good++
      else bad++
    }
    return good>=16&&bad<=Math.max(1,good*.035)&&total/(good+bad)>=(scaled ? .9 : .93)
  }

  // With pitch-preserving stretch the samples no longer line up. Measure
  // changes in energy in six frequency bands every 20 ms, using pairwise
  // differences and averages. Remove local gain to ignore mastering levels.
  function bands(pcm){
    const frames=Math.floor(pcm.length/160)
    const energy=new Float32Array(frames*6),tmp=new Float32Array(160)
    for(let i=0;i<frames;i++){
      for(let j=0;j<160;j++)tmp[j]=pcm[i*160+j]
      for(let k=0,n=160;k<6;k++,n>>=1){
        let sum=0
        if(k===5){
          // Retain the remaining low bass after five downsampling steps.
          for(let j=0;j<n;j++)sum+=tmp[j]**2
        }else for(let j=0;j<n;j+=2){
          const x=tmp[j],y=tmp[j+1]
          sum+=(x-y)**2
          tmp[j/2]=(x+y)*.5
        }
        energy[i*6+k]=Math.log(.000001+sum/n)
      }
    }
    const out=new Float32Array(frames*6)
    for(let k=0;k<6;k++){
      let total=0
      for(let i=-25;i<frames;i++){
        if(i+25<frames)total+=energy[(i+25)*6+k]
        if(i<0)continue
        if(i>25)total-=energy[(i-26)*6+k]
        const mean=total/(Math.min(i+26,frames)-Math.max(i-25,0))
        out[i*6+k]=Math.max(-3,Math.min(3,energy[i*6+k]-mean))
      }
    }
    return out
  }
  function similarity(a,b,rate,delay,start,end,step){
    let xx=0,yy=0,xy=0
    for(let i=start;i<end;i+=step){
      const pos=i/rate+delay,j=Math.floor(pos)
      if(j<0||j+1>=b.length/6)continue
      for(let k=0;k<6;k++){
        const n=j*6+k,x=a[i*6+k],y=b[n]+(b[n+6]-b[n])*(pos-j)
        xx+=x*x
        yy+=y*y
        xy+=x*y
      }
    }
    return xx>1&&yy>1?xy/Math.sqrt(xx*yy):0
  }
  function stretched(a,b,rate,charted){
    const frames=a.length/6,stride=Math.ceil(frames/240)
    let peak=0,delay=0
    for(let d=-70;d<=70;d++){
      const s=similarity(a,b,rate,d,0,frames,stride)
      if(s>peak){peak=s;delay=d}
    }
    if(peak<.62)return false
    // Verify the whole song, allowing small changes of encoder delay but
    // rejecting tracks where only the beat, intro or a single drop matches.
    const count=Math.floor(frames/150)
    let total=0,weak=0,previousWeak=false
    for(let i=0;i<count;i++){
      const start=i*150,end=i===count-1?frames:start+150
      let best=0
      for(let d=delay-2;d<=delay+2;d++)best=Math.max(best,similarity(a,b,rate,d,start,end,1))
      if(best<.48&&++weak>count*.1)return false
      if(best<.35&&previousWeak)return false
      previousWeak=best<.35
      total+=best
    }
    // On longer tracks, insist on agreement across bands AND agreement
    // with an independently measured chart tempo. A shared, steady pulse
    // must not be enough, so require a distinct alignment peak as well.
    if(total/count>=.71)return true
    if(!charted||count<15||total/count<.61)return false
    const side=d=>similarity(a,b,rate,d,0,frames,stride)
    return peak-Math.max(side(delay-9),side(delay+9))>.28
  }
  function resample(wave,rate){
    const out=new Float32Array(Math.round(wave.length*rate))
    for(let i=0;i<out.length;i++){
      const pos=i/rate,n=Math.floor(pos)
      out[i]=wave[n]+((wave[n+1]??wave[n])-wave[n])*(pos-n)
    }
    return out
  }
  function relative(base,other){
    // Test the shorter audio stretched to the longer. The ratio is reversed
    // when the reference recording itself is faster than the candidate.
    const reverse=base.wave.length<other.wave.length
    const [a,b]=reverse?[other,base]:[base,other]
    const duration=a.wave.length/b.wave.length
    if(duration>3.1)return
    const rates=new Map()
    function propose(r,charted=false){
      if(r>=1.005&&r<=3&&Math.abs(r/duration-1)<.05&&Math.abs(r*b.wave.length-a.wave.length)<6000){
        rates.set(r,charted||rates.get(r))
      }
    }
    propose((b.ratio||1)/(a.ratio||1))
    if(a.bpm&&b.bpm){
      for(const k of [.5,1,2]){
        const r=b.bpm/a.bpm*k
        propose(r,true)
        propose(Math.round(r*100)/100)
      }
    }
    propose(Math.round(duration*100)/100)
    propose(duration)
    for(const [r,charted] of rates){
      if(same(a.wave,resample(b.wave,r),true)||stretched(a.bands,b.bands,r,charted))return reverse?1/r:r
    }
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
      if(rows.length<2||rows.length>16)continue
      rows.sort((a,b)=>a.audio<b.audio?-1:a.audio>b.audio?1:0)
      // Include rate metadata and algorithm version to invalidate results
      // from earlier previews, even if all the audio files are unchanged.
      const stamp=JSON.stringify([3,rows.map(t=>[t.audio,t.audioBytes,t.audioModified,t.mapId,t.setId,info(t)])])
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
      if(wave)samples.push({...info(t),wave,bands:bands(pcm),i})
    }
    // Compare each member directly to the shortest recording in the
    // group. Extra silence often varies between otherwise identical cuts.
    samples.sort((a,b)=>a.wave.length-b.wave.length)
    for(const s of samples){
      const match=matches.find(m=>same(s.wave,m.wave))
      if(match){
        match.indices.push(s.i)
        match.rank=Math.min(s.rank,match.rank)
      }else matches.push({...s,indices:[s.i]})
    }
    // Prefer a labelled original, then a plain song over a rate ladder.
    // Within a ladder use the closest marked speed if there is no 1x file.
    matches.sort((a,b)=>a.rank-b.rank||
      (a.ratio&&b.ratio?Math.abs(a.ratio-1)-Math.abs(b.ratio-1):0)||
      (a.slow&&b.slow?1:-1)*(a.wave.length-b.wave.length))
    const families=[],factors=[],normal=new Set()
    for(const m of matches){
      let factor
      const family=families.find(f=>(factor=relative(f.base,m))!=null)
      if(family){
        for(const i of m.indices)factors[i]=factor
        family.indices.push(...m.indices)
        family.scaled=true
        if(m.rank===3&&family.base.rank===1)for(const i of family.base.indices)normal.add(i)
      }else{
        if(m.rank===0)for(const i of m.indices)normal.add(i)
        families.push({base:m,indices:m.indices.slice()})
      }
      if(matches.length>2){
        await new Promise(resolve=>setTimeout(resolve,0))
        if(!valid())return
      }
    }
    for(const f of families)if(f.scaled)for(const i of f.base.indices)factors[i]=1
    const groups=families.filter(m=>m.indices.length>1).map(m=>m.indices.sort((a,b)=>a-b))
    return {stamp:group.stamp,seconds,groups,factors,normal:[...normal]}
  }
  function create(storage,decode,changed){
    let cache=new Map()
    try{cache=new Map(JSON.parse(storage.waveRecordings))}catch{}
    let pending=new Map(),timer,running=false,paused=false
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
            const t=group.rows[i],factor=hit.factors?.[i]
            const row={...t,seconds:hit.seconds[i]}
            if(Number.isFinite(factor)&&factor>0)row.fileRate=factor
            if(hit.normal?.includes?.(i))row.original=true
            if(factor)row.markedRate=info(t).ratio
            return row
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
      if(!paused&&!running&&!timer)timer=setTimeout(run,350)
    }
    function pause(value){
      paused=value
      if(paused){
        clearTimeout(timer)
        timer=null
      }else if(priority.size&&!running&&!timer)timer=setTimeout(run,350)
    }
    async function run(){
      timer=null
      if(running)return
      running=true
      try{
        while(!paused&&priority.size){
          const name=priority.values().next().value
          priority.delete(name)
          const group=pending.get(name)
          if(!group)continue
          const valid=()=>!paused&&group.stamp===pending.get(name)?.stamp
          const result=await check(group,decode,valid)
          if(paused)priority.add(name)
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
        if(!paused&&priority.size)timer=setTimeout(run,350)
      }
    }
    return {prepare,request,pause}
  }
  return {create,label,candidates,sample,same,check}
})()
if(typeof module!=='undefined')module.exports=recordings
