// Explicit, local Windows benchmark using the packaged main and renderer code.
// Run with node_modules/.bin/electron.cmd benchmarks/windows-v2/bench.cjs --local
const {app,BrowserWindow,screen}=require('electron')
const {join,resolve,dirname,basename}=require('node:path')
const {fileURLToPath}=require('node:url')
const fs=require('node:fs')
const {spawn}=require('node:child_process')
const {once}=require('node:events')
const assert=require('node:assert/strict')
const delay=n=>new Promise(resolve=>setTimeout(resolve,n))
if(!process.argv.includes('--local')||process.platform!=='win32')throw Error('Requires --local on Windows')
const root=resolve('dist','osu-wave','resources','app','src')
const temp=fs.mkdtempSync(join(app.getPath('temp'),'wave-rc-bench-'))
app.setPath('userData',temp)
app.commandLine.appendSwitch('mute-audio')
const cache=join(app.getPath('appData'),'beatloop','library-v1.json')
const set=813569
function roots(){
  const saved=JSON.parse(fs.readFileSync(cache,'utf8'))
  if(!process.argv.includes('--single-set'))return saved.roots
  const track=saved.tracks.flat().find(t=>t.source==='stable'&&t.setId===set)
  assert.ok(track,'Single-set control requires the stable map')
  // Only the isolated profile is scanned. Leave the installed Songs tree untouched.
  const target=join(temp,'control','Songs','one')
  fs.mkdirSync(target,{recursive:true})
  const originals=[track.map,track.audio,track.cover].filter(Boolean).map(u=>fileURLToPath(u))
  const copies=[]
  app.once('will-quit',()=>{for(const path of copies)fs.unlinkSync(path)})
  for(const path of originals){
    assert.equal(dirname(path),dirname(originals[0]))
    const copy=join(target,basename(path))
    fs.copyFileSync(path,copy,fs.constants.COPYFILE_EXCL)
    copies.push(copy)
  }
  return [join(temp,'control')]
}
fs.writeFileSync(join(temp,'folders.json'),JSON.stringify(roots()))
async function run(win){
  const wc=win.webContents
  wc.setAudioMuted(true)
  win.hide()
  const js=code=>wc.executeJavaScript(code,true)
  await once(wc,'did-finish-load')
  for(let n=0;n<150&&await js('busy||!all.length');n++)await delay(400)
  const songs=await js('all.length')
  console.log('Library tracks',songs)
  if(process.argv.includes('--single-set'))assert.equal(songs,1)
  if(process.argv.includes('--waveforms')){
    // Use an uncached recording in a fresh profile. Count only the extra
    // offline decodes, excluding the media element that plays the music.
    // Isolate waveform work from independent duplicate-recording comparisons.
    await js("audioMatches.pause(true)")
    await delay(3500)
    win.hide()
    for(let i=0;i<50&&!await js("surface.hidden()");i++)await delay(100)
    assert.ok(!win.isVisible()&&await js("surface.hidden()&&!audio.prefs.normalize"))
    await js(`(()=>{
      const t=lastResult.tracks.find(t=>t.setId===${set}&&t.audio?.startsWith('file:'))
      if(!t||!t.title.toLowerCase().includes("sound chimera")||surface.level(t.audio)!=null)
        throw Error('Expected the uncached local Sound Chimera beatmap')
      window.extraDecodes=[]
      const decode=OfflineAudioContext.prototype.decodeAudioData
      OfflineAudioContext.prototype.decodeAudioData=function(bytes,...rest){
        window.extraDecodes.push(bytes.byteLength)
        return decode.call(this,bytes,...rest)
      }
      select(lineup.start([t],t),true)
    })()`)
    await delay(5000)
    const state=await js("[surface.hidden(),!audio.paused,audio.currentTime>2,current.setId==="+set+"]")
    console.log('Hidden, playing, clock advanced, test track',state)
    assert.ok(state.every(Boolean))
    const before=await js("window.extraDecodes.slice()")
    console.log('Extra decoded file bytes in tray',before)
    await js("$('normalize').click()")
    for(let i=0;i<100&&!await js("Number.isFinite(surface.level(audio.src))");i++)await delay(100)
    assert.ok(await js("surface.hidden()&&!audio.paused&&audio.prefs.normalize&&Number.isFinite(surface.level(audio.src))"))
    const after=await js("window.extraDecodes.slice()")
    console.log('Cumulative decoded file bytes with normalization',after)
    assert.equal(after.length,1)
    assert.ok(after[0]>0)
    return
  }
  const started=await js(`(()=>{
    const t=lastResult.tracks.find(t=>t.setId===${set}&&t.audio?.startsWith('file:'))
    if(!t||!t.title.toLowerCase().includes("sound chimera"))return false
    select(lineup.start([t],t),true)
    return true
  })()`)
  assert.ok(started,'This test requires the local Sound Chimera beatmap')
  wc.setAudioMuted(true)
  win.hide()
  await delay(3000)
  if(await js("!audio.paused&&$('bar').getAttribute('aria-pressed')!=='true'"))await js("$('bar').click()")
  await delay(4500)
  // The actual Windows taskbar can be occluded by another full-screen app.
  // Only for this test, show the idle widget separately without taking focus.
  const getPill=()=>BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/pill.html'))
  const observed=new WeakSet()
  let repositions=0
  function showPill(){
    const capsule=getPill()
    if(!capsule||!process.argv.includes('--show-capsule'))return
    if(!observed.has(capsule)){
      observed.add(capsule)
      capsule.on('hide',()=>{
        const hiddenAt=performance.now()
        setImmediate(()=>{
          if(repositions>=10||capsule.isDestroyed()||getPill()!==capsule||capsule.isVisible())return
          showPill()
          console.log('Restored test placement',++repositions,Math.round(performance.now()-hiddenAt),'ms')
        })
      })
    }
    if(capsule.isVisible())return
    const area=screen.getPrimaryDisplay().workArea
    capsule.setIgnoreMouseEvents(true)
    capsule.setPosition(area.x+12,area.y+12)
    capsule.setAlwaysOnTop(true)
    capsule.showInactive()
    console.log('Test capsule placed separately because taskbar is covered')
  }
  showPill()
  const check=async(visible=true)=>{
    assert.ok(!win.isVisible(),'Main window must be hidden')
    assert.ok(wc.isAudioMuted(),'Output must be muted')
    const pill=getPill()
    console.log('Capsule, visible, playback, seconds',!!pill,pill?.isVisible(),await js("[!audio.paused,Math.round(audio.currentTime)]"))
    assert.equal(!!pill,visible)
    if(visible){
      assert.ok(pill.isVisible(),'Capsule must be visible')
      assert.ok(await pill.webContents.executeJavaScript("document.querySelector('#barMini i').getAnimations().length===0"))
    }
    assert.ok(await js('!audio.paused&&current.setId==='+set))
    return js('audio.currentTime')
  }
  if(process.argv.includes('--resident')){
    // Let the GPU and library caches settle before comparing capsule states.
    await delay(95000)
    const batches=[]
    for(const visible of [true,false,false,true]){
      if(!!getPill()!==visible)await js("$('bar').click()")
      await delay(3000)
      if(visible)showPill()
      const start=await check(visible)
      const sampler=spawn('pwsh.exe',['-NoProfile','-File',join(__dirname,'resident.ps1'),
        '-RootId',String(process.pid),'-PlayerId',String(wc.getOSProcessId()),
        '-PillId',String(getPill()?.webContents.getOSProcessId()||0)],{stdio:['ignore','pipe','inherit'],windowsHide:true})
      let data=''
      sampler.stdout.on('data',buf=>{data+=buf})
      const [code]=await once(sampler,'close')
      assert.equal(code,0)
      assert.ok(await check(visible)-start>7)
      const samples=JSON.parse(data)
      assert.equal(samples.length,8)
      batches.push({visible,samples})
      console.log(visible,samples[4])
    }
    fs.mkdirSync('dist/measurements',{recursive:true})
    fs.writeFileSync('dist/measurements/resident-'+Date.now()+'.json',JSON.stringify(batches,null,2))
    console.log('PASS · capsule on/off/off/on, continuous playback')
    return
  }
  const before=await check()
  const proc=spawn('pwsh.exe',['-NoProfile','-File',resolve('scripts/measure-player.ps1'),'-Client','wave',
    '-Harness','-RootId',String(process.pid),'-Warmup','8','-Repeat','3','-Seconds','20'],{stdio:'inherit',windowsHide:true})
  const [status]=await once(proc,'exit')
  assert.equal(status,0)
  assert.ok(await check()-before>65)
  console.log('PASS · muted local recording, tray, capsule, continuous playback')
}
app.once('browser-window-created',(_,win)=>{
  run(win).then(()=>app.quit(),e=>{console.error(e.message);app.exit(1)})
})
setTimeout(()=>app.exit(2),process.argv.includes('--resident')?250000:165000)
require(join(root,'main.cjs'))
