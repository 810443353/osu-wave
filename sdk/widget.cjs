// Standalone companion. The key stays in this process.
const {app,BrowserWindow,clipboard,ipcMain}=require('electron')
const path=require('node:path')
const connect=require('./player.cjs')

async function openWidget(readKey=()=>clipboard.readText(),show=true){
  const win=new BrowserWindow({show,width:434,height:205,useContentSize:true,minWidth:410,minHeight:234,alwaysOnTop:true,autoHideMenuBar:true,
    webPreferences:{sandbox:true,contextIsolation:true,preload:path.join(__dirname,'widget-preload.cjs')}})
  const wc=win.webContents
  wc.on('will-navigate',e=>e.preventDefault())
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  let client,stop,version
  function send(name,value){if(!wc.isDestroyed())wc.send(name,value)}
  function reset(){
    client=null
    version=null
    stop?.()
    stop=null
    send('snapshot',null)
  }
  function listen(){
    reset()
    const active=client=connect(readKey())
    send('notice','Подключение…')
    stop=active.subscribe(state=>{
      if(client!==active)return
      send('snapshot',state)
      const next=state.artworkVersion
      if(next===version)return
      version=next
      send('cover','')
      if(next)active.artwork().then(art=>{
        if(client===active&&version===next&&art?.version===next)
          send('cover','data:'+art.type+';base64,'+art.bytes.toString('base64'))
      }).catch(()=>{})
    },()=>{if(client===active){reset();send('notice','Проверьте плеер и ключ')}})
  }
  function command(event,action,value,trackId){
    if(event.sender!==wc||event.senderFrame!==wc.mainFrame)return
    if(action==='connect'){
      try{listen()}catch{send('notice','Ключ не найден')}
      return
    }
    const active=client
    active?.command(action,value,trackId).catch(error=>{
      if(client===active)send('notice',error.message.endsWith('403')?'Нужен ключ с управлением':'Команда отклонена')
    })
  }
  ipcMain.on('widget',command)
  win.on('closed',()=>{ipcMain.removeListener('widget',command);reset()})
  await win.loadFile(path.join(__dirname,'widget.html'))
  return win
}
module.exports=openWidget
if(require.main===module)app.whenReady().then(()=>openWidget())
