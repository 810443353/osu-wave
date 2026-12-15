const origin='https://osu.ppy.sh'
function official(url){
  try{return new URL(url).origin===origin&&url.startsWith(origin+'/')}catch{return false}
}
function currentProfile(html){
  const script=html.match(/<script\b[^>]*\sid\s*=\s*["']json-current-user["'][^>]*>([\s\S]*?)<\/script>/i)
  if(!script)return null
  let user
  try{user=JSON.parse(script[1])}catch{return null}
  if(!Number.isSafeInteger(user?.id)||user.id<=0||typeof user.username!=='string'||!user.username.trim())return null
  return {id:user.id,username:user.username}
}
// Use the login window's own same-site request context. No page variables,
// form inputs, cookies or public profile URLs are used to identify the user.
async function windowUser(wc){
  if(!official(wc.getURL()))return null
  return wc.executeJavaScriptInIsolatedWorld(1001,[{code:`(async()=>{
    if(location.origin!=='https://osu.ppy.sh')return null
    const options={credentials:'same-origin',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(8000)}
    const gate=await fetch('https://osu.ppy.sh/home/account/edit',{...options,method:'HEAD'})
    if(gate.status!==200)return null
    const page=await fetch('https://osu.ppy.sh/beatmapsets',options)
    if(!page.ok)return null
    return (${currentProfile.toString()})(await page.text())
  })()`}])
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
    let done=false,busy=false,timer,again=false,delay=1500
    function finish(user,error='cancelled'){
      if(done)return
      done=true
      clearTimeout(timer)
      ses.webRequest.onCompleted(null)
      signal.removeEventListener('abort',cancel)
      if(!win.isDestroyed())win.destroy()
      ses.clearStorageData().catch(()=>{})
      if(user)resolve(user)
      else reject(Error(error))
    }
    function cancel(){finish(null)}
    async function check(){
      if(done||busy)return
      busy=true
      try{
        if(!official(wc.getURL()))return
        let user
        try{user=await windowUser(wc)}
        catch{
          if(done||!official(wc.getURL()))return
          user=await verifiedUser(ses,AbortSignal.any([signal,AbortSignal.timeout(8000)]))
        }
        if(user&&!done&&official(wc.getURL()))finish(user)
      }catch{
        // Navigation can discard a frame between authentication and verification.
      }finally{
        busy=false
        if(!done){
          timer=setTimeout(check,again?250:delay)
          delay=Math.min(delay*2,10000)
          again=false
        }
      }
    }
    function schedule(){
      if(done)return
      delay=1500
      if(busy){again=true;return}
      clearTimeout(timer)
      timer=setTimeout(check,300)
    }
    // Site login and verification can finish via AJAX without a navigation.
    ses.webRequest.onCompleted({urls:[origin+'/*']},details=>{
      if(['POST','PUT','PATCH'].includes(details.method))schedule()
    })
    wc.once('did-finish-load',()=>{
      if(wc.getURL()===origin+'/')wc.executeJavaScriptInIsolatedWorld(1001,[
        {code:"document.querySelector('.js-user-login--menu')?.click();void 0"}
      ]).catch(()=>{})
    })
    wc.on('did-finish-load',schedule)
    wc.on('did-navigate-in-page',schedule)
    win.on('focus',schedule)
    win.on('closed',cancel)
    signal.addEventListener('abort',cancel,{once:true})
    if(signal.aborted)return cancel()
    win.loadURL(origin+'/').catch(()=>{if(!done&&!wc.isLoading())finish(null,'failed')})
  })
}
module.exports={siteLogin,verifiedUser,currentProfile,official,windowUser}
