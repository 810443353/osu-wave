const fs=require('node:fs')
const {join}=require('node:path')
const {identify,redirect}=require('./oauth.cjs')
const {connect}=require('./profile.cjs')
function identity(directory,storage,open,login=identify,lookup=connect,siteLogin){
  const file=join(directory,'profile.bin')
  let account=null,pending,refreshing=false
  try{
    if(fs.existsSync(file))account=JSON.parse(storage.decryptString(fs.readFileSync(file)))
  }catch{account=null}
  function save(data){
    if(!storage.isEncryptionAvailable()||storage.getSelectedStorageBackend?.()==='basic_text'){
      account=data
      return {account,temporary:true}
    }
    let encrypted
    try{encrypted=storage.encryptString(JSON.stringify(data))}
    catch{account=data;return {account,temporary:true}}
    fs.writeFileSync(file+'.tmp',encrypted)
    fs.renameSync(file+'.tmp',file)
    account=data
    return {account}
  }
  async function handle(action,value){
    if(action==='resume'){pending?.resume?.();return}
    if(action==='info')return {account,redirect}
    if(action==='register')return open('https://osu.ppy.sh/home/account/edit#oauth')
    if(action==='policy')return open('https://osu.ppy.sh/legal/en/Privacy')
    if(action==='visit'&&Number.isSafeInteger(value)&&value>0)return open('https://osu.ppy.sh/users/'+value)
    if(action==='cancel'){pending?.abort();return}
    if(action==='logout'){
      pending?.abort()
      for(const path of [file,file+'.tmp'])fs.rmSync(path,{force:true})
      account=null
      return {account:null}
    }
    if((action==='login'||action==='site')&&!pending&&!account){
      if(action!=='site'&&!storage.isEncryptionAvailable())return {error:'storage'}
      const controller=pending=new AbortController()
      const timer=setTimeout(()=>controller.abort(),300000)
      try{
        const {id,username}=action==='site'
          ?await siteLogin(controller.signal,resume=>{controller.resume=resume})
          :await login(value,open,controller.signal)
        if(controller.signal.aborted)return {error:'cancelled'}
        if(!Number.isSafeInteger(id)||id<=0||typeof username!=='string'||!username.trim())return {error:'failed'}
        // Persist the verified identity before the renderer starts the optional public sync.
        return save({id,username,avatar:'https://a.ppy.sh/'+id,favorites:[],played:[],updated:0})
      }catch(e){
        return {error:['port','denied','client','cancelled','browser','network'].includes(e.message)?e.message:'failed'}
      }finally{clearTimeout(timer);pending=null}
    }
    if(action==='refresh'&&account&&!refreshing){
      const owner=account
      refreshing=true
      try{
        const data=await lookup(String(owner.id))
        if(owner===account&&data.id===owner.id)return save(data)
      }finally{refreshing=false}
    }
    return {error:'failed'}
  }
  return handle
}
module.exports=identity
