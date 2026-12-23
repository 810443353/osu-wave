const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {writeZip}=require('../mobile/export-audio.cjs')

// Only trusted, first-party SDK sources can become downloadable examples.
module.exports=function buildWidgets(docs){
  const out=path.join(docs,'site/widgets')
  fs.mkdirSync(out,{recursive:true})
  const read=file=>fs.readFileSync(path.join(__dirname,'../sdk',file),'utf8').replaceAll('\r\n','\n')
  const common=['widget.cjs','widget-preload.cjs','player.cjs','widgets/package.json','widgets/package-lock.json',
    'widgets/readme.md','widgets/start.cmd','widgets/start.sh','../LICENSE'].map(file=>{
    const name=file==='../LICENSE'?'license.txt':path.basename(file)
    const source=read(file)
    return [name,Buffer.from(name==='start.cmd'?source.replaceAll('\n','\r\n'):source)]
  })
  const folder=fs.mkdtempSync(path.join(os.tmpdir(),'osuwave-widgets-'))
  try{
    for(const view of ['vinyl','wave','mini']){
      const filename='osuwave-'+view+'.zip'
      const html=read('widget.html').replace('data-view="mini"','data-view="'+view+'"')
        .replace('· Mini','· '+view[0].toUpperCase()+view.slice(1))
      const file=path.join(folder,filename)
      writeZip(file,[...common,['widget.html',Buffer.from(html)]])
      fs.copyFileSync(file,path.join(out,filename))
    }
  }finally{fs.rmSync(folder,{recursive:true,force:true})}
}
