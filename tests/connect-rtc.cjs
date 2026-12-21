// Two real Chromium peers, disposable profile, local signaling, no STUN or production traffic.
const {BrowserWindow,safeStorage}=require('electron')
const {once}=require('node:events')
const fs=require('node:fs')
const {join}=require('node:path')
const assert=require('node:assert/strict')
module.exports=async function testRTC(js,folder,root){
  const relay=require('../gateway/relay.cjs').relay()
  relay.listen(0,'127.0.0.1')
  await once(relay,'listening')
  const sockets=new Set()
  relay.on('connection',s=>sockets.add(s))
  const win=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}})
  win.webContents.on('console-message',(event,level,message)=>{const line=event?.message??level?.message??message;if(typeof line==='string'&&line.startsWith('rtc:'))console.log(line)})
  const page=join(folder,'peer-test.html')
  fs.writeFileSync(page,'<!doctype html><meta charset="utf-8">')
  await win.loadFile(page)
  const rtc=source=>win.webContents.executeJavaScript(source)
  let timer
  try{
    // The title bar still polls the session after the dialog closes. Only the
    // second renderer below should start a host, with its local relay and no STUN.
    await js("$('phoneDialog').close();window.testHost=WavePeer.host;WavePeer.host=()=>()=>{};player.connect('sharing',{enabled:true})")
    const code=await js("player.connect('peer')")
    assert.equal(code.length,64)
    const {binding}=require(join(root,'src','connect.cjs')).vault(folder,safeStorage).load()
    const files=['room-relay.js','connect-peer.js'].map(name=>fs.readFileSync(join(root,'src',name),'utf8'))
    await rtc(files.join('\n;\n')+'\n;void 0')
    await rtc(`
      const options={Socket:class extends WebSocket{constructor(){super('ws://127.0.0.1:${relay.address().port}/api/room')}},config:{iceServers:[]}}
      let queue=[],callbacks={},messages={},requests=0
      const endHost=WavePeer.host('${code}',req=>new Promise(resolve=>{queue.push(req);callbacks[req.id]=resolve}),options)
      const make=WavePeer.client
      WavePeer.client=key=>make(key,options)
      window.WaveAndroid={receive(json){
        const [id,part]=JSON.parse(json)
        const m=messages[id]
        if(part===null)m.resolve(null)
        else if(part==='')m.resolve(m.value)
        else m.value+=atob(part)
      }}
      function get(path,token,limit=33554432){
        return new Promise(resolve=>{
          const id=++requests
          messages[id]={value:'',resolve}
          waveRequest(id,path,token,limit)
        })
      }
      void 0`)
    let busy=false
    timer=setInterval(async()=>{
      if(busy||win.isDestroyed())return
      busy=true
      try{
        const pending=await rtc('queue.splice(0)')
        for(const req of pending){
          console.log("rtc:request",req.path)
          const bytes=await js("player.connect('peerRead',"+JSON.stringify(req)+").then(d=>d instanceof Uint8Array?Array.from(d):null)")
          await rtc('callbacks['+req.id+']('+(bytes?'new Uint8Array('+JSON.stringify(bytes)+')':'null')+')')
        }
      }finally{busy=false}
    },25)
    const resumed=await rtc("get('/resume','"+binding.key+"',48).then(value=>{window.sessionKey=value;return value?.length})")
    assert.equal(resumed,48)
    // Simulate reopening Connect from a different network without scanning again.
    await rtc("waveClient.close();waveClient=undefined;window.previous=sessionKey")
    await new Promise(resolve=>setTimeout(resolve,300))
    assert.ok(await rtc("get('/resume','"+binding.key+"',48).then(value=>{window.sessionKey=value;return value?.length===48&&previous!==value})"))
    // All subsequent operations must work even when signaling is gone.
    for(const s of sockets)s.destroy()
    relay.close()
    assert.equal(await rtc("get('/binding',sessionKey)"),null)
    assert.equal(await rtc("get('/list','0'.repeat(48))"),null)
    assert.equal(await rtc("get('/list',sessionKey).then(s=>JSON.parse(s).songs.length)"),1)
    const page=await rtc("get('/list',sessionKey).then(s=>get('/restore/'+JSON.parse(s).version+'/0',sessionKey)).then(JSON.parse)")
    assert.equal(page.songs[0].setId,22)
    assert.match(page.songs[0].hash,/^[a-f0-9]{64}$/)
    const sizes=await rtc("get('/prepare/1',sessionKey).then(JSON.parse)")
    assert.equal(sizes.wave,1200)
    assert.equal(await rtc("get('/wave/1',sessionKey).then(bytes=>bytes.length)"),1200)
    assert.ok(await rtc("get('/art/1',sessionKey).then(bytes=>bytes.charCodeAt(0)===255&&bytes.charCodeAt(1)===216)"))
    const [audio,zip]=await rtc("Promise.all(['/audio/1/0','/zip/1/0'].map(path=>get(path,sessionKey).then(s=>s.length)))")
    assert.equal(audio,Math.min(sizes.length,262144))
    assert.equal(zip,sizes.bytes)
    assert.ok(zip>24576)
    assert.equal(await rtc("get('/audio/1/1000',sessionKey,262144).then(s=>s.length)"),Math.min(sizes.length-1000,262144))
    await js("player.connect('sharing',{enabled:false})")
    assert.equal(await rtc("get('/list',sessionKey)"),null)
    await rtc('endHost();waveClient.close()')
    console.log('PASS WebRTC · encrypted signaling, resume, rejected routes, catalog + audio + ZIP after relay shutdown, revoke')
  }finally{
    clearInterval(timer)
    for(const s of sockets)s.destroy()
    relay.close()
    win.destroy()
    await js("if(window.testHost){WavePeer.host=window.testHost;delete window.testHost};$('phoneSettings').click()")
  }
}
