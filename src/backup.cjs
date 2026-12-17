const fs=require('node:fs')
const path=require('node:path')
const fields=['appearance','autoUpdates','design','designs','discordPresence','favorites','global',
  'globalTyping','keys','lang','last','listening','miniDisplay','ncDrums','order','playlists',
  'previewLikes','speed','volume']

function preferences(data){
  const settings={}
  for(const name of fields)if(typeof data?.[name]==='string')settings[name]=data[name]
  return settings
}

// Keep one pre-upgrade snapshot, excluding credentials, cookies and login state.
function saveBackup(dir,data,roots){
  const settings=preferences(data)
  if(!Object.keys(settings).length)return false
  const target=path.join(dir,'before-v2.json')
  if(fs.existsSync(target))return false
  const text=JSON.stringify({format:1,created:new Date().toISOString(),roots,settings})
  const tmp=target+'.tmp'
  fs.writeFileSync(tmp,text,{mode:0o600})
  fs.renameSync(tmp,target)
  return true
}

// Only the app's own local snapshot can be used here. Never import folder
// locations or pass the raw file to the renderer as a portable backup.
async function readBackup(dir){
  const target=path.join(dir,'before-v2.json')
  const stat=await fs.promises.lstat(target)
  if(!stat.isFile()||stat.size>24*1024*1024)throw Error('Invalid snapshot')
  const raw=JSON.parse(await fs.promises.readFile(target,'utf8'))
  const settings=preferences(raw?.settings)
  if(raw?.format!==1||!Object.keys(settings).length||!Number.isFinite(Date.parse(raw.created)))throw Error('Invalid snapshot')
  return {settings,created:raw.created}
}
module.exports={saveBackup,readBackup}
