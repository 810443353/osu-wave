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

function createAudioOutput({audio,media,storage,makeContext,canRoute,changed,notice}){
  let context,devices={choices:[],system:''},selected=storage.outputDevice||''
  let busy=false,blocked=!!selected,warning='',pending=Promise.resolve(),tone
  const supported=!!media?.enumerateDevices&&typeof audio.setSinkId==='function'&&canRoute
  const state=()=>({...devices,selected,supported,busy,blocked,warning})
  const draw=()=>changed(state())
  function serialize(operation){
    pending=pending.then(operation,operation)
    return pending
  }
  function cancelTest(){
    tone?.disconnect()
    tone=null
  }
  function unavailable(reason){
    const alert=!blocked||warning!==reason
    blocked=true
    warning=reason
    cancelTest()
    audio.pause()
    if(alert)notice(reason)
    draw()
  }
  async function switchTo(id,manual){
    if(id&&(!supported||!devices.choices.some(item=>item.id===id))){
      if(id===selected)unavailable('Выбранное устройство недоступно')
      return false
    }
    busy=true
    cancelTest()
    draw()
    try{
      // Re-route the silent effects bus first. Music stays on the last working
      // device until both outputs can switch, even when a device disappears.
      if(id&&!context)context=makeContext()
      if(context&&(context.sinkId||'')!==id)await context.setSinkId(id)
      if((audio.sinkId||'')!==id)await audio.setSinkId(id)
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
        if((audio.sinkId||'')!==selected)await audio.setSinkId(selected)
      }catch{blocked=true}
      if(blocked||!manual)unavailable('Не удалось переключить аудиовыход')
      else{
        warning='Не удалось переключить аудиовыход'
        notice(warning)
      }
      return false
    }finally{
      busy=false
      draw()
    }
  }
  async function scan(){
    const previous=devices
    try{
      devices=outputList(await media.enumerateDevices())
    }catch{
      if(selected)unavailable('Выбранное устройство недоступно')
      else{warning='Выберите выход в настройках звука системы';draw()}
      return
    }
    if(selected){
      if(!devices.choices.some(d=>d.id===selected))return unavailable('Выбранное устройство недоступно')
      if(blocked||audio.sinkId!==selected)return switchTo(selected,false)
    }else if(previous.defaultId&&previous.defaultId!==devices.defaultId&&
      !devices.choices.some(item=>item.id===previous.defaultId)){
      cancelTest()
      if(!audio.paused){
        audio.pause()
        notice('Выход отключён. Музыка на паузе')
      }
    }
    warning=''
    draw()
  }
  const refresh=()=>serialize(scan)
  function effects(){
    if(blocked||busy)return
    context??=makeContext()
    if((context.sinkId||'')===selected)return context
  }
  async function test(){
    if(blocked||busy||audio.muted||!audio.volume)return
    try{
      const ctx=effects()
      if(!ctx)return
      cancelTest()
      const gain=ctx.createGain()
      tone=gain
      await ctx.resume()
      if(tone!==gain||blocked||busy||!audio.volume||audio.muted)return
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
  return {state,effects,refresh,test,cancelTest,select:id=>serialize(()=>switchTo(id,true)),
    ready:()=>pending.then(()=>!blocked)}
}

if(typeof module!=='undefined')module.exports={createAudioOutput,outputList}
