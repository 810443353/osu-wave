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
    // Pair independently timed translations only at matching cues. Never shift a verse by one line.
    const cues=new Map(secondary.lines.map(l=>[l.at,l.text]))
    const sameLength=primary.lines.length===secondary.lines.length
    return {...primary,lines:primary.lines.map((l,i)=>({...l,
      secondary:primary.synced&&secondary.synced?cues.get(l.at):sameLength?secondary.lines[i].text:''}))}
  }
  return {parse,position,pair}
})()
if(typeof module!=='undefined')module.exports=lyrics
