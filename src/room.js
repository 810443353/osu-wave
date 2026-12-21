// Keep the wire format independent from the library, user profile and player state.
const waveRoom=(()=>{
  const validCode=s=>typeof s==='string'&&/^ow[12]-[0-9a-f]{32}$/.test(s)
  // Keep the existing wire format for Discord and older clients. Each new
  // invitation contains 16 independently random symbols (80 bits). The
  // readable code is the secret, not a public lookup key on the server.
  const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
  function parseCode(value){
    if(typeof value!=='string'||value.length>64)return ''
    const raw=value.trim()
    if(validCode(raw.toLowerCase()))return raw.toLowerCase()
    if(!/^[a-zA-Z2-9 \t-]+$/.test(raw))return ''
    const clean=raw.toUpperCase().replace(/[\s-]/g,'')
    const direct=clean.length===17&&clean[0]==='P'
    const chars=direct?clean.slice(1):clean
    if(chars.length!==16||Array.from(chars).some(c=>!alphabet.includes(c)))return ''
    return (direct?'ow1-':'ow2-')+Array.from(chars,c=>c.charCodeAt(0).toString(16)).join('')
  }
  function newCode(direct=false){
    const bytes=crypto.getRandomValues(new Uint8Array(16))
    return parseCode((direct?'P-':'')+Array.from(bytes,b=>alphabet[b&31]).join(''))
  }
  function displayCode(code){
    if(!validCode(code))return ''
    const chars=code.slice(4).match(/../g).map(pair=>String.fromCharCode(parseInt(pair,16)))
    if(!chars.every(c=>alphabet.includes(c)))return code
    return (code.startsWith('ow1-')?'P-':'')+chars.join('').match(/.{4}/g).join('-')
  }
  const id=n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647?n:0
  function member(profile){
    if(!id(profile&&profile.id)||typeof profile.username!=='string'||!/^[a-zA-Z0-9_ \[\]-]{1,32}$/.test(profile.username)||!profile.username.trim())return
    return {id:profile.id,username:profile.username.trim()}
  }
  const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
  const text=s=>typeof s==='string'&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\\]|(?:\b[a-z][a-z0-9+.-]*:\/)|(?:^|\s)(?:~?\/|\.\.\/)\S/i.test(s)?s.trim().slice(0,160):''
  function ref(t){
    if(!t||!id(t.setId))return null
    return {setId:t.setId,mapId:id(t.mapId),artist:text(t.artist),title:text(t.title)}
  }
  // Four short, validated references leave room for the current song inside
  // the existing link limit, including CJK titles and the relay envelope.
  const pageSize=4
  function page(tracks,index){
    const total=tracks.length
    if(!total)return
    const start=Math.min(id(index),Math.floor((total-1)/pageSize))*pageSize
    return {start,total,items:tracks.slice(start,start+pageSize)}
  }
  function upcoming(value){
    if(!value||!id(value.total)||value.start!==id(value.start)||value.start%pageSize||
      !Array.isArray(value.items)||value.items.length!==Math.min(pageSize,value.total-value.start)||!value.items.length)return
    const items=value.items.map(ref)
    if(!items.every(Boolean))return
    for(const item of items)for(const k of ['artist','title'])item[k]=Array.from(item[k]).slice(0,64).join('')
    return {start:value.start,total:value.total,items}
  }
  function frame(s){
    if(!s||!Number.isSafeInteger(s.seq)||s.seq<0)return
    if(s.song===null)return {seq:s.seq,song:null}
    const song=ref(s.song)
    if(!song||!hash(s.hash)||!Number.isFinite(s.duration)||s.duration<=0||s.duration>86400||
      !Number.isFinite(s.time)||s.time<0||s.time>s.duration||!Number.isFinite(s.rate)||s.rate<.25||s.rate>2||
      !Number.isInteger(s.tone)||Math.abs(s.tone)>12||typeof s.preserve!=='boolean'||typeof s.playing!=='boolean')return
    const list=upcoming(s.upcoming)
    return {seq:s.seq,song,next:ref(s.next),...(list?{upcoming:list}:{}),hash:s.hash,duration:s.duration,time:s.time,
      playing:s.playing,rate:s.rate,preserve:s.preserve,tone:s.tone}
  }
  function position(s,elapsed){
    return Math.max(0,Math.min(s.duration,s.time+(s.playing?s.rate*Math.max(0,elapsed)/1000:0)))
  }
  // Guests may select a public beatmap, never a path, URL or arbitrary title.
  function pickTrack(tracks,ref){
    if(!id(ref&&ref.setId))return
    const map=id(ref.mapId)
    if(ref.mapId!=null&&ref.mapId!==0&&!map)return
    let only,ambiguous=false
    for(const t of tracks){
      if(!t.audio||!t.audio.startsWith('file:')||t.source==='превью'||!id(t.setId))continue
      const matches=c=>(c.setId||t.setId)===ref.setId&&(!map||c.mapId===map)
      if(map&&(matches(t)||t.charts&&t.charts.some(matches)))return t
      if(t.setId!==ref.setId&&!(t.charts&&t.charts.some(c=>c.setId===ref.setId)))continue
      if(only&&only.audio!==t.audio)ambiguous=true
      only=t
    }
    return ambiguous?undefined:only
  }
  function candidates(tracks,song){
    // A name alone is never sufficient. Even within a mapset require identical bytes.
    const rank=t=>t.mapId&&t.mapId===song.mapId?0:t.setId===song.setId?1:2
    const norm=s=>text(s).normalize('NFKC').toLowerCase()
    const title=norm(song.title),artist=norm(song.artist)
    const result=[]
    for(const t of tracks){
      if(!t.audio||!t.audio.startsWith('file:')||t.source==='превью')continue
      if(rank(t)<2||t.charts&&t.charts.some(c=>c.setId===song.setId)||
        title&&artist&&norm(t.title)===title&&norm(t.artist)===artist)result.push(t)
    }
    return result.sort((a,b)=>rank(a)-rank(b)).slice(0,12)
  }
  // Only local form fields enter this configuration. No ICE credentials in invites.
  function ice(defaults,{url='',user='',password='',only=false}={}){
    const servers=[]
    if(url||user||password){
      const m=/^(turns?):([a-z0-9.-]{1,253})(?::(\d{1,5}))?(?:\?transport=(tcp|udp))?$/i.exec(url)
      if(!m||m[2].split('.').some(s=>!/^([a-z0-9]|[a-z0-9][a-z0-9-]{0,61}[a-z0-9])$/i.test(s))||
        m[3]&&(+m[3]<1||+m[3]>65535)||/^turns:/i.test(url)&&/udp$/i.test(url)||!user||!password)return null
      servers.push({urls:url,username:user,credential:password})
    }
    if(only&&!servers.length)return null
    // The free TURN hosts still shipped in PeerJS were retired in 2023.
    if(!only)for(const server of defaults.iceServers){
      const urls=[].concat(server.urls).filter(u=>/^stuns?:/.test(u))
      if(urls.length)servers.push({...server,urls})
    }
    return {...defaults,iceServers:servers,iceTransportPolicy:only?'relay':'all'}
  }
  return {validCode,parseCode,newCode,displayCode,member,ref,frame,hash,position,candidates,pickTrack,ice,page,pageSize}
})()
if(typeof module!=='undefined')module.exports=waveRoom
