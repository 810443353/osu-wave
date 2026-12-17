// Output IDs are Chromium's local device IDs. Do not retain device labels or inputs.
function outputList(devices){
  const outputs=devices.filter(d=>d.kind==='audiooutput')
  const system=outputs.find(d=>d.deviceId==='default'||d.deviceId==='')
  const seen=new Set()
  const choices=[]
  for(const d of outputs){
    if(!d.deviceId||!d.label||['default','communications'].includes(d.deviceId)||seen.has(d.deviceId))continue
    seen.add(d.deviceId)
    choices.push({id:d.deviceId,label:d.label.replace(/\s+\([a-f0-9]{4}:[a-f0-9]{4}\)$/i,''),group:d.groupId})
  }
  const physical=choices.find(d=>system?.groupId&&d.group===system.groupId)
  return {choices,system:physical?.label||system?.label||'',defaultId:physical?.id||system?.groupId||system?.label}
}

function createAudioOutput({audio,media,storage,makeContext,canRoute,changed,notice,wakeDelays=[700,2000,5000]}){
  let context,devices={choices:[],system:''},selected=storage.outputDevice||''
  let switching=false,blocked=!!selected,warning='',pending=Promise.resolve(),tone
  let suspended=false,queued=0,interruptions=0
  let wakeTimer,wakeRevision=0
  const supported=!!media?.enumerateDevices&&typeof audio.setSinkId==='function'&&canRoute
  const state=()=>({...devices,selected,supported,busy:queued>0,blocked:blocked||suspended,suspended,warning})
  const draw=()=>changed(state())
  function serialize(operation){
    queued++
    pending=pending.then(operation,operation).finally(()=>{
      queued--
      if(!queued)draw()
    })
    return pending
  }
  async function ready(){
    if(suspended)return false
    // A second device event can arrive before the first enumeration finishes.
    // A queued Play must not survive a disconnect, even if a later scan succeeds.
    const token=interruptions
    let task
    do{
      task=pending
      await task
    }while(task!==pending)
    return token===interruptions&&!blocked&&!suspended
  }
  function cancelTest(){
    tone?.disconnect()
    tone=null
  }
  function interrupt(){
    interruptions++
    cancelTest()
    audio.pause()
    audio.dispatchEvent?.(new Event('output-interrupted'))
  }
  function cancelWake(){
    wakeRevision++
    clearTimeout(wakeTimer)
  }
  function suspend(){
    cancelWake()
    suspended=true
    interrupt()
    draw()
  }
  async function wake(){
    cancelWake()
    const revision=wakeRevision
    if(!suspended)interrupt()
    suspended=false
    // Bluetooth endpoints can appear seconds after resume, with no second
    // devicechange notification. Retry the saved ID only, never start music.
    async function probe(i){
      await refresh()
      if(revision!==wakeRevision||!blocked||!selected||suspended||i>=wakeDelays.length)return
      wakeTimer=setTimeout(()=>probe(i+1),wakeDelays[i])
      wakeTimer.unref?.()
    }
    return probe(0)
  }
  function unavailable(reason){
    const alert=!blocked||warning!==reason
    blocked=true
    warning=reason
    interrupt()
    if(alert)notice(reason)
    draw()
  }
  async function switchTo(id,manual){
    if(suspended)return false
    if(id&&(!supported||!devices.choices.some(item=>item.id===id))){
      if(id===selected)unavailable('Выбранное устройство недоступно')
      return false
    }
    switching=true
    cancelTest()
    draw()
    try{
      // Re-route the silent effects bus first. Music stays on the last working
      // device until both outputs can switch, even when a device disappears.
      if(id&&!context)context=makeContext()
      if(context&&(context.sinkId||'')!==id)await context.setSinkId(id)
      if(audio.setSinkId&&audio.sinkId!==id)await audio.setSinkId(id)
      if(manual){
        try{storage.outputDevice=id}catch{notice('Не удалось сохранить аудиовыход')}
      }
      selected=id
      blocked=false
      warning=''
      return true
    }catch{
      try{
        if(context&&(context.sinkId||'')!==selected)await context.setSinkId(selected)
        if(audio.setSinkId&&audio.sinkId!==selected)await audio.setSinkId(selected)
      }catch{blocked=true}
      if(blocked||!manual)unavailable('Не удалось переключить аудиовыход')
      else{
        warning='Не удалось переключить аудиовыход'
        notice(warning)
      }
      return false
    }finally{
      switching=false
    }
  }
  async function scan(){
    if(suspended||!media?.enumerateDevices)return
    const previous=devices
    try{
      const list=await media.enumerateDevices()
      if(suspended)return
      devices=outputList(list)
    }catch{
      if(suspended)return
      if(selected)unavailable('Выбранное устройство недоступно')
      else warning='Выберите выход в настройках звука системы'
      return
    }
    if(selected){
      if(!devices.choices.some(d=>d.id===selected))return unavailable('Выбранное устройство недоступно')
      if(blocked||audio.sinkId!==selected||context?.sinkId!==selected)return switchTo(selected,false)
    }else if(previous.defaultId&&previous.defaultId!==devices.defaultId&&
      !devices.choices.some(item=>item.id===previous.defaultId)){
      const playing=!audio.paused
      interrupt()
      if(playing)notice('Выход отключён. Музыка на паузе')
    }
    if(!selected&&(blocked||context?.sinkId||audio.setSinkId&&audio.sinkId!==''))return switchTo('',false)
    warning=''
  }
  const refresh=()=>serialize(scan)
  function effects(){
    if(blocked||switching||suspended)return
    context??=makeContext()
    if((context.sinkId||'')===selected)return context
  }
  async function test(){
    if(blocked||queued||suspended||audio.muted||!audio.volume)return
    try{
      const ctx=effects()
      if(!ctx)return
      cancelTest()
      const gain=ctx.createGain()
      tone=gain
      await ctx.resume()
      if(tone!==gain||blocked||queued||suspended||!audio.volume||audio.muted)return
      gain.connect(ctx.destination)
      const osc=ctx.createOscillator(),now=ctx.currentTime
      osc.connect(gain)
      osc.frequency.setValueAtTime(440,now)
      osc.frequency.setValueAtTime(660,now+.22)
      gain.gain.setValueAtTime(0,now)
      for(const t of [now,now+.22]){
        gain.gain.linearRampToValueAtTime(.085*audio.volume,t+.018)
        gain.gain.linearRampToValueAtTime(0,t+.21)
      }
      osc.onended=()=>{if(tone===gain)cancelTest()}
      osc.start(now)
      osc.stop(now+.45)
    }catch{cancelTest();notice('Не удалось проверить звук')}
  }
  if(media?.enumerateDevices){
    media.addEventListener?.('devicechange',refresh)
    refresh()
  }else if(selected)unavailable('Выбранное устройство недоступно')
  audio.addEventListener('volumechange',()=>{cancelTest();draw()})
  return {state,effects,refresh,test,cancelTest,ready,suspend,wake,pause:interrupt,
    select(id){cancelWake();return serialize(()=>switchTo(id,true))}}
}

if(typeof module!=='undefined')module.exports={createAudioOutput,outputList}
