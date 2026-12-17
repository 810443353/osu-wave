// Compare the cost of restoring the same in-memory JSON snapshot, without
// touching a live profile or printing filenames. Run with node --expose-gc.
const fs=require('node:fs')
const {visible}=require('../src/media-index.cjs')
if(!global.gc||!process.argv[2])throw Error('node --expose-gc scripts/bench-index.cjs snapshot.json')
const data=fs.readFileSync(process.argv[2],'utf8')
function measure(){
  global.gc()
  const before=process.memoryUsage().heapUsed
  const start=performance.now()
  const snapshot=JSON.parse(data)
  const tracks=Array.isArray(snapshot)?snapshot:snapshot.tracks.flat()
  const ui=tracks.map(visible)
  const time=performance.now()-start
  global.gc()
  const bytes=process.memoryUsage().heapUsed-before
  if(tracks.length!==ui.length)throw Error('Track count changed')
  return {time,bytes}
}
measure()
const runs=Array.from({length:7},measure)
const median=k=>runs.map(r=>r[k]).sort((a,b)=>a-b)[3]
console.log({fileBytes:Buffer.byteLength(data),medianMs:median('time'),medianHeapBytes:median('bytes')})
