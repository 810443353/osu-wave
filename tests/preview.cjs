// Optional UI test. Run with Electron from the project root.
// Uses a temporary profile, muted audio, no external requests and no Discord client.
const {app,BrowserWindow,session,ipcMain}=require('electron')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const temp=fs.mkdtempSync(path.join(app.getPath('temp'),'wave-ui-'))
app.setPath('userData',temp)
app.disableHardwareAcceleration()
const local=process.argv.includes('--local-library')
const resources=process.platform==='darwin'?'osu!wave.app/Contents/Resources':'resources'
const source=path.resolve(process.argv.includes('--packed')?'dist/osu-wave/'+resources+'/app/src':'src')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function demo(){
  const rate=8000,bytes=rate*30
  const file=Buffer.alloc(44+bytes,128)
  file.write('RIFF',0);file.writeUInt32LE(bytes+36,4);file.write('WAVEfmt ',8)
  file.writeUInt32LE(16,16);file.writeUInt16LE(1,20);file.writeUInt16LE(1,22)
  file.writeUInt32LE(rate,24);file.writeUInt32LE(rate,28)
  file.writeUInt16LE(1,32);file.writeUInt16LE(8,34);file.write('data',36);file.writeUInt32LE(bytes,40)
  const url=path.join(temp,'test.wav')
  fs.writeFileSync(url,file)
  return Array.from({length:8500},(_,i)=>({source:'lazer',audio:pathToFileURL(url).href+'#'+i,
    title:'Song '+i,artist:'Test',mapId:i+1,setId:i+1,added:9000-i}))
}
async function run(){
  const cache=local&&JSON.parse(fs.readFileSync(path.join(app.getPath('appData'),'beatloop','library-v1.json'),'utf8'))
  const tracks=local?cache.tracks.flat().map(({assets,...t})=>t):demo()
  if(!local){
    tracks[0].titleUnicode='星'
    tracks[0].artistUnicode='夢'
  }
  if(local){
    const titles=['absolute','down','The World Stands Frozen','A Capriccio in Blue','Industrial Nation','Humble Mumble','Stark Raving Mad','Odyssi-S']
    for(const t of tracks){
      const n=titles.findIndex(name=>t.title.startsWith(name))
      if(n>=0)t.added=1e14-n
    }
  }
  const sourceInfo=[{root:'osu!/Songs',type:'stable',tracks:50,maps:182},
    {root:'osu/files',type:'lazer',tracks:8450,maps:30000},
    {root:'osu!wave/OWC',type:'osu!wave',tracks:1,maps:1,managed:true}]
  ipcMain.handle('library',()=>({tracks,sourceInfo,roots:[],collections:[],errors:[]}))
  let registered={}
  ipcMain.handle('setup',(_,lang,bindings)=>{
    registered=bindings
    return Object.keys(bindings).filter(id=>bindings[id]==='F22')
  })
  ipcMain.handle('backup-v2',(_event,data)=>{
    require(path.join(source,'backup.cjs')).saveBackup(temp,data,['Songs'])
    return true
  })
  for(const name of ['identity','updates','story'])ipcMain.handle(name,()=>null)
  session.defaultSession.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(_,done)=>done({cancel:true}))
  const win=new BrowserWindow({width:1160,height:760,frame:false,show:false,
    webPreferences:{sandbox:true,backgroundThrottling:false,preload:path.join(source,'preload.cjs')}})
  const wc=win.webContents
  wc.setAudioMuted(true)
  const errors=[]
  wc.on('console-message',entry=>{
    if(entry.level==='error'){errors.push(entry.message);console.error(entry.message)}
  })
  const js=code=>wc.executeJavaScript(code,true)
  async function until(code){
    for(let i=0;i<80;i++){
      if(await js(code))return
      await delay(80)
    }
    throw Error('Timed out waiting for '+code+' · '+await js("$('toast').textContent"))
  }
  async function capture(name){
    if(!local)return
    fs.mkdirSync(path.resolve('Архив'),{recursive:true})
    await wc.capturePage()
    await delay(800)
    fs.writeFileSync(path.resolve('Архив','osu-wave-v2-'+name+'.png'),(await wc.capturePage()).toPNG())
  }
  async function load(){
    await win.loadFile(path.join(source,'index.html'))
    await until("typeof current!=='undefined'&&!busy&&audio.readyState>=1&&rows.children.length>0")
  }
  await load()
  assert.equal(await js("language()"),'en')
  console.log('Library',await js('all.length'))
  if(local)assert.equal(await js("all.filter(t=>t.title==='down'&&t.artist==='yax03').length"),1)
  await js("rows.firstChild.click()")
  await until("!audio.paused&&audio.readyState>=2")
  await js("audio.pause();audio.currentTime=16;$('lang').value='ru';$('lang').onchange()")
  await until('!audio.seeking')
  await js("audio.pause();$('speedToggle').click()")
  await until("$('speedMenu').matches(':popover-open')")
  await js("$('dc').click()")
  assert.ok(await js("audio.playbackRate===.75&&!audio.preservesPitch&&speed==='dc'"))
  await js("$('nightRate').click()")
  assert.ok(await js("audio.playbackRate===1.5&&!audio.preservesPitch&&speed==='nc'"))
  await js("$('keepPitch').click();$('rateNumber').value='1,38';$('rateNumber').onchange()")
  assert.ok(await js("audio.playbackRate===1.38&&audio.preservesPitch&&$('miniSpeed').textContent==='1.38×'"))
  await capture('speed')
  await js("$('speedMenu').hidePopover();$('outputToggle').click()")
  await until("$('outputMenu').matches(':popover-open')&&$('outputs').children.length>=1")
  await capture('output')
  await js("$('outputMenu').hidePopover();$('repeat').click()")
  assert.ok(await js("audio.loop&&$('abControls').hidden&&!$('enableAB').checked"))
  await js("$('speedToggle').click();$('enableAB').click()")
  assert.ok(await js("!$('abControls').hidden&&!$('speedMenu').matches(':popover-open')&&!segment.active()"))
  await js("$('abToggle').click();audio.currentTime=22")
  await until('!audio.seeking')
  await js("$('abToggle').click();$('rateSlider').value=111;$('rateSlider').oninput({target:$('rateSlider')});start()")
  await until('segment.active()&&!audio.loop&&!audio.paused&&!audio.seeking&&audio.currentTime>=16&&audio.currentTime<22')
  assert.ok(await js("audio.playbackRate===1.11&&$('markA').valueAsNumber===16"))
  await capture('loop')
  await js("$('markB').value=20;$('markB').dispatchEvent(new Event('input'));audio.currentTime=19.88")
  await until('!audio.seeking&&audio.currentTime>=16&&audio.currentTime<18')
  await js("$('abClear').click()")
  assert.ok(await js("!segment.active()&&audio.loop&&$('abRegion').hidden&&$('abControls').hidden&&!$('enableAB').checked"))
  await js("$('repeat').click();$('nm').click()")
  assert.ok(await js('audio.playbackRate===1&&audio.preservesPitch&&!audio.loop'))
  await js("$('settings').click()")
  assert.equal(await js("$('roots').querySelectorAll('button').length"),2)
  await js("$('originalTitles').click()")
  if(!local){
    assert.ok(await js("$('title').textContent==='星'&&$('artist').textContent==='Test'&&!audio.paused&&audio.currentTime>=16"))
    await js("$('originalArtists').click()")
    assert.equal(await js("$('artist').textContent"),'夢')
  }
  await js("$('folders').close()")
  await js("$('queueToggle').click()")
  assert.ok(await js("!$('queuePane').hidden&&$('browsePane').hidden&&lineup.remaining()>8000&&$('queueList').querySelectorAll('.queueItem').length<20"))
  await capture('queue')
  await js("$('queueBack').click(); $('query').value="+JSON.stringify(local?'a':'song')+";$('query').oninput();list.scrollTop=604;viewport()")
  await delay(90)
  const saved=await js("[$('query').value,list.scrollTop,filter]")
  const first=await js("rows.children[4].track.audio")
  await js("rows.children[4].querySelector('.songMenu').click()")
  await capture('menu')
  await js("$('queueFirst').click();$('queueToggle').click()")
  assert.equal(await js("lineup.at(0).audio"),first)
  await js("load('auto')")
  await until('!busy')
  assert.equal(await js("lineup.at(0).audio"),first)
  await js("document.querySelector('.queueGrip').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'}))")
  assert.equal(await js('lineup.at(1).audio'),first)
  await js("document.querySelector('.queueItem button:last-child').click()")
  assert.equal(await js('lineup.at(0).audio'),first)
  await js("$('queueBack').click()")
  assert.deepEqual(await js("[$('query').value,list.scrollTop,filter]"),saved)
  await js("audio.pause();audio.currentTime=16")
  await js("$('miniPin').click()")
  assert.equal(await js("$('miniPinned').checked"),false)
  await until("!audio.seeking&&Math.abs(JSON.parse(localStorage.wavePosition).time-16)<.2")
  await js("setSpeed('custom')")
  const before=await js('[current.audio,lineup.remaining(),lineup.at(0).audio]')
  await load()
  await until('!audio.seeking&&Math.abs(audio.currentTime-16)<.2')
  assert.ok(await js("audio.paused&&language()==='ru'"))
  assert.ok(await js("speed==='custom'&&audio.playbackRate===1.11&&audio.preservesPitch&&$('abControls').hidden"))
  assert.equal(await js("$('miniPin').getAttribute('aria-pressed')"),'false')
  win.setSize(420,150)
  await until("innerWidth===420")
  assert.ok(await js("document.elementFromPoint(16,16)?.closest('button')?.id==='miniPin'"))
  assert.ok(await js("$('miniSpeed').textContent==='1.11×'&&!$('abControls').offsetWidth"))
  await capture('mini')
  win.setSize(1160,760)
  await until("innerWidth===1160")
  assert.deepEqual(await js('[current.audio,lineup.remaining(),lineup.at(0).audio]'),before)
  await js("$('nm').click();$('speedToggle').click();$('enableAB').click();$('abToggle').click();audio.currentTime=20")
  await until('!audio.seeking')
  await js("$('abToggle').click()")
  assert.ok(await js("segment.active()"))
  await js("$('queueToggle').click();$('next').click()")
  assert.ok(await js("!segment.active()&&$('abRegion').hidden&&$('abControls').hidden&&!$('enableAB').checked"))
  assert.equal(await js('current.audio'),first)
  await js("$('queueClear').click()")
  assert.ok(await js("!$('queueEmpty').hidden&&!lineup.remaining()"))
  await js("$('queueBrowse').click();rows.children[2].querySelector('.songMenu').click();$('queueLast').click()")
  assert.equal(await js("lineup.remaining()"),1)
  // Test events are confined to this renderer. They never reach the host keyboard.
  await js("startList(all,all[0]);window.demoKeys=localStorage.keys;window.testPress=(code,key=code)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{code,key,bubbles:true,cancelable:true}));void 0")
  await js("testPress('PageUp');testPress('PageDown')")
  assert.ok(await js('current===all[0]'))
  await js("testPress('PageUp','MediaTrackNext');handleMedia('MediaNextTrack','session','nexttrack')")
  assert.ok(await js('current===all[1]'))
  await js("testPress('MediaTrackPrevious')")
  assert.ok(await js('current===all[0]&&demoKeys===localStorage.keys'))
  await js("handleMedia('MediaPlayPause','session','pause')")
  assert.ok(await js('audio.paused'))
  await js("handleMedia('MediaPlayPause','session','play')")
  await until('!audio.paused&&audio.readyState>=2')
  await js("audio.currentTime=12;handleMedia('MediaStop','session','stop')")
  await until('audio.paused&&audio.currentTime<.1')
  await js("$('preferences').showModal();$('keyTab').click();$('mediaHelp').open=true")
  await delay(120)
  assert.deepEqual(registered,{})
  const beforeTest=await js('current.audio')
  await js("testPress('PageUp')")
  assert.equal(await js("$('mediaTest').textContent"),'Page Up')
  await js("testPress('KeyL','MediaTrackNext');handleMedia('MediaPreviousTrack','session','previoustrack');testPress('KeyL','MediaTrackNext')")
  assert.ok(await js("$('mediaTest').textContent.startsWith('Next Track')"))
  assert.equal(await js('current.audio'),beforeTest)
  assert.ok(await js("audio.paused&&demoKeys===localStorage.keys"))
  await js("$('toast').hidden=true")
  await capture('fn')
  await js("$('mediaHelp').open=false")
  await delay(120)
  assert.equal(registered.next,'Ctrl+Alt+Right')
  await js("document.querySelector('[data-key=dt]').click()")
  await delay(100)
  await js("testPress('MediaTrackNext')")
  assert.ok(await js("demoKeys===localStorage.keys&&$('keyHint').textContent.includes('системой')"))
  await js("$('preferences').close()")
  win.setSize(820,550)
  await until("innerWidth===820")
  await js("$('lang').value='ja';$('lang').onchange();$('queueToggle').click();$('toast').hidden=true;setSpeed('custom')")
  assert.ok(await js("document.querySelector('.tools').scrollWidth<=document.querySelector('.tools').clientWidth+1"))
  await capture('small')
  if(local){
    for(const width of [820,940,981,1040,1101,1160]){
      win.setSize(width,620)
      await until('innerWidth==='+width)
      await js("$('rateNumber').value='1.38';$('rateNumber').onchange()")
      const overflow=await js("document.querySelector('.tools').scrollWidth-document.querySelector('.tools').clientWidth")
      assert.ok(overflow<=1,'Toolbar overflow at '+width+'px by '+overflow+'px')
    }
  }
  await js("$('nm').click()")
  await until("document.documentElement.scrollWidth<=innerWidth&&$('queueList').clientHeight>100")
  // Simulate an existing profile with one navigation key and a conflicting media key.
  await js("localStorage.removeItem('waveBackupV2');localStorage.keys=JSON.stringify({...shortcuts.defaults,prev:'PageDown',dt:'MediaNextTrack'});localStorage.favorites='[123]';localStorage.playlists='[]'")
  await load()
  await until("localStorage.waveBackupV2==='1'")
  const backup=JSON.parse(fs.readFileSync(path.join(temp,'before-v2.json'),'utf8'))
  assert.equal(backup.settings.favorites,'[123]')
  assert.equal(JSON.parse(backup.settings.keys).dt,'MediaNextTrack')
  assert.ok(await js("!$('reservedWarning').hidden&&JSON.parse(localStorage.keys).dt==='MediaNextTrack'"))
  assert.equal(registered.dt,undefined)
  assert.equal(registered.prev,'PageDown')
  await js("startList(all,all[0]);handleMedia('MediaNextTrack','session','nexttrack')")
  assert.ok(await js("current===all[1]&&speed==='nm'"))
  await js("$('mediaKeys').click()")
  await delay(120)
  assert.equal(registered.dt,'MediaNextTrack')
  assert.equal(registered.prev,'PageDown')
  assert.equal(await js("localStorage.favorites"),'[123]')
  await js("$('preferences').showModal();$('keyTab').click();document.querySelector('[data-key=prev]').click()")
  await delay(120)
  await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'F22',key:'F22',bubbles:true,cancelable:true}))")
  await until("document.querySelector('[data-key=prev]').textContent==='Page Down'&&JSON.parse(localStorage.keys).prev==='PageDown'")
  assert.equal(registered.prev,'PageDown')
  assert.deepEqual(errors,[])
  console.log('PASS · muted playback, speed, A–B loop, outputs, queue, search, restore, languages, small window, Fn and media controls')
}
setTimeout(()=>app.exit(2),45000)
app.whenReady().then(run).then(()=>app.exit(0),err=>{console.error(err);app.exit(1)})
