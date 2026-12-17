// Windows-only interactive benchmark. No library, player profile or real audio.
// Compare the previous always-on animation with the idle state in one process.
const {app,BrowserWindow,screen}=require('electron')
const {join,resolve}=require('node:path')
const fs=require('node:fs')
const assert=require('node:assert/strict')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
app.setPath('userData',fs.mkdtempSync(join(app.getPath('temp'),'wave-meter-')))
const dir=resolve('src')
async function run(){
  const {x,y}=screen.getPrimaryDisplay().workArea
  const win=new BrowserWindow({x:x+12,y:y+12,width:162,height:32,minWidth:1,minHeight:1,
    show:false,frame:false,resizable:false,focusable:false,skipTaskbar:true,hasShadow:false,
    transparent:true,backgroundColor:'#00000000',
    webPreferences:{sandbox:true,preload:join(dir,'pill-preload.cjs')}})
  const wc=win.webContents
  await win.loadFile(join(dir,'pill.html'))
  win.setIgnoreMouseEvents(true)
  win.setAlwaysOnTop(true)
  win.showInactive()
  wc.send('media',{playing:true,volume:40,language:'en',label:'Performance test'})
  await delay(800)
  const sample=()=>app.getAppMetrics().reduce((n,r)=>n+r.cpu.percentCPUUsage,0)
  async function measure(pulse){
    await wc.executeJavaScript(`document.getElementById('legacy')?.remove()
      if(${pulse}){
        const s=document.createElement('style')
        s.id='legacy'
        s.textContent='.playing #barMini i{animation:pulse .43s ease-in-out infinite alternate}'
        document.head.append(s)
      }`)
    await delay(1000)
    const anim="document.querySelectorAll('#barMini i').length===5&&!!document.querySelector('#barMini i').getAnimations().length"
    assert.equal(await wc.executeJavaScript(anim),pulse)
    sample()
    let total=0
    for(let i=0;i<20;i++){await delay(500);total+=sample()}
    assert.equal(await wc.executeJavaScript(anim),pulse)
    console.log(pulse?'always':'idle',Number((total/20).toFixed(3)))
    return total/20
  }
  const a=await measure(true),b=await measure(false),c=await measure(false),d=await measure(true)
  console.log('Mean process CPU %',JSON.stringify({always:(a+d)/2,idle:(b+c)/2}))
  win.destroy()
}
app.whenReady().then(run).then(()=>app.exit(0),err=>{console.error(err);app.exit(1)})
