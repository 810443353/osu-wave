// Windows smoke test. Real hidden BrowserWindow, temporary profile and no OS
// hotkeys, tray icons, audio, user library access, or network connections.
const electron=require('electron')
const {app,BrowserWindow}=electron
for(const stream of [process.stdout,process.stderr])stream.on('error',()=>app.exit(1))
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const temp=fs.mkdtempSync(path.join(app.getPath('temp'),'wave-mini-'))
app.setPath('userData',temp)
app.disableHardwareAcceleration()
fs.writeFileSync(path.join(temp,'folders.json'),'[]')
const wait=ms=>new Promise(r=>setTimeout(r,ms))
let win,menu,ignored=false
const bindings=new Map()
class HiddenWindow extends BrowserWindow{
  constructor(options){
    super({...options,show:false})
    win??=this
    this.webContents.setAudioMuted(true)
  }
  // Keep the OS window hidden. Let the app see its requested visibility so
  // the normal recovery timer can verify a declined Windows topmost request.
  show(){this.requestedVisible=true}
  showInactive(){this.requestedVisible=true}
  hide(){this.requestedVisible=false}
  isVisible(){return !!this.requestedVisible}
  physicallyVisible(){return super.isVisible()}
  blur(){}
  setIgnoreMouseEvents(value){
    super.setIgnoreMouseEvents(value)
    ignored=value
  }
}
async function run(){
  const helper=new BrowserWindow({show:false})
  helper.setAlwaysOnTop(true,'floating')
  const canPin=helper.isAlwaysOnTop()
  helper.setAlwaysOnTop(false)
  const file=path.join(temp,'seed.html')
  fs.writeFileSync(file,'<!doctype html>')
  await helper.loadFile(file)
  await helper.webContents.executeJavaScript(`Object.assign(localStorage,{autoUpdates:'false',
    appearance:'{"taskbar":false}',global:'false',lang:'en',miniDisplay:'{"delay":1.1}' });void 0`)
  const shell=Object.create(electron)
  const power=new (require('node:events').EventEmitter)()
  const game=path.join(temp,'Игра osu!'),songs=path.join(game,'Songs')
  fs.mkdirSync(songs,{recursive:true})
  const marker=path.join(songs,'keep.txt')
  fs.writeFileSync(marker,'keep')
  let selected=game,copied
  const saved=path.join(temp,'Test.osuwave')
  Object.defineProperties(shell,{
    BrowserWindow:{value:HiddenWindow},
    powerMonitor:{value:power},
    clipboard:{value:{writeText:s=>{copied=s}}},
    dialog:{value:{showOpenDialog:async()=>({canceled:false,filePaths:[selected]}),
      showSaveDialog:async(_,opts)=>({canceled:false,filePath:opts.defaultPath.endsWith('.png')?path.join(temp,'Wrapped.png'):
        opts.defaultPath.endsWith('.wavebackup')?path.join(temp,'Test.wavebackup'):saved})}},
    Tray:{value:class{setToolTip(){} setContextMenu(next){menu=next} on(){}}},
    globalShortcut:{value:{
      register(combo,action){
        if(combo==='F22'||bindings.has(combo))return false
        bindings.set(combo,action)
        return true
      },
      unregister:key=>bindings.delete(key),isRegistered:key=>bindings.has(key)
    }}
  })
  const src=path.resolve(process.argv.includes('--packed')?'dist/osu-wave/resources/app/src':'src')
  const main=path.join(src,'main.cjs')
  const fromMain=require('node:module').createRequire(main)
  const start=new Function('require','__dirname',fs.readFileSync(main,'utf8'))
  start(name=>name==='electron'?shell:fromMain(name),src)
  for(let i=0;i<100&&(!win||win.webContents.isLoading());i++)await wait(60)
  assert.ok(win)
  helper.destroy()
  const js=code=>win.webContents.executeJavaScript(code,true)
  const until=async code=>{
    for(let i=0;i<70;i++){
      if(await js(code))return
      await wait(50)
    }
    throw Error('Timed out waiting for '+code)
  }
  await until("typeof $==='function'&&!$('miniClickDetails').hidden")
  assert.equal(await js('player.firstRun()'),false)
  await until("!busy&&typeof lastResult==='object'")
  assert.equal(await js("player.copyMap(1234)"),true)
  assert.equal(copied,'https://osu.ppy.sh/beatmapsets/1234')
  assert.equal(await js("player.copyMap('file:///x')"),false)
  assert.equal(await js("player.artistData('open','xi',{group:'profile',label:'file:///bad'})"),false)
  assert.equal(await js("player.artistData('links','xi').then(d=>d.links[0].url)"),'https://osu.ppy.sh/beatmaps/artists/727')
  assert.deepEqual(await js("player.lyrics('file:///unindexed.mp3','get')"),{error:true})
  assert.equal(await js("player.saveWrapped('data:image/png;base64,abc')"),'error')
  assert.equal(await js("player.saveWrapped(document.createElement('canvas').toDataURL())"),'error')
  assert.equal(await js("player.saveWrapped($('wrappedArt').toDataURL())"),'saved')
  const png=fs.readFileSync(path.join(temp,'Wrapped.png'))
  assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1080,1350])
  assert.deepEqual(await js("player.playlistFile('export',{name:'Test',songs:[{title:'Song',artist:'Test',audio:'file:///private',setId:1234}]})"),{saved:true})
  const payload='{"format":"osu-wave-data","version":1}'
  assert.deepEqual(await js("player.transfer('export','"+payload+"')"),{saved:true})
  selected=path.join(temp,'Test.wavebackup')
  assert.deepEqual(await js("player.transfer('import')"),{data:payload})
  assert.deepEqual(await js("player.transfer('backup','"+payload+"')"),{saved:true})
  assert.ok(await js("player.transfer('has')"))
  assert.deepEqual(await js("player.transfer('restore')"),{data:payload})
  assert.ok(await js("player.transfer('hasLegacy')"))
  const legacy=await js("player.transfer('legacy')")
  assert.equal(legacy.settings.lang,'en')
  assert.deepEqual(JSON.parse(legacy.settings.miniDisplay),{delay:1.1})
  assert.equal(legacy.roots,undefined)
  selected=saved
  assert.deepEqual(await js("player.playlistFile('import')"),{name:'Test',songs:[{title:'Song',artist:'Test',setId:1234}]})
  selected=marker
  assert.deepEqual(await js("player.playlistFile('import')"),{error:true})
  selected=game
  console.log('PASS · native file exchange and beatmap links using temporary files and a test clipboard')
  const attached=()=>JSON.parse(fs.readFileSync(path.join(temp,'folders.json'),'utf8'))
  await js("$('settings').click();$('add').click()")
  await until("!busy&&$('roots').children.length===1")
  assert.deepEqual(attached(),[songs])
  selected=songs
  await js("$('add').click()")
  await until("!busy&&!$('folderNotice').hidden")
  assert.deepEqual(attached(),[songs])
  await js("$('roots').querySelector('button').click();$('doDisconnect').click()")
  await until("!busy&&$('roots').children.length===0")
  assert.deepEqual(attached(),[])
  assert.equal(fs.readFileSync(marker,'utf8'),'keep')
  await js("$('folders').close()")
  await wait(150)
  console.log('PASS Windows folder selection, duplicate prevention, disconnect without deleting files')
  assert.equal(await js("player.miniPass('Ctrl+Alt+L')"),false)
  assert.ok(await js("$('miniPass').disabled&&$('miniDelay').value==='1.1'"))
  const original=win.getBounds()
  await js("$('miniWidth').value='504';$('miniWidth').oninput();$('miniAlpha').value='50';$('miniAlpha').oninput();$('mini').click()")
  await until('innerWidth===504')
  assert.ok(Math.abs(win.getOpacity()-.5)<.01)
  assert.equal(win.physicallyVisible(),false)
  for(let i=0;i<60&&!win.isAlwaysOnTop();i++)await wait(50)
  assert.ok(win.isAlwaysOnTop(),canPin?'Windows accepted the control pin but not the mini player':
    'Windows rejected the topmost request on both the independent control and the mini player')
  win.setAlwaysOnTop(false)
  win.emit('blur')
  for(let i=0;i<60&&!win.isAlwaysOnTop();i++)await wait(50)
  assert.ok(win.isAlwaysOnTop(),'Restore a lost pin after switching away')
  assert.equal(win.physicallyVisible(),false)
  assert.equal(win.isFocused(),false)
  const {x,y}=electron.screen.getDisplayMatching(win.getBounds()).workArea
  win.setPosition(x+40,y+50)
  await wait(350)
  const moved=win.getBounds()
  assert.ok(fs.existsSync(path.join(temp,'mini-position.json')))
  await js("$('miniPin').click();$('expand').click()")
  await until('innerWidth==='+original.width)
  assert.equal(win.getOpacity(),1)
  assert.equal(win.isAlwaysOnTop(),false)
  assert.deepEqual(win.getBounds(),original)
  await js("$('mini').click()")
  await until('innerWidth===504')
  assert.deepEqual(win.getBounds(),moved)
  assert.equal(win.isAlwaysOnTop(),false)
  await js("player.miniDelay(1100,false,560,50,'right')")
  await until('innerWidth===560')
  assert.equal(win.getBounds().x,moved.x)
  await js("$('miniSettings').click()")
  await until('innerWidth==='+original.width)
  await until("$('preferences').open&&!$('miniPane').hidden&&!$('miniFullscreen').closest('label').hidden")
  await js("$('miniDefaults').click();$('global').click()")
  await until("!$('miniPass').disabled")
  assert.equal(fs.existsSync(path.join(temp,'mini-position.json')),false)
  assert.equal(await js("player.miniPass('Ctrl+Alt+P')"),false)
  assert.equal(ignored,false)
  await js("$('miniClickDetails').open=true;$('miniPass').click()")
  await until("innerWidth===420&&!$('preferences').open")
  assert.equal(ignored,true)
  assert.equal(win.getOpacity(),1)
  const beforeSleep=new Set(bindings.keys())
  power.emit('suspend')
  await until("outputs.state().suspended&&$('testOutput').disabled")
  bindings.clear()
  power.emit('resume')
  await until("!outputs.state().suspended&&!outputs.state().busy&&!$('miniPass').disabled")
  assert.equal(ignored,false)
  assert.deepEqual(new Set(bindings.keys()),beforeSleep)
  assert.equal(win.getBounds().width,420)
  bindings.get('Ctrl+Alt+L')()
  await until('innerWidth==='+original.width)
  assert.equal(await js("player.miniPass('Ctrl+Alt+L')"),true)
  const restore=menu.items.find(row=>row.label==='Restore controls')
  assert.ok(restore)
  restore.click()
  assert.equal(ignored,false)
  assert.equal(win.getBounds().width,420)
  bindings.get('Ctrl+Alt+L')()
  await until('innerWidth==='+original.width)
  assert.equal(await js("player.miniPass('Ctrl+Alt+L')"),true)
  bindings.get('Ctrl+Alt+L')()
  assert.equal(ignored,false)
  assert.deepEqual(win.getBounds(),original)
  assert.equal(await js("player.miniPass('Ctrl+Alt+L')"),true)
  const failed=await js("player.setup('en',{full:'F22'})")
  assert.equal(ignored,false)
  assert.deepEqual(failed,['full'])
  await js("player.window('full')")
  assert.equal(await js("player.miniPass('F22')"),false)
  assert.equal(await js("player.miniPass('Ctrl+Alt+L')"),false)
  const align=()=>menu.items.find(row=>row.label==='Capsule position').submenu.items
  assert.equal(align().find(item=>item.checked).label,'Right')
  align().find(item=>item.label==='Center').click()
  await until("JSON.parse(localStorage.capsuleDisplay).position===50")
  await wait(100)
  assert.equal(align().find(item=>item.checked).label,'Center')
  menu.items.find(row=>row.label==='Customize capsule').click()
  await until("$('capsuleOptions').open&&$('capsulePosition').value==='50'")
  await js("$('capsuleDone').click()")
  console.log('PASS Windows size, opacity, pin, location, reset, click-through and recovery')
  console.log('PASS Windows tray capsule presets and settings')
}
setTimeout(()=>app.exit(2),30000)
app.whenReady().then(run).then(()=>app.exit(0),err=>{console.error(err);app.exit(1)})
