const origin='https://osu.ppy.sh'
function official(url){
  try{return new URL(url).origin===origin&&url.startsWith(origin+'/')}catch{return false}
}
function currentProfile(html){
  const script=html.match(/<script\b[^>]*\bid=["']json-current-user["'][^>]*>([\s\S]*?)<\/script>/i)
  if(!script)return null
  const user=JSON.parse(script[1])
  if(!Number.isSafeInteger(user?.id)||user.id<=0||typeof user.username!=='string'||!user.username)return null
  return {id:user.id,username:user.username}
}
async function verifiedUser(ses,signal){
  const options={credentials:'include',cache:'no-store',redirect:'error',signal}
  // A protected route must accept this session. Never read the account settings.
  const gate=await ses.fetch(origin+'/home/account/edit',{...options,method:'HEAD'})
  if(gate.status!==200)return null
  const page=await ses.fetch(origin+'/beatmapsets',options)
  if(!page.ok)return null
  return currentProfile(await page.text())
}
function siteLogin(parent,signal){
  const {BrowserWindow,session}=require('electron')
  const ses=session.fromPartition('osu-login-'+require('node:crypto').randomUUID(),{cache:false})
  ses.setPermissionRequestHandler((wc,p,cb)=>cb(false))
  ses.setPermissionCheckHandler(()=>false)
  ses.on('will-download',event=>event.preventDefault())
  const win=new BrowserWindow({parent,width:1020,height:770,autoHideMenuBar:true,title:origin,
    webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,devTools:false,spellcheck:false}})
  win.removeMenu()
  win.on('page-title-updated',e=>e.preventDefault())
  const wc=win.webContents
  wc.setWindowOpenHandler(()=>({action:'deny'}))
  for(const name of ['will-navigate','will-redirect'])wc.on(name,(e,url,inPlace,main)=>{
    if(main!==false&&!official(url))e.preventDefault()
  })
  return new Promise((resolve,reject)=>{
    let done=false,busy=false,timer
    function finish(user,error='cancelled'){
      if(done)return
      done=true
      clearTimeout(timer)
      signal.removeEventListener('abort',cancel)
      if(!win.isDestroyed())win.destroy()
      ses.clearStorageData().catch(()=>{})
      if(user)resolve(user)
      else reject(Error(error))
    }
    function cancel(){finish(null)}
    async function check(){
      if(done||busy||!official(wc.getURL()))return
      busy=true
      try{
        const user=await verifiedUser(ses,AbortSignal.any([signal,AbortSignal.timeout(10000)]))
        if(user&&!done)finish(user)
      }catch{}finally{busy=false}
    }
    function schedule(){
      clearTimeout(timer)
      if(!done)timer=setTimeout(()=>busy?schedule():check(),600)
    }
    // Site login and verification can finish via AJAX without a navigation.
    ses.webRequest.onCompleted({urls:[origin+'/*']},details=>{
      if(details.method==='POST'||details.method==='PUT')schedule()
    })
    wc.once('did-finish-load',()=>{
      if(wc.getURL()===origin+'/')wc.executeJavaScriptInIsolatedWorld(1001,[
        {code:"document.querySelector('.js-user-login--menu')?.click();void 0"}
      ]).catch(()=>{})
    })
    wc.on('did-finish-load',schedule)
    win.on('focus',schedule)
    win.on('closed',cancel)
    signal.addEventListener('abort',cancel,{once:true})
    if(signal.aborted)return cancel()
    win.loadURL(origin+'/').catch(()=>{if(!done&&!wc.isLoading())finish(null,'failed')})
  })
}
module.exports={siteLogin,verifiedUser,currentProfile,official}
