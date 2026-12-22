// Bundled with the three desktop wire modules. Only the local asset runs here.
// No native JS interface, authentication cookies, filesystem access or navigation.
const mobileRoom=(()=>{
  let link,host,latest,received,frame,at,member,digits,state='idle',invite=''
  const clock=()=>performance.now()
  let allowed=false,permission=false,step=0
  let mod=null
  let requestedPage=0,failed=false,chosen=null
  function snapshot(page){
    if(Number.isSafeInteger(page)&&page>=0)requestedPage=page
    if(!latest||!latest.song||clock()-at>1800)return {song:null}
    return {...latest,time:waveRoom.position(latest,clock()-at)}
  }
  let directState='off',receiver,route='initial'
  function begin(profile,input){
    if(link)return
    const code=input==null?waveRoom.newCode():waveRoom.parseCode(input)
    if(!code.startsWith('ow2-')||!waveRoom.member(profile)){
      state='invalid'
      return
    }
    host=input==null
    invite=host?waveRoom.displayCode(code):''
    link=createRoomLink({host,code,profile,snapshot,
      direct:!host?{change:(next,element)=>{
        directState=next
        receiver=element
      }}:null,
      peerFactory:async(_,id)=>{
        const peer=await createRelayPeer(host,code,id)
        peer.on('route',next=>route=next)
        return peer
      },
      change:(next,token,other)=>{
        state=next
        member=other
        digits=token
        if(next!=='live'){mod=null;frame=null;allowed=false;step=0;chosen=null;failed=false}
      },
      canSkip:()=>permission,
      onPick:(setId,mapId)=>{chosen={setId,mapId}},
      onPickFailed:()=>{failed=true},
      onRate:(rate,preserve,all,hash)=>{mod={rate,preserve,all,hash}},
      onSkip:delta=>{step=delta},
      onFrame:(data,latency,enabled)=>{frame=data;received=clock()-latency;allowed=enabled}
    })
    link.start()
  }
  // Read only the received audio. Never route a second copy to the speakers.
  let meter
  function levels(enabled){
    const stream=enabled&&receiver&&receiver.srcObject
    if(meter&&meter.stream!==stream){
      meter.context.close().catch(()=>{})
      meter=null
    }
    if(!stream||typeof AudioContext!=='function')return null
    if(!meter){
      const context=new AudioContext()
      meter={stream,context}
      const analyser=context.createAnalyser()
      analyser.fftSize=256
      context.createMediaStreamSource(stream).connect(analyser)
      meter.analyser=analyser
      meter.bins=new Uint8Array(analyser.frequencyBinCount)
    }
    if(!meter.analyser)return null
    meter.analyser.getByteFrequencyData(meter.bins)
    // Encode as JSON-safe non-ASCII characters, one per band, without an array of numbers.
    let bands=''
    for(let i=0;i<120;i++)bands+=String.fromCharCode(256+meter.bins[i])
    return bands
  }
  function tick(local,paused=false,missing="",measure=false){
    if(host){
      const changed=(latest&&latest.hash)!==(local&&local.hash)||(latest&&latest.playing)!==(local&&local.playing)||
        latest&&local&&(latest.rate!==local.rate||latest.preserve!==local.preserve)||
        latest&&latest.song&&local&&local.song&&Math.abs(snapshot().time-local.time)>.4
      latest=local
      at=clock()
      if(changed)link&&link.pulse()
    }
    const now=frame&&frame.song&&clock()-received<6500?
      {...frame,time:waveRoom.position(frame,clock()-received)}:null
    const rateChange=mod;mod=null
    const delta=step,pick=chosen,pickFailed=failed
    step=0;chosen=null;failed=false
    if(!host&&link&&now)link.needAudio(missing===now.hash?missing:null)
    if(receiver)receiver.muted=paused||!now||missing!==now.hash
    if(meter&&(!measure||!receiver||receiver.muted))levels(false)
    return {state,rateChange,canRate:!!link&&link.canRate(),route,directState,canStream:!!link&&link.canStream(),pick,pickFailed,member,digits,requestedPage,invite:state==='waiting'?invite:'',now,allowed,delta}
  }
  return {begin,tick,spectrum:()=>levels(receiver&&!receiver.muted),accept:()=>link&&link.accept(),reject:()=>link&&link.reject(),page:n=>link&&link.requestPage(n),
    permit:value=>{permission=value===true;if(!permission){mod=null;step=0;chosen=null}link&&link.pulse()},
    pick:(id,map)=>link&&link.pick(id,map)===true,
    rate:(value,preserve,all)=>link&&link.rate(value,preserve,all),
    skip:delta=>link&&link.skip(delta),stop:()=>link&&link.finish()}
})()
