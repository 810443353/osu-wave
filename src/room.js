// Keep the wire format independent from the library, user profile and player state.
const waveRoom=(()=>{
  const validCode=s=>typeof s==='string'&&/^ow[12]-[0-9a-f]{32}$/.test(s)
  const id=n=>Number.isSafeInteger(n)&&n>0&&n<=2147483647?n:0
  const hash=s=>typeof s==='string'&&/^[0-9a-f]{64}$/.test(s)
  const text=s=>typeof s==='string'&&!/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069\\]|(?:\b[a-z][a-z0-9+.-]*:\/)|(?:^|\s)(?:~?\/|\.\.\/)\S/i.test(s)?s.trim().slice(0,160):''
  function ref(t){
    if(!t||!id(t.setId))return null
    return {setId:t.setId,mapId:id(t.mapId),artist:text(t.artist),title:text(t.title)}
  }
  function frame(s){
    if(!s||!Number.isSafeInteger(s.seq)||s.seq<0)return
    if(s.song===null)return {seq:s.seq,song:null}
    const song=ref(s.song)
    if(!song||!hash(s.hash)||!Number.isFinite(s.duration)||s.duration<=0||s.duration>86400||
      !Number.isFinite(s.time)||s.time<0||s.time>s.duration||!Number.isFinite(s.rate)||s.rate<.25||s.rate>2||
      !Number.isInteger(s.tone)||Math.abs(s.tone)>12||typeof s.preserve!=='boolean'||typeof s.playing!=='boolean')return
    return {seq:s.seq,song,next:ref(s.next),hash:s.hash,duration:s.duration,time:s.time,
      playing:s.playing,rate:s.rate,preserve:s.preserve,tone:s.tone}
  }
  function position(s,elapsed){
    return Math.max(0,Math.min(s.duration,s.time+(s.playing?s.rate*Math.max(0,elapsed)/1000:0)))
  }
  function candidates(tracks,song){
    // A name alone is never sufficient. Even within a mapset require identical bytes.
    const rank=t=>t.mapId&&t.mapId===song.mapId?0:t.setId===song.setId?1:2
    const norm=s=>text(s).normalize('NFKC').toLowerCase()
    const title=norm(song.title),artist=norm(song.artist)
    const result=[]
    for(const t of tracks){
      if(!t.audio?.startsWith('file:')||t.source==='превью')continue
      if(rank(t)<2||t.charts?.some(c=>c.setId===song.setId)||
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
  return {validCode,ref,frame,hash,position,candidates,ice}
})()
if(typeof module!=='undefined')module.exports=waveRoom
