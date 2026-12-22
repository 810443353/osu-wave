// The library, storyboard and media session follow one clock. The second local
// element becomes that clock at handoff, without reloading or seeking its song.
function createDecks(primary,makeElement,storage,sound){
  const api=new EventTarget()
  const prefs=sound.settings(storage.waveSound)
  const local=[primary,makeElement()],preview=makeElement()
  const all=[...local,preview]
  const channels=new Map()
  let active=primary,prepared,graph,fade,timer,failed='',blocked=false,revision=0
  let volume=primary.volume,muted=primary.muted,sink='',options
  const emit=name=>api.dispatchEvent(new Event(name))
  const tone=el=>el===preview?0:options.pitch(el===prepared)
  const enabled=()=>prefs.eq||prefs.normalize||prefs.fade>0||tone(active)
  function adjust(){
    graph?.adjust(prefs,!!tone(active)||!!prepared&&!!tone(prepared))
  }
  function pitch(el,prefetch=false){
    const channel=channels.get(el)
    if(!channel)return
    const shift=tone(el)
    if(shift&&!channel.pitch){
      channel.pitch=wavePitch.bus(graph.ctx,channel.source,channel.trim,()=>{
        if(el===active)options.changed()
      },options.unavailable)
    }
    if(!channel.pitch)return
    if(prefetch){
      if(shift)channel.pitch.prime()
    }else if(!el.paused&&!el.seeking)channel.pitch.set(shift)
  }
  function refreshPitch(){
    if(!active.paused){setup();resume()}
    if(!graph)return
    adjust()
    pitch(active,active.paused)
    if(prepared)pitch(prepared,!fade||prepared.paused)
  }
  function applyVolume(){
    // The transport slider and mixer dial share a single music gain.
    // Only the explicit mute button silences map hits as well.
    if(graph)graph.master.gain.value=muted?0:1
    for(const el of all){
      if(channels.has(el))continue
      el.volume=volume
      el.muted=muted
    }
  }
  function setup(forMeter=false){
    if(graph||blocked||(!enabled()&&!forMeter)||active===preview)return
    try{
      const ctx=options.context()
      if(!ctx)return
      graph=sound.createGraph(ctx)
      adjust()
      graph.master.gain.value=muted?0:1
      for(const el of local){
        const channel=graph.attach(ctx.createMediaElementSource(el))
        channels.set(el,channel)
        channel.musicLevel(volume,true)
        channel.level(el===active?1:0,true)
        el.volume=1
        el.muted=false
      }
      options.changed()
    }catch{
      blocked=true
      options.unavailable()
    }
  }
  function resume(){
    if(graph&&graph.ctx.state==='suspended')graph.ctx.resume().catch(options.unavailable)
  }
  function normalize(el){
    const channel=channels.get(el)
    if(!channel)return
    const src=el.src
    const db=prefs.normalize?options.level(src):0
    channel.volume(db??0)
    if(db==null&&Number.isFinite(el.duration)&&el.duration<=1200){
      options.analyze(src).then(result=>{
        if(result&&el.src===src&&prefs.normalize)channel.volume(result.db)
      })
    }
  }
  function release(el){
    if(!el)return
    channels.get(el)?.pitch?.reset()
    el.pause()
    channels.get(el)?.level(0,true)
    el.removeAttribute('src')
    el.load()
  }
  function cancel(){
    clearInterval(timer)
    const old=prepared
    prepared=fade=null
    revision++
    if(old){
      release(old)
      channels.get(active)?.level(1)
      adjust()
    }
  }
  function nextURL(){
    if(!prefs.fade||blocked||active===preview||active.loop||options.segment())return ''
    const url=options.next()
    return url?.startsWith('file:')&&url!==active.src?url:''
  }
  function reconcile(){
    const url=nextURL()
    if(failed!==url)failed=''
    if(prepared&&url!==prepared.src)cancel()
  }
  function failedNext(){
    failed=prepared?.src
    cancel()
  }
  function mix(){
    if(!fade||active.paused||active.ended)return
    if(prepared.error||prepared.ended)return failedNext()
    if(active.seeking||active.readyState<2||prepared.readyState<2)return cancel()
    const [out,incoming]=sound.levels((active.currentTime-fade.start)/fade.span)
    channels.get(active).level(out)
    channels.get(prepared).level(incoming)
  }
  function playNext(){
    const token=revision
    prepared.play().catch(e=>{
      if(token===revision&&!(active.paused&&e.name==='AbortError'))failedNext()
    })
    pitch(prepared)
    clearInterval(timer)
    timer=setInterval(mix,25)
  }
  function check(){
    if(active.paused||active.ended||active.seeking||!graph||!prefs.fade||blocked||active===preview)return
    reconcile()
    const rate=active.playbackRate
    const remaining=active.duration-active.currentTime
    if(!Number.isFinite(remaining)||remaining<=0||remaining>(prefs.fade+3)*rate)return
    const url=nextURL()
    if(!url||url===failed||fade)return
    if(!prepared){
      prepared=local.find(el=>el!==active)
      channels.get(prepared).level(0,true)
      prepared.preload='auto'
      prepared.loop=false
      prepared.src=url
      adjust()
      pitch(prepared,true)
      prepared.preservesPitch=active.preservesPitch
      prepared.defaultPlaybackRate=prepared.playbackRate=rate
      return
    }
    if(prepared.readyState<3||remaining<.14*rate)return
    const span=sound.overlap(prefs.fade,active.duration,prepared.duration,rate)
    if(remaining>span)return
    fade={start:active.currentTime,span:remaining}
    playNext()
  }
  function choose(url){
    const old=active
    const promote=!!(old.ended&&fade&&prepared?.src===url&&!prepared.paused&&!prepared.error&&prepared.readyState>=2)
    failed=''
    if(promote){
      clearInterval(timer)
      revision++
      active=prepared
      prepared=fade=null
      channels.get(active).level(1,true)
      release(old)
      adjust()
      for(const event of ['loadstart','durationchange','loadedmetadata','timeupdate','playing'])emit(event)
      return
    }
    cancel()
    channels.get(old)?.pitch?.reset()
    active=url.startsWith('file:')?(old===preview?primary:old):preview
    if(active!==old){
      active.loop=old.loop
      active.preservesPitch=old.preservesPitch
      active.defaultPlaybackRate=active.playbackRate=old.playbackRate
      release(old)
      emit('emptied')
    }
    channels.get(active)?.level(1,true)
    channels.get(active)?.volume(0)
    active.src=url
    adjust()
  }
  function configure(update){
    const previous=prefs.fade
    Object.assign(prefs,sound.settings(JSON.stringify({...prefs,...update})))
    storage.waveSound=JSON.stringify(prefs)
    if(previous!==prefs.fade)cancel()
    if(!active.paused){setup();resume()}
    adjust()
    normalize(active)
    if(prepared)normalize(prepared)
    check()
  }
  const events=['play','playing','pause','waiting','seeking','seeked','timeupdate','ratechange',
    'durationchange','loadedmetadata','loadstart','emptied','ended','error','canplay']
  for(const el of all)for(const name of events)el.addEventListener(name,()=>{
    if(el!==active){
      if(el===prepared){
        if(name==='playing')pitch(el)
        if(name==='pause')channels.get(el)?.pitch?.reset()
        if(name==='error'&&el.error)return failedNext()
        if(name==='loadedmetadata')normalize(el)
        if(name==='canplay')check()
      }
      return
    }
    if(name==='pause'&&el.ended&&fade)return
    if(name==='seeking'||name==='pause'||name==='ended'||name==='error')channels.get(el)?.pitch?.reset()
    if(name==='seeked'||name==='playing')pitch(el)
    if(name==='pause'){
      clearInterval(timer)
      prepared?.pause()
    }
    if(name==='playing'){
      if(fade&&prepared.paused)playNext()
      check()
    }
    if(name==='loadedmetadata')normalize(active)
    if(name==='timeupdate')check()
    if(name==='error'||name==='seeking'||name==='waiting'&&fade)cancel()
    if(name==='ended'&&fade&&prepared&&!prepared.paused&&prepared.readyState>=2&&prepared.src===nextURL()){
      options.advance()
      return
    }
    emit(name)
  })
  for(const field of ['duration','paused','ended','readyState','error','seeking'])
    Object.defineProperty(api,field,{get:()=>active[field]})
  for(const field of ['playbackRate','defaultPlaybackRate','preservesPitch'])
    Object.defineProperty(api,field,{get:()=>active[field],set:v=>{
      active[field]=v
      if(prepared)prepared[field]=v
    }})
  Object.defineProperties(api,{
    src:{get:()=>active.src,set:choose},
    currentTime:{get:()=>active.currentTime,set:v=>{cancel();active.currentTime=v}},
    loop:{get:()=>active.loop,set:v=>{active.loop=v;if(v)cancel()}},
    volume:{get:()=>volume,set:v=>{
      if(!Number.isFinite(v))return
      volume=Math.min(1,Math.max(0,v))
      for(const channel of channels.values())channel.musicLevel(volume)
      applyVolume()
      emit('volumechange')
    }},
    outputDelay:{get:()=>channels.has(active)?
      (api.pitchLatency||0)+Math.min(.5,(graph.ctx.baseLatency||0)+(graph.ctx.outputLatency||0)):0},
    muted:{get:()=>muted,set:v=>{muted=v;applyVolume();emit('volumechange')}},
    // A disconnected device can reset just one element while the app sleeps.
    sinkId:{get:()=>all.every(el=>channels.has(el)||(el.sinkId||'')===sink)?sink:null},
    mixing:{get:()=>!!fade},
    prepared:{get:()=>prepared?.src},
    pitchLatency:{get:()=>channels.get(active)?.pitch?.latency()||0},
    pitchUnavailable:{get:()=>blocked||!!channels.get(active)?.pitch?.unavailable()},
    processed:{get:()=>channels.has(active)}
  })
  if(typeof primary.setSinkId==='function')api.setSinkId=async id=>{
    const moved=[]
    try{
      for(const el of all)if(!channels.has(el)){
        await el.setSinkId(id)
        moved.push(el)
      }
      sink=id
    }catch(error){
      for(const el of moved)await el.setSinkId(sink)
      throw error
    }
  }
  return Object.assign(api,{
    prefs,configure,reconcile,refreshPitch,
    roomSource(){
      setup(true)
      if(!graph||blocked)throw Error('No music bus')
      resume()
      return graph.roomSource()
    },
    spectrum(){
      if(active===preview||!active.src.startsWith('file:'))return
      setup(true)
      if(!graph||blocked)return
      if(!active.paused)resume()
      return graph.spectrum()
    },
    init:hooks=>{options=hooks},
    effectTarget:ctx=>channels.get(active)?.fader||ctx.destination,
    play(){
      setup()
      resume()
      normalize(active)
      const playing=active.play()
      pitch(active)
      return playing
    },
    pause(){active.pause();prepared?.pause()},
    removeAttribute(name){cancel();active.removeAttribute(name)},
    load(){active.load()}
  })
}
if(typeof module!=='undefined')module.exports=createDecks
