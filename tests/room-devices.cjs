// Use disposable Room86 (5586) and Tab86 (5584) AVDs. Clears their Preview app data.
// Set WAVE_TEST_ADB to adb, WAVE_FIXTURE_B to the no-video archive of set 320118.
// node mobile/android/build.cjs --smoke --room-devices
// electron tests/room-devices.cjs --build-88 [--mobile-pair [--phone-host] [--manual]]
// The mobile-pair case contacts the public mirror for a real missing map. No real account,
// public room or cloud catalog. Only the local relay address and test users
// differ from the packaged clients. No simulated players or transport.
// Pass --live-room to both commands to use the production relay, with --stable
// and --build-N to test an unpacked release. Use --pc-tablet for PC + tablet.
const {app}=require('electron')
const fs=require('node:fs'),path=require('node:path'),net=require('node:net')
const {execFileSync,spawn}=require('node:child_process')
const assert=require('node:assert/strict')
const delay=ms=>new Promise(r=>setTimeout(r,ms))
const report=path.resolve('dist/device-rooms')
fs.mkdirSync(report,{recursive:true})
const folder=fs.mkdtempSync(path.join(app.getPath('temp'),'wave-room-test-'))
app.setPath('userData',folder)
app.commandLine.appendSwitch('mute-audio')
const adb=process.env.WAVE_TEST_ADB
const serial={phone:'emulator-5586',tablet:'emulator-5584'}
const apk='com.tohrumeow.osuwave.preview'
const cmd=(s,...args)=>execFileSync(adb,['-s',serial[s],...args],{windowsHide:true,encoding:'utf8'}).trim()
const live=process.argv.includes('--live-room')
const testApk=live?'mobile/android/out/devices-live.apk':'mobile/android/out/devices.apk'
const guest=process.argv.includes('--pc-tablet')?'tablet':'phone'
const ports=live?['tcp:37820']:['tcp:37820','tcp:37821']
if(live){
  const zip=require('node:child_process').execFileSync
  for(const name of ['room.html','room-relay.js']){
    const data=zip('tar.exe',['-xOf',testApk,'assets/'+name],{encoding:'utf8',windowsHide:true})
    assert.ok(data.includes('wss://connect.osuwave.app/api/room')&&!data.includes('37821'))
  }
  if(!process.argv.includes('--local-mixer'))console.log('Production relay wss://connect.osuwave.app/api/room, test accounts only')
}else require('../gateway/relay.cjs').relay().listen(37821,'127.0.0.1')
const clients=new Map()
const sockets=net.createServer(socket=>{
  let role
  socket.on('error',()=>{})
  const lines=require('node:readline').createInterface({input:socket})[Symbol.asyncIterator]()
  ;(async()=>{
    role=(await lines.next()).value
    if(!Object.hasOwn(serial,role)||clients.has(role))return socket.destroy()
    clients.set(role,async request=>{
      socket.write(request+'\n')
      const result=(await lines.next()).value
      if(!result||result.startsWith('error '))throw Error(role+' '+request.split(' ')[0]+' '+result)
      return result
    })
  })().catch(console.error)
  socket.on('close',()=>clients.delete(role))
})
sockets.listen(37820,'127.0.0.1')
async function until(fn,label,ms=20000){
  for(const start=Date.now();Date.now()-start<ms;){
    if(await fn())return
    await delay(110)
  }
  throw Error('Timed out: '+label)
}
async function boot(role){
  const id=serial[role]
  assert.equal(cmd(role,'shell','getprop','ro.kernel.qemu'),'1')
  assert.equal(cmd(role,'emu','avd','name').split(/\s/)[0],role==='phone'?'Room86':'Tab86','Use only the disposable test AVDs')
  assert.match(cmd(role,'install','-r',testApk),/Success/)
  assert.match(cmd(role,'shell','pm','clear',apk),/Success/)
  for(const port of ports)cmd(role,'reverse',port,port)
  const child=spawn(adb,['-s',id,'shell','am','instrument','-w','-e','role',role,apk+'/.RoomDevices'],{windowsHide:true})
  child.stdout.on('data',d=>console.log(role,String(d).trim().slice(0,720)))
  child.stderr.on('data',d=>console.log(role,String(d).trim().slice(0,250)))
  await until(()=>clients.has(role),'start '+role,26000)
  return clients.get(role)
}
async function photo(role,name){
  await clients.get(role)('snapshot')
  cmd(role,'pull','/sdcard/Android/data/'+apk+'/files/room-device.jpg',path.join(report,name+'.jpg'))
}
async function compare(a,b,set){
  const settled=[]
  for(let n=0;n<6;n++){
    const t0=Date.now(),[x,y]=await Promise.all([a('time'),b('time')]).then(times=>times.map(Number))
    const delta=Math.abs(x-y)
    console.log('Playing',set,x,y,'ms, delta',delta,'ms, sampling interval',Date.now()-t0,await b('clock'))
    if(n>=3)settled.push({x,y,delta})
    if(n<5)await delay(410)
  }
  assert.ok(settled.every(({x,y,delta})=>x>0&&y>0&&delta<350),'Players out of sync: '+JSON.stringify(settled))
}
const devices=process.argv.includes('--mobile-pair')
async function pc(win){
  const wc=win.webContents
  const js=code=>wc.executeJavaScript(code,true)
  const check=(code)=>until(()=>js(code),code)
  wc.on('console-message',e=>{if(e.level==='error')console.log(String(e.message).split('?')[0].slice(0,125))})
  await require('node:events').once(wc,'did-finish-load')
  await check("typeof current!=='undefined'&&!busy&&all.length===2")
  const phone=await boot(guest)
  console.log('PC guest',guest)
  await js("startList(all,all.find(t=>t.setId===73));$('phoneConnect').click()")
  await check("$('phoneDialog').open&&!$('phoneStart').disabled")
  await js("$('phoneStart').click()")
  try{await check("!$('phoneQR').hidden")}catch(err){
    console.log('Connect',await js("[$('phoneStatus').textContent,$('phoneNetwork').options.length,$('phoneRemember').checked,$('phoneSetup').hidden]"))
    throw err
  }
  const pin=await phone('pair '+await js("$('phoneQR').toDataURL().split(',')[1]"))
  if(!/^\d{6}$/.test(pin))throw Error('Missing pairing code')
  await check("!$('phoneApprove').hidden")
  await js("$('phoneCode').value='"+pin+"';$('phoneCode').oninput();$('phoneAllow').click()")
  await phone('catalog')
  console.log('PASS QR, approval and remote-only library')
  await js("$('phoneDialog').close();startList(all,all.find(t=>t.setId===73))")
  await check('!audio.paused&&audio.readyState>=2&&current.setId===73')
  await js("account.owner=()=>({id:987654322,username:'PCtest'});$('openRoom').click();$('roomDirect').checked=false;$('roomCreate').click()")
  await check("!!$('roomCode').value")
  await phone('join '+await js("$('roomCode').value"))
  await check("!$('roomDecision').hidden&&!$('roomVerify').hidden")
  await js("$('roomAdmit').click()")
  await check('roomSession.hosting()')
  await phone('playing 73')
  await phone('backTest')
  await phone('playing 73')
  await check('roomSession.hosting()&&!audio.paused')
  console.log('PASS guest input, cancelled exit, Back and dialog reopen during playback')
  await phone('hide')
  await phone('missing 74')
  if(!await js("$('roomAllowSkip').checked")){
    await phone('select 74');await delay(1150)
    assert.equal(await js('current.setId'),73)
    console.log('PASS switching denied until host grants permission')
    await js("$('roomAllowSkip').click()")
  }
  await delay(1500)
  await phone('missing 74')
  await phone('select 74')
  await check("current.setId===74&&audio.readyState>=2&&!audio.paused")
  await phone('playing 74')
  const desktop=()=>js("Math.round(audio.currentTime*1000)")
  await compare(desktop,phone,74)
  await photo(guest,'pc-to-'+guest)
  fs.writeFileSync(path.join(report,'host-'+guest+'.png'),(await wc.capturePage()).toPNG())
  await js("audio.pause();audio.currentTime=12")
  await phone('paused')
  await delay(1000)
  await compare(desktop,phone,74)
  await js("start()")
  await phone('playing 74')
  await compare(desktop,phone,74)
  await js("audio.currentTime=41")
  await delay(800)
  await compare(desktop,phone,74)
  await phone('select 73')
  await check("current.setId===73&&!audio.paused")
  await phone('playing 73')
  await compare(desktop,phone,73)
  await phone('end')
  console.log('PASS Windows and Android · missing second track, permission, actual playback, pause, seek and back')
}
function fixture(id,hz=44100){
    const dir=path.join(folder,'stable','Songs',id+' Test')
    fs.mkdirSync(dir,{recursive:true})
    const wave=Buffer.alloc(44+hz*75*2)
    for(let n=0;n<hz*75;n++)wave.writeInt16LE(Math.round(18000*(.6+.4*Math.sin(n/hz*2))*Math.sin(n*(id===73 ? .05 : .07))),44+n*2)
    wave.write('RIFF',0);wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8)
    wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22)
    wave.writeUInt32LE(hz,24);wave.writeUInt32LE(hz*2,28)
    wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(wave.length-44,40)
    fs.writeFileSync(path.join(dir,'test.wav'),wave)
    fs.copyFileSync('src/assets/owc/'+(id===73?'2025':'2024')+'.jpg',path.join(dir,'cover.jpg'))
    fs.writeFileSync(path.join(dir,'fixture.osu'),['osu file format v14','[General]','AudioFilename: test.wav','[Metadata]',
      'Title:'+(id===73?'First':'Second'),'Artist:Test','BeatmapSetID:'+id,'BeatmapID:'+(id+1),'Creator:osu!wave','Version:Demo','[Events]','0,0,"cover.jpg",0,0'].join('\r\n'))
    return dir
}
async function pair(){
  const host=process.argv.includes('--phone-host')?'phone':'tablet',listener=host==='tablet'?'phone':'tablet'
  const [a,b]=await Promise.all([boot(host),boot(listener)])
  const dir=fixture(73,8000),zip=path.join(folder,'73.osz')
  require('../mobile/export-audio.cjs').writeZip(zip,fs.readdirSync(dir).map(name=>[name,fs.readFileSync(path.join(dir,name))]))
  const first=fs.readFileSync(zip).toString('base64')
  const second=fs.readFileSync(process.env.WAVE_FIXTURE_B).toString('base64')
  await Promise.all([a('archive '+first),b('archive '+first)])
  await a('archive '+second)
  const list=JSON.stringify({format:'osu!wave-playlist',version:1,name:'Together',songs:[
    {setId:73,mapId:74,title:'First',artist:'Test'},{setId:320118,mapId:713689,title:'Second',artist:'Test'}]})
  await Promise.all([a('playlist '+list),b('playlist '+list)])
  console.log('Loaded',host,await a('state'),listener,await b('state'))
  if(process.argv.includes('--local-mixer')){
    await b('archive '+second)
    for(const [role,client] of [[host,a],[listener,b]]){
      await client('select 73')
      await client('playing 73')
      for(const [mod,rate] of [['Nightcore',1.5],['Daycore',.75]]){
        await client('effects '+mod)
        await photo(role,role+'-'+mod)
        await client('closeEffects')
        await client('speed '+rate)
        console.log('PASS',role,mod,rate)
      }
      await client('effects bass')
      await photo(role,role+'-mixer')
      await client('closeEffects')
      await photo(role,role+'-controls')
      console.log('PASS',role,await client('bass'))
      await client('select 320118')
      await client('playing 320118')
      await client('speed 0.75')
      console.log('PASS',role,'Daycore after track change,',await client('bass'))
    }
    await b('end');await a('end')
    return
  }
  const manual=process.argv.includes('--manual')
  if(manual)await b('manual')
  const code=await a('start 73')
  await b('join '+code)
  await a('accept')
  await b('playing 73')
  await compare(a,b,73)
  await b('hide')
  await b('missing 320118')
  await delay(1400)
  await b('select 320118')
  await a('playing 320118')
  console.log('PASS guest choice, host switched')
  if(manual){
    await delay(1900)
    await b('missing 320118')
    await b('archive '+second)
    console.log('PASS autoplay disabled, archive imported during playback')
  }
  await b('playing 320118')
  await compare(a,b,320118)
  await Promise.all([photo(host,host+'-host'),photo(listener,listener+'-guest')])
  await a('hide')
  await photo(host,host+'-banner')
  await a('pause')
  await b('paused')
  await a('pause')
  await b('playing 320118')
  const effects=process.argv.includes('--effects')
  if(effects){
    for(const [name,speed] of [['Nightcore',1.5],['Daycore',.75]]){
      await a('effects '+name)
      await photo(host,host+'-'+name)
      await a('closeEffects')
      await Promise.all([a('speed '+speed),b('speed '+speed)])
      console.log('PASS',name,'tempo + pitch on both devices',speed)
    }
    await a('effects bass')
    await photo(host,host+'-mixer')
    console.log('PASS',await a('bass'))
    await a('closeEffects')
  }
  await b('select 73')
  await Promise.all([a('playing 73'),b('playing 73')])
  await compare(a,b,73)
  if(effects){
    await Promise.all([a('speed 0.75'),b('speed 0.75')])
    console.log('PASS Daycore after track change,',await a('bass'))
  }
  await b('end');await a('end')
  console.log('PASS '+host+' host / '+listener+' guest · playback, missing map, pause, return')
}
async function finish(error){
  if(error)console.error(error.stack)
  await delay(500)
  for(const role of (devices?['phone','tablet']:[guest])){
    for(const port of ports)try{cmd(role,'reverse','--remove',port)}catch{}
  }
  app.exit(error?1:0)
}
setTimeout(()=>finish(Error('Run expired')),155000)
if(devices)app.whenReady().then(pair).then(()=>finish(),finish)
else{
  const suffix=process.argv.find(s=>/^--build-\d+$/.test(s)).slice(8)
  const root=path.join(folder,'app')
  const base=process.argv.includes('--stable')?'dist/osu-wave-':'dist/osu-wave-connect-preview19-'
  fs.cpSync(path.resolve(base+suffix+'/resources/app'),root,{recursive:true})
  for(const file of ['index.html','room-relay.js']){
    const f=path.join(root,'src',file)
    const src=fs.readFileSync(f,'utf8')
    if(live)assert.ok(src.includes('wss://connect.osuwave.app/api/room')&&!src.includes('37821'))
    else fs.writeFileSync(f,src.replace('wss://connect.osuwave.app/api/room','ws://127.0.0.1:37821/api/room'))
  }
  for(const id of [73,74])fixture(id)
  const entries=[73,74].flatMap(id=>{
    const bytes=fs.readFileSync(path.join(folder,'stable','Songs',id+' Test','fixture.osu'))
    const key=require('node:crypto').createHash('md5').update(bytes).digest('hex')
    return [Buffer.from([11,32]),Buffer.from(key),Buffer.from([11,11]),Buffer.from('fixture.osu')]
  })
  fs.writeFileSync(path.join(folder,'stable','osu!.db'),Buffer.concat(entries))
  fs.writeFileSync(path.join(folder,'folders.json'),JSON.stringify([path.join(folder,'stable')]))
  app.once('browser-window-created',(_,win)=>pc(win).then(()=>finish(),finish))
  require(path.join(root,'src','main.cjs'))
}
