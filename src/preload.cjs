const {contextBridge,ipcRenderer:ipc}=require('electron')
contextBridge.exposeInMainWorld('player',{
  library:a=>ipc.invoke('library',a),
  setup:(lang,keys)=>ipc.invoke('setup',lang,keys),
  catalogue:()=>ipc.invoke('catalogue'),
  profile:key=>ipc.invoke('profile',key),
  identity:(action,value)=>ipc.invoke('identity',action,value),
  saveCover:(audio,cover)=>ipc.invoke('save-cover',audio,cover),
  story:(audio,load)=>ipc.invoke('story',audio,load),
  map:(action,id)=>ipc.invoke('map',action,id),
  preview:id=>ipc.invoke('preview',id),
  wallpaper:()=>ipc.invoke('wallpaper'),
  status:state=>ipc.send('status',state),
  appearance:(enabled,cursor)=>ipc.send('appearance',enabled,cursor),
  miniDelay:ms=>ipc.send('mini-delay',ms),
  window:cmd=>ipc.send('window',cmd),
  listen:fn=>ipc.on('action',(_,id,value)=>fn(id,value))
})
