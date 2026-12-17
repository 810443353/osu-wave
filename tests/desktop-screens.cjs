// Exercise the packaged main process, scanner, preload and UI on the native runner.
// Only the profile and ten input beatmaps are fixtures. No UI or IPC mocks.
const {app}=require('electron')
const {once}=require('node:events')
const {createHash}=require('node:crypto')
const {join,resolve}=require('node:path')
const {fileURLToPath}=require('node:url')
const fs=require('node:fs')
const os=require('node:os')
const assert=require('node:assert/strict')
const delay=ms=>new Promise(done=>setTimeout(done,ms))
const folder=fs.mkdtempSync(join(app.getPath('temp'),'wave-os-check-'))
app.setPath('userData',folder)
app.commandLine.appendSwitch('mute-audio')
const root=resolve('dist','osu-wave',process.platform==='darwin'?'osu!wave.app/Contents/Resources':'resources','app')
const output=resolve('dist','desktop-screens')
fs.mkdirSync(output,{recursive:true})
const prefix=process.platform+'-'+process.arch
const report={platform:process.platform,arch:process.arch,osRelease:os.release(),version:os.version(),
  electron:process.versions.electron,commit:process.env.GITHUB_SHA||'local',screens:[]}

function library(){
  const songs=join(folder,'stable','Songs')
  const rows=Array.from({length:10},()=>({}))
  const wave=Buffer.alloc(44+8000*30,128)
  wave.write('RIFF',0);wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8)
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22)
  wave.writeUInt32LE(8000,24);wave.writeUInt32LE(8000,28)
  wave.writeUInt16LE(1,32);wave.writeUInt16LE(8,34);wave.write('data',36);wave.writeUInt32LE(wave.length-44,40)
  const file=join(folder,'test.wav')
  fs.writeFileSync(file,wave)
  require('./screens.cjs').prepare(rows,folder)
  for(const [i,t] of rows.entries()){
    const dir=join(songs,String(i))
    fs.mkdirSync(dir,{recursive:true})
    fs.copyFileSync(file,join(dir,'audio.wav'))
    fs.copyFileSync(fileURLToPath(t.cover),join(dir,'art.svg'))
    fs.writeFileSync(join(dir,'demo.osu'),['osu file format v14','[General]','AudioFilename: audio.wav',
      '[Metadata]','Title:'+t.title,'Artist:'+t.artist,'Creator:osu!wave','Version:Demo',
      '[Events]','0,0,"art.svg",0,0'].join('\r\n'))
  }
  fs.writeFileSync(join(folder,'folders.json'),JSON.stringify([join(folder,'stable')]))
}

async function run(win){
  const wc=win.webContents
  wc.setAudioMuted(true)
  const js=code=>wc.executeJavaScript(code,true)
  async function until(code){
    for(let i=0;i<140;i++){
      if(await js(code))return
      await delay(100)
    }
    throw Error('Timed out waiting for '+code)
  }
  async function capture(name){
    await js('document.fonts.ready.then(()=>true)')
    await delay(650)
    const shot=await wc.capturePage()
    assert.ok(!shot.isEmpty())
    const {width,height}=shot.getSize()
    assert.ok(width>=800&&height>=520)
    const bytes=shot.toPNG()
    assert.ok(bytes.length>20000,'Empty capture')
    const file=prefix+'-'+name+'.png'
    fs.writeFileSync(join(output,file),bytes)
    report.screens.push({file,width,height,sha256:createHash('sha256').update(bytes).digest('hex')})
    console.log('Captured',file,width,height)
  }
  await once(wc,'did-finish-load')
  await until("typeof current!=='undefined'&&!busy&&all.length===10&&rows.children.length>0")
  await js("$('lang').value='ru';$('lang').onchange();startList(all,all.find(t=>t.title==='After the Last Train'))")
  await until("language()==='ru'&&!audio.paused&&audio.readyState>=2&&$('image').naturalWidth>0")
  await js("audio.currentTime=10;$('like').click()")
  await until("!audio.seeking&&audio.currentTime>10.2&&$('toast').hidden")
  assert.equal(await js("document.querySelector('dialog[open]')===null&&document.documentElement.scrollWidth<=innerWidth"),true)
  await capture('library')
  await js("$('theaterOpen').click()")
  await until("$('sceneView').open&&$('theaterCover').naturalWidth>0&&$('theaterRoot').dataset.mode==='cover'")
  await capture('player')
  await js("$('theaterClose').click();$('appearance').click()")
  await until("$('preferences').open")
  await capture('settings')
  assert.ok(await js("!audio.paused&&audio.currentTime>11"))
  fs.writeFileSync(join(output,prefix+'.json'),JSON.stringify(report,null,2))
  console.log('PASS',report.platform,report.arch,report.version)
}
library()
app.once('browser-window-created',(_,win)=>{
  run(win).then(()=>app.quit(),err=>{console.error(err);app.exit(1)})
})
setTimeout(()=>app.exit(2),65000)
require(join(root,'src','main.cjs'))
