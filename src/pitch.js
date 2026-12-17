const wavePitch=(()=>{
  // A set can contain several recordings. Use the actual difficulty, falling
  // back to a device-local file identifier only for unpublished maps.
  function key(t){
    if(!t?.audio?.startsWith('file:'))return
    const id=t.mapId
    return Number.isSafeInteger(id)&&id>0?'map:'+id:t.audio
  }
  const valid=n=>Number.isInteger(n)&&n>=-12&&n<=12
  function clean(raw,portable=false){
    const tracks=new Map()
    if(Array.isArray(raw?.tracks))for(const pair of raw.tracks.slice(0,4096)){
      if(!Array.isArray(pair))continue
      const [id,n]=pair
      if(typeof id!=='string'||!valid(n))continue
      if(/^map:[1-9]\d{0,9}$/.test(id)||!portable&&id.startsWith('file:')&&id.length<4096)tracks.set(id,n)
    }
    return {base:valid(raw?.base)?raw.base:0,tracks:[...tracks]}
  }
  function preferences(storage,warn){
    let raw
    try{raw=JSON.parse(storage.wavePitch)}catch{}
    const data=clean(raw)
    const tracks=new Map(data.tracks)
    function value(t){
      const id=key(t)
      return id?(tracks.get(id)??data.base):0
    }
    function edit(t,local,n){
      const id=key(t)
      if(!id||!valid(n))return
      if(local&&!tracks.has(id)&&tracks.size>=4096)return warn()
      const next=new Map(tracks)
      if(local)next.set(id,n)
      else next.delete(id)
      const base=local?data.base:n
      try{storage.wavePitch=JSON.stringify({base,tracks:[...next]})}catch{return warn()}
      if(local)tracks.set(id,n)
      else tracks.delete(id)
      data.base=base
    }
    return {value,edit,base:()=>data.base,local:t=>tracks.has(key(t))}
  }

  // Load the bundled module only after a non-zero shift is requested. Use
  // its local file as the processor URL, never a blob or a network resource.
  async function create(ctx){
    const url=new URL('../dist/stretch.mjs',location.href).href
    const factory=(await import(url)).default
    factory.moduleUrl=url
    const node=await factory(ctx)
    await node.configure({blockMs:48,intervalMs:12,splitComputation:true})
    return {node,latency:await node.latency()}
  }
  function bus(ctx,source,destination,notify,failed){
    let processor,loading,disabled=false,requested=0,latency=0,revision=0
    let dry,wet
    function bypass(){
      if(disabled)return
      disabled=true
      latency=0
      if(dry){
        dry.gain.cancelScheduledValues(ctx.currentTime)
        dry.gain.value=1
        wet.gain.cancelScheduledValues(ctx.currentTime)
        wet.gain.value=0
      }
      processor?.disconnect()
      notify()
      failed()
    }
    function prime(){
      if(disabled||loading)return loading
      let timer
      const timeout=new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Pitch unavailable')),3500)})
      loading=Promise.race([create(ctx),timeout]).then(({node,latency:delay})=>{
        processor=node
        node.onprocessorerror=bypass
        dry=ctx.createGain()
        wet=ctx.createGain()
        wet.gain.value=0
        source.disconnect(destination)
        source.connect(dry).connect(destination)
        source.connect(node).connect(wet).connect(destination)
        return delay
      }).catch(bypass).finally(()=>clearTimeout(timer))
      return loading
    }
    function route(mix,after){
      const now=ctx.currentTime
      for(const [param,target] of [[dry.gain,1-mix],[wet.gain,mix]]){
        param.cancelAndHoldAtTime(now)
        if(after>0)param.setValueAtTime(param.value,now+after)
        param.linearRampToValueAtTime(target,now+after+.012)
      }
    }
    function reset(){
      revision++
      requested=0
      if(!processor||disabled)return
      processor.stop()
      dry.gain.cancelScheduledValues(ctx.currentTime)
      wet.gain.cancelScheduledValues(ctx.currentTime)
      dry.gain.value=1
      wet.gain.value=0
      latency=0
    }
    async function set(steps){
      if(disabled||requested===steps)return
      requested=steps
      const token=++revision
      if(!steps){
        if(!processor)return
        route(0,0)
        latency=0
        notify()
        setTimeout(()=>{if(token===revision)processor.stop()},25)
        return
      }
      const delay=await prime()
      if(disabled||token!==revision)return
      try{
        await processor.schedule({active:true,semitones:steps})
        if(token!==revision||disabled)return
        if(!latency){
          latency=delay
          route(1,delay)
          notify()
        }
      }catch{bypass()}
    }
    return {set,reset,prime,latency:()=>latency,unavailable:()=>disabled}
  }
  return {key,clean,preferences,create,bus}
})()
if(typeof module!=='undefined')module.exports=wavePitch
