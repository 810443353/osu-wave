const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const {join}=require('node:path')
const {pathToFileURL}=require('node:url')
const {liveLibrary,certificate}=require('../src/connect.cjs')

test('live library keeps stable IDs across reordering and exports only portable metadata',async t=>{
  const db=liveLibrary(96)
  t.after(()=>db.close())
  const a={title:'One',artist:'Wave',audio:'file:///secret/a.wav',mapId:8,setId:1,charts:[{mapId:22}],audioBytes:4500}
  const b={title:'Two',artist:'Wave',audio:'file:///secret/b.wav',mapId:9,setId:2}
  const c={title:'Remote',artist:'Wave',audio:'https://example.com/audio'}
  const snapshot=rows=>({tracks:new Map(rows.map(s=>[s.audio,s])),collections:[{name:'Practice',songs:[a.audio]}]})
  db.refresh(snapshot([a,b,c]),{format:'osu-wave-data',version:1,lists:[],favorites:[{setId:1,mapId:22}],frequent:{name:'Top',songs:[b]}})
  const list=JSON.parse(db.list)
  assert.equal(list.songs.length,2)
  assert.equal(list.version,1)
  assert.deepEqual(list.groups.map(g=>g.ids),[[1],[2],[1,2],[1]])
  assert.doesNotMatch(db.list+db.catalog,/file:|secret|example\.com|Remote/)
  db.refresh(snapshot([b,a]))
  assert.equal(db.id(a.audio),1)
  db.refresh(snapshot([{...a,audioBytes:9999}]))
  assert.equal(db.id(a.audio),3)
  assert.equal(db.prepare(1),undefined)
  assert.equal(db.prepare(2),undefined)
  assert.equal(db.cached,0)
})
test('on-demand FFmpeg merges concurrent jobs and removes temporary audio at disconnect',async t=>{
  const dir=fs.mkdtempSync(join(require('node:os').tmpdir(),'connect-wav-'))
  const db=liveLibrary(64)
  t.after(async()=>{await db.close();fs.rmSync(dir,{recursive:true,force:true})})
  const file=join(dir,'song.wav')
  const wave=Buffer.alloc(8044,128)
  wave.write('RIFF',0);wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8)
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22)
  wave.writeUInt32LE(8000,24);wave.writeUInt32LE(8000,28)
  wave.writeUInt16LE(1,32);wave.writeUInt16LE(8,34);wave.write('data',36);wave.writeUInt32LE(wave.length-44,40)
  fs.writeFileSync(file,wave)
  const audio=pathToFileURL(file).href
  db.refresh({tracks:new Map([[audio,{artist:'Fixture',title:'Test',audio}]]),collections:[]})
  const [a,b]=await Promise.all([db.prepare(1),db.prepare(1)])
  assert.equal(a,b)
  assert.equal(db.cached,a.bytes)
  const data=fs.readFileSync(a.dest)
  assert.equal(data.subarray(a.offset+4,a.offset+8).toString(),'ftyp')
  assert.equal(data.length,a.bytes)
  assert.deepEqual(fs.readFileSync(file),wave)
  await db.close()
  assert(!fs.existsSync(a.dest))
})
test('restore only exports local sets with readable audio and invalidates a stale page',async t=>{
  const dir=fs.mkdtempSync(join(require('node:os').tmpdir(),'wave-restore-'))
  const db=liveLibrary(96)
  t.after(async()=>{await db.close();fs.rmSync(dir,{recursive:true,force:true})})
  const file=join(dir,'private.mp3')
  fs.writeFileSync(file,'abc')
  const audio=pathToFileURL(file).href
  const snapshot=rows=>({tracks:new Map(rows.map(s=>[s.audio,s])),collections:[]})
  const song={setId:42,mapId:11,title:'Test',artist:'Wave',audio}
  db.refresh(snapshot([song,{...song,audio:audio+'-missing',setId:43},
    {...song,audio:'https://example.com/song.mp3'}, {title:'Local',audio:audio+'-no-id'}]))
  const page=await db.restore(1,0)
  assert.equal(page.total,2)
  assert.deepEqual(page.songs,[{setId:42,mapId:11,title:'Test',artist:'Wave',hash:require('node:crypto').createHash('sha256').update('abc').digest('hex')}])
  assert.equal(await db.restore(1,3),undefined)
  fs.unlinkSync(file)
  assert.deepEqual((await db.restore(1,0)).songs,[])
  db.refresh(snapshot([]))
  assert.equal(await db.restore(1,0),undefined)
  assert.deepEqual(await db.restore(2,0),{version:2,total:0,cursor:0,songs:[],installedOnly:true})
})
test('Connect sends the union of game modes for a multi-difficulty recording, including a remembered PC',async t=>{
  const dir=fs.mkdtempSync(join(require('node:os').tmpdir(),'wave-modes-'))
  const db=liveLibrary(96)
  t.after(async()=>{await db.close();fs.rmSync(dir,{recursive:true,force:true})})
  const file=join(dir,'modes.mp3')
  fs.writeFileSync(file,'fixture')
  const audio=pathToFileURL(file).href
  const song={setId:41,mapId:111,title:'Mixed',artist:'Wave',audio,charts:[{mapId:111,mode:3},{mapId:112,mode:1},{mapId:113,mode:7}]}
  db.refresh({tracks:new Map([[audio,song]]),collections:[]})
  assert.equal(JSON.parse(db.list).songs[0].modes,10)
  assert.equal((await db.restore(1,0)).songs[0].modes,10)
})
test('desktop creates an ephemeral certificate for the selected local address without a JDK',async()=>{
  const cert=await certificate('192.168.1.23')
  const x=new (require('node:crypto').X509Certificate)(cert.ca)
  assert.equal(x.checkIP('192.168.1.23'),'192.168.1.23')
  assert.ok(Date.parse(x.validFrom)<=Date.now()-60000,'a phone one minute behind can scan immediately')
  assert.ok(Date.parse(x.validTo)>Date.now()+360*86400000)
  assert.equal(x.fingerprint256.replaceAll(':','').toLowerCase(),cert.pin)
})

test('Connect merges stable/lazer copies without dropping collection or transport references',async t=>{
  const db=liveLibrary(96)
  t.after(()=>db.close())
  const a={title:'One',artist:'Wave',audio:'file:///stable/song.mp3',mapId:8,setId:1,charts:[{mapId:8}]}
  const b={...a,audio:'file:///lazer/song',charts:[{mapId:22}]}
  const c={...a,mapId:9,audio:'file:///stable/two.mp3',charts:[{mapId:9}]}
  db.refresh({tracks:new Map([a,b,c].map(t=>[t.audio,t])),collections:[{name:'Practice',songs:[a.audio,b.audio]}]})
  const list=JSON.parse(db.list)
  assert.equal(list.songs.length,2)
  assert.deepEqual(list.songs[0].maps,[22])
  assert.equal(db.id(a.audio),db.id(b.audio))
  assert.deepEqual(list.groups.at(-1).ids,[db.id(b.audio)])
  assert.equal(JSON.parse(db.catalog).lists[0].songs.length,2)
  assert.equal(a.charts.length,1)
})

test('phone export preserves playlist order, deduplicates files and refuses foreign paths',async t=>{
  const {plan,controller}=require('../src/phone-export.cjs')
  const root=fs.mkdtempSync(join(require('node:os').tmpdir(),'phone-export-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const index=new Map()
  function fixture(id){
    const file=join(root,id+'.wav')
    const audio=pathToFileURL(file).href
    fs.writeFileSync(file,Buffer.from('RIFF0000WAVEfixture-'+id))
    const map=join(root,id+'.osu')
    fs.writeFileSync(map,'[General]\nAudioFilename: original.wav\n[Metadata]\nTitle: Song '+id+'\nArtist: Artist\n[Events]\nVideo,0,"unused.mp4"\n[TimingPoints]\n0,500,4\n')
    index.set(audio,{title:'Song '+id,artist:'Artist',setId:id,mapId:id,source:'stable',
      audio,map:pathToFileURL(map).href,charts:[{file:id+'.osu'}]})
    return audio
  }
  const a=fixture(1),b=fixture(2)
  const data={songs:[a],lists:[{name:'Road',songs:[b,a]},{name:'Morning',songs:[b]}]}
  const selected=plan(index,data)
  assert.equal(selected.rows.length,2)
  assert.deepEqual(JSON.parse(selected.payload).lists.map(list=>list.songs.map(x=>x.setId)),[[2,1],[2]])
  assert.equal(plan(index,{songs:[a],lists:[]}).payload,null)
  const job=controller()
  assert.deepEqual(await job.save(index,{...data,songs:['file:///unindexed.wav']},()=>root),{error:'selection'})
  assert.deepEqual(fs.readdirSync(root).sort(),['1.osu','1.wav','2.osu','2.wav'])
  assert.deepEqual(await job.save(index,data,()=>null),{cancelled:true})
  const result=await job.save(index,data,()=>root)
  assert.equal(result.parts,1)
  const zip=fs.readFileSync(job.result())
  assert.equal(zip.readUInt32LE(0),0x04034b50)
  const content=zip.toString()
  assert.ok(content.includes(selected.payload))
  assert.match(content,/catalog\.waveindex/)
  assert.match(content,/AudioFilename: audio\.wav/)
  assert.match(content,/0,500,4/)
  assert.equal(content.match(/RIFF0000WAVEfixture/g).length,2)
  assert.doesNotMatch(content,/file:|unused\.mp4|original\.wav/)
  let staged
  const ack=await job.save(index,data,()=>root,async(out,parts)=>{
    staged=out
    assert.equal(parts,1)
    assert.deepEqual(fs.readFileSync(join(out,'Phone-0001.zip')),zip)
    return {sent:true}
  })
  assert.equal(ack.sent,true)
  assert.equal(fs.existsSync(staged),false)
})

test('writeZip accepts safe UTF-8 sample paths and phone export bundles only beatmap hitsounds',async t=>{
  const {writeZip}=require('../mobile/export-audio.cjs')
  const {plan,controller,collectBeatmapSamples}=require('../src/phone-export.cjs')
  const {pack}=require('../src/media-index.cjs')
  const root=fs.mkdtempSync(join(require('node:os').tmpdir(),'phone-hits-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const zipPath=join(root,'paths.zip')
  writeZip(zipPath,[
    ['000001/audio.wav',Buffer.from('a')],
    ['000001/hs/my kick_1.wav',Buffer.from('b')],
    ['000001/打击.wav',Buffer.from('c')]
  ])
  const raw=fs.readFileSync(zipPath)
  assert.equal(raw.readUInt16LE(6),0)
  assert.ok(raw.includes(Buffer.from('000001/hs/my kick_1.wav','utf8')))
  assert.ok(raw.includes(Buffer.from('000001/打击.wav','utf8')))
  // Verify UTF-8 entry sets general purpose bit 11 (0x0800)
  const utf8Name=Buffer.from('000001/打击.wav','utf8')
  const pos=raw.indexOf(utf8Name)
  assert.ok(pos>=30)
  assert.equal(raw.readUInt16LE(pos-24)&0x0800,0x0800)
  for(const bad of ['../bad.wav','foo\\bar.wav','C:/bad.wav','/abs.wav','dir/.wav','dir/noext','dir/a:b.wav']){
    assert.throws(()=>writeZip(join(root,'bad-'+Math.random()+'.zip'),[[bad,Buffer.from('x')]]))
  }
  // Stable fixture: shared folder with unrelated audio and another song
  const stableDir=join(root,'stable')
  fs.mkdirSync(join(stableDir,'hs'),{recursive:true})
  const mainWav=join(stableDir,'song.wav')
  const silentWav=Buffer.alloc(44)
  silentWav.write('RIFF',0);silentWav.writeUInt32LE(36,4);silentWav.write('WAVEfmt ',8)
  silentWav.writeUInt32LE(16,16);silentWav.writeUInt16LE(1,20);silentWav.writeUInt16LE(1,22)
  silentWav.writeUInt32LE(44100,24);silentWav.writeUInt32LE(88200,28);silentWav.writeUInt16LE(2,32)
  silentWav.writeUInt16LE(16,34);silentWav.write('data',36);silentWav.writeUInt32LE(0,40)
  fs.writeFileSync(mainWav,Buffer.from('RIFF0000WAVEmain-track'))
  fs.writeFileSync(join(stableDir,'normal-hitnormal.wav'),silentWav)
  fs.writeFileSync(join(stableDir,'soft-hitclap.wav'),Buffer.from('clap-data'))
  fs.writeFileSync(join(stableDir,'hs','Kick.WAV'),Buffer.from('kick-data'))
  fs.writeFileSync(join(stableDir,'snare.ogg'),Buffer.from('snare-data'))
  fs.writeFileSync(join(stableDir,'unused.wav'),Buffer.from('unrelated-wav'))
  fs.writeFileSync(join(stableDir,'other-song.wav'),Buffer.from('other-song'))
  const osuText=['osu file format v14','[General]','AudioFilename: song.wav','SampleSet: Normal',
    '[Metadata]','Title: HitTest','Artist: Artist','BeatmapSetID: 99','BeatmapID: 100',
    '[TimingPoints]','0,500,4,1,0,100,1,0',
    '[HitObjects]','1,2,100,1,0,0:0:0:0:hs/kick.wav','1,2,200,1,8,0:0:0:0:snare','1,2,300,1,0,0:0:0:0:'].join('\r\n')
  const mapFile=join(stableDir,'chart.osu')
  fs.writeFileSync(mapFile,osuText)
  const audioUrl=pathToFileURL(mainWav).href
  const index=new Map([[audioUrl,{title:'HitTest',artist:'Artist',setId:99,mapId:100,source:'stable',
    audio:audioUrl,map:pathToFileURL(mapFile).href,charts:[{file:'chart.osu'}]}]])
  const outDir=join(root,'out');fs.mkdirSync(outDir)
  const job=controller()
  const res=await job.save(index,{songs:[audioUrl],lists:[]},()=>outDir)
  assert.equal(res.parts,1)
  const bundle=fs.readFileSync(job.result())
  assert.ok(bundle.includes('000001/normal-hitnormal.wav'))
  assert.ok(bundle.includes('000001/soft-hitclap.wav'))
  assert.ok(bundle.includes('000001/hs/kick.wav'))
  assert.ok(bundle.includes('000001/snare.ogg'))
  assert.ok(!bundle.includes('unused.wav'))
  assert.ok(!bundle.includes('other-song.wav'))
  assert.equal(bundle.includes('RIFF0000WAVEmain-track'),true)
  assert.equal(bundle.toString('latin1').split('RIFF0000WAVEmain-track').length-1,1)
  // Lazer fixture: hashed files under files/<h[0]>/<h[0..1]>/<h>
  const lazerRoot=join(root,'lazer','files')
  function putObj(ch,data){
    const h=ch.repeat(64)
    const dir=join(lazerRoot,h[0],h.slice(0,2))
    fs.mkdirSync(dir,{recursive:true})
    fs.writeFileSync(join(dir,h),data)
    return h
  }
  const hMap=putObj('1',osuText)
  const hAudio=putObj('2','main-lazer-audio')
  const hStd=putObj('3','lazer-normal')
  const hSub=putObj('4','lazer-kick')
  const hExt=putObj('5','lazer-snare')
  const hUnused=putObj('6','lazer-unused')
  const sampleIndex=pack([
    ['normal-hitnormal.wav',hStd],
    ['hs/kick.wav',hSub],
    ['snare.ogg',hExt],
    ['unused.wav',hUnused],
    ['song.wav',hAudio]
  ])
  const collected=collectBeatmapSamples({
    source:'lazer',
    map:pathToFileURL(join(lazerRoot,hMap[0],hMap.slice(0,2),hMap)).href,
    sampleIndex
  },[osuText],join(lazerRoot,hAudio[0],hAudio.slice(0,2),hAudio),new Set(['audio.wav','map-0.osu']))
  assert.deepEqual(collected.map(([n])=>n).sort(),['hs/kick.wav','normal-hitnormal.wav','snare.ogg'])
})

test('on-demand FFmpeg Connect worker bundles beatmap charts and hitsounds while excluding unused audio',async t=>{
  const dir=fs.mkdtempSync(join(require('node:os').tmpdir(),'connect-hits-'))
  const db=liveLibrary(64)
  t.after(async()=>{await db.close();fs.rmSync(dir,{recursive:true,force:true})})
  fs.mkdirSync(join(dir,'hs'),{recursive:true})
  const file=join(dir,'song.wav')
  const wave=Buffer.alloc(8044,128)
  wave.write('RIFF',0);wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8)
  wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22)
  wave.writeUInt32LE(8000,24);wave.writeUInt32LE(8000,28)
  wave.writeUInt16LE(1,32);wave.writeUInt16LE(8,34);wave.write('data',36);wave.writeUInt32LE(wave.length-44,40)
  fs.writeFileSync(file,wave)
  fs.writeFileSync(join(dir,'normal-hitnormal.wav'),Buffer.from('std-hit'))
  fs.writeFileSync(join(dir,'hs','kick.wav'),Buffer.from('sub-kick'))
  fs.writeFileSync(join(dir,'unused.wav'),Buffer.from('skip-unused'))
  const mapFile=join(dir,'chart.osu')
  fs.writeFileSync(mapFile,['osu file format v14','[General]','AudioFilename: song.wav','SampleSet: Normal',
    '[Metadata]','Title: ConnectHits','Artist: Fixture','BeatmapSetID: 123','BeatmapID: 124',
    '[TimingPoints]','0,500,4,1,0,100,1,0',
    '[HitObjects]','1,2,100,1,0,0:0:0:0:hs/kick.wav','1,2,200,1,0,0:0:0:0:'].join('\r\n'))
  const audio=pathToFileURL(file).href
  db.refresh({tracks:new Map([[audio,{artist:'Fixture',title:'ConnectHits',setId:123,mapId:124,source:'stable',
    audio,map:pathToFileURL(mapFile).href,charts:[{file:'chart.osu',setId:123,mapId:124,mode:0}]}]]),collections:[]})
  const rec=await db.prepare(1)
  const data=fs.readFileSync(rec.dest)
  assert.equal(data.subarray(rec.offset+4,rec.offset+8).toString(),'ftyp')
  assert.ok(data.includes('map-0.osu'))
  assert.ok(data.includes('normal-hitnormal.wav'))
  assert.ok(data.includes('hs/kick.wav'))
  assert.ok(!data.includes('unused.wav'))
  await db.close()
})
