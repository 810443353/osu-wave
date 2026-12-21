// Registered only on explicit opt-in in Settings. Login never starts playback.
const fs=require('node:fs'),path=require('node:path')
const flag='--wave-login'
const windowsName='osu!wave'
const owner='X-osu-wave-autostart=true'
const mode=(value,platform)=>value==='mini'||(value==='bar'&&platform==='win32')?value:'full'
function entry(exe){
  if(!path.posix.isAbsolute(exe)||/[\0-\x1f]/.test(exe))throw Error('Invalid executable path')
  const escaped=exe.replace(/["$\\\x60]/g,'\\$&').replace(/\\/g,'\\\\').replace(/%/g,'%%')
  return ['[Desktop Entry]','Type=Application','Name=osu!wave',owner,'Terminal=false','Exec="'+escaped+'" '+flag,''].join('\n')
}
function create(app,launcher,platform=process.platform,exe=process.execPath,args=process.argv){
  const supported=app.isPackaged&&['win32','linux','darwin'].includes(platform)
  const windows=platform==='win32',linux=platform==='linux'
  const config=path.join(app.getPath('userData'),'startup.json')
  const file=linux?path.join(app.getPath('appData'),'autostart','osu-wave.desktop'):null
  const portable=windows&&launcher&&path.isAbsolute(launcher)&&/\.exe$/i.test(launcher)&&fs.existsSync(launcher)
  const options=windows?{path:portable?launcher:exe,args:[flag]}:{}
  function saved(){
    try{return mode(JSON.parse(fs.readFileSync(config,'utf8')).view,platform)}
    catch{return 'full'}
  }
  function desktop(){
    let raw
    try{
      const info=fs.lstatSync(file)
      if(!info.isFile()||info.size>16384)throw Error('Unmanaged entry')
      raw=fs.readFileSync(file,'utf8')
    }catch(error){if(error.code==='ENOENT')return null;throw error}
    if(!raw.split(/\r?\n/).includes(owner))throw Error('Unmanaged entry')
    return raw
  }
  function read(){
    if(!supported)return {supported:false}
    const view=saved()
    try{
      if(linux){
        const raw=desktop()
        return {supported:true,view,enabled:!!raw&&raw.includes(entry(exe).trim())&&!/^Hidden=true\s*$/mi.test(raw)}
      }
      const result=app.getLoginItemSettings(options)
      // Electron checks openAtLogin under the AppUserModelID, even when
      // setLoginItemSettings wrote a custom Run value. Keep the existing
      // name so earlier portable builds can be detected and switched off.
      if(windows&&Array.isArray(result.launchItems)){
        const target=path.win32.normalize(options.path).toLowerCase()
        const item=result.launchItems.find(i=>i.scope==='user'&&i.name.toLowerCase()===windowsName&&
          path.win32.normalize(i.path).toLowerCase()===target)
        return {supported:true,view,enabled:!!item,pending:item?.enabled===false}
      }
      const pending=result.status==='requires-approval'||(windows&&result.openAtLogin&&result.executableWillLaunchAtLogin===false)
      return {supported:true,view,enabled:!!(result.openAtLogin||pending),pending:!!pending}
    }catch{return {supported:true,view,enabled:false,error:true}}
  }
  function write(enabled,view){
    if(!supported||typeof enabled!=='boolean'||view!==mode(view,platform))return {...read(),error:true}
    try{
      const before=read()
      if(before.error)throw Error('Cannot read startup options')
      if(enabled)fs.writeFileSync(config,JSON.stringify({view}))
      if(enabled!==before.enabled){
        if(linux){
          const existing=desktop()
          if(enabled){
            fs.mkdirSync(path.dirname(file),{recursive:true})
            fs.writeFileSync(file,entry(exe),{flag:existing===null?'wx':'w',mode:0o600})
          }else if(existing!==null)fs.unlinkSync(file)
        }else{
          app.setLoginItemSettings({...options,openAtLogin:enabled,...windows?{name:windowsName}:{}})
        }
      }
      const result=read()
      return result.enabled===enabled?result:{...result,error:true}
    }catch{return {...read(),error:true}}
  }
  function atLogin(){
    if(!supported)return
    try{
      const automatic=platform==='darwin'?app.getLoginItemSettings().wasOpenedAtLogin:args.includes(flag)
      if(automatic)return saved()
    }catch{}
  }
  return {read,write,atLogin}
}
// Called once by the primary instance, before opening any browser windows.
function claimLaunch(directory,freshProfile){
  if(!freshProfile||fs.existsSync(path.join(directory,'Local Storage','leveldb','CURRENT')))return false
  try{
    fs.mkdirSync(directory,{recursive:true})
    fs.writeFileSync(path.join(directory,'first-launch.done'),'1\n',{flag:'wx'})
    return true
  }catch{return false}
}
module.exports={create,entry,mode,flag,claimLaunch}
