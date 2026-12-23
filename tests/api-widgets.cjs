// Run with Electron after packaging. Use only a temporary profile and synthetic beatmaps.
const {app,clipboard}=require('electron')
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const root=fs.mkdtempSync(path.resolve('dist/widget-run-'))
const packed=path.resolve('dist/osu-wave/resources/app')
app.setPath('userData',root)
app.commandLine.appendSwitch('mute-audio')
let key
clipboard.writeText=text=>{key=text}
for(let i=1;i<=3;i++){
  const folder=path.join(root,'Songs',String(i))
  fs.mkdirSync(folder,{recursive:true})
  const wave=Buffer.alloc(480044)
  wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8)
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22)
  wave.writeUInt32LE(8000,24);wave.writeUInt32LE(16000,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34)
  wave.write('data',36);wave.writeUInt32LE(wave.length-44,40)
  fs.writeFileSync(path.join(folder,'audio.wav'),wave)
  fs.copyFileSync('dist/wave.png',path.join(folder,'bg.png'))
  fs.writeFileSync(path.join(folder,'map.osu'),['osu file format v14','[General]','AudioFilename: audio.wav','Mode: 0',
      '[Metadata]','Title:Track '+i,'Artist:Artist '+i,'Creator:Cycle','Version:Test',
      'BeatmapID:'+(8100+i),'BeatmapSetID:'+(7100+i),'[Events]','0,0,"bg.png",0,0','[TimingPoints]','0,500,4,2,0,100,1,0',''].join('\n'))
}
fs.writeFileSync(path.join(root,'folders.json'),JSON.stringify([path.join(root,'Songs')]))
async function until(test,label){
  for(let i=0;i<100;i++){if(await test())return;await wait(100)}
  throw Error('Timeout '+label)
}
const widgets=[]
async function run(win){
  const main=js=>win.webContents.executeJavaScript(js,true)
  await until(()=>main('typeof busy!=="undefined"&&!busy&&all.length===3'),'library')
  await main('select(all[0],false);$("localApi").open=true')
  await wait(450)
  for(const name of ['mini','wave','vinyl']){
    const dir=path.join(root,name),zip=path.resolve('docs/site/widgets/osuwave-'+name+'.zip')
    fs.mkdirSync(dir)
    if(process.platform==='win32')execFileSync(path.join(process.env.SystemRoot,'System32','tar.exe'),['-xf',zip,'-C',dir],{windowsHide:true})
    else execFileSync('unzip',['-q',zip,'-d',dir])
    key=null
    await main('$("apiName").value="'+name+'";$("apiControl").checked=true;$("apiIssue").click()')
    await until(()=>key,'key')
    const token=key
    const client=require(path.join(dir,'player.cjs'))(token)
    const w=await require(path.join(dir,'widget.cjs'))(()=>token,false)
    const evalUI=js=>w.webContents.executeJavaScript('(()=>{const el=id=>document.getElementById(id);return ('+js+')})()',true)
    const check=js=>until(()=>evalUI(js),name+' '+js)
    widgets.push({evalUI,check,client})
    await evalUI('el("connect").click()')
    await check('!el("controls").disabled&&el("title").textContent.startsWith("Track ")&&el("artist").textContent.startsWith("Artist ")')
    await check('!!el("cover").style.backgroundImage&&!el("seek").disabled&&+el("seek").max===30000')
    assert.equal(await evalUI('document.documentElement.dataset.view'),name)
    console.log('Connected',name)
  }
  for(const [i,{evalUI,check,client}] of widgets.entries()){
    const allCheck=js=>Promise.all(widgets.map(w=>w.check(js)))
    const click=id=>evalUI('el("'+id+'").click()')
    const volume=21+i
    await evalUI('(el("volume").value='+volume+',el("volume").dispatchEvent(new Event("change")))')
    await allCheck('+el("volume").value==='+volume)
    assert.equal(await main('+$("volume").value'),volume)
    await click('play')
    await allCheck('document.body.classList.contains("playing")')
    await wait(420)
    await click('play')
    await allCheck('!document.body.classList.contains("playing")')
    assert(await main('audio.paused&&audio.currentTime>0'))
    await evalUI('(el("seek").value=7500,el("seek").dispatchEvent(new Event("input")),el("seek").dispatchEvent(new Event("change")))')
    await until(()=>main('Math.abs(audio.currentTime-7.5)<.2'),'seek')
    await allCheck('Math.abs(+el("seek").value-7500)<200')
    await click('like');await allCheck('el("like").textContent==="♥"')
    await click('like');await allCheck('el("like").textContent==="♡"')
    const title=(await client.state()).title
    await click('next');await allCheck('el("title").textContent!=='+JSON.stringify(title))
    await click('previous');await allCheck('el("title").textContent==='+JSON.stringify(title))
    if((await client.state()).playing)await click('play')
    await check('!document.body.classList.contains("playing")&&!el("seek").disabled')
    console.log('PASS controls',i)
  }
  await main("setSpeed('nc')")
  await until(async()=>{const state=await widgets[0].client.state();return state.speed==='nc'&&state.rate===1.5},'nightcore')
  await main("setSpeed('nm')")
  await widgets[1].evalUI('el("connect").click()')
  await wait(400)
  await widgets[1].check('!el("controls").disabled&&!!el("cover").style.backgroundImage')
  console.log('PASS mods and reconnect')
  for(const w of widgets){
    await main('$("apiGrants").querySelector("button").click()')
    await w.check('el("controls").disabled')
    await assert.rejects(w.client.state())
  }
  console.log('PASS revoke all')
}
app.once('browser-window-created',(_,win)=>{
  win.webContents.on('console-message',event=>{if(event.level==='error')console.error(event.message.slice(0,200))})
  win.webContents.once('did-finish-load',()=>run(win).then(()=>app.exit(0),async e=>{
    console.error(e)
    for(const w of widgets)console.error(await w.evalUI('[el("title").textContent,el("notice").textContent,el("time").textContent,!!el("cover").style.backgroundImage,el("volume").value]'))
    app.exit(1)
  }))
})
setTimeout(()=>app.exit(2),100000)
require(path.join(packed,'src/main.cjs'))
