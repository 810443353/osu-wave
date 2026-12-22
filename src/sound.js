const sound=(()=>{
  const frequencies=[60,150,400,1000,2500,6000,12000]
  const presets={
    flat:[0,0,0,0,0,0,0],
    bass:[5,4,1,0,0,0,0],
    vocal:[-2,-1,1,3,3,1,0],
    bright:[-1,-1,0,0,1,3,4],
    punch:[3,2,0,-2,0,2,3]
  }
  const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
  const gain=db=>Math.pow(10,db/20)
  function settings(value){
    let data
    try{data=JSON.parse(value)}catch{}
    return {
      fade:Number.isFinite(data?.fade)?clamp(Math.round(data.fade*2)/2,0,12):0,
      normalize:data?.normalize===true,eq:data?.eq===true,
      preset:Object.hasOwn(presets,data?.preset)||data?.preset==='custom'?data.preset:'flat',
      custom:frequencies.map((_,i)=>Number.isFinite(data?.custom?.[i])?clamp(Math.round(data.custom[i]),-9,9):0)
    }
  }
  // Approximate perceived level from 400 ms windows of the waveform decode.
  // Ignore silence and quiet intros. Limit boosts and leave headroom for peaks.
  function correction(samples,sampleRate){
    if(!Number.isFinite(sampleRate)||sampleRate<1)return 0
    const stride=Math.max(1,Math.round(.4*sampleRate)),windows=[]
    let peak=0,sum=0
    for(let i=0;i<samples.length;i+=stride){
      let energy=0
      const end=Math.min(i+stride,samples.length)
      for(let j=i;j<end;j++){
        const x=samples[j]
        energy+=x*x
        peak=Math.max(peak,Math.abs(x))
      }
      energy/=end-i
      if(energy>1e-6){windows.push(energy);sum+=energy}
    }
    if(!windows.length||!Number.isFinite(peak))return 0
    const gate=sum/windows.length*.1
    let total=0,count=0
    for(const energy of windows)if(energy>=gate){total+=energy;count++}
    const target=-17-10*Math.log10(total/count)
    return Math.round(100*clamp(Math.min(target,-.8-20*Math.log10(peak)),-15,6))/100
  }
  function overlap(seconds,duration,nextDuration,rate){
    if(![seconds,duration,nextDuration,rate].every(n=>Number.isFinite(n)&&n>0))return 0
    return Math.min(seconds*rate,duration/2,nextDuration/2)
  }
  function levels(progress){
    const angle=Math.PI/2*clamp(progress,0,1)
    return [Math.cos(angle),Math.sin(angle)]
  }
  // Schedule each percussion layer independently. Disconnecting a gain alone
  // leaves already scheduled sample buffers and oscillators running.
  function percussion(){
    const active=new Set()
    function start(source,...args){
      source.start(...args)
      active.add(source)
      source.onended=()=>{
        source.disconnect()
        active.delete(source)
      }
    }
    function stop(){
      for(const source of active){
        source.onended=null
        source.stop()
        source.disconnect()
      }
      active.clear()
    }
    return {start,stop}
  }
  function hitTime(ctx,audio,at,position){
    return ctx.currentTime+(audio.pitchLatency||0)+Math.max(0,(at-position)/(1000*audio.playbackRate))
  }
  function createGraph(ctx){
    const input=ctx.createGain(),master=ctx.createGain(),visual=ctx.createGain()
    const bands=frequencies.map((frequency,i)=>{
      const filter=ctx.createBiquadFilter()
      filter.type=i===0?'lowshelf':i===frequencies.length-1?'highshelf':'peaking'
      filter.frequency.value=Math.min(frequency,ctx.sampleRate*.45)
      filter.Q.value=1.1
      return filter
    })
    const limiter=ctx.createDynamicsCompressor()
    limiter.threshold.value=-2
    limiter.knee.value=1
    limiter.ratio.value=20
    limiter.attack.value=.002
    limiter.release.value=.13
    let last=input
    for(const band of bands)last=last.connect(band)
    last.connect(limiter).connect(master).connect(ctx.destination)
    const smooth=(param,value,time=.016)=>param.setTargetAtTime(value,ctx.currentTime,time)
    function adjust(prefs,shifted=false){
      const values=prefs.eq?presets[prefs.preset]||prefs.custom:presets.flat
      limiter.ratio.value=shifted||prefs.fade||prefs.normalize||values.some(v=>v>0)?20:1
      smooth(input.gain,gain(-Math.max(0,...values)))
      bands.forEach((band,i)=>smooth(band.gain,values[i]))
    }
    function attach(source){
      const trim=ctx.createGain(),music=ctx.createGain(),fader=ctx.createGain()
      // Hits enter at the fader so they follow crossfades but bypass music gain.
      trim.connect(music).connect(fader).connect(input)
      // Follow both decks through a crossfade, before the listening volume and hits.
      // This branch only feeds analysers. It never connects to the speakers.
      const display=ctx.createGain()
      trim.connect(display).connect(visual)
      source.connect(trim)
      return {
        fader,source,trim,
        musicLevel:(v,instant)=>instant?music.gain.setValueAtTime(v,ctx.currentTime):smooth(music.gain,v,.01),
        level:(v,instant)=>{
          for(const node of [fader,display]){
            if(instant)node.gain.setValueAtTime(v,ctx.currentTime)
            else smooth(node.gain,v,.009)
          }
        },
        volume:db=>smooth(trim.gain,gain(db),.09)
      }
    }
    function spectrum(){
      // Tap the mix before the volume slider, never connect a second speaker path.
      const meter=ctx.createAnalyser()
      meter.fftSize=4096
      meter.smoothingTimeConstant=0
      meter.minDecibels=-87
      meter.maxDecibels=-16
      const bins=new Uint8Array(meter.frequencyBinCount)
      // Interpolate linear power before applying the dB floor, just like
      // Android's 4096-sample Blackman analyser (including sub-bin bass).
      const power=new Float32Array(bins.length)
      // Continuous band positions prevent the first bars from jumping as one.
      const edges=Array.from({length:121},(_,i)=>Math.min(bins.length-1,Math.max(1,
        40*meter.fftSize/ctx.sampleRate*Math.pow(400,i/120))))
      const levels=new Float32Array(120)
      let last=0
      visual.connect(meter)
      return {rate:ctx.sampleRate,read(){meter.getByteFrequencyData(bins);return bins},
        levels(now,paused=false){
          if(paused){last=0;return levels.fill(0)}
          meter.getFloatFrequencyData(power)
          for(let k=0;k<power.length;k++)power[k]=10**(power[k]/10)
          const dt=Math.max(0,Math.min(last?100:32,now-last))
          last=now
          for(let i=0;i<levels.length;i++){
            const start=edges[i],end=edges[i+1],center=(start+end)/2,k=Math.min(bins.length-2,Math.floor(center))
            let peak=power[k]+(power[k+1]-power[k])*(center-k)
            if(end-start>1)for(let j=Math.ceil(start);j<end;j++)peak=Math.max(peak,power[j])
            const bass=Math.max(0,1-i/44)
            const db=peak<=2e-9?-87:10*Math.log10(peak)
            const target=Math.min(1,Math.max(0,(db+87-6*bass)/71))**2
            const tau=target>levels[i]?35+55*bass:170+140*bass
            levels[i]+=(target-levels[i])*(1-Math.exp(-dt/tau))
          }
          return levels
        },
        close(){visual.disconnect(meter)}}
    }
    return {attach,adjust,master,ctx,spectrum,
      roomSource(){
        const destination=ctx.createMediaStreamDestination()
        const [track]=destination.stream.getAudioTracks()
        track.enabled=false
        visual.connect(destination)
        return {track,close(){visual.disconnect(destination);track.stop()}}
      }
    }
  }
  return {frequencies,presets,settings,correction,overlap,levels,createGraph,percussion,hitTime}
})()
if(typeof module!=='undefined')module.exports=sound
