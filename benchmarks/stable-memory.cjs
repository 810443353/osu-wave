// Run from the workspace. An optional scanner path tests the packaged code.
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {spawnSync}=require('node:child_process')
const assert=require('node:assert/strict')
const count=320
const scanner=path.resolve(process.argv[2]||'src/scan.cjs')
const fixture=process.argv[3]
if(fixture){
  const scan=require(scanner)
  global.gc()
  const before=process.memoryUsage().heapUsed
  const result=scan([fixture])
  global.gc()
  const growth=process.memoryUsage().heapUsed-before
  assert.deepEqual(result.errors,[])
  assert.deepEqual(result.skipped,{audio:0,folders:0})
  assert.equal(result.maps,count)
  assert.equal(result.tracks.length,count)
  const ids=new Set()
  for(const t of result.tracks){
    ids.add(t.mapId)
    assert.equal(t.title,'Название длинного трека '+t.mapId)
    assert.equal(t.artist,'Artist name for memory fixture '+t.mapId)
    assert.equal(t.mapper,'Synthetic mapper '+t.mapId)
    assert.equal(t.charts.length,1)
    assert.equal(t.charts[0].name,'Long difficulty name '+t.mapId)
  }
  assert.equal(ids.size,count)
  console.log(JSON.stringify({maps:result.maps,tracks:ids.size,heapMiB:+(process.memoryUsage().heapUsed/1048576).toFixed(2),
    retainedGrowthMiB:+(growth/1048576).toFixed(2),oldSpaceLimitMiB:48}))
  assert.ok(growth<12*1048576,'Unexpected retained heap growth')
}else{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'osuwave-stable-'))
  try{
    const objects='256,192,1000,1,0,0:0:0:0:\n'.repeat(5000)
    for(let i=1;i<=count;i++){
      const folder=path.join(root,'Songs',String(i))
      fs.mkdirSync(folder,{recursive:true})
      fs.writeFileSync(path.join(folder,'audio.mp3'),'')
      fs.writeFileSync(path.join(folder,'fixture.osu'),[
        'osu file format v14','[General]','AudioFilename:audio.mp3','Mode:0','[Metadata]',
        'Title:Название длинного трека '+i,'TitleUnicode:テスト曲のオリジナルタイトル '+i,
        'Artist:Artist name for memory fixture '+i,'Creator:Synthetic mapper '+i,
        'Version:Long difficulty name '+i,'BeatmapID:'+i,'BeatmapSetID:'+i,'[HitObjects]',objects
      ].join('\n'))
    }
    const result=spawnSync(process.execPath,['--expose-gc','--max-old-space-size=48',__filename,scanner,root],
      {encoding:'utf8',windowsHide:true,timeout:120000})
    if(result.error)throw result.error
    assert.equal(result.status,0,result.stderr)
    console.log(path.relative(process.cwd(),scanner),result.stdout.trim())
  }finally{
    fs.rmSync(root,{recursive:true,force:true})
  }
}
