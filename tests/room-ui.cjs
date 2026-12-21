// Two independent hidden app windows, synthetic libraries, muted system output.
// Only --room-online uses the public signaling service. No real Discord client.
const {BrowserWindow,session}=require('electron')
const assert=require('node:assert/strict')
const path=require('node:path')
const fs=require('node:fs')

module.exports=async({load,source,js,wc,delay,errors,presence,mapRequests})=>{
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
    fs.writeFileSync(path.resolve('Архив','osu-wave-v2-51-listen-'+name+'.png'),(await contents.capturePage()).toPNG())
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
  let fixturePassword
  const offline=process.argv.includes('--room-local')
  const relay=offline||process.argv.includes('--relay-only')
  if(offline){
    // Keep the actual handshake, encrypted relay traffic and real audio decks.
    // Bridge the two isolated test partitions without opening a network socket.
    for(const fn of [js,run])await fn(`(()=>{
      window.outbox=[]
      window.WebSocket=class {
        constructor(url){this.url=url;this.readyState=1;setTimeout(()=>this.onopen(),10)}
        send(data){
          if(/^[hg]:/.test(data))this.onmessage({data:'ready'})
          else if(data==='keep')this.onmessage({data:'ok'})
          else outbox.push(data)
        }
        close(){this.readyState=3}
      }
    })()`)
    const bridge=setInterval(async()=>{
      try{
        for(const [a,b] of [[js,run],[run,js]]){
          const batch=await a('outbox.splice(0)')
          if(batch.length)await b('for(const data of '+JSON.stringify(batch)+')testSockets[0].onmessage({data})')
        }
      }catch{clearInterval(bridge)}
    },15)
    win.once('closed',()=>clearInterval(bridge))
  }
  if(!relay&&!process.argv.includes('--custom-turn'))await js("$('roomDirect').checked=true")
  if(relay)for(const fn of [js,run])await fn(`(()=>{
    const WS=window.WebSocket
    window.testSockets=[]
    window.testPackets=[]
    window.WebSocket=class extends WS{
      constructor(...args){super(...args);window.testSockets.push(this)}
      send(data){window.testPackets.push(data);super.send(data)}
    }
  })()`)
  if(process.argv.includes('--custom-turn')){
    const Turn=require('../dist/relay-fixture/node_modules/node-turn')
    const {randomBytes}=require('node:crypto')
    fixturePassword=randomBytes(16).toString('hex')
    const loopback=['127.0.0.1']
    const server=new Turn({listeningPort:31478,relayIps:loopback,listeningIps:loopback,
      authMech:'long-term',credentials:{fixture:fixturePassword}})
    server.start()
    win.once('closed',()=>server.stop())
    for(const fn of [js,run])await fn(`(async()=>{
      await import('../node_modules/peerjs/dist/peerjs.min.js')
      $('roomTurn').value='turn:127.0.0.1:31478'
      $('roomUser').value='fixture'
      $('roomPassword').value='${fixturePassword}'
      $('roomRelay').click()
      if(!$('roomDirect').checked)throw Error('Private relay must select WebRTC')
      window.roomICE=[]
      const RTC=window.RTCPeerConnection
      window.RTCPeerConnection=class extends RTC{
        constructor(...args){
          super(...args)
          window.roomICE.push('policy-'+this.getConfiguration().iceTransportPolicy)
          this.onicecandidateerror=e=>window.roomICE.push([e.url?.split(':')[0],e.errorCode])
          this.addEventListener('icecandidate',e=>{if(e.candidate)window.roomICE.push(e.candidate.type)})
        }
      }
    })()`)
  }
  await js("$('roomCreate').click()")
  await check(js,"!!$('roomCode').value",26000)
  const readable=await js("$('roomCode').value")
  assert.equal(readable.length,relay?19:21)
  const invite=await js("waveRoom.parseCode($('roomCode').value)")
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
  assert.equal(await run("$('roomInput').value"),readable)
  await run("$('roomInput').value=$('roomInput').value.toLowerCase().replaceAll('-','')")
  assert.ok(!await run('roomSession.following()'))
  if(process.argv.includes('--custom-turn')){
    assert.ok(await run("!$('roomPassword').value"))
    await run("$('roomPassword').value="+JSON.stringify(fixturePassword))
  }
  await run("$('roomJoin').requestSubmit()")
  try{await check(js,"!$('roomDecision').hidden&&!$('roomVerify').hidden",26000)}
  finally{if(process.argv.includes('--custom-turn'))console.log('ICE candidates',await js('window.roomICE'),await run('window.roomICE'),await run("$('roomStatus').textContent"))}
  if(process.argv.includes('--custom-turn'))for(const fn of [js,run])assert.ok(await fn("!$('roomPassword').value&&roomICE.includes('relay')&&!roomICE.includes('host')"))
  assert.equal(invite.slice(0,4),relay?'ow2-':'ow1-')
  if(relay)for(const fn of [js,run])assert.ok(await fn("!window.peerjs&&$('roomPath').textContent==='Реле osu!wave'"))
  await check(run,"!$('roomVerify').hidden")
  assert.ok(await js("$('roomMember').textContent.includes('GuestTest (#22)')"))
  assert.ok(await run("$('roomMember').textContent.includes('HostTest (#21)')"))
  assert.equal(await js("$('roomDigits').textContent"),await run("$('roomDigits').textContent"))
  assert.ok(await run("!roomSession.following()&&audio.paused"))
  await js("$('roomAdmit').click();$('roomHide').click();audio.currentTime=5;start()")
  await check(run,"$('roomStatus').textContent==='Слушаете вместе'&&$('roomProgress').value>0")
  await check(run,"roomAudio.some(el=>!el.paused&&el.currentTime>=5)")
  assert.ok(!presence.at(-1)?.room)
  const gap=Math.abs(await js('audio.currentTime')-await run("roomAudio.find(el=>!el.paused).currentTime"))
  assert.ok(gap<.5,'playback gap '+gap)
  console.log('Initial playback gap on one host, seconds',gap.toFixed(3))
  if(relay&&!offline){
    for(const fn of [js,run]){
      assert.equal(await fn("testSockets[0].url"),'wss://connect.osuwave.app/api/room')
      assert.ok(await fn("testPackets.length>1&&testPackets.every(p=>!p.includes('ow2-')&&!p.includes('file:')&&!p.includes('Song '))"))
    }
    await run("testSockets[0].close()")
    await check(run,"testSockets.length>1&&testSockets.at(-1).readyState===1")
    await delay(350)
    console.log('PASS · relay rejoined after forced socket loss')
  }
  await capture(guest,'live')
  assert.ok(await run("$('roomSkip').hidden"))
  await js("$('roomAllowSkip').click()")
  await check(run,"!$('roomSkip').hidden")
  await js("$('roomAllowSkip').click()")
  await check(run,"$('roomSkip').hidden")
  assert.ok(await run("$('roomQueue').hidden&&!$('roomNext').textContent"))
  await js(`(()=>{
    for(const id of [2,3,4,5,6]){
      const row=document.createElement('div')
      queuePanel.attach(row,all.find(t=>t.setId===id))
      row.querySelector('button').click()
      $('queueLast').click()
    }
  })()`)
  await check(run,"!$('roomQueue').hidden&&$('roomSongs').children.length===4")
  assert.equal(await run("$('roomSongs').querySelector('b').textContent"),'Song 1')
  assert.equal(await run("$('roomSongs').querySelectorAll('button').length"),1)
  await run("$('roomSongs').querySelector('button').click();$('roomMore').click()")
  await check(run,"$('roomSongs').children.length===1&&$('roomSongs').textContent.includes('Song 5')")
  assert.deepEqual(mapRequests,[['set',2]])
  await run("$('roomPrev').click()")
  await check(run,"$('roomSongs').children.length===4")
  await capture(guest,'queue')
  await js("lineup.move(1,0);saveOrder()")
  await check(run,"$('roomSongs').querySelector('b').textContent==='Song 2'")
  await js("lineup.clear();saveOrder()")
  await check(run,"$('roomQueue').hidden&&!$('roomNext').textContent&&!$('roomSongs').children.length")
  console.log('PASS · manual room queue, paging, missing map link, reorder and clearing')
  // Both roles can dismiss the dialog without leaving or pausing the room.
  await js("$('roomBadge').click();$('roomClose').click()")
  await run("$('roomClose').click()")
  await delay(240)
  for(const fn of [js,run]){
    assert.ok(await fn("!$('room').open&&$('roomBadge').offsetWidth>0&&$('roomBadge').textContent.includes('Listening Room')&&$('openRoom').classList.contains('inRoom')&&!$('roomBadge').closest('header')"))
    assert.ok(await fn("document.querySelector('header').scrollWidth<=innerWidth"))
  }
  assert.ok(await run("roomSession.following()&&roomAudio.some(el=>!el.paused)"))
  assert.ok(await run("$('roomBadge').title.includes('Song 0')&&!!$('play').querySelector('[data-shape=pause]')"))
  for(const width of [820,925,980]){
    win.setSize(width,660)
    await check(run,"innerWidth==="+width)
    assert.ok(await run("document.querySelector('header').scrollWidth<=innerWidth&&$('roomBadge').offsetWidth>0"),'Room header at '+width)
  }
  await capture(guest,'badge')
  await js("audio.pause();audio.currentTime=10;setSpeed('dt');$('toneUp').click()")
  await check(run,"$('roomStatus').textContent==='Ведущий на паузе'&&$('roomSpeed').textContent.includes('1.5×')&&$('roomSpeed').textContent.includes('+1')&&Math.abs($('roomProgress').value-1/3)<.03")
  await check(run,"roomAudio.some(el=>el.paused&&Math.abs(el.currentTime-10)<.1&&el.playbackRate===1.5)")
  await check(run,"!!$('play').querySelector('[data-shape=play]')")
  await run("$('roomBadge').click()")
  assert.ok(await run("$('room').open&&!$('roomActions').hidden&&$('roomLeave').offsetWidth>0"))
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
  await js("select(lineup.start([1,2,3,4,5,6,7].map(id=>all.find(t=>t.setId===id)),all.find(t=>t.setId===5),{kind:'playlist',name:'Room demo'}),true)")
  await check(run,"$('roomRange').textContent==='1–4 / 7'&&$('roomTitle').textContent==='Song 4'")
  await run("startList(all,all.find(t=>t.setId===3))")
  await delay(600)
  assert.equal(await js("current.setId"),5)
  await run("$('roomMore').click()")
  await check(run,"$('roomRange').textContent==='5–7 / 7'&&$('roomSongs').textContent.includes('Song 6')")
  await run("$('roomPrev').click()")
  await js("$('roomAllowSkip').click()")
  await check(run,"$('roomRange').textContent==='1–4 / 7'&&!!$('roomSongs').firstChild.querySelector('button')")
  await run("$('roomSongs').firstChild.querySelector('button').click()")
  await check(js,"current.setId===1&&!audio.paused&&lineup.roomTracks().length===7")
  await check(run,"roomAudio.some(el=>!el.paused&&el.src.endsWith('#0'))")
  await delay(550)
  await run("$('roomSongs').children[1].querySelector('button').click()")
  await check(js,"current.setId===2&&!audio.paused")
  await check(run,"roomAudio.some(el=>!el.paused&&el.currentTime>0&&el.src.includes('/RoomAudio/'))")
  await delay(550)
  await run("$('roomClose').click();$('query').value='Song 2';$('query').dispatchEvent(new Event('input'))")
  await check(run,"Array.from(rows.children).some(row=>visible[row.dataset.index]?.setId===3)")
  await run("Array.from(rows.children).find(row=>visible[row.dataset.index]?.setId===3).click()")
  await check(js,"current.setId===3&&!audio.paused")
  await check(run,"roomAudio.some(el=>!el.paused&&el.src.endsWith('#2'))")
  await delay(550)
  await run("startList([],{setId:9001,mapId:9001})")
  await check(js,"current.setId===9001&&!audio.paused&&audio.currentTime>0&&audio.src.includes('/RoomAudio/')")
  await check(run,"$('roomTitle').textContent==='Guest song'&&roomAudio.some(el=>!el.paused&&el.src.includes('/RoomAudio/'))")
  await js("$('roomAllowSkip').click()")
  await check(run,"$('roomSkip').hidden")
  await run("startList(all,all.find(t=>t.setId===6))")
  await delay(650)
  assert.equal(await js("current.setId"),9001)
  console.log('PASS · full playlist, guest selection, mirror playback and permission revocation')
  await run("$('roomBadge').click();$('roomLeave').click()")
  await check(run,"!roomSession.following()&&!$('roomEntry').hidden")
  await check(js,"!roomSession.hosting()&&$('roomBadge').hidden")
  assert.ok(await js("!$('roomAllowSkip').checked&&$('roomShareControl').hidden"))
  assert.ok(await run("$('roomBadge').hidden&&roomAudio.every(el=>el.paused)"))
  assert.deepEqual(await run("[current.audio,localStorage.waveQueue,localStorage.speed]"),original)
  assert.ok(await run('audio.paused'))
  assert.deepEqual(errors,[])
  console.log('PASS ·',offline?'local relay':relay?'WSS relay':'PeerJS / WebRTC','approval, pause, seek, speed, pitch, missing track, return, local volume, queue and exit')
  win.destroy()
}
