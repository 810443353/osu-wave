// Bundled with the three desktop wire modules. Only the local asset runs here.
// No native JS interface, authentication cookies, filesystem access or navigation.
const mobileRoom=(()=>{
  let link,host,latest,received,frame,at,member,digits,state='idle',invite=''
  const clock=()=>performance.now()
  let allowed=false,permission=false,step=0
  let requestedPage=0,failed=false,chosen=null
  function snapshot(page){
    if(Number.isSafeInteger(page)&&page>=0)requestedPage=page
    if(!latest||!latest.song||clock()-at>1800)return {song:null}
    return {...latest,time:waveRoom.position(latest,clock()-at)}
  }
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
      peerFactory:(_,id)=>createRelayPeer(host,code,id),
      change:(next,token,other)=>{
        state=next
        member=other
        digits=token
        if(next!=='live'){frame=null;allowed=false;step=0;chosen=null;failed=false}
      },
      canSkip:()=>permission,
      onPick:(setId,mapId)=>{chosen={setId,mapId}},
      onPickFailed:()=>{failed=true},
      onSkip:delta=>{step=delta},
      onFrame:(data,latency,enabled)=>{frame=data;received=clock()-latency;allowed=enabled}
    })
    link.start()
  }
  function tick(local){
    if(host){
      const changed=(latest&&latest.hash)!==(local&&local.hash)||(latest&&latest.playing)!==(local&&local.playing)||
        latest&&latest.song&&local&&local.song&&Math.abs(snapshot().time-local.time)>.4
      latest=local
      at=clock()
      if(changed)link&&link.pulse()
    }
    const now=frame&&frame.song&&clock()-received<3500?
      {...frame,time:waveRoom.position(frame,clock()-received)}:null
    const delta=step,pick=chosen,pickFailed=failed
    step=0;chosen=null;failed=false
    return {state,pick,pickFailed,member,digits,requestedPage,invite:state==='waiting'?invite:'',now,allowed,delta}
  }
  return {begin,tick,accept:()=>link&&link.accept(),reject:()=>link&&link.reject(),page:n=>link&&link.requestPage(n),
    permit:value=>{permission=value===true;if(!permission){step=0;chosen=null}link&&link.pulse()},
    pick:(id,map)=>link&&link.pick(id,map)===true,
    skip:delta=>link&&link.skip(delta),stop:()=>link&&link.finish()}
})()
