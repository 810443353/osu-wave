const {app,BrowserWindow,Tray,Menu,nativeImage,ipcMain,dialog,screen,shell,globalShortcut,safeStorage,session}=require('electron')
const fs=require('node:fs'),path=require('node:path')
const createLibrary=require('./library.cjs')
const {pathToFileURL}=require('node:url')
const join=path.join
let win,tray,view='full',fullBounds,roots
let pill,pillReady=false,detachBar,customCursor=true
const hasTaskbar=process.platform==='win32'
let barMode=hasTaskbar?'auto':'off'
let media={label:'ozu!wave',playing:false,speed:'nm',volume:40}
let menuKey
const library=createLibrary(()=>send('sync'))
const config=join(app.getPath('userData'),'folders.json')
const cache=join(app.getPath('userData'),'library-v1.json')
const keys=require('./shortcuts.js')
const {tr,setLanguage,language}=require('./i18n.js')
const downloads=join(app.getPath('userData'),'OWC')
const registered=new Set()
let hideAfterMini=false
function runKey(id){
  if(id==='bar'&&!hasTaskbar)return
  if(id==='bar')return barMode==='visible'?send('taskbar',false):showBar()
  if(id==='mini'){
    if(view==='mini'&&win.isVisible()&&!win.isMinimized())return hideAfterMini?win.hide():mode('full')
    hideAfterMini=!win.isVisible()||win.isMinimized()
    return mode('mini')
  }
  if(id==='full')return mode('full')
  send(id)
}
function releaseKeys(){
  for(const combo of registered)globalShortcut.unregister(combo)
  registered.clear()
}
app.on('will-quit',releaseKeys)
ipcMain.handle('setup',(_,lang,bindings)=>{
  setLanguage(lang)
  releaseKeys()
  const failed=[]
  for(const id of Object.keys(keys.defaults)){
    if(id==='bar'&&!hasTaskbar)continue
    const combo=bindings?.[id]
    if(!combo)continue
    try{
      const invoke=()=>keys.mediaKey(combo)?send('mediaKey',combo):runKey(id)
      if(keys.valid(combo)&&!registered.has(combo)&&globalShortcut.register(combo,invoke)){
        registered.add(combo)
        continue
      }
    }catch{}
    failed.push(id)
  }
  menuKey=null
  syncBar()
  updateTray()
  return failed
})
let working=false
let identity,libraryIndex=new Map()
const trusted=event=>win&&!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame
const discord=require('./discord.cjs').createPresence('1582377552784261264',state=>send('discordState',state))
ipcMain.on('discord', (event,track)=>{
  if(trusted(event))discord.update(track)
})
ipcMain.handle('backup-v2',(event,data)=>{
  if(!trusted(event))return false
  try{
    require('./backup.cjs').saveBackup(app.getPath('userData'),data,roots)
    return true
  }catch{return false}
})
const {createChecker,buildLabel}=require('./updates.cjs')
const updates=createChecker({...require('../package.json'),platform:process.platform,arch:process.arch},process.env.OZUWAVE_LAUNCHER||process.env.OSUWAVE_LAUNCHER)
delete process.env.OZUWAVE_LAUNCHER
delete process.env.OSUWAVE_LAUNCHER
ipcMain.handle('updates',async(event,action)=>{
  if(!trusted(event))return
  if(action==='version')return buildLabel(require('../package.json'))
  if(action==='check')return updates()
  if(action==='open')return shell.openExternal('https://github.com/tohrumeow/ozu-wave/releases/latest')
})
ipcMain.handle('identity',async(event,action,value)=>{
  if(!trusted(event))return
  try{return await identity(action,value)}
  catch{return {error:'failed'}}
})
ipcMain.handle('save-cover',async(event,audio,cover)=>{
  if(!trusted(event))return 'error'
  try{
    return await require('./cover.cjs').save(libraryIndex.get(audio),cover,async(name,ext)=>{
      const result=await dialog.showSaveDialog(win,{
        title:tr('Сохранить оригинал'),defaultPath:join(app.getPath('pictures'),name),
        filters:[{name:ext.toUpperCase(),extensions:[ext]}]
      })
      if(!result.canceled)return result.filePath
    })
  }catch{return 'error'}
})
ipcMain.handle('story',async(event,audio,load)=>{
  if(!trusted(event)||!libraryIndex.has(audio))return
  try{return await require('./story-files.cjs').get(libraryIndex.get(audio),load===true)}
  catch{return null}
})
let syncing=false
ipcMain.handle('profile',async(event,key)=>{
  if(!trusted(event)||syncing||typeof key!=='string'||key.length>200)return
  syncing=true
  try{return await require('./profile.cjs').connect(key)}
  catch{return null}
  finally{syncing=false}
})
ipcMain.handle('catalogue',()=>{
  const {rows,packs}=require('./owc.json')
  return rows.map(t=>({...t,downloadable:!!packs[t.year+' '+t.stage]}))
})
ipcMain.handle('map',async(_,action,id)=>{
  const {rows,packs}=require('./owc.json')
  const t=rows.find(row=>row.mapId===id)
  if(action==='set'&&Number.isSafeInteger(id)&&id>0)
    return shell.openExternal('https://osu.ppy.sh/beatmapsets/'+id)
  if(action==='site' && t){
    await shell.openExternal('https://osu.ppy.sh/beatmapsets/'+t.setId+'#osu/'+t.mapId)
    return true
  }
  if(action==='folder' && fs.existsSync(downloads))return shell.openPath(downloads)
  if(working)return 'busy'
  working=true
  try{
    const archive=require('./packs.cjs')
    if(action==='import'){
      const result=await dialog.showOpenDialog(win,{title:tr('Импорт карты'),properties:['openFile'],
        filters:[{name:'osu! (.osz)',extensions:['osz']}]})
      if(result.canceled)return
      return await archive.importFile(result.filePaths[0],downloads)
    }
    const pack=t && packs[t.year+' '+t.stage]
    if(action!=='download'||!pack)return 'unavailable'
    const bytes=await archive.download(pack,t.setId)
    return await archive.unpack(bytes,downloads,t)
  }catch{return 'unavailable'}
  finally{working=false}
})
// Reassert the capsule's z-order while Explorer animates the main window.
function keepCapsule(){
  if(!pill || pill.isDestroyed() || !pill.isVisible())return
  pill.moveTop()
}
function guardTransition(){
  keepCapsule()
  for(const ms of [35,110,220,350,520])setTimeout(keepCapsule,ms)
}
function logo(){
  const file=join(__dirname,'..','wave.png')
  return nativeImage.createFromPath(fs.existsSync(file)?file:join(__dirname,'..','dist','wave.png'))
}
// The draggable area of the mini window does not receive DOM mouse events.
let hoverTimer,miniDelay=1600,miniPinned=true
function applyPin(){
  if(view==='mini'&&!win.isDestroyed())win.setAlwaysOnTop(miniPinned,'floating')
}
ipcMain.on('mini-delay',(event,ms,pinned)=>{
  if(!trusted(event)||!Number.isInteger(ms)||ms< -1||ms>10000)return
  miniDelay=ms
  if(typeof pinned==='boolean'&&miniPinned!==pinned){
    miniPinned=pinned
    applyPin()
  }
  if(view==='mini')watchMini()
})
function watchMini(){
  clearInterval(hoverTimer)
  send('miniIdle',false)
  if(miniDelay<0||view!=='mini'||!win.isVisible()||win.isMinimized())return
  let outside=Date.now(),idle=false
  hoverTimer=setInterval(()=>{
    if(win.isDestroyed())return clearInterval(hoverTimer)
    const p=screen.getCursorScreenPoint(),b=win.getBounds()
    const over=p.x>=b.x&&p.x<b.x+b.width&&p.y>=b.y&&p.y<b.y+b.height
    if(over)outside=Date.now()
    const next=!over&&Date.now()-outside>=miniDelay
    if(idle!==next){idle=next;send('miniIdle',idle)}
  },75)
}
function mode(next){
  if(next==='bar'){
    if(!hasTaskbar)return
    showBar()
    win.hide()
    return
  }
  if(win.isMinimized())win.restore()
  if(view===next){win.show();applyPin();return}
  if(view==='full')fullBounds=win.getBounds()
  view=next
  win.setMinimumSize(1,1)
  win.setResizable(true)
  win.setAlwaysOnTop(false)
  if(next==='mini'){
    const {x,y,width,height}=screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea
    win.setBounds({x:x+width-438,y:y+height-168,width:420,height:150})
    win.setResizable(false)
  }else{
    win.setBounds(fullBounds)
    win.setMinimumSize(820,550)
  }
  win.show()
  watchMini()
  applyPin()
}
function send(action,value){
  if(win && !win.isDestroyed())win.webContents.send('action',action,value)
}

function showBar(){
  if(barMode==='off')return send('taskbar',true)
  barMode='visible'
  syncBar()
  updateTray()
}
function stopProbe(){
  detachBar?.()
  detachBar=null
}

// Keep playback and library in the original window. Start the lightweight
// controller and the geometry probe only when the capsule is actually needed.
function syncBar(){
  if(!hasTaskbar)return
  if(barMode!=='visible'){
    if(pill && !pill.isDestroyed())pill.destroy()
    return
  }
  if(!pill){
    pill=new BrowserWindow({width:162,height:32,minWidth:1,minHeight:1,show:false,frame:false,resizable:false,
      focusable:false,skipTaskbar:true,hasShadow:false,thickFrame:false,roundedCorners:false,
      transparent:true,backgroundColor:'#00000000',
      webPreferences:{preload:join(__dirname,'pill-preload.cjs'),sandbox:true}})
    pill.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    pill.webContents.on('will-navigate',e=>e.preventDefault())
    pill.webContents.once('did-finish-load',()=>{pillReady=true;syncBar()})
    pill.on('closed',()=>{
      stopProbe()
      pillReady=false
      pill=null
    })
    pill.loadFile(join(__dirname,'pill.html'))
  }
  if(pillReady){
    pill.webContents.send('media',{...media,customCursor,language:language()})
    detachBar??=require('./taskbar.cjs').attach(pill,screen)
  }
}
ipcMain.on('pill',(event,id,value)=>{
  if(event.sender!==pill?.webContents)return
  if(['play','prev','next'].includes(id))send(id)
  if(id==='volume' && Number.isInteger(value) && value>=0 && value<=100)send(id,value)
  if(id==='full'||id==='mini')mode(id)
  if(id==='hide')send('taskbar',false)
  if(id==='menu')tray.popUpContextMenu()
})
ipcMain.on('appearance',(_,enabled,cursor)=>{
  customCursor=cursor
  if(!hasTaskbar)return
  if(!enabled)barMode='off'
  else if(barMode==='off')barMode='visible'
  syncBar()
  updateTray()
})
function status(_,state){
  media=state
  media.label=String(media.label||'ozu!wave').slice(0,120)
  // Leave the play control available on pause. Hiding it is persistent.
  if(media.playing && barMode==='auto')barMode='visible'
  syncBar()
  updateTray()
}
function updateTray(){
  const {label,playing,speed}=media
  const key=JSON.stringify([label,playing,speed,barMode,media.rate])
  if(key===menuKey)return
  menuKey=key
  win.webContents.send('action','barState',barMode==='visible')
  tray.setToolTip(label)
  tray.setContextMenu(Menu.buildFromTemplate([
    {label,enabled:false},
    ...[['Назад','prev'],[playing?'Пауза':'Играть','play'],['Дальше','next']].map(([label,id])=>({label:tr(label),click:()=>send(id)})),
    {type:'separator'},
    ...[['DC   ×0.75','dc'],['HT   ×0,75','ht'],['Обычная   ×1','nm'],['DT   ×1,5','dt'],['NC   ×1,5','nc'],
      ...speed==='custom'?[[media.rate+'×','custom']]:[]].map(([label,id])=>({
      label:tr(label),type:'radio',checked:(speed||'nm')===id,click:()=>send(id)
    })),
    {type:'separator'},{label:tr('Библиотека'),click:()=>mode('full')},
    {label:tr('Мини-плеер'),click:()=>mode('mini')},
    ...hasTaskbar?[barMode==='visible'
      ? {label:tr('Скрыть с панели задач'),click:()=>send('taskbar',false)}
      : {label:tr('Показать на панели задач'),click:showBar},
    {label:tr('Оставить только капсулу'),click:()=>mode('bar')}]:[],
    {type:'separator'},{label:tr('Выход'),click:()=>app.quit()}
  ]))
}
ipcMain.handle('library',async(_,action)=>{
  const sources=()=>fs.existsSync(downloads)?[...new Set([...roots,downloads])]:roots
  const visibleLibrary=result=>{
    if(!result)return
    const hasDownloads=fs.existsSync(downloads)
    if(hasDownloads){
      const base=pathToFileURL(downloads+path.sep).href
      for(const track of result.tracks)if(track.audio.startsWith(base))track.source='ozu!wave'
    }
    libraryIndex=new Map(result.tracks.map(t=>[t.audio,t]))
    const tracks=result.tracks.map(({assets,...t})=>assets?{...t,visuals:assets.find(([name])=>name.endsWith('.osb'))?.[1]||assets.length}:t)
    const sourceInfo=result.sourceInfo.map(row=>row.root===downloads?{...row,type:'ozu!wave',managed:true}:row)
    return {...result,tracks,roots,hasDownloads,sourceInfo}
  }
  if(action==='cache'){
    const saved=await library.restore(sources(),cache)
    return visibleLibrary(saved)
  }
  if(action==='add'){
    const result=await dialog.showOpenDialog(win,{title:tr('Папка Songs или папка с client.realm'),properties:['openDirectory']})
    if(result.canceled)return
    roots=[...new Set([...roots,...result.filePaths])]
  }else if(Number.isInteger(action) && action>=0) roots.splice(action,1)
  if(action!=='auto')fs.writeFileSync(config,JSON.stringify(roots))
  const paths=sources()
  const result=await library.refresh(paths,action==='auto'||action==='install',action==='install'?downloads:undefined)
  if(result && !result.errors.length)await library.save(paths,cache).catch(()=>{})
  return visibleLibrary(result)
})
let cursorFiles=[]
ipcMain.handle('list-cursors',async event=>{
  if(!trusted(event))return []
  cursorFiles=await require('./skin-cursor.cjs').installedCursors(roots)
  return cursorFiles.map(item=>item.name)
})
ipcMain.handle('pick-cursor',async(event,index)=>{
  if(!trusted(event))return
  if(index!==undefined){
    if(!Number.isInteger(index)||!cursorFiles[index])return {error:true}
    try{return await require('./skin-cursor.cjs').readCursor(cursorFiles[index].path)}
    catch{return {error:true}}
  }
  const stable=roots.find(folder=>path.basename(folder).toLowerCase()==='songs')
  const skins=stable&&path.join(path.dirname(stable),'Skins')
  const result=await dialog.showOpenDialog(win,{
    title:tr('Выбрать курсор'),properties:['openFile'],
    defaultPath:skins&&fs.existsSync(skins)?skins:undefined,
    filters:[{name:'osu! / PNG',extensions:['osk','png']}]
  })
  if(result.canceled)return
  try{return await require('./skin-cursor.cjs').readCursor(result.filePaths[0])}
  catch{return {error:true}}
})
ipcMain.handle('wallpaper',async()=>{
  const result=await dialog.showOpenDialog(win,{title:tr('Фон мини-плеера'),properties:['openFile'],
    filters:[{name:tr('Изображения'),extensions:['png','jpg','jpeg','webp']}]})
  if(result.canceled)return
  return pathToFileURL(result.filePaths[0]).href
})
ipcMain.handle('preview',async(_,id)=>{
  if(!/^\d{1,10}$/.test(id))return
  const url='https://osu.ppy.sh/beatmapsets/'+id
  const html=await (await fetch(url,{signal:AbortSignal.timeout(9000),redirect:'error'})).text()
  for(const [,body] of html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)){
    if(!body.includes('"preview_url"'))continue
    const data=JSON.parse(body)
    if(data.id===Number(id) && data.preview_url)return {
      artist:data.artist,title:data.title,artistUnicode:data.artist_unicode,titleUnicode:data.title_unicode,
      mapper:data.creator,setId:Number(id),source:'превью',
      audio:'https://b.ppy.sh/preview/'+id+'.mp3',
      cover:'https://assets.ppy.sh/beatmaps/'+id+'/covers/cover.jpg'
    }
  }
})
ipcMain.on('status',status)
ipcMain.on('window',(event,cmd)=>{
  if(cmd==='telegram' && event.sender===win?.webContents){
    const url='https://t.me/osuwave'
    shell.openExternal(url).catch(()=>dialog.showErrorBox('Telegram · @osuwave',url))
  }
  if(cmd==='mini')mode(view==='mini'?'full':'mini')
  if(cmd==='bar'||cmd==='full')mode(cmd)
  if(cmd==='hide')win.hide()
  if(cmd==='toggleBar')runKey('bar')
  if(cmd==='min'){keepCapsule();win.minimize()}
  if(cmd==='quit')app.quit()
})
if(!app.requestSingleInstanceLock())app.quit()
else app.whenReady().then(()=>{
  identity=require('./identity.cjs')(app.getPath('userData'),safeStorage,url=>shell.openExternal(url),undefined,undefined,(signal,ready)=>require('./site-login.cjs').siteLogin(win,signal,ready))
  const ses=session.defaultSession
  ses.setPermissionRequestHandler((wc,permission,done)=>done(false))
  const playerPage=pathToFileURL(join(__dirname,'index.html')).href
  ses.setPermissionCheckHandler((wc,permission,origin,details)=>
    permission==='speaker-selection'&&details.isMainFrame&&origin.startsWith('file:')&&
    !!wc&&wc===win?.webContents&&wc.getURL()===playerPage)
  ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(details,done)=>{
    const url=new URL(details.url)
    const allowed=url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
      ['a.ppy.sh','assets.ppy.sh','b.ppy.sh'].includes(url.hostname)&&details.method==='GET'
    done({cancel:!allowed})
  })
  app.on('before-quit',()=>{discord.stop();identity('cancel');require('./story-files.cjs').clear()})
  const icon=logo()
  try{roots=JSON.parse(fs.readFileSync(config,'utf8'))}
  catch{
    const candidates=[join(app.getPath('appData'),'osu')]
    if(process.platform==='win32'&&process.env.LOCALAPPDATA)candidates.push(join(process.env.LOCALAPPDATA,'osu!','Songs'))
    if(process.platform==='linux')candidates.push(join(process.env.XDG_DATA_HOME||join(app.getPath('home'),'.local','share'),'osu'))
    roots=[...new Set(candidates)].filter(p=>fs.existsSync(p))
  }
  win=new BrowserWindow({width:1160,height:760,minWidth:820,minHeight:550,frame:false,icon,
    backgroundColor:'#141416',webPreferences:{preload:join(__dirname,'preload.cjs'),sandbox:true,backgroundThrottling:false}})
  for(const name of ['show','restore','hide','minimize'])win.on(name,watchMini)
  win.on('restore',applyPin)
  win.on('closed',()=>clearInterval(hoverTimer))
  win.on('minimize',guardTransition)
  win.on('restore',guardTransition)
  win.on('hide',guardTransition)
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.webContents.on('render-process-gone',()=>discord.stop())
  win.webContents.on('did-start-loading',()=>discord.stop())
  win.on('closed',()=>{stopProbe();library.close();app.quit()})
  tray=new Tray(icon)
  tray.on('click',()=>mode(win.isVisible() && view==='full'?'mini':'full'))
  updateTray()
  app.on('second-instance',()=>mode('full'))
  win.loadFile(join(__dirname,'index.html'))
})
