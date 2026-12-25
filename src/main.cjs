const {app,BrowserWindow,Tray,Menu,nativeImage,ipcMain,dialog,screen,shell,clipboard,globalShortcut,safeStorage,session,powerMonitor}=require('electron')
const miniWindow=require('./mini-window.cjs')
const fs=require('node:fs'),path=require('node:path')
const createLibrary=require('./library.cjs')
const {distinctRoots,findGameFolders}=require('./sources.cjs')
const {pathToFileURL}=require('node:url')
const join=path.join
let win,tray,view='full',fullBounds,roots,autoDiscover=false
let hideOnPanel=false,pill,pillReady=false,detachBar,customCursor=true
const hasTaskbar=process.platform==='win32'
const hasCapsule=hasTaskbar||process.platform==='linux'
let barMode=hasTaskbar?'auto':'off'
const capsuleView=require('./capsule.js')
let capsuleDisplay=capsuleView.read()
let media={label:'osu!wave',playing:false,speed:'nm',volume:40}
let menuKey
const library=createLibrary(()=>send('sync'),undefined,undefined,safeStorage)
const config=join(app.getPath('userData'),'folders.json')
const cache=join(app.getPath('userData'),'library-v1.json')
const keys=require('./shortcuts.js')
const {tr,setLanguage,language}=require('./i18n.js')
const downloads=join(app.getPath('userData'),'OWC')
const mapRoot=join(app.getPath('userData'),'Beatmaps')
const skinRoot=join(app.getPath('userData'),'Skins')
let importReady=false
// Snapshot before the first library scan or migration writes to disk.
const freshProfile=![config,cache,downloads,...['profile.bin','before-v2.json','mini-position.json']
  .map(file=>join(app.getPath('userData'),file))].some(file=>fs.existsSync(file))
const registered=new Set()
let hideAfterMini=false,fullShortcut=''
function runKey(id){
  if(id==='bar'&&!hasCapsule)return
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
  restoreClicks()
  fullShortcut=''
  for(const combo of registered)globalShortcut.unregister(combo)
  registered.clear()
}
app.on('will-quit',releaseKeys)
ipcMain.handle('setup',(event,lang,bindings)=>{
  if(!trusted(event))return Object.keys(keys.defaults)
  setLanguage(lang)
  releaseKeys()
  const failed=[]
  for(const id of Object.keys(keys.defaults)){
    if(id==='bar'&&!hasCapsule)continue
    const combo=bindings?.[id]
    if(!combo)continue
    try{
      const invoke=()=>keys.mediaKey(combo)?send('mediaKey',combo):runKey(id)
      if(keys.valid(combo)&&!registered.has(combo)&&globalShortcut.register(combo,invoke)){
        registered.add(combo)
        if(id==='full'&&!keys.systemKey(combo))fullShortcut=combo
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
let deferredIndex
async function ensureIndex(){
  if(!deferredIndex)return
  const job=deferredIndex
  library.verify()
  let timer
  try{
    await Promise.race([job.ready,new Promise(resolve=>{timer=setTimeout(resolve,30000)})])
  }finally{clearTimeout(timer)}
}
let sentRevision,sentPositions=new WeakMap()
let cloud,cloudTicket,indexedLibrary,verifiedLibrary,identity,libraryIndex=new Map(),connectCollections=[],phoneBridge
let lastfm
ipcMain.handle('lastfm',(event,action,value)=>trusted(event)&&lastfm?lastfm.handle(action,value):null)
const trusted=event=>win&&!win.isDestroyed()&&event.sender===win.webContents&&event.senderFrame===win.webContents.mainFrame
let localApi,localMedia={}
ipcMain.handle('local-api',async(event,action,data)=>{
  if(!trusted(event))return
  if(action==='issue'){
    localApi??=require('./local-api.cjs').createApi(()=>localMedia,send,state=>{
      const cover=state.cover
      if(cover?.startsWith('data:image/jpeg;base64,'))return cover
      if(cover?.startsWith('file:///')&&libraryIndex.get(state.audio)?.cover===cover)return cover
    })
    const {id,key}=await localApi.issue(data.name,data.control)
    if(!trusted(event)){localApi.revoke(id);return}
    try{clipboard.writeText(key)}catch(error){localApi.revoke(id);throw error}
  }
  if(action==='revoke')localApi?.revoke(data)
  const grants=localApi?.list()||[]
  if(!grants.length)localMedia={}
  if(action==='issue'||action==='revoke')send('apiActive',!!grants.length)
  return grants
})
ipcMain.on('local-status',(event,state)=>{
  if(!trusted(event)||!localApi?.active())return
  localMedia=state
  localApi.publish()
})
app.on('before-quit',()=>localApi?.stop())
const phoneExport=require('./phone-export.cjs').controller()
const pcExport=require('./pc-export.cjs').controller()
let activeExport=phoneExport
ipcMain.handle('phone-export',async(event,action,data)=>{
  if(!trusted(event))return
  if(action==='status')return activeExport.status()
  if(action==='cancel')return activeExport.cancel()
  if(action==='show'){
    if(activeExport.result())shell.showItemInFolder(activeExport.result())
    return
  }
  if(!['send','save','save-pc'].includes(action))return
  if(phoneExport.status().running||pcExport.status().running)return {error:'busy'}
  if(deferredIndex)await ensureIndex()
  if(action==='send'){
    const deliver=phoneBridge?.receiver()
    if(!deliver)return {error:'offline'}
    activeExport=phoneExport
    return phoneExport.save(indexedLibrary,data,()=>app.getPath('temp'),deliver)
  }
  if(action==='save'){
    activeExport=phoneExport
    return phoneExport.save(indexedLibrary,data,async()=>{
      const result=await dialog.showOpenDialog(win,{title:tr('Экспорт на телефон'),properties:['openDirectory','createDirectory']})
      if(!result.canceled&&trusted(event))return result.filePaths[0]
    })
  }
  if(action==='save-pc'){
    activeExport=pcExport
    const current=roots
    return pcExport.save(indexedLibrary,data,async()=>{
      const result=await dialog.showOpenDialog(win,{title:tr('Папка для ПК'),properties:['openDirectory','createDirectory']})
      if(!result.canceled&&trusted(event))return result.filePaths[0]
    },async()=>{
      const helper=require('./hit-skins.cjs')
      await helper.syncOfficialLazerSkins(skinRoot).catch(()=>{})
      const managed=await helper.discoverManagedSkins(skinRoot)
      return require('./hitsounds.cjs').installed(current,library.skins(),managed)
    })
  }
})
app.on('before-quit',()=>{phoneExport.cancel();pcExport.cancel()})
const buildOptions=require('../package.json')
const cloudEnabled=!!(buildOptions.cloudLibrary||buildOptions.connectPreview)||(!app.isPackaged&&process.argv.includes('--connect-preview'))
ipcMain.handle('wave-connect',async(event,action,payload)=>{
  if(!trusted(event))return null
  if(action==='enabled')return true
  if(action==='features')return {cloud:cloudEnabled}
  if(action==='supporter')return cloud?.supporter()
  if(action==='cloud')return cloud?.state()
  if(action==='cloud-remove'){try{await cloud.remove();return true}catch{return false}}
  if(action==='cloud-sync'){cloud?.schedule(payload);return true}
  // Share only freshly scanned entries or an authenticated, unchanged snapshot.
  if(deferredIndex&&['library','start','restore','refresh'].includes(action))await ensureIndex()
  if(['library','start','restore','refresh'].includes(action)&&indexedLibrary&&!verifiedLibrary)
    verifiedLibrary=require('./cloud-library.cjs').installed(indexedLibrary)
  if(action==='library')return {ready:!!verifiedLibrary,count:verifiedLibrary?.size||0}
  if((action==='start'||action==='restore')&&!verifiedLibrary?.size)return {error:'library'}
  if(!phoneBridge)phoneBridge=require('./connect.cjs').desktop(
    ()=>({tracks:verifiedLibrary||new Map(),collections:connectCollections}),
    on=>{if(win&&!win.isDestroyed())win.webContents.setAudioMuted(on)},
    require('./connect.cjs').vault(app.getPath('userData'),safeStorage),
    async()=> (await identity('info')).account?.id||0,phonePresence)
  try{
    if(action==='copy'){
      const {link}=await phoneBridge.handle('state')
      if(link)clipboard.writeText(link)
      return !!link
    }
    return await phoneBridge.handle(action,payload)
  }
  catch(err){
    const reason={'Invalid address':'address','Invalid remote host':'endpoint','Invalid port':'endpoint',
      'Different account':'account','Certificate expired':'expired','Secure storage unavailable':'storage'}
    return {error:reason[err.message]||'connection'}
  }
})
app.on('before-quit',()=>phoneBridge?.stop())
const roomHash=require('./room-file.cjs').create(()=>({has:url=>libraryIndex.has(url)}))
ipcMain.handle('room-hash',(event,url)=>trusted(event)?roomHash(url):undefined)
ipcMain.handle('room-copy',(event,code)=>{
  if(!trusted(event)||!require('./room.js').validCode(code))return false
  clipboard.writeText(require('./room.js').displayCode(code))
  return true
})
ipcMain.handle('first-run',event=>trusted(event)&&freshProfile)
const discord=require('./discord.cjs').createPresence('1582377552784261264',state=>send('discordState',state),{
  onJoin:code=>{mode('full');send('roomJoin',code)}
})
let desktopActivity,discordAllowed=false,phoneTimer
function phonePresence(track){
  if(!cloudEnabled||!discordAllowed||desktopActivity)return false
  clearTimeout(phoneTimer)
  if(track)phoneTimer=setTimeout(()=>phonePresence(null),32000)
  discord.update(track,true)
  return true
}
ipcMain.on('discord', (event,track,receive)=>{
  if(!trusted(event))return
  clearTimeout(phoneTimer)
  desktopActivity=track
  discordAllowed=!!receive
  discord.update(track,receive)
})
if(hasTaskbar){
  let copy
  ipcMain.on('player-settings',(event,data)=>{
    if(!trusted(event)){event.returnValue=null;return}
    try{
      const backups=require('./backup.cjs')
      copy??=backups.recovery(app.getPath('userData'))
      if(data===undefined)event.returnValue={keys:backups.recoverable,saved:copy.read()}
      else{
        event.sender.session.flushStorageData()
        event.returnValue=copy.write(data)
      }
    }catch{event.returnValue=null;console.warn('Could not persist player settings')}
  })
}
ipcMain.handle('backup-v2',(event,data)=>{
  if(!trusted(event))return false
  try{
    require('./backup.cjs').saveBackup(app.getPath('userData'),data,roots)
    return true
  }catch{return false}
})
const {createChecker,buildLabel,createUpdateAlerts}=require('./updates.cjs')
const openRelease=()=>shell.openExternal('https://github.com/tohrumeow/osu-wave/releases/latest')
let updateAlerts
const startup=require('./startup.cjs').create(app,process.env.OSUWAVE_LAUNCHER)
ipcMain.handle('startup',(event,enabled,view)=>{
  if(!trusted(event))return {supported:false}
  return enabled===undefined?startup.read():startup.write(enabled,view)
})
const updater=require('./update-install.cjs')
const launcher=app.isPackaged&&updater.target(process.platform,process.env)
let confirmBoot=updater.handoff(launcher),offer
const installation=updater.installer({file:launcher,platform:process.platform,quit:()=>app.quit(),progress:n=>send('updateProgress',n)})
const updates=createChecker({...require('../package.json'),platform:process.platform,arch:process.arch},launcher,fetch,(result,release)=>{
  offer=null
  if(result.status!=='available'||!launcher)return
  const name=process.platform==='linux'?'osu-wave-linux-'+process.arch+'.AppImage':'osu-wave.exe'
  const asset=updater.artifact(release,name)
  if(asset){
    result.installable=true
    offer={asset,revision:result.revision}
  }else result.status='unavailable'
})
delete process.env.OSUWAVE_LAUNCHER
ipcMain.handle('updates',async(event,action,revision)=>{
  if(!trusted(event))return
  if(action==='version')return buildLabel(require('../package.json'))
  if(action==='check')return updateAlerts.remember(await updates())
  if(action==='notify')return updateAlerts.notify(revision)
  if(action==='install'&&offer&&revision===offer.revision)return installation.install(offer.asset)
  if(action==='cancel')return installation.cancel()
  if(action==='ready'&&confirmBoot){
    const confirm=confirmBoot
    confirmBoot=null
    if(!win.webContents.isCrashed())confirm().catch(()=>app.quit())
  }
  if(action==='open')return openRelease()
})
ipcMain.handle('identity',async(event,action,value)=>{
  if(!trusted(event))return
  try{
    if(action==='logout'){cloud?.logout();await phoneBridge?.handle('logout').catch(()=>{})}
    const result=await identity(action,value)
    if(action==='site'&&result?.account&&cloud){
      try{cloud.login(result.account.id,cloudTicket)}catch{cloud.logout()}
      cloudTicket=undefined
      if(deferredIndex)library.verify()
    }
    if((action==='site'||action==='login')&&result?.account&&!win.isDestroyed()){
      mode('full')
      win.focus()
    }
    return result
  }
  catch{return {error:'failed'}}
})
ipcMain.handle('copy-map',(event,id)=>{
  if(!trusted(event))return false
  const url=require('./share.cjs').link(id)
  if(!url)return false
  try{clipboard.writeText(url);return true}catch{return false}
})
ipcMain.handle('transfer',async(event,action,payload)=>{
  if(!trusted(event))return {error:true}
  const filters=[{name:'osu!wave',extensions:['wavebackup']}]
  const last=join(app.getPath('userData'),'before-transfer.wavebackup')
  const max=24*1024*1024
  try{
    if(action==='has')return fs.existsSync(last)
    if(action==='hasLegacy')return fs.existsSync(join(app.getPath('userData'),'before-v2.json'))
    if(action==='legacy')return await require('./backup.cjs').readBackup(app.getPath('userData'))
    if(action==='import'||action==='restore'){
      const file=action==='restore'?last:(await dialog.showOpenDialog(win,{title:tr('Импорт'),filters,properties:['openFile']})).filePaths[0]
      if(!file)return
      const stat=await fs.promises.lstat(file)
      if(!stat.isFile()||stat.size>max||!file.toLowerCase().endsWith('.wavebackup'))return {error:true}
      return {data:await fs.promises.readFile(file,'utf8')}
    }
    if(typeof payload!=='string'||Buffer.byteLength(payload)>max||JSON.parse(payload)?.format!=='osu-wave-data')return {error:true}
    if(action==='backup'){
      const tmp=last+'.'+require('node:crypto').randomUUID()+'.tmp'
      try{
        await fs.promises.writeFile(tmp,payload,{mode:0o600,flag:'wx'})
        await fs.promises.rename(tmp,last)
      }finally{await fs.promises.unlink(tmp).catch(()=>{})}
      return {saved:true}
    }
    if(action==='export'){
      const result=await dialog.showSaveDialog(win,{title:tr('Экспорт'),filters,properties:['showOverwriteConfirmation'],
        defaultPath:join(app.getPath('documents'),'osu-wave.wavebackup')})
      if(result.canceled)return
      if(!result.filePath.toLowerCase().endsWith('.wavebackup'))return {error:true}
      await fs.promises.writeFile(result.filePath,payload,{mode:0o600})
      return {saved:true}
    }
  }catch{return {error:true}}
})
ipcMain.handle('playlist-file',async(event,action,data)=>{
  if(!trusted(event))return
  const share=require('./share.cjs'),filters=[{name:'osu!wave',extensions:['osuwave']}]
  try{
    if(action==='import'){
      const {filePaths,canceled}=await dialog.showOpenDialog(win,{title:tr('Импорт плейлиста'),properties:['openFile'],filters})
      if(!canceled)return await share.read(filePaths[0])
    }else if(action==='export'){
      const payload=share.encode(data)
      const {filePath,canceled}=await dialog.showSaveDialog(win,{title:tr('Поделиться плейлистом'),
        defaultPath:join(app.getPath('downloads'),share.filename(data.name)),filters,properties:['showOverwriteConfirmation']})
      if(canceled)return
      await share.write(filePath,payload)
      return {saved:true}
    }
  }catch{return {error:true}}
})
let lyricFiles,lookupLyrics
let translateTitle
ipcMain.handle('translate-title',(event,audio,language,target)=>{
  if(!trusted(event)||!libraryIndex.has(audio)||!audio.startsWith('file:'))return
  translateTitle??=require('./title-lookup.cjs').create()
  return translateTitle(libraryIndex.get(audio),language,target)
})
ipcMain.handle('lyrics',async(event,audio,action,options)=>{
  if(!trusted(event)||!libraryIndex.has(audio)||!audio.startsWith('file:'))return {error:true}
  if(action==='lookup'){
    lookupLyrics??=require('./lyrics-online.cjs').create()
    return lookupLyrics(libraryIndex.get(audio),options?.duration,options?.backup===true)
  }
  lyricFiles??=require('./lyrics-file.cjs').create(app.getPath('userData'),async()=>{
    const result=await dialog.showOpenDialog(win,{title:tr('Текст песни'),properties:['openFile'],
      filters:[{name:'LRC / TXT',extensions:['lrc','txt']}]})
    if(!result.canceled)return result.filePaths[0]
  })
  return lyricFiles(audio,action,options)
})
ipcMain.handle('save-wrapped',async(event,png)=>{
  if(!trusted(event)||typeof png!=='string'||png.length>9*1024*1024||!png.startsWith('data:image/png;base64,'))return 'error'
  try{
    const data=Buffer.from(png.slice(22),'base64')
    if(data.toString('hex',0,16)!=='89504e470d0a1a0a0000000d49484452'||data.readUInt32BE(16)!==1080||data.readUInt32BE(20)!==1350)return 'error'
    const result=await dialog.showSaveDialog(win,{
      title:tr('Сохранить PNG'),defaultPath:join(app.getPath('pictures'),'osu-wave-wrapped.png'),
      filters:[{name:'PNG',extensions:['png']}],properties:['showOverwriteConfirmation']
    })
    if(result.canceled)return
    if(path.extname(result.filePath).toLowerCase()!=='.png')return 'error'
    await fs.promises.writeFile(result.filePath,data)
    return 'saved'
  }catch{return 'error'}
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
let hitSkins=new Map()
ipcMain.handle('hit-skins',async event=>{
  if(!trusted(event))return []
  const current=roots
  const helper=require('./hit-skins.cjs')
  await helper.syncOfficialLazerSkins(skinRoot).catch(()=>{})
  const managed=await helper.discoverManagedSkins(skinRoot)
  const found=await require('./hitsounds.cjs').installed(current,library.skins(),managed)
  if(current!==roots)return []
  hitSkins=found
  const rank=name=>name==='osu! · Classic (Legacy)'?0:name.startsWith('osu! · ')?1:
    name.startsWith('imported · ')?2:3
  return [...hitSkins.keys()].sort((a,b)=>rank(a)-rank(b)||a.localeCompare(b))
})
ipcMain.handle('hit-skin-manage',async(event,action,name)=>{
  if(!trusted(event))return {ok:false}
  const helper=require('./hit-skins.cjs')
  try{
    let res
    if(action==='remove')res=await helper.removeHitSkin(name,skinRoot)
    else if(action==='import-osk'||action==='import-dir'){
      const result=await dialog.showOpenDialog(win,action==='import-osk'?
        {title:tr('Импортировать .osk'),properties:['openFile'],filters:[{name:'osu! skin',extensions:['osk']}]}:
        {title:tr('Папка скина'),properties:['openDirectory']})
      if(result.canceled||!result.filePaths[0])return {ok:false,canceled:true}
      res=await helper.importHitSkin(result.filePaths[0],skinRoot)
    }else return {ok:false}
    if(res.ok)hitSkins.clear()
    return res
  }catch{return {ok:false}}
})
ipcMain.handle('hit-objects',async(event,audio,index,skin,skinOnly,file)=>{
  if(!trusted(event)||!libraryIndex.has(audio))return
  const track=libraryIndex.get(audio)
  // The scan may have reordered difficulties while the settings were open.
  if(file&&track.charts?.[index]?.file!==file)index=track.charts?.findIndex(c=>c.file===file)
  try{return await require('./hitsounds.cjs').load(track,index,hitSkins.get(skin),skinOnly===true)}catch{}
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
ipcMain.handle('gallery',async(event,action,group,index)=>{
  if(!trusted(event))return
  const gallery=require('./gallery.cjs')
  if(action==='list')return gallery.catalog
  const url=gallery.link(action,group,index)
  if(!url)return false
  try{await shell.openExternal(url);return true}catch{return false}
})
ipcMain.handle('artist-data',async(event,action,name,entry)=>{
  if(!trusted(event))return
  if(action==='popular')return require('./popular.json')
  if(action==='directory')return require('./featured.json')
  if(!['links','more','open','songs'].includes(action))return
  try{
    if(action==='songs')return await require('./artist-links.cjs').songs(name)
    const data=await require('./artist-links.cjs').resources(name,action==='more')
    if(action!=='open')return data
    const target=data?.links.find(t=>t.group===entry?.group&&t.label===entry?.label)
    if(!target)return false
    await shell.openExternal(target.url)
    return true
  }catch{return false}
})
const oszFilters=[{name:'osu! (.osz)',extensions:['osz']}]
function hasInstalledSet(id){
  for(const t of libraryIndex.values())if(t.setId===id||t.charts?.some(c=>c.setId===id))return true
  return false
}
function refreshImports(){
  importReady=true
  send('sync')
}
const online=require('./online-search.cjs').createService({
  mapRoot,hasSet:hasInstalledSet,refresh:refreshImports,
  openDialog:()=>dialog.showOpenDialog(win,{filters:oszFilters,properties:['openFile','multiSelections']}),
  saveDialog:id=>dialog.showSaveDialog(win,{filters:oszFilters,defaultPath:id+'.osz',properties:['showOverwriteConfirmation']})
})
ipcMain.handle('online-search',async(event,params)=>{
  if(!trusted(event))return
  try{return await online.search(params)}catch(e){return {error:e.code||'network'}}
})
ipcMain.handle('online-download',async(event,id,opts)=>{
  if(!trusted(event))return
  // Only a native dialog may choose a destination. Never accept a renderer path.
  const options={mirror:opts?.mirror,noVideo:opts?.noVideo,saveOnly:opts?.saveOnly===true}
  try{return await online.downloadAndImport(id,options,p=>send('onlineProgress',p))}
  catch(e){return {ok:false,error:e.code||'unavailable'}}
})
ipcMain.handle('online-cancel',(event,id)=>trusted(event)&&online.cancel(id))
ipcMain.handle('import-osz-direct',(event,paths)=>trusted(event)&&online.importLocalOsz(paths))

let rendererReady=false
const incomingOsz=new Set()
function receiveOsz(args){
  for(const file of args)if(typeof file==='string'&&/\.osz$/i.test(file)&&path.isAbsolute(file)&&fs.existsSync(file))incomingOsz.add(file)
  if(!rendererReady||!incomingOsz.size)return
  const files=[...incomingOsz]
  incomingOsz.clear()
  online.importLocalOsz(files).then(result=>send('playImportedOsz',result),
    ()=>send('playImportedOsz',{errors:files}))
}
receiveOsz(process.argv)
app.on('open-file',(event,file)=>{
  if(/\.osz$/i.test(file)){event.preventDefault();receiveOsz([file])}
})
app.on('second-instance',(_,args)=>{
  if(win&&!win.isDestroyed()&&!args.includes('--wave-login'))mode('full')
  receiveOsz(args)
})
let mapStore
ipcMain.handle('map-store',async(event,action,id)=>{
  if(!trusted(event))return
  mapStore??=require('./map-store.cjs').create(win,mapRoot,hasInstalledSet,progress=>send('mapProgress',progress),refreshImports)
  return mapStore(action,id)
})
ipcMain.handle('catalogue',()=>require('./owc.json').rows)
ipcMain.handle('map',async(_,action,id)=>{
  const t=require('./owc.json').rows.find(row=>row.mapId===id)
  if(action==='set'&&Number.isSafeInteger(id)&&id>0)
    return shell.openExternal('https://osu.ppy.sh/beatmapsets/'+id)
  if(action==='site' && t){
    await shell.openExternal('https://osu.ppy.sh/beatmapsets/'+t.setId+'#osu/'+t.mapId)
    return true
  }
  if(action==='folder' && fs.existsSync(downloads))return shell.openPath(downloads)
  return false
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
// The player remains the first window. Keep login, mini and capsule starts unobtrusive.
function showLaunchPanel(player,icon){
  const panel=new BrowserWindow({width:372,height:192,show:false,frame:false,resizable:false,
    minimizable:false,maximizable:false,fullscreenable:false,skipTaskbar:true,icon,
    backgroundColor:'#1c1b20',webPreferences:{sandbox:true,contextIsolation:true,nodeIntegration:false}})
  panel.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  panel.webContents.on('will-navigate',event=>event.preventDefault())
  let timer,shownAt=0,loaded=false,done=false
  const finish=()=>{
    if(done)return
    done=true
    clearTimeout(timer)
    if(!panel.isDestroyed())panel.destroy()
    if(!player.isDestroyed()&&!player.isVisible()&&!player.isMinimized()&&view==='full')player.show()
  }
  const reveal=()=>{
    if(!done&&loaded&&shownAt){
      clearTimeout(timer)
      timer=setTimeout(finish,Math.max(0,shownAt+800-Date.now()))
    }
  }
  panel.once('ready-to-show',()=>{
    if(done)return
    panel.showInactive()
    shownAt=Date.now()
    reveal()
  })
  player.once('ready-to-show',()=>{loaded=true;reveal()})
  player.once('closed',finish)
  player.once('show',finish)
  player.webContents.once('did-fail-load',finish)
  panel.once('closed',()=>{if(!done&&!player.isDestroyed())player.close()})
  timer=setTimeout(finish,8000)
  panel.loadFile(join(__dirname,'launch.html')).catch(finish)
}
function logo(){
  return nativeImage.createFromPath(join(__dirname,'..','dist','wave.png'))
}
// The draggable area of the mini window does not receive DOM mouse events.
let hoverTimer,miniDelay=1600,miniPinned=false,miniLayout,fullMaximized=false
let dimensions=miniWindow.size(),passing=false,inside=false
let fullscreenMonitor,hideFullscreen=false,pinRecovery
const wayland=process.platform==='linux'&&app.commandLine.getSwitchValue('ozone-platform')!=='x11'&&
  (process.env.XDG_SESSION_TYPE==='wayland'||!!process.env.WAYLAND_DISPLAY)
const plasma=!!wayland&&(/(?:^|:)KDE(?:$|:)/i.test(process.env.XDG_CURRENT_DESKTOP||'')||process.env.KDE_SESSION_VERSION==='6')
const alphaSupported=process.platform==='win32'||process.platform==='darwin'
ipcMain.handle('mini-support',()=>({alpha:alphaSupported,position:!wayland,pass:!wayland,fullscreen:hasTaskbar}))
function watchFullscreen(){
  if(view==='mini'&&hideFullscreen)fullscreenMonitor?.watch()
}
function applyPin(){
  if(view!=='mini'||win.isDestroyed()||wayland)return
  if(hasTaskbar&&miniPinned)miniWindow.pin(win)
  else win.setAlwaysOnTop(miniPinned,'floating')
  if(miniPinned)pinRecovery?.schedule()
  else pinRecovery?.cancel()
}
function restoreClicks(){
  if(!passing)return
  passing=false
  if(win.isDestroyed())return
  win.setIgnoreMouseEvents(false)
  updateTray()
  watchMini()
}
ipcMain.handle('mini-pass',(event,expected)=>{
  if(!trusted(event)||wayland||view!=='full'||!fullShortcut||expected!==fullShortcut||
    !registered.has(fullShortcut)||!globalShortcut.isRegistered(fullShortcut))return false
  mode('mini')
  try{
    win.setIgnoreMouseEvents(true)
    passing=true
    updateTray()
    watchMini()
    win.blur()
    return true
  }catch{
    mode('full')
    return false
  }
})
ipcMain.on('mini-inside',(event,over)=>{
  if(wayland&&trusted(event))inside=over===true
})
ipcMain.on('mini-delay',(event,ms,pinned,width,alpha,action,hide)=>{
  if(!trusted(event)||!Number.isInteger(ms)||ms< -1||ms>10000)return
  const prev=dimensions
  if(hasTaskbar&&typeof hide==='boolean'&&hide!==hideFullscreen){
    hideFullscreen=hide
    if(hide)watchFullscreen()
    else fullscreenMonitor.stop(true)
  }
  dimensions=miniWindow.size(width,alpha)
  if(action==='reset')miniLayout.reset()
  if(view==='mini'){
    if(dimensions.width!==prev.width||action==='reset')miniLayout.apply(dimensions.width,action)
    if(alphaSupported&&dimensions.alpha!==prev.alpha)win.setOpacity(dimensions.alpha/100)
  }
  const changed=miniDelay!==ms
  miniDelay=ms
  if(typeof pinned==='boolean'&&miniPinned!==pinned){
    miniPinned=pinned
    applyPin()
  }
  if(view==='mini'&&changed)watchMini()
})
function watchMini(){
  clearInterval(hoverTimer)
  send('miniIdle',passing?'pass':false)
  if(passing)return
  if(miniDelay<0||view!=='mini'||!win.isVisible()||win.isMinimized())return
  let outside=Date.now(),idle=false
  hoverTimer=setInterval(()=>{
    if(win.isDestroyed())return clearInterval(hoverTimer)
    let over=inside
    if(!wayland){
      const p=screen.getCursorScreenPoint(),b=win.getBounds()
      over=p.x>=b.x&&p.x<b.x+b.width&&p.y>=b.y&&p.y<b.y+b.height
    }
    if(over)outside=Date.now()
    const next=!over&&Date.now()-outside>=miniDelay
    if(idle!==next){idle=next;send('miniIdle',idle)}
  },75)
}
function panelAvailable(){
  return plasma||hasTaskbar||(!wayland&&!!require('./taskbar.cjs').panelRect(screen.getPrimaryDisplay(),capsuleDisplay))
}
function mode(next){
  restoreClicks()
  hideOnPanel=false
  if(next!=='mini')pinRecovery?.cancel()
  if(next!=='mini'||fullscreenMonitor?.hidden())fullscreenMonitor?.stop()
  if(next==='bar'){
    if(!hasCapsule)return
    if(!panelAvailable())return send('panelUnavailable')
    if(plasma){
      showBar()
      if(detachBar?.active)win.hide()
      else if(detachBar&&!detachBar.active)send('plasmaStarting')
      return
    }
    if(!hasTaskbar&&!pill?.isVisible())hideOnPanel=true
    showBar()
    if(hasTaskbar||pill?.isVisible())win.hide()
    return
  }
  if(win.isMinimized())win.restore()
  if(view===next){
    if(next==='mini'&&!wayland)win.showInactive()
    else win.show()
    applyPin()
    watchFullscreen()
    return
  }
  if(view==='full'){
    fullMaximized=win.isMaximized()
    fullBounds=win.getNormalBounds()
    if(fullMaximized)win.unmaximize()
  }else miniLayout.leave()
  // A tiling WM decides whether to float the window when it is mapped.
  if(process.platform==='linux'&&win.isVisible())win.hide()
  view=next
  win.setResizable(true)
  if(process.platform==='linux')win.setMaximumSize(0,0)
  win.setMinimumSize(1,1)
  if(!wayland)win.setAlwaysOnTop(false)
  if(next==='mini'){
    miniLayout.apply(dimensions.width)
    if(alphaSupported)win.setOpacity(dimensions.alpha/100)
    win.setResizable(false)
  }else{
    if(alphaSupported)win.setOpacity(1)
    if(wayland)win.setSize(fullBounds.width,fullBounds.height)
    else win.setBounds(miniWindow.restoreLibrary(fullBounds,screen.getAllDisplays(),screen.getDisplayMatching(win.getBounds())))
    win.setMinimumSize(820,550)
    if(fullMaximized)win.maximize()
  }
  if(next==='mini'&&!wayland)win.showInactive()
  else win.show()
  watchMini()
  applyPin()
  watchFullscreen()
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
  if(!hasCapsule)return
  if(barMode!=='visible'){
    hideOnPanel=false
    if(pill && !pill.isDestroyed())pill.destroy()
    return
  }
  if(!pill){
    pill=new BrowserWindow({width:162,height:32,minWidth:1,minHeight:1,show:false,frame:false,resizable:false,
      focusable:false,skipTaskbar:true,hasShadow:false,thickFrame:false,roundedCorners:false,
      transparent:true,backgroundColor:'#00000000',
      webPreferences:{...(plasma?{offscreen:true,backgroundThrottling:false}:{}),preload:join(__dirname,'pill-preload.cjs'),sandbox:true}})
    pill.webContents.setWindowOpenHandler(()=>({action:'deny'}))
    pill.webContents.on('will-navigate',e=>e.preventDefault())
    pill.webContents.once('did-finish-load',()=>{pillReady=true;syncBar()})
    pill.on('show',()=>send('capsuleVisible',true))
    pill.on('hide',()=>send('capsuleVisible',false))
    pill.on('closed',()=>{
      send('capsuleVisible',false)
      stopProbe()
      pillReady=false
      pill=null
    })
    pill.loadFile(join(__dirname,'pill.html'))
  }
  if(pillReady){
    pill.webContents.send('media',{...media,customCursor,language:language(),capsuleDisplay})
    if(plasma){
      detachBar??=require('./plasma.cjs').attach(pill,process.env.XDG_DATA_HOME||join(app.getPath('home'),'.local','share'),
        ()=>capsuleDisplay,active=>send('capsuleVisible',active),()=>send('plasmaFailed'),()=>send('plasmaSetup'))
      return
    }
    const host=require('./taskbar.cjs')
    detachBar??=hasTaskbar?host.attach(pill,screen,()=>capsuleDisplay):host.attachPanel(pill,screen,()=>capsuleDisplay,wayland)
    if(hideOnPanel){
      hideOnPanel=false
      if(pill.isVisible())win.hide()
      else {win.showInactive();send('panelUnavailable')}
    }
  }
}
ipcMain.on('capsule-signal',(event,progress,levels)=>{
  if(!pillReady||!(plasma?detachBar?.active:pill?.isVisible())||!trusted(event)||!Number.isFinite(progress))return
  if(levels!==null&&(!Array.isArray(levels)||levels.length!==19||!levels.every(Number.isFinite)))return
  pill.webContents.send('capsule-signal',progress,levels)
})
ipcMain.on('capsule-display',(event,prefs)=>{
  if(!hasCapsule||!trusted(event))return
  const previous=capsuleDisplay
  capsuleDisplay=capsuleView.read(prefs)
  if(previous.align!==capsuleDisplay.align&&tray)updateTray()
  if(previous.size!==capsuleDisplay.size||previous.position!==capsuleDisplay.position)detachBar?.relayout()
  if(pillReady)pill.webContents.send('pill-style',capsuleDisplay)
})
ipcMain.on('pill',(event,id,value)=>{
  if(event.sender!==pill?.webContents)return
  if(id==='position'&&Number.isInteger(value)&&value>=0&&value<=100)send('capsulePosition',value)
  if(['play','prev','next','like'].includes(id))send(id)
  if(id==='volume' && Number.isInteger(value) && value>=0 && value<=100)send(id,value)
  if(id==='full'||id==='mini')mode(id)
  if(id==='hide')send('taskbar',false)
  if(id==='menu')tray.popUpContextMenu()
})
ipcMain.on('appearance',(_,enabled,cursor)=>{
  customCursor=cursor
  if(!hasCapsule)return
  if(enabled&&!hasTaskbar&&!panelAvailable()&&barMode==='off')send('panelUnavailable')
  if(!enabled)barMode='off'
  else if(barMode==='off')barMode='visible'
  syncBar()
  updateTray()
})
function status(_,state){
  media=state
  media.label=String(media.label||'osu!wave').slice(0,120)
  // Leave the play control available on pause. Hiding it is persistent.
  if(media.playing && barMode==='auto')barMode='visible'
  syncBar()
  updateTray()
}
function updateTray(){
  if(!win||win.isDestroyed()||!tray||tray.isDestroyed())return
  const {label,playing,speed}=media
  const key=JSON.stringify([label,playing,speed,barMode,media.rate,passing,capsuleDisplay.align])
  if(key===menuKey)return
  menuKey=key
  win.webContents.send('action','barState',barMode==='visible')
  tray.setToolTip(label)
  tray.setContextMenu(Menu.buildFromTemplate([
    {label,enabled:false},
    ...passing?[{label:tr('Вернуть управление'),click:restoreClicks}]:[],
    ...[['Назад','prev'],[playing?'Пауза':'Играть','play'],['Дальше','next']].map(([label,id])=>({label:tr(label),click:()=>send(id)})),
    {type:'separator'},
    ...[['DC   ×0.75','dc'],['HT   ×0,75','ht'],['Обычная   ×1','nm'],['DT   ×1,5','dt'],['NC   ×1,5','nc'],
      ...speed==='custom'?[[media.rate+'×','custom']]:[]].map(([label,id])=>({
      label:tr(label),type:'radio',checked:(speed||'nm')===id,click:()=>send(id)
    })),
    {type:'separator'},{label:tr('Библиотека'),click:()=>mode('full')},
    {label:tr('Мини-плеер'),click:()=>mode('mini')},
    {label:tr('Настроить мини-плеер'),click:()=>{mode('full');send('miniSettings')}},
    ...hasCapsule?[barMode==='visible'
      ? {label:tr('Скрыть с панели задач'),click:()=>send('taskbar',false)}
      : {label:tr('Показать на панели задач'),click:showBar},
    {label:tr('Оставить только капсулу'),click:()=>mode('bar')},
    ...plasma?[]:[{label:tr('Положение капсулы'),submenu:Object.entries({left:'Слева',center:'По центру',right:'Справа',free:'Свободно'})
      .map(([align,title])=>({type:'radio',label:tr(title),checked:align===capsuleDisplay.align,
        click:()=>send('capsuleAlign',align)}))}],
    {label:tr('Настроить капсулу'),click:()=>{mode('full');send('capsuleOpen')}}]:[],
    {type:'separator'},{label:tr('Выход'),click:()=>app.quit()}
  ]))
}
const findSources=()=>findGameFolders({appData:app.getPath('appData'),home:app.getPath('home')},roots)
ipcMain.handle('find-sources',event=>trusted(event)?findSources():[])
ipcMain.handle('tempo-batch',(event,action)=>trusted(event)?library.tempoBatch(action,cache):undefined)
ipcMain.handle('library',async(event,action,previous)=>{
  if(!trusted(event))return
  // Old OWC downloads can be opened in Explorer to install in osu!. They
  // are no longer a desktop playback source, including after a cache restore.
  const visibleLibrary=result=>{
    if(!result)return
    const hasDownloads=fs.existsSync(downloads)
    const {visible,transport}=require('./media-index.cjs')
    libraryIndex=new Map()
    connectCollections=result.collections||[]
    const tracks=result.tracks.map(t=>{
      libraryIndex.set(t.audio,t)
      return visible(t)
    })
    if(action!=='cache'){
      indexedLibrary=libraryIndex
      verifiedLibrary=cloudEnabled?require('./cloud-library.cjs').installed(indexedLibrary,
        library.trustedIndex()&&!result.errors.length):undefined
    }
    const response=transport({...result,tracks,roots,hasDownloads},previous)
    if(action!=='cache'&&(action!=='auto'||response.data))cloud?.schedule()
    if(action==='auto'&&response.data&&previous&&previous===sentRevision){
      const delta=result.tracks.map((t,i)=>sentPositions.get(t)??tracks[i])
      response.data=JSON.stringify({tracks:delta,collections:result.collections})
      response.delta=true
    }
    sentPositions=new WeakMap()
    result.tracks.forEach((t,i)=>sentPositions.set(t,i))
    sentRevision=response.revision
    return response
  }
  if(action==='cache'){
    if(autoDiscover)roots=(await findSources()).map(s=>s.root)
    const saved=await library.restore(roots,cache)
    return visibleLibrary(saved)
  }
  let next=roots
  const imported=action==='auto'&&importReady
  if(imported){
    importReady=false
    if(!roots.includes(mapRoot))next=distinctRoots([...roots,mapRoot],downloads)
  }
  if(action==='refresh'&&autoDiscover&&!roots.length){
    const found=await findSources()
    if(found.length)next=found.map(s=>s.root)
  }
  if(action==='add'){
    const result=await dialog.showOpenDialog(win,{title:tr('Папка Songs или папка с client.realm'),properties:['openDirectory']})
    if(result.canceled)return
    next=distinctRoots([...roots,...result.filePaths],downloads)
    if(next.length===roots.length)return {notice:'Эта папка уже подключена'}
  }else if(typeof action?.connect==='string'){
    const found=(await findSources()).find(s=>s.root===action.connect)
    if(!found)return {notice:'Папка недоступна. Повторите поиск.'}
    next=distinctRoots([...roots,found.root],downloads)
  }else if(typeof action?.disconnect==='string'){
    next=roots.filter(p=>p!==action.disconnect)
  }
  // A new listener may install osu! after starting the player for the first
  // time. Only persist an empty list when the user explicitly disconnects.
  const updated=next!==roots
  if(updated){hitSkins.clear();cursorFiles=[]}
  if(updated||roots.length&&!fs.existsSync(config)){
    fs.writeFileSync(config+'.tmp',JSON.stringify(next))
    fs.renameSync(config+'.tmp',config)
    roots=next
    autoDiscover=false
  }
  const paths=roots
  const incremental=updated||action==='auto'
  const startup=action===undefined
  if(startup&&previous&&previous===sentRevision&&library.fastStart(paths)){
    if(library.trustedIndex()){
      indexedLibrary=libraryIndex
      verifiedLibrary=require('./cloud-library.cjs').installed(indexedLibrary,true)
      return {deferred:true}
    }
    let finish
    const ready=new Promise(resolve=>{finish=resolve})
    deferredIndex={ready,finish}
    if(cloud?.active())library.verify()
    return {deferred:true}
  }
  const quiet=action==='auto'||startup&&!!previous
  const result=await library.refresh(paths,incremental,imported?mapRoot:undefined,quiet?undefined:progress=>send('libraryProgress',progress),startup)
  if(result && !result.errors.length)await library.save(paths,cache).catch(()=>{})
  const response=visibleLibrary(result)
  if(response&&deferredIndex){
    deferredIndex.finish()
    deferredIndex=undefined
    response.verified=true
  }
  return response
})
let cursorFiles=[]
let systemCursor
ipcMain.handle('system-cursor',(event,action,value)=>{
  if(!trusted(event)||!hasTaskbar)return 'error'
  if(action==='test'&&!win.isFocused())return 'error'
  systemCursor??=require('./system-cursor.cjs').create(nativeImage)
  return systemCursor.handle(action,value)
})
app.on('before-quit',()=>systemCursor?.stop())
ipcMain.handle('list-cursors',async event=>{
  if(!trusted(event))return []
  const current=roots,cursors=require('./skin-cursor.cjs')
  const found=await cursors.installedCursors(current,library.skins())
  if(current!==roots)return []
  cursorFiles=found
  return cursors.labels(found)
})
ipcMain.handle('pick-cursor',async(event,index)=>{
  if(!trusted(event))return
  if(index!==undefined){
    if(!Number.isInteger(index)||!cursorFiles[index])return {error:true}
    try{return await require('./skin-cursor.cjs').readInstalled(cursorFiles[index])}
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
ipcMain.handle('wallpaper',async(event,target)=>{
  if(!trusted(event))return
  const result=await dialog.showOpenDialog(win,{title:tr(target==='player'?'Фон плеера':'Фон мини-плеера'),properties:['openFile'],
    filters:[{name:tr('Изображения'),extensions:['png','jpg','jpeg','webp']}]})
  if(result.canceled)return
  return pathToFileURL(result.filePaths[0]).href
})
// The media element can play remote clips, but their samples aren't readable
// from the file-origin renderer. Only request a numbered osu! beatmap preview.
let previewWaveRequest
ipcMain.handle('preview-wave',async(event,id)=>{
  if(!trusted(event)||!Number.isSafeInteger(id)||id<1||id>9999999999)return
  previewWaveRequest?.abort()
  const request=previewWaveRequest=new AbortController()
  const timeout=setTimeout(()=>request.abort(),9000)
  try{
    const response=await fetch('https://b.ppy.sh/preview/'+id+'.mp3',{signal:request.signal,redirect:'error'})
    const limit=2*1024*1024
    if(!response.ok||Number(response.headers.get('content-length'))>limit)return
    const chunks=[]
    let size=0
    for await(const part of response.body){
      size+=part.length
      if(size>limit)return
      chunks.push(part)
    }
    if(size)return Buffer.concat(chunks,size)
  }catch{ /* Playback does not depend on the waveform. */ }
  finally{
    clearTimeout(timeout)
    request.abort()
    if(previewWaveRequest===request)previewWaveRequest=null
  }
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
  if(['support-en','support-ru','support-ja','support-zh'].includes(cmd)&&trusted(event)){
    const locale=cmd.slice(8)
    const url='https://tohrumeow.github.io/osu-wave/'+(locale==='en'||locale==='zh'?'':locale+'/')+'support/'
    shell.openExternal(url).catch(()=>dialog.showErrorBox('osu!wave',url))
    return
  }
  if((cmd==='website'||cmd==='repository'||cmd==='osu')&&trusted(event)){
    const url=cmd==='osu'?'https://osu.ppy.sh/':cmd==='website'?'https://tohrumeow.github.io/osu-wave/':'https://github.com/tohrumeow/osu-wave'
    shell.openExternal(url).catch(()=>dialog.showErrorBox('osu!wave',url))
    return
  }
  if((cmd==='telegram'||cmd==='tiktok')&&trusted(event)){
    const url=cmd==='telegram'?'https://t.me/osuwave':'https://www.tiktok.com/@osuwaveuwu'
    shell.openExternal(url).catch(()=>dialog.showErrorBox('osu!wave',url))
    return
  }
  if(cmd==='mini')mode(view==='mini'?'full':'mini')
  if(cmd==='bar'||cmd==='full')mode(cmd)
  if(cmd==='hide'){fullscreenMonitor?.stop();win.hide()}
  if(cmd==='toggleBar')runKey('bar')
  if(cmd==='min'){keepCapsule();win.minimize()}
  if(cmd==='quit')app.quit()
})
if(!app.requestSingleInstanceLock())app.quit()
else app.whenReady().then(()=>{
  const firstOpen=require('./startup.cjs').claimLaunch(app.getPath('userData'),freshProfile)
  lastfm=require('./lastfm.cjs').create({dir:app.getPath('userData'),storage:safeStorage,sharedAccess:true,
    open:url=>shell.openExternal(url),notify:state=>send('lastfm',state)})
  app.on('before-quit',()=>lastfm?.stop())
  const openBrowser=async url=>{
    try{await shell.openExternal(url)}
    catch(error){
      if(process.platform!=='linux'||!url.startsWith('https://osu.ppy.sh/'))throw error
      const run=require('node:util').promisify(require('node:child_process').execFile)
      await run('xdg-open',[url],{timeout:15000})
    }
  }
  if(cloudEnabled)cloud=require('./cloud-library.cjs').create(app.getPath('userData'),safeStorage,()=>verifiedLibrary)
  identity=require('./identity.cjs')(app.getPath('userData'),safeStorage,openBrowser,undefined,undefined,
    async(signal,ready)=>{
      const user=await require('./oauth.cjs').sharedLogin(openBrowser,signal,ready,async(url,options)=>{
        try{return await fetch(url,options)}
        catch(e){
          if(signal.aborted||JSON.parse(options.body).action!=='begin')throw e
          // Chromium uses the system proxy and certificate store.
          return require('electron').net.fetch(url,{...options,credentials:'omit',signal:AbortSignal.any([signal,AbortSignal.timeout(16000)])})
        }
      },cloudEnabled)
      if(!signal.aborted&&cloud)cloudTicket=user.library
      return user
    })
  if(cloud)identity('info').then(({account})=>{
    cloud.resume(account?.id)
    if(deferredIndex&&cloud.active())library.verify()
  })
  const ses=session.defaultSession
  const playerPage=pathToFileURL(join(__dirname,'index.html')).href
  const localPlayer=wc=>!!wc&&wc===win?.webContents&&wc.getURL()===playerPage
  ses.setPermissionRequestHandler((wc,permission,done,details)=>
    done(permission==='fullscreen'&&details.isMainFrame&&localPlayer(wc)))
  ses.setPermissionCheckHandler((wc,permission,origin,details)=>
    ['speaker-selection','fullscreen'].includes(permission)&&details.isMainFrame&&origin.startsWith('file:')&&localPlayer(wc))
  ses.webRequest.onBeforeRequest({urls:['http://*/*','https://*/*']},(details,done)=>{
    const url=new URL(details.url)
    const allowed=url.protocol==='https:'&&!url.port&&!url.username&&!url.password&&
      (['a.ppy.sh','assets.ppy.sh','b.ppy.sh'].includes(url.hostname)||
        (details.resourceType==='image'&&url.hostname==='osu.ppy.sh'&&url.pathname.startsWith('/wiki/images/shared/news/')))&&
      details.method==='GET'
    done({cancel:!allowed})
  })
  app.on('before-quit',()=>{discord.stop();identity('cancel');require('./story-files.cjs').clear()})
  const icon=logo()
  try{
    const saved=JSON.parse(fs.readFileSync(config,'utf8'))
    if(!Array.isArray(saved))throw Error('Invalid folders')
    roots=distinctRoots(saved,downloads)
  }catch{roots=[];autoDiscover=true}
  const initialView=startup.atLogin()
  win=new BrowserWindow({width:1160,height:760,minWidth:820,minHeight:550,frame:false,icon,show:!initialView&&!firstOpen,
    backgroundColor:'#141416',webPreferences:{preload:join(__dirname,'preload.cjs'),additionalArguments:hasTaskbar?['--wave-persist']:plasma?['--wave-plasma']:[],
      sandbox:true,contextIsolation:true,nodeIntegration:false,backgroundThrottling:false}})
  miniLayout=miniWindow.layout(win,screen,join(app.getPath('userData'),'mini-position.json'),wayland)
  if(hasTaskbar){
    fullscreenMonitor=require('./mini-fullscreen.cjs').monitor(win,screen)
    pinRecovery=miniWindow.pinRecovery(win,()=>view==='mini'&&miniPinned)
  }
  win.on('move',()=>{
    if(view==='mini'){
      miniLayout.moved()
      fullscreenMonitor?.check()
    }
  })
  win.on('close',miniLayout.flush)
  if(hasTaskbar)win.on('close',()=>win.webContents.session.flushStorageData())
  function refit(){
    if(win.isDestroyed()||view!=='mini'||win.isMinimized())return
    miniLayout.apply(dimensions.width)
    applyPin()
    watchFullscreen()
  }
  for(const name of ['display-added','display-removed','display-metrics-changed'])screen.on(name,refit)
  powerMonitor.on('suspend',()=>send('suspend'))
  powerMonitor.on('resume',()=>{restoreClicks();refit();send('resume')})
  win.on('hide',()=>{
    if(fullscreenMonitor?.hidden())return
    fullscreenMonitor?.stop()
    restoreClicks()
  })
  win.on('minimize',()=>{fullscreenMonitor?.stop();restoreClicks()})
  win.on('closed',()=>fullscreenMonitor?.stop())
  for(const name of ['did-start-loading','render-process-gone'])win.webContents.on(name,restoreClicks)
  for(const name of ['did-start-loading','render-process-gone','destroyed'])win.webContents.on(name,()=>{systemCursor?.stop();phoneBridge?.stop()})
  for(const name of ['show','restore','hide','minimize'])win.on(name,watchMini)
  // Audio scheduling stays live in the tray. Notify only the visual layers.
  const visibility=()=>send('windowVisible',win.isVisible()&&!win.isMinimized())
  for(const name of ['show','restore','hide','minimize'])win.on(name,visibility)
  win.webContents.on('did-finish-load',visibility)
  for(const name of ['did-start-loading','render-process-gone'])win.webContents.on(name,()=>{
    localApi?.stop()
    localMedia={}
  })
  win.on('show',applyPin)
  win.on('show',watchFullscreen)
  win.on('restore',refit)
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
  updateAlerts=createUpdateAlerts({platform:process.platform,tray,Notification:require('electron').Notification,icon,tr,open:()=>{mode('full');send('reviewUpdate')}})
  tray.on('click',()=>mode(win.isVisible() && view==='full'?'mini':'full'))
  updateTray()
  win.webContents.on('did-start-loading',()=>{rendererReady=false})
  win.webContents.on('did-finish-load',()=>{rendererReady=true;receiveOsz([])})
  if(initialView)win.webContents.once('did-finish-load',()=>{
    if(win.isVisible())return
    // Keep an empty/new library reachable for setup and never call play on login.
    if(!freshProfile&&initialView==='bar'&&hasCapsule&&panelAvailable()){
      if(plasma)win.showInactive()
      hideOnPanel=!hasTaskbar&&!plasma
      barMode='visible'
      syncBar()
      updateTray()
    }else if(!freshProfile&&initialView==='mini')mode('mini')
    else win.showInactive()
  })
  if(!initialView&&firstOpen)showLaunchPanel(win,icon)
  win.loadFile(join(__dirname,'index.html'))
})
