const {contextBridge,ipcRenderer:ipc}=require('electron')
ipc.on('pill-layout',(_,rect)=>{
  document.documentElement.style.setProperty('--pill-travel',String(rect.travel))
  document.documentElement.style.setProperty('--pill-position',Number.isFinite(rect.position)?String(rect.position):'')
  for(const key of ['left','top','width','height']){
    document.documentElement.style.setProperty('--pill-'+key,rect[key]+'px')
  }
})
contextBridge.exposeInMainWorld('capsule',{
  panel:fn=>ipc.on('panel-input',(_,action,x,y)=>fn(action,x,y)),
  action:(id,value)=>ipc.send('pill',id,value),
  signal:fn=>ipc.on('capsule-signal',(_,progress,levels)=>fn(progress,levels)),
  style:fn=>ipc.on('pill-style',(_,state)=>fn(state)),
  listen:fn=>ipc.on('media',(_,state)=>fn(state))
})
