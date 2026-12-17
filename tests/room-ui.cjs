// Two independent hidden app windows, synthetic libraries, muted system output.
// Only --room-online uses the public signaling service. No real Discord client.
const {BrowserWindow,session}=require('electron')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')

module.exports=async({load,source,js,wc,delay,errors,presence})=>{
  const win=new BrowserWindow({width:980,height:660,frame:false,show:false,
    webPreferences:{session:session.fromPartition('room-guest'),sandbox:true,backgroundThrottling:false,preload:path.join(source,'preload.cjs')}})
  const guest=win.webContents
  guest.setAudioMuted(true)
  guest.on('console-message',d=>{if(d.level==='error')errors.push(d.message.split('?')[0])})
  const run=code=>guest.executeJavaScript(code,true)
  const check=async(fn,expr,max=12500)=>{
    const start=Date.now()
    while(Date.now()-start<max){
      if(await fn(expr))return
      if(await fn("!$('roomEntry').hidden&&$('roomStatus').textContent.includes('Нет соединения')"))break
      await delay(80)
    }
    throw Error('Timed out: '+expr+' / '+await fn("$('roomStatus').textContent")+' '+errors.map(s=>s.split('?')[0]).join(' ').slice(0,200))
  }
  async function capture(contents,name){
    if(!process.argv.includes('--room-screens')||process.env.CI)return
    await contents.capturePage()
    await delay(620)
    fs.mkdirSync(path.resolve('Архив'),{recursive:true})
    fs.writeFileSync(path.resolve('Архив','osu-wave-listen-'+name+'.png'),(await contents.capturePage()).toPNG())
  }
  await load()
  await win.loadFile(path.join(source,'index.html'))
  await check(run,"typeof current!=='undefined'&&!busy&&audio.readyState>=1")
  for(const fn of [js,run]){
    await fn("$('lang').value='ru';$('lang').onchange();$('profileMenu').click();$('openRoom').click()")
    assert.ok(await fn("$('room').open&&!window.peerjs"))
  }
  await capture(wc,'entry')
  // Keep the entire fixture outside the player code. Observe actual decoded
  // audio even if a stale packet accidentally updates the labels.
  for(const fn of [js,run])await fn(`(()=>{
    const make=document.createElement.bind(document)
    window.roomAudio=[]
    document.createElement=(type,...args)=>{
      const el=make(type,...args)
      if(type==='audio')window.roomAudio.push(el)
      return el
    }
  })()`)
  if(process.argv.includes('--relay-only')){
    for(const fn of [js,run])await fn(`(async()=>{
      await import('../node_modules/peerjs/dist/peerjs.min.js')
      const config=window.peerjs.util.defaultConfig
      config.iceTransportPolicy='relay'
      window.roomICE=[]
      const RTC=window.RTCPeerConnection
      window.RTCPeerConnection=class extends RTC{
        constructor(...args){
          super(...args)
          this.onicecandidateerror=e=>window.roomICE.push([e.url?.split(':')[0],e.errorCode])
          this.addEventListener('icecandidate',e=>{if(e.candidate)window.roomICE.push(e.candidate.type)})
        }
      }
    })()`)
  }
  await js("$('roomCreate').click()")
  await check(js,"!!$('roomCode').value",26000)
  const invite=await js("$('roomCode').value")
  assert.equal(invite.length,36)
  const original=await run("[current.audio,localStorage.waveQueue,localStorage.speed]")
  await js("$('discord').click();start()")
  await check(js,"!audio.paused&&audio.readyState>=2")
  assert.ok(!presence.some(t=>t?.room))
  await js("$('roomDiscord').click()")
  await delay(120)
  assert.ok(presence.some(t=>t?.room===invite))
  await run("$('room').close();$('discord').click()")
  await delay(150)
  guest.send('action','roomJoin',invite)
  await check(run,"$('room').open&&!!$('roomInput').value")
  assert.ok(!await run('roomSession.following()'))
  await run("$('roomJoin').requestSubmit()")
  try{await check(js,"!$('roomDecision').hidden&&!$('roomVerify').hidden",26000)}
  finally{if(process.argv.includes('--relay-only'))console.log('ICE candidates',await js('window.roomICE'),await run('window.roomICE'))}
  await check(run,"!$('roomVerify').hidden")
  assert.equal(await js("$('roomDigits').textContent"),await run("$('roomDigits').textContent"))
  assert.ok(await run("!roomSession.following()&&audio.paused"))
  await js("$('roomAdmit').click();$('roomHide').click();audio.currentTime=5;start()")
  await check(run,"$('roomStatus').textContent==='Слушаете вместе'&&$('roomProgress').value>0")
  await check(run,"roomAudio.some(el=>!el.paused&&el.currentTime>=5)")
  assert.ok(!presence.at(-1)?.room)
  const gap=Math.abs(await js('audio.currentTime')-await run("roomAudio.find(el=>!el.paused).currentTime"))
  assert.ok(gap<.5,'playback gap '+gap)
  console.log('Initial playback gap on one host, seconds',gap.toFixed(3))
  await capture(guest,'live')
  await js("audio.pause();audio.currentTime=10;setSpeed('dt');$('toneUp').click()")
  await check(run,"$('roomStatus').textContent==='Ведущий на паузе'&&$('roomSpeed').textContent.includes('1.5×')&&$('roomSpeed').textContent.includes('+1')&&Math.abs($('roomProgress').value-1/3)<.03")
  await check(run,"roomAudio.some(el=>el.paused&&Math.abs(el.currentTime-10)<.1&&el.playbackRate===1.5)")
  await js("select(lineup.start(all,all.find(t=>t.setId===2)),true)")
  await check(run,"!$('roomMap').hidden")
  assert.equal(await run("$('roomTitle').textContent"),'Song 1')
  assert.ok(await run('roomAudio.every(el=>el.paused)'))
  await capture(guest,'missing')
  await js("select(lineup.start(all,all.find(t=>t.setId===3)),true)")
  await check(run,"$('roomMap').hidden&&$('roomTitle').textContent==='Song 2'&&$('roomStatus').textContent==='Слушаете вместе'")
  await check(run,"roomAudio.some(el=>!el.paused&&el.src.endsWith('#2'))")
  await run("$('roomVolume').value=12;$('roomVolume').oninput();$('roomHold').click()")
  assert.equal(await run('audio.volume'),.12)
  assert.ok(await js('audio.volume!==.12&&!audio.paused'))
  await run("$('roomHold').click()")
  await check(run,"roomAudio.some(el=>!el.paused)")
  guest.send('action','mediaKey','MediaPlayPause')
  await check(run,"roomAudio.every(el=>el.paused)")
  await run("$('roomHold').click()")
  await js("roomSession.stop()")
  await check(run,"!roomSession.following()&&!$('roomEntry').hidden")
  assert.deepEqual(await run("[current.audio,localStorage.waveQueue,localStorage.speed]"),original)
  assert.ok(await run('audio.paused'))
  assert.deepEqual(errors,[])
  console.log('PASS · PeerJS Cloud / WebRTC approval, pause, seek, speed, pitch, missing track, return, local volume, queue and exit')
  win.destroy()
}
