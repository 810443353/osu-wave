// Rebuild the decorative layers for the native Desktop style with node mobile/desktop-assets.cjs.
// Use the desktop CSS and the same halftone function as the player. No screenshot or song data.
const fs=require('node:fs'),path=require('node:path')
if(process.type!=='browser'){
  const env={...process.env}
  delete env.ELECTRON_RUN_AS_NODE
  const result=require('node:child_process').spawnSync(require('electron'),[__filename],{env,stdio:'inherit',windowsHide:true})
  if(result.error)throw result.error
  process.exit(result.status??1)
}
const {app,BrowserWindow}=require('electron/main')
app.setPath('userData',path.resolve(__dirname,'../.mobile-tools/desktop-textures'))
app.commandLine.appendSwitch('force-device-scale-factor','1')
app.disableHardwareAcceleration()
const src=file=>fs.readFileSync(path.resolve(__dirname,'../src',file),'utf8')
const css=src('style.css').split('@media(max-width:600px)')[0]+'\n'+src('vinyl.css')
const source=src('surface.js')
function section(start,end){
  const i=source.indexOf(start),j=source.indexOf(end,i+1)
  if(i<0||j<=i)throw Error('Desktop surface definitions changed')
  return source.slice(i,j)
}
const grain=section('const tile=', 'function appearance()').replace('Math.random()', 'next()')
const dither=section('function dither()', 'new ResizeObserver(dither)')
app.whenReady().then(async()=>{
  const win=new BrowserWindow({width:1150,height:1000,transparent:true,show:false,
    webPreferences:{offscreen:true,backgroundThrottling:false,contextIsolation:true,sandbox:true}})
  async function layer(name,width,height,body,extra,paint=false){
    const html='<meta charset=utf-8><style>'+css+'\n'+
      'body{background:transparent;--dots:.55;--grain:'+(38/860)+'}body:after{width:'+width+'px;height:'+height+'px}'+
      'aside{width:'+width+'px;height:'+height+'px;padding:0}'+extra+'</style>'+body
    await win.loadURL('data:text/html;base64,'+Buffer.from(html).toString('base64'))
    if(paint)await win.webContents.executeJavaScript(`(()=>{
      let seed=174
      const next=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)
      const style=document.body.style
      ${grain}
      const field=document.querySelector('#halftone')
      ${dither}
      if(field)dither()
    })()`)
    await win.webContents.executeJavaScript('document.fonts.ready.then(()=>true)')
    await new Promise(resolve=>setTimeout(resolve,150))
    const image=await win.webContents.capturePage({x:0,y:0,width,height})
    if(image.getSize().width!==width || image.getSize().height!==height)throw Error(name)
    fs.writeFileSync(path.join(__dirname,'android/res/drawable-nodpi/pc_'+name+'.png'),image.toPNG())
    console.log(name,width,height)
  }
  for(const [name,w,h] of [['stage',604,700],['mobile',394,854]])
    await layer(name,w,h,'<aside><canvas id="halftone"></canvas></aside>','',true)
  await layer('paper',192,192,'','body{background:var(--base)}',true)
  const font=fs.readFileSync(path.join(__dirname,'android/res/raw/manrope.ttf')).toString('base64')
  const face='@font-face{font-family:Wave;src:url(data:font/ttf;base64,'+font+')}'
  await layer('record',1094,800,'<div class="deck"><div class="vinyl"><div class="label" data-design="ring"></div></div><div id="sleeve"></div></div>',
    face+'.deck{position:absolute;left:40px;top:40px;zoom:2;width:467px;height:320px}#sleeve:after{display:none}'+
    '.label[data-design=ring]{--ink:#f7f6f7;--type:#15121b!important}.label[data-design=ring]:after{font-family:Wave}')
  await layer('gloss',640,640,'<div id="sleeve"></div>',
    '#sleeve{width:320px;height:320px;zoom:2;background:none;box-shadow:none}#sleeve:before{display:none}')
  app.quit()
}).catch(e=>{console.error(e);app.exit(1)})