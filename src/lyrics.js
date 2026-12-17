// Files are provided by the listener. Never interpret text as markup or run a network search.
const lyrics=(()=>{
  function parse(raw){
    const timed=[],plain=[]
    let adjustment=0
    const code=/\[(\d{1,3}):([0-5]\d)(?:[.:](\d{1,3}))?\]/g
    for(const line of raw.replace(/^\uFEFF/,'').split(/\r\n?|\n/)){
      if(line.length>4096)throw Error('Line too long')
      const meta=line.trim().match(/^\[offset:\s*([+-]?\d+)\]$/i)
      if(meta){adjustment=Math.max(-120000,Math.min(120000,Number(meta[1])));continue}
      const stamps=Array.from(line.matchAll(code))
      if(!stamps.length){
        if(!/^\s*\[(ar|ti|al|by|length|re|ve|la|au):/i.test(line)&&line.trim())plain.push(line.trim())
      }else{
        const text=line.replace(code,'').replace(/<\d{1,3}:\d\d(?:\.\d{1,3})?>/g,'').trim()
        for(const [,m,s,ms=''] of stamps)timed.push({at:(Number(m)*60+Number(s))*1000+Number(ms.padEnd(3,'0')),text})
      }
      if(timed.length+plain.length>4000)throw Error('Too many lines')
    }
    if(!timed.length)return {synced:false,lines:plain.map(text=>({text}))}
    const lines=[]
    for(const {at,text} of timed.sort((a,b)=>a.at-b.at)){
      const time=at-adjustment,last=lines[lines.length-1]
      if(last?.at===time){
        if(text&&last.text!==text)last.text=[last.text,text].filter(Boolean).join('\n')
      }else lines.push({at:time,text})
    }
    return {synced:true,lines}
  }
  function position(lines,time){
    let lo=0,hi=lines.length
    while(lo<hi){
      const mid=(lo+hi)>>1
      if(lines[mid].at<=time)lo=mid+1
      else hi=mid
    }
    return lo-1
  }
  function pair(primary,secondary){
    if(!secondary)return primary
    if(!primary.synced||!secondary.synced){
      // A plain translation can follow the timed original when every line
      // has a partner. Do not shift later verses across an instrumental gap.
      const a=primary.lines.filter(l=>l.text),b=secondary.lines.filter(l=>l.text)
      if(a.length!==b.length)return primary
      let n=0
      if(!primary.synced&&secondary.synced)return {synced:true,lines:secondary.lines.map(l=>
        l.text?{at:l.at,text:a[n++].text,secondary:l.text}:{...l})}
      return {...primary,lines:primary.lines.map(l=>l.text?{...l,secondary:b[n++].text}:{...l})}
    }
    // Independent LRC files can round the same timestamp differently.
    // Pair only mutually nearest cues, declining ties and larger offsets.
    function nearest(lines,at){
      const i=position(lines,at)
      const before=at-lines[i]?.at,after=lines[i+1]?.at-at
      if(before===after)return -1
      if(before<=180&&!(after<before))return i
      return after<=180?i+1:-1
    }
    return {...primary,lines:primary.lines.map((l,i)=>{
      const other=secondary.lines[nearest(secondary.lines,l.at)]
      return other&&l.text&&other.text&&nearest(primary.lines,other.at)===i?{...l,secondary:other.text}:l
    })}
  }
  return {parse,position,pair}
})()
if(typeof module!=='undefined')module.exports=lyrics
