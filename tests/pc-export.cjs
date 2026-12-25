const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {pathToFileURL}=require('node:url')
const {plan,run,controller,sanitizeFolder,detectAudioExt,detectImageExt}=require('../src/pc-export.cjs')
const {pack}=require('../src/media-index.cjs')
const scan=require('../src/scan.cjs')
const hitsounds=require('../src/hitsounds.cjs')

function putHash(filesDir,bytes){
  const h=createHash('sha256').update(bytes).digest('hex')
  const dir=path.join(filesDir,h[0],h.slice(0,2))
  fs.mkdirSync(dir,{recursive:true})
  const full=path.join(dir,h)
  fs.writeFileSync(full,bytes)
  return {hash:h,path:full}
}
const wavBytes=(tag='WAVE')=>{
  const b=Buffer.alloc(48)
  b.write('RIFF',0,'ascii')
  b.writeUInt32LE(40,4)
  b.write(tag,8,'ascii')
  return b
}
const mp3Bytes=()=>Buffer.concat([Buffer.from('ID3\x03\x00\x00\x00\x00\x00\x00'),Buffer.alloc(32,1)])
const oggBytes=()=>Buffer.concat([Buffer.from('OggS'),Buffer.alloc(32,2)])
const pngBytes=()=>{
  const b=Buffer.alloc(33)
  Buffer.from('89504e470d0a1a0a','hex').copy(b,0)
  return b
}
const chartText=(title,artist,version,audio,bg,sampleName,setId,mapId)=>[
  'osu file format v14',
  '[General]',
  'AudioFilename: '+audio,
  'Mode: 0',
  '[Metadata]',
  'Title:'+title,
  'Artist:'+artist,
  'Creator:Mapper',
  'Version:'+version,
  'BeatmapSetID:'+setId,
  'BeatmapID:'+mapId,
  '[Events]',
  ...(bg?['0,0,"'+bg+'",0,0']:[]),
  '[TimingPoints]',
  '0,500,4,1,1,80,1,0',
  '[HitObjects]',
  '100,100,1000,1,0,0:0:0:80:'+sampleName
].join('\r\n')+'\r\n'

test('helpers sanitize folders and detect media formats from headers',()=>{
  assert.equal(sanitizeFolder('CON'),'Track')
  assert.equal(sanitizeFolder('a<b>c:d/e\\f|g?h*i. '),'a b c d e f g h i')
  assert.equal(detectAudioExt(mp3Bytes()),'mp3')
  assert.equal(detectAudioExt(oggBytes()),'ogg')
  assert.equal(detectAudioExt(wavBytes()),'wav')
  assert.equal(detectAudioExt(Buffer.from('00000000','hex'),'.flac'),'flac')
  assert.equal(detectImageExt(pngBytes()),'png')
  assert.equal(detectImageExt(Buffer.from([0xff,0xd8,0xff,0xe0])),'jpg')
  assert.equal(detectImageExt(Buffer.from('nope')),null)
})

test('portable PC export round-trips lazer and stable tracks, stars, hitsounds and skins',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'wave-pc-export-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const filesDir=path.join(root,'lazer','files')
  const stableDir=path.join(root,'stable','Songs','100 Test Song')
  const skinSrc=path.join(root,'skin-src')
  const dest=path.join(root,'dest')
  for(const d of [filesDir,stableDir,skinSrc,dest])fs.mkdirSync(d,{recursive:true})

  // Lazer track (extensionless OGG audio, PNG cover, 2 diffs with stars, custom hitsound)
  const lazAudio=putHash(filesDir,oggBytes())
  const lazCover=putHash(filesDir,pngBytes())
  const lazSample=putHash(filesDir,wavBytes())
  const lazMap0=putHash(filesDir,Buffer.from(chartText('Lazer Song','Artist A','Normal','song.ogg','bg.png','custom.wav',200,2001)))
  const lazMap1=putHash(filesDir,Buffer.from(chartText('Lazer Song','Artist A','Insane','song.ogg','bg.png','hs/kick.wav',200,2002)))
  const lazTrack={
    audio:pathToFileURL(lazAudio.path).href,
    map:pathToFileURL(lazMap0.path).href,
    cover:pathToFileURL(lazCover.path).href,
    source:'lazer',setId:200,mapId:2001,artist:'Artist A',title:'Lazer Song',
    sampleIndex:pack([['custom.wav',lazSample.hash],['hs\\kick.wav',lazSample.hash],['../evil.wav',lazSample.hash],['audio.wav',lazSample.hash]]),
    charts:[
      {name:'Normal',file:lazMap0.hash,mode:0,mapId:2001,stars:2.35},
      {name:'Insane',file:lazMap1.hash,mode:0,mapId:2002,stars:5.81}
    ]
  }

  // Stable track (MP3 audio, same-folder and subfolder hitsounds)
  const stAudio=path.join(stableDir,'track.mp3')
  const stMap=path.join(stableDir,'hard.osu')
  const stSample=path.join(stableDir,'normal-hitnormal.wav')
  const stSub=path.join(stableDir,'hs')
  fs.mkdirSync(stSub,{recursive:true})
  fs.writeFileSync(stAudio,mp3Bytes())
  fs.writeFileSync(stSample,wavBytes())
  fs.writeFileSync(path.join(stSub,'kick.wav'),wavBytes())
  fs.writeFileSync(stMap,chartText('Stable Song','Artist B','Hard','track.mp3','','hs/kick.wav',300,3001))
  const stTrack={
    audio:pathToFileURL(stAudio).href,
    map:pathToFileURL(stMap).href,
    source:'stable',setId:300,mapId:3001,artist:'Artist B',title:'Stable Song',
    charts:[{name:'Hard',file:'hard.osu',mode:0,mapId:3001,stars:4.12}]
  }

  // Skin to bundle
  const skFile=path.join(skinSrc,'normal-hitnormal.wav')
  fs.writeFileSync(skFile,wavBytes())
  const skins=new Map([['osu! · Classic (Legacy)',new Map([['normal-hitnormal.wav',skFile]])]])

  const index=new Map([[lazTrack.audio,lazTrack],[stTrack.audio,stTrack]])
  const out=path.join(dest,'export')
  fs.mkdirSync(out)
  const summary=await run({...plan(index,{songs:[lazTrack.audio,stTrack.audio],lists:[]}),out,skins})
  assert.deepEqual(summary,{folder:out,tracks:2,skins:1})

  // Round-trip scan on exported folder as a fresh PC without osu!
  const scanned=scan([out])
  assert.equal(scanned.errors.length,0)
  assert.equal(scanned.tracks.length,2)
  const lz=scanned.tracks.find(r=>r.setId===200)
  assert.ok(lz)
  assert.ok(lz.audio.endsWith('audio.ogg'))
  assert.ok(lz.cover?.endsWith('cover.png'))
  assert.deepEqual(lz.charts.map(c=>c.stars),[2.35,5.81])
  assert.ok(fs.existsSync(path.join(path.dirname(lz.audio),'custom.wav')))
  assert.ok(fs.existsSync(path.join(path.dirname(lz.audio),'hs','kick.wav')))
  assert.equal(fs.existsSync(path.join(path.dirname(lz.audio),'audio.wav')),false)

  const st=scanned.tracks.find(r=>r.setId===300)
  assert.ok(st)
  assert.ok(st.audio.endsWith('audio.mp3'))
  assert.equal(st.charts[0].stars,4.12)
  assert.ok(fs.existsSync(path.join(path.dirname(st.audio),'hs','kick.wav')))

  // Verify hitsounds and bundled skin load from exported folder
  const foundSkins=await hitsounds.installed([out])
  assert.deepEqual([...foundSkins.keys()],['Classic (Legacy)'])
  const lzHits=await hitsounds.load({...lz,audio:pathToFileURL(lz.audio).href,map:pathToFileURL(lz.map).href},0,foundSkins.get('Classic (Legacy)'))
  assert.ok(lzHits.sounds.some(s=>s.url?.endsWith('custom.wav')))
  const lzSubHits=await hitsounds.load({...lz,audio:pathToFileURL(lz.audio).href,map:pathToFileURL(lz.map).href},1,foundSkins.get('Classic (Legacy)'))
  assert.ok(lzSubHits.sounds.some(s=>s.url?.endsWith('/hs/kick.wav')))
  const stSubHits=await hitsounds.load({...st,audio:pathToFileURL(st.audio).href,map:pathToFileURL(st.map).href},0,foundSkins.get('Classic (Legacy)'))
  assert.ok(stSubHits.sounds.some(s=>s.url?.endsWith('/hs/kick.wav')))
})

test('controller rejects invalid selections and cleans up on cancel',async t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'wave-pc-ctrl-'))
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}))
  const dest=path.join(root,'out')
  fs.mkdirSync(dest)
  const ctrl=controller()
  assert.deepEqual(await ctrl.save(new Map(),{songs:['file:///missing.mp3'],lists:[]},()=>dest),{error:'selection'})
  const audio=path.join(root,'a.mp3'),map=path.join(root,'a.osu')
  fs.writeFileSync(audio,mp3Bytes())
  fs.writeFileSync(map,chartText('T','A','N','a.mp3','','',1,1))
  const trk={audio:pathToFileURL(audio).href,map:pathToFileURL(map).href,source:'stable',setId:1,artist:'A',title:'T',charts:[{name:'N',file:'a.osu',mode:0}]}
  const index=new Map([[trk.audio,trk]])
  const res=await ctrl.save(index,{songs:[trk.audio],lists:[]},()=>dest,async()=>{ctrl.cancel();return new Map()})
  assert.deepEqual(res,{cancelled:true})
  assert.deepEqual(fs.readdirSync(dest),[])
})
