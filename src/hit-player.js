// An independent, optional percussion bus following the transport's source time.
function createHitPlayer(audio,effects,setMusicLevel){
  const enabled=$('hits'),volume=$('hitVolume'),chart=$('hitChart')
  const quickChart=$('quickHitChart'),quickWrap=$('quickHitChartWrap')
  const mixChart=$('mixHitChart'),mixChartRow=$('mixChartRow')
  const chartMirrors=[quickChart,mixChart].filter(Boolean)
  function syncChartMirrors(show){
    for(const mirror of chartMirrors){
      mirror.replaceChildren()
      for(const option of chart.options)mirror.add(new Option(option.text,option.value))
      mirror.selectedIndex=chart.selectedIndex
      mirror.title=chart.title
      mirror.disabled=chart.disabled
    }
    if(quickWrap)quickWrap.hidden=!show
    if(mixChartRow)mixChartRow.hidden=!show
  }
  const voices=sound.percussion()
  const fallback=new Map()
  let choices=new Map()
  try{choices=new Map(JSON.parse(localStorage.waveHitChoices||'[]').slice(-1500))}catch{}
  const skin=$('hitSkin'),prefer=$('hitPreferMap'),mapStatus=$('hitMapStatus'),link=$('hitSync')
  const importOsk=$('importHitOsk'),importDir=$('importHitDir'),removeSkin=$('removeHitSkin')
  const actions=[importOsk,importDir,removeSkin]
  for(const button of actions)button.disabled=!player.manageHitSkin
  prefer.checked=localStorage.waveHitSkinOnly!=='on'
  link.value=['linked','relative'].includes(localStorage.waveHitSync)?localStorage.waveHitSync:'off'
  let offset=Number(localStorage.waveHitOffset)
  function rememberOffset(music){
    offset=+volume.value-music
    localStorage.waveHitOffset=offset
  }
  function musicLevel(music){
    if(link.value==='off')return
    if(!Number.isInteger(offset)||Math.abs(offset)>100)rememberOffset(music)
    // Keep the original difference even when the displayed value hits 0 or 100.
    volume.value=Math.min(100,Math.max(0,music+(link.value==='relative'?offset:0)))
    localStorage.waveHitVolume=volume.value
    level()
    volume.dispatchEvent(new Event('wave-hit-level'))
  }
  link.onchange=()=>{
    localStorage.waveHitSync=link.value
    const music=Math.round(audio.volume*100)
    if(link.value==='relative')rememberOffset(music)
    musicLevel(music)
  }
  function selectedChart(charts){
    const saved=choices.get(source)
    if(saved){
      const exact=charts.findIndex(c=>c.file&&c.file===saved.file&&c.mode===saved.mode)
      if(exact>=0)return exact
      const updated=charts.findIndex(c=>c.mapId>0&&c.mapId===saved.mapId&&c.mode===saved.mode)
      if(updated>=0)return updated
    }
    if(song.ref?.mapId>0){
      const pinned=charts.findIndex(c=>c.mapId>0&&c.mapId===song.ref.mapId)
      if(pinned>=0)return pinned
    }
    let best=-1,bestStars=0
    charts.forEach((c,i)=>{
      if(Number.isFinite(c.stars)&&c.stars>bestStars){bestStars=c.stars;best=i}
    })
    if(best>=0)return best
    return Math.max(0,charts.findIndex(c=>c.mapId>0&&c.mapId===song.mapId))
  }
  let skins,catalogRevision=0
  async function loadSkins(){
    const token=++catalogRevision
    const names=await player.hitSkins().catch(()=>[])
    if(token!==catalogRevision)return
    skin.options.length=1
    for(const name of names)skin.add(new Option(/^(?:lazer|osu!|imported) · /.test(name)?name:'stable · '+name,name))
    const saved=localStorage.getItem('waveHitSkin'),legacy='osu! · Classic (Legacy)'
    skin.value=saved!==null&&names.includes(saved)?saved:saved===null&&names.includes(legacy)?legacy:''
    removeSkin.hidden=!skin.value.startsWith('imported · ')
    skin.disabled=!names.length
  }
  enabled.checked=localStorage.waveHits==='on'
  if(localStorage.waveHitVolume!=null)volume.value=localStorage.waveHitVolume
  $('hitOptions').hidden=!enabled.checked
  let source='',song,revision=0,abort,context,output,timer,data,cursor=0,loaded=false
  function stop(){
    clearInterval(timer)
    output?.disconnect()
    output=null
    voices.stop()
  }
  function level(){
    if(output)output.gain.value=audio.muted?0:volume.value/100
  }
  function voice(sound){
    // Original synthetic taps. No osu! samples ship in the app.
    const {bank,kind}=sound,key=bank+kind
    if(fallback.has(key))return fallback.get(key)
    const fx={normal:[1060,.055,.14],clap:[420,.08,.9],whistle:[1720,.15,.04],finish:[2460,.35,.82]}[kind]
    if(!fx)return
    const [hz,length,noise]=fx,rate=context.sampleRate
    const f=hz*(bank==='soft'?.78:bank==='drum'?.34:1)
    const buffer=context.createBuffer(1,Math.ceil(rate*length),rate)
    const samples=buffer.getChannelData(0)
    for(let i=0;i<samples.length;i++){
      const t=i/rate
      const tone=Math.sin(2*Math.PI*f*t*(1+.25*Math.exp(-t*150)))
      samples[i]=.6*Math.min(1,t*4000)*Math.exp(-t*5/length)*(tone*(1-noise)+noise*(Math.random()*2-1))
    }
    fallback.set(key,buffer)
    return buffer
  }
  const SILENT=Symbol('silent')
  function isSilentWav(raw){
    if(!raw||raw.byteLength<12)return false
    const view=new DataView(raw)
    const tag=pos=>String.fromCharCode(view.getUint8(pos),view.getUint8(pos+1),view.getUint8(pos+2),view.getUint8(pos+3))
    if(tag(0)!=='RIFF'||tag(8)!=='WAVE')return false
    let pos=12,hasFmt=false
    while(pos+8<=view.byteLength){
      const id=tag(pos),size=view.getUint32(pos+4,true)
      if(id==='fmt '&&size>=16)hasFmt=true
      else if(id==='data'){
        const dataSize=Math.min(size,Math.max(0,view.byteLength-(pos+8)))
        return hasFmt&&dataSize===0
      }
      const next=pos+8+size+(size&1)
      if(next<=pos)break
      pos=next
    }
    return false
  }
  function schedule(){
    if(!output||!data||audio.seeking||audio.paused)return stop()
    const pos=audio.currentTime*1000,rate=audio.playbackRate
    let notes=0
    while(cursor<data.events.length){
      const [at,amount,keys]=data.events[cursor]
      if(at>pos+rate*96)break
      cursor++
      if(at<pos-rate*26||!amount||++notes>48)continue
      const gain=context.createGain()
      gain.gain.value=amount/100
      gain.connect(output)
      const when=sound.hitTime(context,audio,at,pos)
      for(const id of keys){
        const sample=data.sounds[id]
        if(sample.silent)continue
        const buffer=sample.buffer||voice(sample)
        if(!buffer)continue
        const src=context.createBufferSource()
        src.buffer=buffer
        src.connect(gain)
        voices.start(src,when,0,Math.min(buffer.duration,4))
      }
    }
    if(cursor>=data.events.length)clearInterval(timer)
  }
  async function decode(set,bus,signal){
    let bytes=0
    const decoded=new Map()
    for(const item of set.sounds){
      if(signal.aborted||bytes>32*1024*1024)return
      item.silent=false
      item.buffer=null
      for(const url of [item.url,item.fallbackUrl]){
        if(!url)continue
        if(signal.aborted||bytes>32*1024*1024)return
        if(decoded.has(url)){
          const cached=decoded.get(url)
          if(cached===SILENT){item.silent=true;item.buffer=null;break}
          if(cached){item.buffer=cached;break}
          continue
        }
        decoded.set(url,null)
        try{
          const response=await fetch(url,{signal})
          if(!response.ok||Number(response.headers?.get?.('content-length'))>2*1024*1024)continue
          const raw=await response.arrayBuffer()
          if(!raw.byteLength||raw.byteLength>2*1024*1024||signal.aborted)continue
          if(isSilentWav(raw)){
            decoded.set(url,SILENT)
            item.silent=true
            item.buffer=null
            break
          }
          const buffer=await bus.decodeAudioData(raw)
          if(buffer.duration<=4&&!signal.aborted){
            decoded.set(url,buffer)
            item.buffer=buffer
            bytes+=buffer.length*buffer.numberOfChannels*4
            break
          }
        }catch{ /* corrupt or unsupported sample: try fallback URL, then built-in voice */ }
      }
    }
  }
  function sync(){
    stop()
    if(!enabled.checked||!data?.events.length||audio.paused||audio.seeking||audio.readyState<3||audio.src!==song?.audio)return
    const bus=effects()
    if(!bus)return
    context=bus
    context.resume().catch(()=>{})
    output=context.createGain()
    output.connect(audio.effectTarget(context))
    if(!loaded){
      loaded=true
      abort=new AbortController()
      decode(data,bus,abort.signal)
    }
    level()
    let lo=0,hi=data.events.length
    const from=audio.currentTime*1000-12
    while(lo<hi){
      const mid=(lo+hi)>>1
      if(data.events[mid][0]<from)lo=mid+1
      else hi=mid
    }
    cursor=lo
    timer=setInterval(schedule,32)
    schedule()
  }
  function renderStatus(){
    if(!enabled.checked){
      if(mapStatus)mapStatus.hidden=true
      return
    }
    const info=$('hitInfo')
    const charts=song?.map&&song.audio?.startsWith('file:')?song.charts||[]:[]
    if(!charts.length){
      info.textContent=tr('Выберите локальный трек с картой.')
      if(mapStatus)mapStatus.hidden=true
      return
    }
    if(!data){
      info.textContent='…'
      if(mapStatus)mapStatus.hidden=true
      return
    }
    const message=!prefer.checked?'Удары по таймингам карты. Звуки карты отключены. Недостающие звуки заменяются встроенными.':
      data.sounds.some(s=>s.skin||s.fallbackUrl)?'Удары по таймингам карты. Для недостающих звуков используется скин.':
      'Удары по таймингам карты. Для отсутствующих звуков используется встроенный набор.'
    info.textContent=tr(data.events.length?message:'Нет объектов для этой сложности. Попробуйте обновить библиотеку.')
    if(mapStatus){
      if(!data.events.length){
        mapStatus.hidden=true
      }else{
        const count=Number(data.mapSampleCount)||0
        mapStatus.hidden=false
        mapStatus.textContent=count>0?tr('В этом треке найдены хитсаунды карты')+' · '+count:
          tr('В этом треке нет хитсаундов карты — используется глобальный скин')
        mapStatus.classList?.toggle?.('active',count>0&&prefer.checked)
      }
    }
  }
  async function refresh(){
    stop()
    abort?.abort()
    const id=++revision
    data=null
    loaded=false
    $('hitOptions').hidden=!enabled.checked
    if(!enabled.checked){
      if(mapStatus)mapStatus.hidden=true
      syncChartMirrors(false)
      return
    }
    chart.replaceChildren()
    const charts=song?.map&&song.audio?.startsWith('file:')?song.charts||[]:[]
    const modes=['osu!','taiko','catch','mania']
    const mixed=new Set(charts.map(c=>c.mode)).size>1
    charts.forEach((c,i)=>{
      const stars=Number.isFinite(c.stars)&&c.stars>0?
        c.stars.toLocaleString(language(),{minimumFractionDigits:2,maximumFractionDigits:2})+' ★':''
      const label=[c.name||'#'+(i+1),mixed&&modes[c.mode],stars].filter(Boolean).join(' · ')
      chart.add(new Option(label,String(i)))
    })
    chart.title=''
    chart.disabled=volume.disabled=!charts.length
    $('mixHint').hidden=!!charts.length
    renderStatus()
    skins??=loadSkins()
    if(!charts.length){syncChartMirrors(false);return skins}
    chart.selectedIndex=selectedChart(charts)
    chart.title=chart.selectedOptions[0].text
    syncChartMirrors(true)
    await skins
    if(id!==revision)return
    const result=await player.hits(song.audio,chart.selectedIndex,skin.value,!prefer.checked,charts[chart.selectedIndex].file).catch(()=>null)
    if(id!==revision)return
    data=result
    renderStatus()
    sync()
  }
  skin.onchange=()=>{
    removeSkin.hidden=!skin.value.startsWith('imported · ')
    localStorage.waveHitSkin=skin.value
    refresh()
  }
  async function manage(action){
    const remove=action==='remove',info=$('hitInfo')
    if(!player.manageHitSkin||remove&&!skin.value.startsWith('imported · '))return
    for(const button of actions)button.disabled=true
    try{
      const res=await player.manageHitSkin(action,remove?skin.value:undefined).catch(()=>null)
      if(res?.canceled)return
      if(!res?.ok){
        info.textContent=tr(remove?'Не удалось удалить скин.':res?.error==='empty'?
          'В скине не найдены хитсаунды.':'Не удалось импортировать скин.')
        return
      }
      if(remove)localStorage.removeItem('waveHitSkin')
      else localStorage.waveHitSkin=res.name
      skins=null
      catalogRevision++
      await refresh()
      if(!remove&&!song?.audio)info.textContent=tr('Скин хитсаундов импортирован.')
    }finally{for(const button of actions)button.disabled=false}
  }
  importOsk.onclick=()=>manage('import-osk')
  importDir.onclick=()=>manage('import-dir')
  removeSkin.onclick=()=>manage('remove')
  prefer.onchange=()=>{
    localStorage.waveHitSkinOnly=prefer.checked?'off':'on'
    refresh()
  }
  chart.onchange=()=>{
    const selected=song?.charts?.[chart.selectedIndex]
    if(!selected)return
    const {file,mapId,mode}=selected
    choices.delete(source)
    choices.set(source,{file,mapId,mode})
    if(choices.size>1500)choices.delete(choices.keys().next().value)
    try{localStorage.waveHitChoices=JSON.stringify([...choices])}catch{}
    refresh()
  }
  for(const mirror of chartMirrors)mirror.onchange=()=>{
    if(mirror.selectedIndex<0||mirror.selectedIndex>=chart.options.length)return
    chart.selectedIndex=mirror.selectedIndex
    chart.onchange()
  }
  volume.oninput=()=>{
    if(link.value==='linked')return setMusicLevel(+volume.value)
    if(link.value==='relative')rememberOffset(Math.round(audio.volume*100))
    localStorage.waveHitVolume=volume.value
    level()
  }
  enabled.onchange=()=>{
    skins=null
    catalogRevision++
    localStorage.waveHits=enabled.checked?'on':'off'
    refresh()
  }
  for(const name of ['pause','waiting','seeking','emptied','ended'])audio.addEventListener(name,stop)
  for(const name of ['playing','seeked','ratechange'])audio.addEventListener(name,sync)
  audio.addEventListener('volumechange',level)
  window.addEventListener('wave-skins',async event=>{
    skins=null
    catalogRevision++
    if(!enabled.checked||!song?.charts?.length)return
    // A background library update must not silence an active percussion bus
    // when the same skin is still available.
    if(event.detail?.automatic&&data){
      const current=skin.value,id=revision
      await (skins=loadSkins())
      if(id!==revision||skin.value===current)return
    }
    refresh()
  })
  return {sync,musicLevel,translate:renderStatus,track(t){
    if(source===t?.audio&&song?.charts===t?.charts&&song?.ref?.mapId===t?.ref?.mapId)return
    source=t?.audio
    song=t
    refresh()
  }}
}
