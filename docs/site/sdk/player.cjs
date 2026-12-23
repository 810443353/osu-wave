const WebSocket=require('ws')

module.exports=function player(key){
  const match=/^(\d{1,5})\.([a-f0-9]{64})$/.exec(key?.trim())
  if(!match||+match[1]<1||+match[1]>65535)throw Error('Invalid osu!wave key')
  const base='127.0.0.1:'+match[1]+'/v1/'
  const headers={Authorization:'Bearer '+match[2]}
  async function request(path,command,etag){
    const res=await fetch('http://'+base+path,{
      redirect:'error',signal:AbortSignal.timeout(4000),
      headers:{...headers,'Content-Type':'application/json',...(etag?{'If-None-Match':'"'+etag+'"'}:{})},
      method:command?'POST':'GET',body:JSON.stringify(command)
    })
    if(path==='artwork'&&res.status===404)return null
    if(res.status===304)return {unchanged:true}
    if(!res.ok)throw Error('osu!wave HTTP '+res.status)
    if(path==='artwork'){
      const type=res.headers.get('content-type')
      if(!['image/png','image/jpeg','image/webp','image/gif'].includes(type)||
         !(Number(res.headers.get('content-length'))>0&&Number(res.headers.get('content-length'))<=8388608))
        throw Error('Invalid artwork')
      return {type,version:res.headers.get('etag')?.slice(1,-1),bytes:Buffer.from(await res.arrayBuffer())}
    }
    return res.json()
  }
  return {
    state:()=>request('state'),
    artwork:cachedVersion=>request('artwork',undefined,cachedVersion),
    command:(action,value,trackId)=>request('command',{action,value,trackId}),
    seek:(trackId,positionMs)=>request('command',{action:'seek',value:positionMs,trackId}),
    position(state,now=Date.now()){
      const elapsed=state.playing?Math.max(0,now-state.sampledAt):0
      return Math.min(state.durationMs,state.positionMs+elapsed*state.rate)
    },
    subscribe(onState,onClose=()=>{}){
      const socket=new WebSocket('ws://'+base+'events',{headers,handshakeTimeout:4000,maxPayload:16384})
      let error
      socket.on('message',data=>{
        let state
        try{state=JSON.parse(data)}catch{return socket.terminate()}
        onState(state)
      })
      socket.on('error',cause=>{error=cause})
      socket.once('close',()=>onClose(error))
      return ()=>socket.close()
    }
  }
}
