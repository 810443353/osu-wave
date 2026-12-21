// Smoke APK only. The Android emulator is offline. Replace the socket with
// a pair of opaque mailboxes, keeping both clients' actual encryption and sync.
function testLoopback(track,second){
  const pair=[]
  window.WebSocket=class{
    constructor(){
      pair.push(this)
      setTimeout(()=>{this.readyState=1;this.onopen()},0)
    }
    send(data){
      if(/^[hg]:ow-/.test(data)){
        this.host=data.startsWith('h:')
        setTimeout(()=>this.onmessage({data:'ready'}),0)
        return
      }
      const other=pair.find(x=>x!==this&&x.host!==this.host)
      if(!other||data==='keep')return
      if(data.includes(track.hash))throw Error('Unencrypted audio fingerprint')
      setTimeout(()=>other.onmessage({data}),0)
    }
    close(){this.readyState=3}
  }
  const code=waveRoom.newCode()
  let host
  const start=performance.now()
  window.steps=[]
  host=createRoomLink({host:true,profile:{id:45,username:'DesktopTest'},code,
    peerFactory:(_,id)=>createRelayPeer(true,code,id),
    change:(state,token,member)=>{
      if(state==='waiting')mobileRoom.begin({id:9,username:'PhoneTest'},waveRoom.displayCode(code))
      if(state==='request'&&member&&member.username==='PhoneTest')host.accept()
    },
    canSkip:()=>true,onSkip:delta=>window.steps.push(delta),
    onPick:(set,map)=>{
      window.chosen=[set,map]
      if(second&&set===second.song.setId&&map===second.song.mapId)Object.assign(track,second)
      track.time=4
    },
    snapshot:()=>({...track,time:track.time+(performance.now()-start)/1000})
  })
  host.start()
  return true
}
