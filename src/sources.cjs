const fs=require('node:fs')
const {basename,dirname,join,normalize,resolve,isAbsolute,sep}=require('node:path')

function folder(p){
  try{return fs.statSync(p,{throwIfNoEntry:false})?.isDirectory()===true}
  catch{return false}
}

// Selecting the stable installation and selecting Songs refer to one library.
// In lazer, files contains hashed assets. The database lives one level above.
function lazerDirectory(dir){
  if(fs.existsSync(join(dir,'client.realm')))return dir
  try{
    const file=join(dir,'storage.ini')
    const stat=fs.lstatSync(file,{throwIfNoEntry:false})
    if(stat?.isFile()&&stat.size<=1024*1024){
      const line=fs.readFileSync(file,'utf8').match(/^FullPath[ \t]*=[ \t]*(.+)$/mi)
      const target=line?.[1].trim().replace(/^"(.*)"$/,'$1')
      if(target&&!/^[/\\]{2}/.test(target)){
        const path=resolve(dir,target)
        if(path!==dirname(path)&&folder(path)&&fs.existsSync(join(path,'client.realm')))return path
      }
    }
  }catch{ /* Keep the original location when storage.ini is unavailable. */ }
  return dir
}
function selectedRoot(input){
  const root=resolve(input)
  if(basename(root).toLowerCase()==='files'){
    const parent=dirname(root),lazer=lazerDirectory(parent)
    if(fs.existsSync(join(lazer,'client.realm')))return lazer
  }
  const lazer=lazerDirectory(root)
  if(lazer!==root)return lazer
  if(!fs.existsSync(join(root,'client.realm'))&&folder(join(root,'Songs')))return join(root,'Songs')
  return root
}
function key(root,platform=process.platform){
  const name=normalize(root)
  return platform==='win32'?name.toLowerCase():name
}
function distinctRoots(paths,managed,platform=process.platform){
  const legacy=key(managed,platform)
  const seen=new Set([legacy]),roots=[]
  for(const input of paths){
    if(typeof input!=='string'||!isAbsolute(input))continue
    const root=selectedRoot(input),id=key(root,platform)
    if(seen.has(id)||id.startsWith(legacy+sep))continue
    seen.add(id)
    roots.push(root)
  }
  return roots
}

function songsDirectory(game,user){
  const normal=join(game,'Songs')
  if(!user||/[\\/:]/.test(user))return normal
  // Only the active user's BeatmapDirectory preference is used. Do not copy
  // any part of the osu! configuration to the player or to the renderer.
  try{
    const file=join(game,'osu!.'+user+'.cfg')
    const stat=fs.lstatSync(file,{throwIfNoEntry:false})
    if(stat?.isFile()&&stat.size<=1024*1024){
      const line=fs.readFileSync(file,'utf8').match(/^BeatmapDirectory[ \t]*=[ \t]*(.+)$/mi)
      const dir=line?.[1].trim().replace(/^"(.*)"$/,'$1')
      if(dir&&!/^[/\\]{2}/.test(dir)){
        const path=resolve(game,dir)
        if(path!==dirname(path)&&folder(path))return path
      }
    }
  }catch{ /* Keep the standard location when the preference is unavailable. */ }
  return normal
}

// Probe known game locations only. A manual search never reconnects a
// folder by itself. Custom folders can also be added with the system picker.
function discover({appData,home,platform=process.platform,env=process.env,installations=[]},connected=[]){
  const candidates=[{root:join(appData,'osu'),type:'lazer'}]
  if(platform==='linux')candidates.push({root:join(env.XDG_DATA_HOME||join(home,'.local','share'),'osu'),type:'lazer'})
  if(platform==='win32'){
    const games=new Set(installations)
    if(env.LOCALAPPDATA)games.add(join(env.LOCALAPPDATA,'osu!'))
    games.add(join(home,'AppData','Local','osu!'))
    for(const game of games)candidates.push({root:songsDirectory(game,env.USERNAME),type:'stable'})
  }
  const seen=new Set(connected.map(p=>key(p,platform))),found=[]
  for(const {root,type} of candidates){
    const actual=type==='lazer'?lazerDirectory(root):root
    if(seen.has(key(actual,platform))||!folder(actual))continue
    if(type==='lazer'&&!fs.existsSync(join(actual,'client.realm')))continue
    seen.add(key(actual,platform))
    found.push({root:actual,type})
  }
  return found
}

async function findGameFolders(paths,connected){
  if(process.platform!=='win32')return discover(paths,connected)
  const packed=join(__dirname,'..','bar-metrics.exe')
  const exe=fs.existsSync(packed)?packed:join(__dirname,'..','dist','bar-metrics.exe')
  const installations=await new Promise(done=>{
    require('node:child_process').execFile(exe,['--find-osu'],{windowsHide:true,timeout:1800,encoding:'utf8'},
      (error,text)=>done(error?[]:text.split(/\r?\n/).filter(p=>/^[a-z]:\\/i.test(p))))
  })
  return discover({...paths,installations},connected)
}

module.exports={distinctRoots,discover,findGameFolders}
