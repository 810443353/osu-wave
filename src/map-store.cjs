const {importSet,limit}=require('./map-import.cjs')
const fs=require('node:fs/promises')
const path=require('node:path')
function official(url){
  try{
    const u=new URL(url)
    return u.origin==='https://osu.ppy.sh'&&!u.username&&!u.password
  }catch{return false}
}
function create(parent,root,hasSet,report,refresh){
  const {BrowserWindow,session,dialog,app}=require('electron')
  const queue=[]
  let browser,running=false,transfer,seq=0
  async function drain(){
    if(running)return
    running=true
    try{
      while(queue.length){
        const {file,temp,name,id}=queue.shift()
        report({state:'importing',name,left:queue.length})
        try{
          const state=await importSet(file,root,hasSet,id)
          report({state,name,left:queue.length})
          refresh()
        }catch{report({state:'error',name,left:queue.length})}
        finally{if(temp)await fs.unlink(file).catch(()=>{})}
      }
    }finally{running=false}
  }
  const ses=session.fromPartition('wave-map-store')
  ses.setPermissionRequestHandler((wc,p,cb)=>cb(false))
  ses.setPermissionCheckHandler(()=>false)
  ses.on('will-download',(event,item,source)=>{
    const chain=item.getURLChain()
    const first=chain[0]||''
    const id=Number(official(first)&&new URL(first).pathname.match(/^\/beatmapsets\/(\d+)\/download\/?$/)?.[1])
    const name=path.basename(item.getFilename())
    const duplicate=id&&hasSet(id)
    if(!browser||source!==browser.webContents||!official(source.getURL())||!id||
      !chain.every(link=>/^https:\/\/(?:[a-z0-9-]+\.)*ppy\.sh\//i.test(link))||
      !/\.osz$/i.test(name)||item.getTotalBytes()>limit||transfer||duplicate){
      event.preventDefault()
      report({state:duplicate?'exists':transfer?'busy':'error',name})
      return
    }
    const file=path.join(app.getPath('temp'),'wave-'+require('node:crypto').randomUUID()+'.osz')
    item.setSavePath(file)
    transfer=item
    report({state:'loading',name,bytes:0,total:item.getTotalBytes()})
    let last=0
    item.on('updated',()=>{
      if(item.getReceivedBytes()>limit)return item.cancel()
      if(Date.now()-last<300)return
      last=Date.now()
      report({state:'loading',name,bytes:item.getReceivedBytes(),total:item.getTotalBytes()})
    })
    item.once('done',(_,state)=>{
      transfer=null
      if(state!=='completed'){
        fs.unlink(file).catch(()=>{})
        report({state:state==='cancelled'?'cancelled':'error',name})
        return
      }
      queue.push({file,temp:true,name,id})
      drain()
    })
  })
  return async(action,id)=>{
    if(action==='cancel'){transfer?.cancel();return}
    if(action==='files'){
      const result=await dialog.showOpenDialog(parent,{properties:['openFile','multiSelections'],filters:[{name:'osu!',extensions:['osz']}]})
      for(const file of result.filePaths)if(/\.osz$/i.test(file)&&!queue.some(q=>q.file===file))queue.push({file,name:path.basename(file)})
      drain()
      return
    }
    if(action!=='official'||id!=null&&(!Number.isSafeInteger(id)||id<=0))return
    if(id&&hasSet(id))return report({state:'exists',name:'#'+id})
    if(!browser){
      browser=new BrowserWindow({width:1060,height:760,autoHideMenuBar:true,title:'osu.ppy.sh',
        webPreferences:{session:ses,sandbox:true,contextIsolation:true,nodeIntegration:false,devTools:false,spellcheck:false}})
      browser.removeMenu()
      browser.on('page-title-updated',e=>e.preventDefault())
      browser.once('closed',()=>{browser=null})
      const wc=browser.webContents
      wc.setWindowOpenHandler(()=>({action:'deny'}))
      for(const event of ['will-navigate','will-redirect'])wc.on(event,(e,url,inPlace,main)=>{
        if(main!==false&&!official(url)){
          // A download can redirect from the official site to its CDN.
          if(event==='will-redirect'&&/^https:\/\/(?:[a-z0-9-]+\.)+ppy\.sh\//i.test(url))return
          e.preventDefault()
        }
      })
    }
    browser.show()
    const ticket=++seq
    try{await browser.loadURL('https://osu.ppy.sh/beatmapsets'+(id?'/'+id:''))}
    catch(error){if(ticket===seq&&error.code!=='ERR_ABORTED')report({state:'error',name:'osu!'})}
  }
}
module.exports={create,official}
