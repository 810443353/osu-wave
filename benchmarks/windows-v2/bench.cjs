// Explicit, local Windows benchmark using the packaged main and renderer code.
// Run with node_modules/.bin/electron.cmd benchmarks/windows-v2/bench.cjs --local
const {app,BrowserWindow,screen}=require('electron')
const {join,resolve}=require('node:path')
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
fs.writeFileSync(join(temp,'folders.json'),JSON.stringify(JSON.parse(fs.readFileSync(cache,'utf8')).roots))
async function run(win){
  const wc=win.webContents
  wc.setAudioMuted(true)
  win.hide()
  const js=code=>wc.executeJavaScript(code,true)
  await once(wc,'did-finish-load')
  for(let n=0;n<150&&await js('busy||!all.length');n++)await delay(400)
  const set=813569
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
  const capsule=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/pill.html'))
  if(capsule&&!capsule.isVisible()&&process.argv.includes('--show-capsule')){
    const area=screen.getPrimaryDisplay().workArea
    capsule.setIgnoreMouseEvents(true)
    capsule.setPosition(area.x+12,area.y+12)
    capsule.setAlwaysOnTop(true)
    capsule.showInactive()
    console.log('Test capsule placed separately because taskbar is covered')
  }
  const check=async()=>{
    assert.ok(!win.isVisible(),'Main window must be hidden')
    assert.ok(wc.isAudioMuted(),'Output must be muted')
    const pill=BrowserWindow.getAllWindows().find(w=>w.webContents.getURL().endsWith('/pill.html'))
    console.log('Capsule, visible, playback, seconds',!!pill,pill?.isVisible(),await js("[!audio.paused,Math.round(audio.currentTime)]"))
    assert.ok(pill&&pill.isVisible(),'Capsule must be visible')
    assert.ok(await pill.webContents.executeJavaScript("document.querySelector('#barMini i').getAnimations().length===0"))
    assert.ok(await js('!audio.paused&&current.setId==='+set))
    return js('audio.currentTime')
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
setTimeout(()=>app.exit(2),165000)
require(join(root,'main.cjs'))
