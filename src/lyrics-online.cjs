// Read-only lyrics lookup. Use only library metadata from the main process.
// Results live in a bounded memory cache and never replace the listener's files.
const lyrics=require('./lyrics.js')
const agent='osu!wave/'+require('../package.json').version+' (https://github.com/tohrumeow/osu-wave)'
const limit=128*1024
const safe=s=>typeof s==='string'&&s.length<=220&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\\]|(?:\b[a-z][a-z0-9+.-]*:\/)|(?:^|\s)(?:~?\/|\.\.\/)\S/i.test(s)?s.trim():''
const norm=s=>safe(s).normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").replace(/\s+/g,' ')
function timedWords(raw,duration){
  if(typeof raw!=='string'||Buffer.byteLength(raw)>4*limit)return
  const info=require('yaml').parse(raw,{maxAliasCount:0,resolveKnownTags:false,logLevel:'silent',prettyErrors:false})
  if(!Array.isArray(info?.lines)||!info.lines.length||info.lines.length>4000)return
  const valid=at=>Number.isSafeInteger(at)&&at>=0&&at<=duration*1000+2000
  let size=0,count=0
  const lines=[]
  for(const entry of info.lines){
    const {text,start_ms:at,end_ms:end,words}=entry
    if(!valid(at)||at<lines.at(-1)?.at||typeof text!=='string'||text.length>4096||(size+=text.length)>limit)return
    const row={text,at}
    if(valid(end)&&end>at)row.end=end
    if(Array.isArray(words)&&words.length&&words.length<=512){
      const parts=[]
      for(const w of words){
        if(!valid(w?.start_ms)||w.start_ms<at||w.start_ms<parts.at(-1)?.at||typeof w.text!=='string'||++count>16000)return
        const part={text:w.text,at:w.start_ms}
        if(valid(w.end_ms)&&w.end_ms>=part.at)part.end=w.end_ms
        parts.push(part)
      }
      if(parts.map(w=>w.text).join('')===text)row.words=parts
    }
    lines.push(row)
  }
  if(lines.some(l=>l.words&&l.text.trim()))return {synced:true,lines}
}
function content(entry,duration){
  if(entry.hasWordSync===true){
    try{
      const data=timedWords(entry.lyricsfile,duration)
      if(data)return data
    }catch{ /* an invalid word file may still have usable LRC or plain text */ }
  }
  for(const value of [entry.syncedLyrics,entry.plainLyrics]){
    if(typeof value!=='string'||!value.trim()||Buffer.byteLength(value)>limit||/[\0\uFFFD]/.test(value))continue
    try{
      const data=lyrics.parse(value)
      if(data.lines.some(l=>l.text)&&(!data.synced||data.lines.at(-1).at<=duration*1000+2500))return data
    }catch{}
  }
}
function select(rows,t,duration){
  if(!Array.isArray(rows))throw Error('Invalid response')
  const artists=[t.artist,t.artistUnicode].map(norm).filter(Boolean)
  const titles=[t.title,t.titleUnicode].map(norm).filter(Boolean)
  const tvNames=titles.map(lyrics.tvBase).filter(Boolean)
  const candidates=[]
  let instrumental=false
  for(const r of rows.slice(0,60)){
    if(!Number.isSafeInteger(r?.id)||r.id<=0||!Number.isFinite(r.duration)||Math.abs(duration-r.duration)>2||
      !artists.includes(norm(r.artistName)))continue
    const title=norm(r.trackName)
    const exact=titles.includes(title)||tvNames.includes(lyrics.tvBase(title))
    // An edition suffix is a manual choice even at the same duration.
    if(!exact&&!titles.some(name=>title.startsWith(name+' (')||title.startsWith(name+' [')))continue
    if(r.instrumental===true){if(exact)instrumental=true;continue}
    candidates.push({r,exact})
  }
  const score=({r,exact})=>(exact?10:0)+(r.hasWordSync?4:r.syncedLyrics?2:0)-Math.abs(duration-r.duration)/3
  const matches=[]
  for(const {r,exact} of candidates.sort((a,b)=>score(b)-score(a)).slice(0,6)){
    const data=content(r,duration)
    if(!data)continue
    matches.push({id:r.id,title:safe(r.trackName),artist:safe(r.artistName),duration:r.duration,exact,data})
  }
  // Rank the usable cues, not just flags from the search response. A broken
  // word file can fall back to TXT even when another match has a valid LRC.
  const quality=m=>(m.exact?10:0)+(m.data.synced?2:0)+(m.data.lines.some(l=>l.words?.length>1)?1:0)
  matches.sort((a,b)=>quality(b)-quality(a)).splice(3)
  return {matches,status:matches.length?'ok':instrumental?'instrumental':'missing'}
}
async function getJSON(request,url,max=4*1024*1024){
  const res=await request(url,{
    headers:{'User-Agent':agent,Accept:'application/json'},redirect:'error',signal:AbortSignal.timeout(9000)
  })
  if(res.status===404)return []
  if(!res.ok)throw Object.assign(Error('Lyrics request failed'),{status:res.status})
  const chunks=[]
  let bytes=0
  for await(const part of res.body){
    bytes+=part.byteLength
    if(bytes>max)throw Error('Response too large')
    chunks.push(part)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
async function fallback(request,title,artist){
  if([title,artist].some(s=>s==='.'||s==='..'||s.includes('/')))return
  const url='https://api.lyrics.ovh/v1/'+encodeURIComponent(artist)+'/'+encodeURIComponent(title)
  const response=await getJSON(request,url,limit*2)
  const raw=response?.lyrics
  if(typeof raw!=='string'||Buffer.byteLength(raw)>limit||/[\0\uFFFD]/.test(raw))return
  const data=lyrics.parse(raw)
  if(!data.lines.some(l=>l.text))return
  // This service has no recording ID or verifiable duration. Never select
  // an edit automatically, or imply that the timestamps have been verified.
  return {id:0,provider:'Lyrics.ovh',title,artist,exact:!lyrics.tvBase(title)&&!/[([].*(?:edit|short|cut|mix|ver\b|size|live|sped|slowed)/i.test(title),data}
}
function create(request=fetch){
  const cache=new Map(),pending=new Map()
  let retry=0
  async function search(track,title,artist,duration){
    const query=(name,by)=>getJSON(request,'https://lrclib.net/api/search?'+new URLSearchParams({track_name:name,artist_name:by}))
    const rows=await query(title,artist)
    const first=select(rows.slice(0,30),track,duration)
    if(first.status==='instrumental'||first.matches.some(m=>m.exact&&m.data.synced))return first
    // One extra search at most. A broader query never relaxes the edition,
    // artist and duration checks, or sends a filename to the provider.
    const alt=safe(track.titleUnicode)||title,by=safe(track.artistUnicode)||artist
    const name=safe(lyrics.tvBase(alt))||alt
    if(norm(name)===norm(title)&&norm(by)===norm(artist))return first
    try{
      const other=await query(name,by)
      const original=rows.slice(0,30)
      const ids=new Set(original.map(r=>r?.id))
      return select([...original,...other.slice(0,30).filter(r=>!ids.has(r?.id))],track,duration)
    }catch(error){
      if(error.status===429)retry=Date.now()+60000
      return first
    }
  }
  async function lookup(track,duration,backup=false){
    const title=safe(track?.title)||safe(track?.titleUnicode)
    const artist=safe(track?.artist)||safe(track?.artistUnicode)
    if(!title||!artist||!Number.isFinite(duration)||duration<1||duration>3600)return {status:'unsupported'}
    const base=JSON.stringify([title,artist,norm(track.titleUnicode),norm(track.artistUnicode),duration])
    const key=backup?base+'+backup':base
    if(cache.get(key)?.until>Date.now())return cache.get(key).value
    if(pending.has(key))return pending.get(key)
    // Enabling the fallback just after an empty result must not re-query
    // LRCLIB or hit its cooldown. Keep the two opt-in states independent.
    const previous=cache.get(base)
    const reuse=backup&&(pending.get(base)||(previous?.until>Date.now()&&Promise.resolve(previous.value)))
    if(!reuse&&Date.now()<retry||pending.size>=2)return {status:'busy'}
    if(!reuse)retry=Date.now()+850
    const primary=reuse||search(track,title,artist,duration).catch(error=>{
      if(error.status===429)retry=Date.now()+60000
      return {matches:[],status:error.status===429?'busy':'offline'}
    })
    const work=primary.then(async result=>{
      const value={...result,matches:[...(result.matches||[])]}
      if(backup&&value.status!=='instrumental'&&!value.matches.some(m=>m.exact)){
        const other=await fallback(request,title,artist).catch(()=>null)
        if(other){
          if(value.matches.length)other.exact=false
          value.matches.push(other)
          value.status='ok'
        }
      }
      if(['busy','offline'].includes(value.status))return {status:value.status}
      if(cache.size>=12)cache.delete(cache.keys().next().value)
      cache.set(key,{value,until:Date.now()+(value.matches.length?1800000:180000)})
      return value
    }).catch(error=>{
      if(error.status===429)retry=Date.now()+60000
      return {status:error.status===429?'busy':'offline'}
    }).finally(()=>pending.delete(key))
    pending.set(key,work)
    return work
  }
  return lookup
}
module.exports={create,select,timedWords,safe,getJSON}
