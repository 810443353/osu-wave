// Opt in to a local, read-only library snapshot. Use the same cache and
// Electron version on both runs. No forced GC, account, screenshots or sound.
module.exports=async({app,js,win,load,delay})=>{
  const start=performance.now()
  const sum=(rows,f)=>rows.reduce((total,row)=>total+f(row),0)
  let peak=0
  const measure=()=>{
    const rows=app.getAppMetrics()
    const mb=Math.round(sum(rows,r=>r.memory.privateBytes??r.memory.workingSetSize)/1024)
    peak=Math.max(peak,mb)
    return {mb,cpu:sum(rows,r=>r.cpu.percentCPUUsage)}
  }
  const timer=setInterval(measure,100)
  try{await load()}finally{clearInterval(timer)}
  measure()
  const ms=()=>Math.round(performance.now()-start)
  console.log('Library ready (ms)',ms(),'sampled peak MiB',peak,'tracks',await js('all.length'))
  async function sample(mode){
    await delay(1200)
    measure()
    const values=[]
    for(let i=0;i<5;i++){await delay(400);values.push(measure())}
    console.log(mode,'median MiB',values.map(v=>v.mb).sort((a,b)=>a-b)[2],
      'mean CPU %',(sum(values,v=>v.cpu)/values.length).toFixed(2))
  }
  await sample('paused')
  const before=ms()
  await js("load('auto')")
  console.log('Identical refresh (ms)',ms()-before)
  await js('start();void 0')
  await sample('playing')
  if(!await js('!audio.paused&&audio.currentTime>0'))throw Error('Playback failed')
  win.setSize(400,200)
  await sample('mini')
  win.setSize(1160,760)
  win.webContents.send('action','windowVisible',false)
  await sample('tray')
  win.webContents.send('action','windowVisible',true)
  await js("$('powerSave').click()")
  await sample('power saving')
}
