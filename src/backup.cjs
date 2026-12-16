const fs=require('node:fs')
const path=require('node:path')
const fields=['appearance','autoUpdates','design','designs','discordPresence','favorites','global',
  'globalTyping','keys','lang','last','listening','miniDisplay','ncDrums','order','playlists',
  'previewLikes','speed','volume']

// Keep one pre-upgrade snapshot, excluding credentials, cookies and login state.
function saveBackup(dir,data,roots){
  const settings={}
  for(const name of fields)if(typeof data?.[name]==='string')settings[name]=data[name]
  if(!Object.keys(settings).length)return false
  const target=path.join(dir,'before-v2.json')
  if(fs.existsSync(target))return false
  const text=JSON.stringify({format:1,created:new Date().toISOString(),roots,settings})
  const tmp=target+'.tmp'
  fs.writeFileSync(tmp,text,{mode:0o600})
  fs.renameSync(tmp,target)
  return true
}
module.exports={saveBackup}
