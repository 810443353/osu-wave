const {contextBridge,ipcRenderer:ipc,webUtils}=require('electron')
if(process.isMainFrame&&location.protocol==='file:'&&process.argv.includes('--wave-persist')){
  const copy=ipc.sendSync('player-settings')
  if(copy){
    // Only repair missing values. Explicit empty lists and changed preferences win.
    for(const [key,value] of Object.entries(copy.saved)){
      try{
        const before=localStorage.getItem(key)
        if(before===null)localStorage.setItem(key,value)
        else if(key==='playlists'){
          let rows
          try{rows=JSON.parse(before)}catch{}
          if(!Array.isArray(rows)||!rows.every(p=>typeof p?.name==='string'&&Array.isArray(p.songs)))localStorage.setItem(key,value)
        }
      }catch{console.warn('Could not restore a player setting')}
    }
    let previous={},timer
    function checkpoint(force=false){
      clearTimeout(timer)
      const data={}
      for(const key of copy.keys){
        const value=localStorage.getItem(key)
        if(value!==null)data[key]=value
      }
      if(!force&&copy.keys.every(key=>data[key]===previous[key]))return
      if(ipc.sendSync('player-settings',data))previous=data
    }
    const schedule=()=>{clearTimeout(timer);timer=setTimeout(checkpoint,500)}
    window.addEventListener('change',schedule,true)
    window.addEventListener('click',schedule,true)
    window.addEventListener('wave-playlists-saved',()=>checkpoint())
    window.addEventListener('pagehide',()=>checkpoint(true))
    setInterval(checkpoint,30000)
  }
}
// The renderer writes default preferences during startup, even with no songs.
const emptyStorage=process.isMainFrame&&location.protocol==='file:'&&localStorage.length===0
if(process.isMainFrame&&location.protocol==='file:'&&localStorage.getItem('waveBackupV2')!=='1'){
  const data={}
  for(const key of ['appearance','autoUpdates','design','designs','discordPresence','favorites','global',
    'globalTyping','keys','lang','last','listening','miniDisplay','ncDrums','order','playlists',
    'previewLikes','speed','volume']){
    const value=localStorage.getItem(key)
    if(value!==null)data[key]=value
  }
  ipc.invoke('backup-v2',data).then(ok=>{
    if(ok)localStorage.setItem('waveBackupV2','1')
  }).catch(()=>{})
}
contextBridge.exposeInMainWorld('player',{
  plasma:process.argv.includes('--wave-plasma'),
  platform:process.platform,
  phoneExport:(action,data)=>ipc.invoke('phone-export',action,data),
  connect:(action,data)=>ipc.invoke('wave-connect',action,data),
  firstRun:async()=>emptyStorage&&await ipc.invoke('first-run'),
  library:(action,previous)=>ipc.invoke('library',action,previous),
  tempoBatch:action=>ipc.invoke('tempo-batch',action),
  findSources:()=>ipc.invoke('find-sources'),
  setup:(lang,keys)=>ipc.invoke('setup',lang,keys),
  updates:(action,revision)=>ipc.invoke('updates',action,revision),
  catalogue:()=>ipc.invoke('catalogue'),
  artistData:(action,name,entry)=>ipc.invoke('artist-data',action,name,entry),
  gallery:(action,group,index)=>ipc.invoke('gallery',action,group,index),
  lastfm:(action,value)=>ipc.invoke('lastfm',action,value),
  profile:key=>ipc.invoke('profile',key),
  identity:(action,value)=>ipc.invoke('identity',action,value),
  saveCover:(audio,cover)=>ipc.invoke('save-cover',audio,cover),
  startup:(enabled,view)=>ipc.invoke('startup',enabled,view),
  hitSkins:()=>ipc.invoke('hit-skins'),
  manageHitSkin:(action,name)=>ipc.invoke('hit-skin-manage',action,name),
  previewWave:id=>ipc.invoke('preview-wave',id),
  hits:(audio,index,skin,skinOnly,file)=>ipc.invoke('hit-objects',audio,index,skin,skinOnly,file),
  saveWrapped:png=>ipc.invoke('save-wrapped',png),
  lyrics:(audio,action,prefs)=>ipc.invoke('lyrics',audio,action,prefs),
  translateTitle:(audio,language,target)=>ipc.invoke('translate-title',audio,language,target),
  copyMap:id=>ipc.invoke('copy-map',id),
  roomHash:url=>ipc.invoke('room-hash',url),
  copyRoom:code=>ipc.invoke('room-copy',code),
  transfer:(action,payload)=>ipc.invoke('transfer',action,payload),
  playlistFile:(action,data)=>ipc.invoke('playlist-file',action,data),
  story:(audio,load)=>ipc.invoke('story',audio,load),
  map:(action,id)=>ipc.invoke('map',action,id),
  mapStore:(action,id)=>ipc.invoke('map-store',action,id),
  onlineSearch:params=>ipc.invoke('online-search',params),
  onlineDownload:(setId,opts)=>ipc.invoke('online-download',setId,opts),
  onlineCancel:setId=>ipc.invoke('online-cancel',setId),
  importOszDirect:paths=>ipc.invoke('import-osz-direct',paths),
  pathForFile:file=>webUtils.getPathForFile(file),
  preview:id=>ipc.invoke('preview',id),
  wallpaper:target=>ipc.invoke('wallpaper',target),
  listCursors:()=>ipc.invoke('list-cursors'),
  systemCursor:(action,value)=>ipc.invoke('system-cursor',action,value),
  pickCursor:index=>ipc.invoke('pick-cursor',index),
  localApi:(action,data)=>ipc.invoke('local-api',action,data),
  localStatus:state=>ipc.send('local-status',state),
  status:state=>ipc.send('status',state),
  presence:(track,receive=false)=>ipc.send('discord',track,receive),
  appearance:(enabled,cursor)=>ipc.send('appearance',enabled,cursor),
  capsuleSignal:(progress,levels)=>ipc.send('capsule-signal',progress,levels),
  capsuleDisplay:value=>ipc.send('capsule-display',value),
  miniSupport:()=>ipc.invoke('mini-support'),
  miniPass:key=>ipc.invoke('mini-pass',key),
  miniInside:over=>ipc.send('mini-inside',over),
  miniDelay:(ms,pinned,width,alpha,action,hide)=>ipc.send('mini-delay',ms,pinned,width,alpha,action,hide),
  window:cmd=>ipc.send('window',cmd),
  listen:fn=>ipc.on('action',(_,id,value)=>fn(id,value))
})
