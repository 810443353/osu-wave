const audio=createDecks(document.querySelector('audio'),()=>document.createElement('audio'),localStorage,sound)
const surface=(()=>{
  const el=id=>document.getElementById(id)
  const root=document.documentElement
  const wave=el('wave')
  const style=root.style
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  // Follow the OS until the user explicitly chooses a motion setting.
  const defaults={taskbar:player.platform!=='linux',customCursor:true,liveWave:false,powerSave:false,animations:null,spin:!reduced.matches,grain:38,dots:55}
  const prefs={...defaults,...JSON.parse(localStorage.appearance||'{}')}
  // Linux used to persist the hidden Windows checkbox as enabled.
  if(player.platform==='linux')prefs.taskbar=localStorage.floatingCapsule==='true'
  // Older builds stored true even when the OS blocked the switch.
  if(prefs.animations===true&&!prefs.motionChosen)prefs.animations=null
  const saving=()=>prefs.powerSave===true
  let visible=true
  const hidden=()=>!visible||document.hidden
  function refresh(){
    root.classList.toggle('windowHidden',hidden())
    window.dispatchEvent(new Event('wave-visibility'))
  }
  document.addEventListener('visibilitychange',refresh)
  function setVisible(value){
    if(visible===value)return
    visible=value
    refresh()
  }

  // A single, tiled noise layer keeps the grain still and cheap during playback.
  const tile=document.createElement('canvas')
  tile.width=tile.height=192
  const brush=tile.getContext('2d')
  const noise=brush.createImageData(192,192)
  for(let i=0;i<noise.data.length;i+=4){
    const value=Math.random()*255
    noise.data[i]=noise.data[i+1]=noise.data[i+2]=value
    noise.data[i+3]=255
  }
  brush.putImageData(noise,0,0)
  style.setProperty('--paper','url('+tile.toDataURL()+')')

  function appearance(){
    const changed=root.classList.contains('saving')!==saving()
    root.classList.toggle('saving',saving())
    root.classList.toggle('still',saving()||!(prefs.animations??!reduced.matches))
    root.classList.toggle('custom',prefs.customCursor)
    root.classList.toggle('spin',prefs.spin&&!saving())
    el('spin').disabled=saving()
    el('liveWave').disabled=root.classList.contains('still')
    el('animations').disabled=saving()
    style.setProperty('--grain',prefs.grain/860)
    style.setProperty('--dots',prefs.dots/100)
    for(const key of Object.keys(defaults)){
      const control=el(key)
      if(control.type==='range'){
        control.value=prefs[key]
        control.style.setProperty('--progress',control.value+'%')
      }else control.checked=prefs[key]
    }
    el('animations').checked=!root.classList.contains('still')
    prefs.motionChosen=prefs.animations!==null
    localStorage.appearance=JSON.stringify(prefs)
    player.appearance(prefs.taskbar,prefs.customCursor)
    if(changed)window.dispatchEvent(new Event('wave-power'))
    window.dispatchEvent(new Event('wave-appearance'))
  }
  for(const key of Object.keys(defaults)){
    const input=el(key)
    input.oninput=()=>{
      prefs[key]=input.type==='range'?Number(input.value):input.checked
      if(key==='taskbar'&&player.platform==='linux')localStorage.floatingCapsule=String(prefs.taskbar)
      appearance()
    }
  }
  el('appearance').onclick=()=>el('preferences').showModal()
  reduced.addEventListener('change',appearance)
  el('defaults').onclick=()=>{Object.assign(prefs,defaults);appearance()}
  appearance()

  // Stippled contours around the record, drawn only when the stage changes size.
  const field=el('halftone')
  function dither(){
    const w=field.clientWidth,h=field.clientHeight
    if(!w||!h)return
    field.width=w
    field.height=h
    const ctx=field.getContext('2d')
    for(let y=0;y<h;y+=5)for(let x=0;x<w;x+=5){
      const u=x/w,v=y/h
      const ripple=.08*Math.sin(u*11+v*5)+.055*Math.cos(u*20-v*13)+.03*Math.sin(u*34+v*23)
      const fade=Math.max(0,1-v*1.45)
      const edge=Math.abs(u-.48)*.55
      const level=(.24+edge+ripple-v*.72)*fade
      const random=Math.abs(Math.sin(x*34.7+y*41.11)*8123)%1
      if(level<=0 || random>level*2.7)continue
      const size=level>.47?3:level>.19?2:1
      ctx.fillStyle='rgba(236,227,234,'+Math.min(.86,level*(.65+random))+')'
      ctx.fillRect(x,y,size,size)
    }
  }
  new ResizeObserver(dither).observe(field)
  let viewed
  el('sleeve').onclick=()=>{
    if(innerWidth<=600){
      if(!el('artModes').hidden)el('artLive').click()
      return
    }
    if(!el('image').naturalWidth)return
    viewed=current
    el('saveCover').hidden=!viewed?.cover?.startsWith('file:')||viewed.cover!==el('image').src
    el('coverStatus').hidden=true
    el('wideCover').src=el('image').src
    el('coverView').showModal()
  }
  el('coverView').onclick=()=>el('coverView').close()
  el('saveCover').onclick=async event=>{
    event.stopPropagation()
    const button=el('saveCover'),status=el('coverStatus')
    button.disabled=true
    status.hidden=true
    try{
      const result=await player.saveCover(viewed.audio,viewed.cover).catch(()=>'error')
      if(result==='cancel')return
      status.textContent=tr(result==='saved'?'Оригинал сохранён':'Не удалось сохранить обложку')
      status.hidden=false
    }finally{button.disabled=false}
  }

  let peaks,decoder
  const cache=new Map(),pending=new Map()
  let levels={}
  try{
    const saved=JSON.parse(localStorage.waveLevels)
    if(saved&&typeof saved==='object'&&!Array.isArray(saved))levels=saved
  }catch{}
  function remember(src,db){
    if(!audio.prefs.normalize||levels[src]===db)return
    levels[src]=db
    const keys=Object.keys(levels)
    if(keys.length>1000)delete levels[keys[0]]
    try{localStorage.waveLevels=JSON.stringify(levels)}catch{}
  }
  function level(src){
    const db=cache.get(src)?.db??levels[src]
    if(Number.isFinite(db)&&db>=-15&&db<=6){remember(src,db);return db}
  }
  let meter,live,frame,stamp=0
  function stopLive(){
    cancelAnimationFrame(frame)
    frame=0
    meter?.close()
    meter=live=null
  }
  function animate(now){
    if(!meter)return
    frame=requestAnimationFrame(animate)
    if(now-stamp<30)return
    stamp=now
    live=meter.levels(now)
    draw()
  }
  function syncLive(){
    if(!prefs.liveWave||root.classList.contains('still')||audio.paused||hidden()||
       !audio.src?.startsWith('file:')||!wave.clientWidth||el('sceneView').open){
      stopLive()
      return draw()
    }
    if(!meter)try{meter=audio.spectrum()}catch{}
    if(meter&&!frame)frame=requestAnimationFrame(animate)
  }
  for(const name of ['playing','pause','ended'])audio.addEventListener(name,syncLive)
  for(const name of ['wave-visibility','wave-appearance'])window.addEventListener(name,syncLive)
  new MutationObserver(syncLive).observe(el('sceneView'),{attributes:true,attributeFilter:['open']})
  function draw(){
    if(hidden())return
    const width=wave.clientWidth,height=wave.clientHeight
    if(!width||!height)return
    const ctx=wave.getContext('2d')
    const ratio=window.devicePixelRatio
    if(wave.width!==Math.round(width*ratio)||wave.height!==Math.round(height*ratio)){
      wave.width=Math.round(width*ratio)
      wave.height=Math.round(height*ratio)
    }
    ctx.setTransform(ratio,0,0,ratio,0,0)
    ctx.clearRect(0,0,width,height)
    const progress=Number(el('seek').value)/1000
    const count=live?live.length:Math.floor(width/4)
    if(peaks||live){
      for(let i=0;i<count;i++){
        const base=peaks?.[Math.floor(i/count*peaks.length)]||0
        const level=live?live[i]:base
        const size=Math.max(2,Math.round(level*(height-4)))
        ctx.fillStyle=i/count<progress?'#ff7aa9':'#8d8a91'
        if(live){
          ctx.globalAlpha=(117+level*130)/255
          ctx.fillStyle=i/count<=progress?'#ff8fb7':'#fff4fc'
          ctx.fillRect(i*width/count,(height-size)/2,.57*width/count,size)
          ctx.globalAlpha=1
        }else ctx.fillRect(Math.floor(i*width/count),Math.round((height-size)/2),2,size)
      }
    }else{
      ctx.fillStyle='#625f65'
      ctx.fillRect(0,height/2-1,width,3)
      ctx.fillStyle='#ff75a5'
      ctx.fillRect(0,height/2-1,width*progress,3)
    }
    ctx.fillStyle='#ff7eac'
    ctx.fillRect(Math.round((width-2)*progress),0,2,height)
  }
  new ResizeObserver(()=>{syncLive();draw()}).observe(wave)
  function envelope(buffer){
    const channel=buffer.getChannelData(0)
    const right=buffer.numberOfChannels>1?buffer.getChannelData(1):null
    const result=new Float32Array(1200)
    const stride=Math.max(1,Math.floor(channel.length/result.length))
    let max=.001
    for(let i=0;i<result.length;i++){
      let total=0
      const end=Math.min(channel.length,(i+1)*stride)
      for(let j=i*stride;j<end;j+=3)total+=right?(channel[j]**2+right[j]**2)/2:channel[j]**2
      result[i]=Math.sqrt(total/stride)
      max=Math.max(max,result[i])
    }
    return result.map(n=>Math.pow(n/max,1.7))
  }
  async function readAudio(src,signal){
    if(!src.startsWith('file:'))return
    try{
      const response=await fetch(src,{signal})
      if(!response.ok || Number(response.headers.get('content-length'))>33554432){
        await response.body?.cancel()
        return
      }
      const bytes=await response.arrayBuffer()
      if(signal?.aborted||bytes.byteLength>33554432)return
      decoder??=new OfflineAudioContext(1,1,8000)
      return await decoder.decodeAudioData(bytes)
    }catch{ /* Corrupt or unsupported files cannot be compared. */ }
  }
  // Share one local decode between the waveform and the level estimate.
  async function decode(src,signal){
    try{
      const buffer=await readAudio(src,signal)
      if(signal.aborted||!buffer)return
      const db=level(src)??sound.correction(buffer.getChannelData(0),buffer.sampleRate)
      const result={peaks:envelope(buffer),db}
      if(cache.size>=6)cache.delete(cache.keys().next().value)
      cache.set(src,result)
      remember(src,db)
      return result
    }catch(error){
      if(!signal.aborted)console.warn('Waveform unavailable',error.name)
    }
  }
  async function analyze(src){
    if(!src.startsWith('file:'))return
    if(cache.has(src))return cache.get(src)
    if(pending.has(src))return pending.get(src).promise
    const request=new AbortController()
    request.promise=decode(src,request.signal).finally(()=>{
      if(pending.get(src)===request)pending.delete(src)
    })
    pending.set(src,request)
    return request.promise
  }
  audio.addEventListener('loadstart',()=>{
    stopLive()
    for(const [src,request] of pending)if(src!==audio.src&&src!==audio.prepared){
      request.abort()
      pending.delete(src)
    }
    peaks=null
    draw()
  })
  const clips=new Map()
  async function previewEnvelope(src,id){
    if(clips.has(src))return clips.get(src)
    try{
      const bytes=await player.previewWave(id)
      if(!bytes?.byteLength||audio.src!==src||saving()||hidden())return
      decoder??=new OfflineAudioContext(1,1,8000)
      const result=envelope(await decoder.decodeAudioData(new Uint8Array(bytes).buffer))
      if(clips.size>=12)clips.delete(clips.keys().next().value)
      clips.set(src,result)
      return result
    }catch{ /* The seek bar stays usable even if the public preview is unavailable. */ }
  }
  async function waveform(){
    const src=audio.src
    // Audio playback and normalization have their own paths. A hidden waveform
    // alone should never read and decode the entire track in the tray.
    if(hidden()||saving()||!src||audio.duration>1200)return
    const preview=src.match(/^https:\/\/b\.ppy\.sh\/preview\/([1-9]\d{0,9})\.mp3$/)
    const result=preview?await previewEnvelope(src,+preview[1]):(await analyze(src))?.peaks
    if(!result||src!==audio.src||saving())return
    peaks=result
    draw()
  }
  audio.addEventListener('loadedmetadata',waveform)
  window.addEventListener('wave-visibility',()=>{
    if(!hidden()&&!peaks&&audio.readyState>=1)waveform()
  })
  window.addEventListener('wave-power',()=>{
    if(!saving())return waveform()
    // Keep an explicitly enabled audio normalizer working, including during a crossfade.
    if(!audio.prefs.normalize){
      for(const request of pending.values())request.abort()
      pending.clear()
    }
    peaks=null
    draw()
  })
  async function samples(t){
    const buffer=await readAudio(t.audio)
    if(!buffer)return
    // decodeAudioData retains the file's channel count. Compare the same
    // mono signal even if one of the speed edits was exported in stereo.
    const mono=buffer.getChannelData(0)
    if(buffer.numberOfChannels>1){
      const right=buffer.getChannelData(1)
      for(let i=0;i<mono.length;i++)mono[i]=(mono[i]+right[i])*.5
    }
    return mono
  }
  return {draw,analyze,level,samples,saving,hidden,setVisible}
})()
