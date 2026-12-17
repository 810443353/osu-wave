// --bench-demo never reads a real profile. --bench-scan and --bench-cache
// opt into local music. Only counts, timings and process metrics leave the test.
const assert=require('node:assert/strict')
const fs=require('node:fs')
module.exports=async({app,js,win,load,delay,started,prepared,source,count})=>{
  const rounds=process.argv.includes('--soak')?60:5
  const sum=(rows,f)=>rows.reduce((total,row)=>total+f(row),0)
  const start=performance.now()
  let peak=0,memory
  const measure=()=>{
    const rows=app.getAppMetrics()
    memory??=rows.every(r=>Number.isFinite(r.memory.privateBytes))?'privateBytes':'workingSetSize'
    const mb=Math.round(sum(rows,r=>r.memory[memory])/1024)
    peak=Math.max(peak,mb)
    return {mb,cpu:sum(rows,r=>r.cpu.percentCPUUsage)}
  }
  const timer=setInterval(measure,100)
  try{await load()}finally{clearInterval(timer)}
  measure()
  const ready=performance.now()
  const report={platform:process.platform,arch:process.arch,source,records:count,
    tracks:await js('all.length'),prepareMs:Math.round(prepared-started),
    uiMs:Math.round(ready-start),totalMs:Math.round(ready-started),
    memory,startupPeakMiB:peak,samples:{}}
  assert.ok(report.tracks>0&&Number.isFinite(peak)&&peak>0)
  console.log('Library ready',JSON.stringify(report))
  async function sample(mode){
    await delay(1200)
    measure()
    const values=[]
    const before=await js('audio.currentTime')
    for(let i=0;i<rounds;i++){await delay(400);values.push(measure())}
    const after=await js('[audio.paused,audio.currentTime]')
    if(mode!=='paused')assert.ok(!after[0]&&after[1]!==before,'Playback stalled during '+mode)
    const sorted=values.map(v=>v.mb).sort((a,b)=>a-b)
    const summary={medianMiB:sorted[Math.floor(rounds/2)],maxMiB:sorted.at(-1),
      meanCPU:Number((sum(values,v=>v.cpu)/rounds).toFixed(2))}
    console.log(mode,JSON.stringify(summary))
    report.samples[mode]=summary
  }
  await sample('paused')
  const before=performance.now()
  await js("load('auto')")
  report.refreshMs=Math.round(performance.now()-before)
  assert.equal(await js('all.length'),report.tracks)
  await js('start();void 0')
  await sample('playing')
  win.setSize(400,200)
  await sample('mini')
  win.setSize(1160,760)
  win.webContents.send('action','windowVisible',false)
  await sample('tray')
  win.webContents.send('action','windowVisible',true)
  await js("if(!$('powerSave').checked)$('powerSave').click()")
  await sample('power saving')
  report.elapsedMs=Math.round(performance.now()-started)
  report.rounds=rounds
  fs.mkdirSync('dist',{recursive:true})
  fs.writeFileSync('dist/performance-'+source+'.json',JSON.stringify(report,null,2)+'\n')
  console.log('PASS · refresh ms',report.refreshMs,'elapsed ms',report.elapsedMs)
}
