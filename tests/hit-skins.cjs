const test=require('node:test'),assert=require('node:assert/strict')
const fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path')
const {join}=path,{pathToFileURL}=require('node:url'),{crc32}=require('node:zlib')
const {extractDllResources,syncOfficialLazerSkins,importHitSkin,removeHitSkin,discoverManagedSkins}=require('../src/hit-skins.cjs')
const {importSetDetailed,importSet}=require('../src/map-import.cjs')
const hits=require('../src/hitsounds.cjs')
const MB=1024*1024
async function temp(t){
  const dir=await fs.mkdtemp(join(os.tmpdir(),'wave-skins-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  return dir
}
async function archive(file,entries){
  const files=[],directory=[]
  let offset=0
  for(const [key,value] of Object.entries(entries)){
    const name=Buffer.from(key),data=Buffer.from(value)
    const header=Buffer.alloc(30),entry=Buffer.alloc(46)
    header.writeUInt32LE(0x04034b50)
    header.writeUInt16LE(20,4)
    header.writeUInt16LE(2048,6)
    header.writeUInt32LE(key.endsWith('bad.wav')?0:crc32(data),14)
    header.writeUInt32LE(data.length,18)
    header.writeUInt32LE(data.length,22)
    header.writeUInt16LE(name.length,26)
    entry.writeUInt32LE(0x02014b50)
    header.copy(entry,6,4)
    entry.writeUInt32LE(offset,42)
    files.push(header,name,data)
    offset+=header.length+name.length+data.length
    directory.push(entry,name)
  }
  const end=Buffer.alloc(22),index=Buffer.concat(directory)
  end.writeUInt32LE(0x06054b50)
  end.writeUInt16LE(files.length/3,8)
  end.writeUInt16LE(files.length/3,10)
  end.writeUInt32LE(index.length,12)
  end.writeUInt32LE(offset,16)
  await fs.writeFile(file,Buffer.concat([...files,index,end]))
}
const chart='osu file format v14\n[General]\nAudioFilename: song.mp3\n[Metadata]\nBeatmapSetID:42\n[HitObjects]\n'
test('osz keeps playable same-folder samples and skips invalid optional files',async t=>{
  const dir=await temp(t),file=join(dir,'set.osz'),root=join(dir,'maps')
  const refs=['Custom.wav','../evil.wav','CON.wav','a .wav','a..ogg','media-1.wav','song.mp3','bad.wav','large.wav','NUL.a.wav']
  await archive(file,{
    'set/map.osu':chart+'0,0,100,1,0,1:0:1:80:\n0,0,200,1,8,1:2:2:80:\n'+
      refs.map((name,i)=>'0,0,'+(300+i)+',1,0,1:0:0:80:'+name).join('\n'),
    'set/song.mp3':'music','set/normal-hitnormal.wav':'a','set/soft-hitclap2.ogg':'b',
    'set/custom.wav':'c','set/CUSTOM.wav':'d','set/CON.wav':'x','set/NUL.a.wav':'x',
    'set/a .wav':'x','set/a..ogg':'x','set/media-1.wav':'x','set/../evil.wav':'x',
    'set/large.wav':Buffer.alloc(MB+1),'set/drum-hitnormal0.wav':'x','other/drum-hitfinish.wav':'x',
    'set/bad.wav':'x','set/unreferenced.mp3':'x'
  })
  const target=join(root,'42')
  assert.deepEqual(await importSetDetailed(file,root,()=>false),{state:'added',setId:42,dir:target})
  assert.equal(await importSet(file,root,()=>false),'exists')
  assert.deepEqual((await fs.readdir(target)).sort(),['0.osu','custom.wav','media-0.mp3','normal-hitnormal.wav','soft-hitclap2.ogg'])
  const url=name=>pathToFileURL(join(target,name)).href
  const {sounds}=await hits.load({map:url('0.osu'),audio:url('media-0.mp3'),charts:[{}]},0)
  assert.deepEqual([...new Set(sounds.filter(s=>s.url).map(s=>s.url))],['normal-hitnormal.wav','soft-hitclap2.ogg','custom.wav'].map(url))
})
test('osz imports subfolder and extensionless custom samples while blocking unsafe relative paths',async t=>{
  const dir=await temp(t),file=join(dir,'sub.osz'),root=join(dir,'maps')
  await archive(file,{
    'set/map.osu':chart+
      '0,0,100,1,0,1:0:0:80:hs\\kick.wav\n'+
      '0,0,200,1,0,1:0:0:80:snare\n'+
      '0,0,300,1,0,1:0:0:80:hs/snare\n'+
      '0,0,400,1,0,1:0:0:80:hs/../evil.wav\n'+
      '0,0,500,1,0,1:0:0:80:CON/a.wav\n',
    'set/song.mp3':'music',
    'set/HS/Kick.WAV':'k',
    'set/snare.ogg':'s1',
    'set/hs/snare.mp3':'s2',
    'set/hs/unused.wav':'u',
    'set/CON/a.wav':'bad'
  })
  const result=await importSetDetailed(file,root,()=>false)
  assert.equal(result.state,'added')
  assert.deepEqual((await fs.readdir(result.dir)).sort(),['0.osu','hs','media-0.mp3','snare.ogg'])
  assert.deepEqual((await fs.readdir(join(result.dir,'hs'))).sort(),['kick.wav','snare.mp3'])
  const url=name=>pathToFileURL(join(result.dir,name)).href
  const loaded=await hits.load({map:url('0.osu'),audio:url('media-0.mp3'),charts:[{}]},0)
  assert.equal(loaded.mapSampleCount,3)
  assert.ok(loaded.sounds.find(s=>s.filename==='hs/kick.wav').url.endsWith('/hs/kick.wav'))
  assert.ok(loaded.sounds.find(s=>s.filename==='snare').url.endsWith('/snare.ogg'))
  assert.ok(loaded.sounds.find(s=>s.filename==='hs/snare').url.endsWith('/hs/snare.mp3'))
})
test('optional sample count stays bounded even when chart parsing hits its limit',async t=>{
  const dir=await temp(t),file=join(dir,'set.osz')
  const files={'map.osu':chart+'0,0,1,1,0,1:0:1:80:x.wav\n'.repeat(50001),'song.mp3':'x','x.wav':'a'}
  for(let i=1;i<=514;i++)files['normal-hitclap'+i+'.wav']='a'
  await archive(file,files)
  const result=await importSetDetailed(file,join(dir,'maps'),()=>false)
  const names=await fs.readdir(result.dir)
  assert.equal(names.length,514)
  assert.ok(!names.includes('x.wav'))
})
test('osk prefers shallow files, ignores unsafe paths and suffixes duplicates',async t=>{
  const dir=await temp(t),file=join(dir,'test.osk')
  await archive(file,{'skin.ini':'[General]\nName: A*B... ','a/b/normal-hitnormal.wav':'deep',
    'a/Normal-HitNormal.wav':'nested','soft-hitfinish.ogg':'root','../drum-hitclap.wav':'escape',
    '/soft-hitnormal.wav':'absolute','a/soft-hitfinish.ogg':'wrong','skin.png':'x',
    'drum-hitnormal.mp3':Buffer.alloc(MB+1)})
  assert.deepEqual(await importHitSkin(file,dir),{ok:true,name:'imported · A_B',count:2})
  assert.equal((await importHitSkin(file,dir)).name,'imported · A_B (2)')
  const files=(await discoverManagedSkins(dir)).get('imported · A_B')
  assert.equal(await fs.readFile(files.get('normal-hitnormal.wav'),'utf8'),'nested')
  assert.equal(await fs.readFile(files.get('soft-hitfinish.ogg'),'utf8'),'root')
})
test('directory import, reserved names, empty rejection, discovery and restricted removal',async t=>{
  const dir=await temp(t),source=join(dir,'folder')
  await fs.mkdir(source)
  await fs.writeFile(join(source,'skin.ini'),'Name: CON.ext')
  assert.deepEqual(await importHitSkin(source,dir),{ok:false,error:'empty'})
  await fs.writeFile(join(source,'Drum-hitclap.MP3'),'x')
  const {name}=await importHitSkin(source,dir)
  assert.equal(name,'imported · Skin')
  const hidden=join(dir,'official','.tmp-x')
  await fs.mkdir(hidden,{recursive:true})
  await fs.writeFile(join(hidden,'normal-hitnormal.wav'),'a')
  const managed=await discoverManagedSkins(dir)
  assert.deepEqual([...managed.keys()],[name])
  managed.get(name).set('other.txt','x')
  assert.equal((await hits.installed([],[],managed)).get(name).size,1)
  assert.equal((await hits.installed([])).size,0)
  assert.equal((await hits.installed([],[])).size,0)
  for(const bad of ['imported · ../evil','imported · ..\\folder','imported · .','osu! · Classic (Legacy)',null])
    assert.deepEqual(await removeHitSkin(bad,dir),{ok:false})
  assert.deepEqual(await removeHitSkin(name,dir),{ok:true})
  assert.deepEqual(await removeHitSkin(name,dir),{ok:false})
  assert.equal((await discoverManagedSkins(dir)).size,0)
  assert.equal(await fs.readFile(join(source,'Drum-hitclap.MP3'),'utf8'),'x')
})

const packs=['Classic (Legacy)','Triangles','Argon','Argon Pro']
function fixture(plus){
  const buf=Buffer.alloc(4096)
  const put=(at,value)=>buf.writeUInt32LE(value,at)
  const opt=0x98,len=plus?240:224,dd=opt+(plus?112:96),section=opt+len
  buf.write('MZ')
  put(60,128)
  buf.write('PE',128)
  buf.writeUInt16LE(1,134)
  buf.writeUInt16LE(len,148)
  buf.writeUInt16LE(plus?0x20b:0x10b,opt)
  put(dd-4,16)
  put(dd+112,0x2000)
  put(dd+116,72)
  put(section+8,3584)
  put(section+12,0x2000)
  put(section+16,3584)
  put(section+20,512)
  put(512,72)
  put(520,0x2100)
  put(524,1024)
  put(536,0x2600)
  put(540,256)
  const meta=768,table=meta+128,strings=meta+512
  buf.write('BSJB',meta)
  put(meta+12,4)
  buf.write('v4',meta+16)
  buf.writeUInt16LE(2,meta+22)
  put(meta+24,128)
  put(meta+28,384)
  buf.write(plus?'#-':'#~',meta+32)
  put(meta+36,512)
  put(meta+40,512)
  buf.write('#Strings',meta+44)
  buf[table+6]=plus?7:0
  buf.writeBigUInt64LE(1n|(1n<<40n),table+8)
  put(table+24,1)
  put(table+28,5)
  let row=table+32+(plus?18:10),start=1
  for(const [i,prefix] of ['Skins.Legacy.','Samples.Gameplay.','Samples.Gameplay.Argon.','Samples.Gameplay.ArgonPro.','Other.'].entries()){
    const name='osu.Game.Resources.'+prefix+'normal-hitnormal.wav'
    put(row,i*16)
    put(row+4,1)
    put(row+8,start)
    if(i===4)buf[row+(plus?12:10)]=1
    start+=buf.write(name,strings+start)+1
    put(2048+i*16,5)
    buf.write('RIFF'+i,2052+i*16)
    row+=plus?14:12
  }
  return buf
}
for(const plus of [false,true])test('CLI '+(plus?'PE32+':'PE32')+' filtering, pack routing, cache and repair',async t=>{
  const root=await temp(t),dll=join(root,'test.dll'),options={dllPaths:[dll,dll]}
  assert.deepEqual(await syncOfficialLazerSkins(root,options),{synced:false,packs:[]})
  await fs.writeFile(dll,fixture(plus))
  assert.equal((await extractDllResources(dll,()=>true)).size,4)
  assert.equal((await extractDllResources(dll,n=>n.includes('Argon.'))).size,1)
  const sync=()=>syncOfficialLazerSkins(root,options)
  const [first,second]=await Promise.all([sync(),sync()])
  assert.deepEqual(first,{synced:true,cached:false,packs})
  assert.deepEqual(second,{synced:false,cached:true,packs})
  const managed=await discoverManagedSkins(root)
  for(const [i,name] of packs.entries()){
    const file=managed.get('osu! · '+name).get('normal-hitnormal.wav')
    assert.equal(await fs.readFile(file,'utf8'),'RIFF'+i)
    if(!i)await fs.unlink(file)
  }
  assert.equal((await sync()).synced,true)
  const invalid=fixture(plus)
  invalid.writeUInt32LE(MB+1,2048)
  await fs.writeFile(dll,invalid)
  await assert.rejects(extractDllResources(dll,()=>true))
  await fs.truncate(dll,99)
  await assert.rejects(extractDllResources(dll,()=>true))
})
const local=join(process.env.LOCALAPPDATA||'','osulazer','current','osu.Game.Resources.dll')
test('installed lazer supplies 48 RIFF WAVs and a cache hit',{skip:!require('node:fs').existsSync(local)},async t=>{
  const root=await temp(t),options={dllPaths:[local]}
  assert.equal((await syncOfficialLazerSkins(root,options)).synced,true)
  const managed=await discoverManagedSkins(root)
  assert.equal(managed.size,4)
  for(const pack of packs){
    const files=managed.get('osu! · '+pack)
    assert.equal(files.size,12)
    for(const file of files.values()){
      const data=await fs.readFile(file)
      assert.equal(data.toString('ascii',0,4),'RIFF')
      assert.equal(data.toString('ascii',8,12),'WAVE')
    }
  }
  assert.deepEqual(await syncOfficialLazerSkins(root,options),{synced:false,cached:true,packs})
})

test('OSK total limit and OSZ sample budget are enforced before writing',async t=>{
  const dir=await temp(t),file=join(dir,'large.osk'),files={},block=Buffer.alloc(MB)
  for(const bank of ['normal','soft','drum'])for(const kind of ['normal','clap','whistle'])
    for(const ext of ['wav','ogg'])files[bank+'-hit'+kind+'.'+ext]=block
  await archive(file,files)
  assert.equal((await importHitSkin(file,dir)).ok,false)
  assert.equal((await discoverManagedSkins(dir)).size,0)
  const set=join(dir,'map.osz')
  for(let i=1;i<=7;i++)files['soft-hitclap'+i+'.wav']=block
  await archive(set,{...files,'song.mp3':'x','map.osu':chart})
  const result=await importSetDetailed(set,join(dir,'maps'),()=>false)
  assert.equal((await fs.readdir(result.dir)).length,26)
})
test('skin manager rejects directory links and never follows them during discovery',async t=>{
  const dir=await temp(t),base=join(dir,'imported'),outside=join(dir,'source')
  await fs.mkdir(base)
  await fs.mkdir(outside)
  await fs.writeFile(join(outside,'soft-hitfinish.ogg'),'x')
  await fs.symlink(outside,join(base,'linked'),'junction')
  assert.equal((await discoverManagedSkins(dir)).size,0)
  assert.deepEqual(await removeHitSkin('imported · linked',dir),{ok:false})
  assert.equal(await fs.readFile(join(outside,'soft-hitfinish.ogg'),'utf8'),'x')
})
test('renderer preserves built-in choice, handles missing bridge and refreshes imports without a track',async()=>{
  const legacy='osu! · Classic (Legacy)',name='imported · Example',names=[legacy,'Other']
  const ui={},$=id=>ui[id]??={value:'',options:[{value:''}],add(item){this.options.push(item)},replaceChildren(){}}
  const storage={getItem(k){return this[k]??null},removeItem(k){delete this[k]}}
  const player={hitSkins:async()=>names},events={addEventListener(){}}
  const create=require('node:vm').runInNewContext(await fs.readFile(join(__dirname,'../src/hit-player.js'),'utf8')+'\ncreateHitPlayer',{
    $,player,window:events,clearInterval,localStorage:storage,tr:s=>s,sound:{percussion:()=>({stop(){}})},
    Option:class{constructor(text,value){this.text=text;this.value=value}}
  })
  create(events)
  const refresh=async()=>{
    ui.hits.checked=true
    ui.hits.onchange()
    await new Promise(resolve=>setImmediate(resolve))
  }
  await refresh()
  assert.equal(ui.hitSkin.value,legacy)
  assert.equal(ui.hitSkin.options[0].value,'')
  assert.equal(ui.hitSkin.options.length,names.length+1)
  assert.equal(ui.hitSkin.options[2].text,'stable · Other')
  assert.ok(ui.importHitOsk.disabled)
  await ui.importHitOsk.onclick()
  ui.hitSkin.value=''
  ui.hitSkin.onchange()
  await refresh()
  assert.equal(ui.hitSkin.value,'')
  player.manageHitSkin=async(action,selected)=>{
    if(action==='import-dir')return {ok:false,error:'empty'}
    if(action==='import-osk')names.push(name)
    else{
      assert.equal(selected,name)
      names.pop()
    }
    return {ok:true,name}
  }
  create(events)
  await ui.importHitDir.onclick()
  assert.equal(ui.hitInfo.textContent,'В скине не найдены хитсаунды.')
  await ui.importHitOsk.onclick()
  assert.equal(ui.hitSkin.value,name)
  assert.equal(ui.removeHitSkin.hidden,false)
  assert.equal(ui.hitInfo.textContent,'Скин хитсаундов импортирован.')
  await ui.removeHitSkin.onclick()
  assert.equal(ui.hitSkin.value,legacy)
  assert.equal(ui.removeHitSkin.hidden,true)
})

test('quick and mixer difficulty selectors stay synced with hitChart and persist choices',async()=>{
  const select=()=>{
    const options=[],el={
      options,hidden:false,disabled:false,title:'',
      replaceChildren(){options.length=0;this._i=-1},
      add(option){options.push(option);if(this._i<0)this._i=0},
      get selectedIndex(){return this._i??-1},
      set selectedIndex(i){this._i=i},
      get selectedOptions(){return this._i>=0&&options[this._i]?[options[this._i]]:[]}
    }
    return el
  }
  const ui={
    hits:{checked:false},hitVolume:{value:'35'},hitChart:select(),quickHitChart:select(),mixHitChart:select(),
    quickHitChartWrap:{hidden:true},mixChartRow:{hidden:true},
    hitSkin:select(),hitPreferMap:{checked:true},hitMapStatus:{hidden:true,textContent:'',classList:{toggle(){}}},hitSync:{},hitOptions:{hidden:true},hitInfo:{textContent:''},mixHint:{hidden:true},
    importHitOsk:{},importHitDir:{},removeHitSkin:{hidden:true}
  }
  const data=new Map(),storage={
    getItem:k=>data.has(k)?data.get(k):null,
    setItem:(k,v)=>data.set(k,String(v)),
    removeItem:k=>data.delete(k)
  }
  const loaded=[]
  const player={
    hitSkins:async()=>[],
    hits:async(audio,index,skin,skinOnly,file)=>{loaded.push({audio,index,file});return {events:[[100,80,[0]]],sounds:[{bank:'normal',kind:'normal'}]}}
  }
  const events={addEventListener(){}},audio={addEventListener(){},paused:true,muted:false,volume:1,src:''}
  const create=require('node:vm').runInNewContext(await fs.readFile(join(__dirname,'../src/hit-player.js'),'utf8')+'\ncreateHitPlayer',{
    $:id=>ui[id],player,window:events,clearInterval,localStorage:storage,tr:s=>s,language:()=>'zh',
    sound:{percussion:()=>({stop(){}})},Option:class{constructor(text,value){this.text=text;this.value=value}}
  })
  const controller=create(audio,()=>null,()=>{})
  const flush=()=>new Promise(resolve=>setImmediate(resolve))
  const track={
    audio:'file:///song.mp3',map:'file:///a.osu',
    charts:[{name:'Easy',mode:0,file:'a.osu',stars:1.5},{name:'Hard',mode:0,file:'b.osu',stars:4.2},{name:'Insane',mode:0,file:'c.osu',stars:5.8}]
  }
  controller.track(track)
  assert.equal(ui.quickHitChartWrap.hidden,true)
  assert.equal(ui.mixChartRow.hidden,true)
  ui.hits.checked=true
  ui.hits.onchange()
  await flush()
  assert.equal(ui.quickHitChartWrap.hidden,false)
  assert.equal(ui.mixChartRow.hidden,false)
  assert.equal(ui.quickHitChart.options.length,3)
  assert.equal(ui.mixHitChart.options.length,3)
  assert.equal(ui.hitChart.selectedIndex,2)
  assert.equal(ui.quickHitChart.selectedIndex,2)
  assert.equal(ui.mixHitChart.selectedIndex,2)
  assert.equal(loaded.at(-1).file,'c.osu')
  ui.quickHitChart.selectedIndex=1
  ui.quickHitChart.onchange()
  await flush()
  assert.equal(ui.hitChart.selectedIndex,1)
  assert.equal(ui.mixHitChart.selectedIndex,1)
  assert.equal(loaded.at(-1).file,'b.osu')
  ui.mixHitChart.selectedIndex=0
  ui.mixHitChart.onchange()
  await flush()
  assert.equal(ui.hitChart.selectedIndex,0)
  assert.equal(ui.quickHitChart.selectedIndex,0)
  assert.equal(loaded.at(-1).file,'a.osu')
  assert.equal(JSON.parse(storage.waveHitChoices)[0][1].file,'a.osu')
  controller.track({audio:'https://example.com/stream.mp3'})
  await flush()
  assert.equal(ui.quickHitChartWrap.hidden,true)
  assert.equal(ui.mixChartRow.hidden,true)
  controller.track(track)
  await flush()
  assert.equal(ui.quickHitChartWrap.hidden,false)
  assert.equal(ui.hitChart.selectedIndex,0)
  controller.track({audio:'file:///no-stars.mp3',map:'file:///x.osu',charts:[{name:'First',mode:0,file:'x.osu',mapId:1},{name:'Second',mode:0,file:'y.osu',mapId:2}],mapId:2})
  await flush()
  assert.equal(ui.hitChart.selectedIndex,1)
  controller.track({audio:'file:///fallback.mp3',map:'file:///x.osu',charts:[{name:'First',mode:0,file:'x.osu'},{name:'Second',mode:0,file:'y.osu'}]})
  await flush()
  assert.equal(ui.hitChart.selectedIndex,0)
  ui.hits.checked=false
  ui.hits.onchange()
  assert.equal(ui.quickHitChartWrap.hidden,true)
  assert.equal(ui.mixChartRow.hidden,true)
})
test('hitPreferMap toggle maps waveHitSkinOnly, translates status, preserves silent WAVs and falls back skin then synth',async()=>{
  const select=()=>{
    const options=[],el={
      options,hidden:false,disabled:false,title:'',
      replaceChildren(){options.length=0;this._i=-1},
      add(option){options.push(option);if(this._i<0)this._i=0},
      get selectedIndex(){return this._i??-1},
      set selectedIndex(i){this._i=i},
      get selectedOptions(){return this._i>=0&&options[this._i]?[options[this._i]]:[]}
    }
    return el
  }
  const active=new Set()
  const ui={
    hits:{checked:true},hitVolume:{value:'50'},hitChart:select(),quickHitChart:select(),mixHitChart:select(),
    quickHitChartWrap:{hidden:true},mixChartRow:{hidden:true},hitSkin:select(),
    hitPreferMap:{checked:false},
    hitMapStatus:{hidden:true,textContent:'',classList:{toggle(name,on){if(on)active.add(name);else active.delete(name)}}},
    hitSync:{},hitOptions:{hidden:false},hitInfo:{textContent:''},mixHint:{hidden:true},
    importHitOsk:{},importHitDir:{},removeHitSkin:{hidden:true}
  }
  const store={
    waveHits:'on',waveHitSkinOnly:'on',
    getItem(k){return Object.prototype.hasOwnProperty.call(this,k)?this[k]:null},
    setItem(k,v){this[k]=String(v)},
    removeItem(k){delete this[k]}
  }
  const skinOnlyCalls=[]
  let currentPayload={
    mapSampleCount:3,
    events:[[0,100,[0,1,2]]],
    sounds:[
      {bank:'normal',kind:'normal',url:'file:///silent.wav',fallbackUrl:'file:///skin-a.wav'},
      {bank:'soft',kind:'clap',url:'file:///corrupt.wav',fallbackUrl:'file:///skin-b.wav'},
      {bank:'drum',kind:'whistle',url:'file:///broken-map.wav',fallbackUrl:'file:///broken-skin.wav'}
    ]
  }
  const toArrayBuffer=buf=>buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)
  const silentWav=Buffer.alloc(44)
  silentWav.write('RIFF',0,'ascii')
  silentWav.writeUInt32LE(36,4)
  silentWav.write('WAVE',8,'ascii')
  silentWav.write('fmt ',12,'ascii')
  silentWav.writeUInt32LE(16,16)
  silentWav.writeUInt16LE(1,20)
  silentWav.writeUInt16LE(1,22)
  silentWav.writeUInt32LE(44100,24)
  silentWav.writeUInt32LE(88200,28)
  silentWav.writeUInt16LE(2,32)
  silentWav.writeUInt16LE(16,34)
  silentWav.write('data',36,'ascii')
  silentWav.writeUInt32LE(0,40)
  const files={
    'file:///silent.wav':toArrayBuffer(silentWav),
    'file:///skin-a.wav':toArrayBuffer(Buffer.from('SKNA')),
    'file:///corrupt.wav':toArrayBuffer(Buffer.from('BAD!')),
    'file:///skin-b.wav':toArrayBuffer(Buffer.from('SKNB')),
    'file:///broken-map.wav':toArrayBuffer(Buffer.from('BAD!')),
    'file:///broken-skin.wav':toArrayBuffer(Buffer.from('BAD!'))
  }
  const started=[]
  let timers=[]
  const ctx={
    sampleRate:44100,currentTime:0,
    resume:async()=>{},
    createGain:()=>({gain:{value:1},connect(){},disconnect(){}}),
    createBuffer:(ch,len)=>({duration:len/44100,numberOfChannels:ch,length:len,tag:'synth',getChannelData:()=>new Float32Array(len)}),
    createBufferSource:()=>({buffer:null,connect(){}}),
    decodeAudioData:async raw=>{
      const tag=Buffer.from(raw).toString('ascii')
      if(tag==='BAD!')throw Error('bad')
      return {duration:.1,numberOfChannels:1,length:4410,tag}
    }
  }
  let lang='ru'
  const dict={
    ru:{},
    zh:{
      'В этом треке найдены хитсаунды карты':'当前曲目已读取到谱面自带音效',
      'В этом треке нет хитсаундов карты — используется глобальный скин':'当前曲目无谱面自带音效，使用全局打击音效'
    }
  }
  const player={
    hitSkins:async()=>[],
    hits:async(a,i,s,skinOnly)=>{skinOnlyCalls.push(skinOnly);return structuredClone(currentPayload)}
  }
  const audio={
    addEventListener(){},paused:false,seeking:false,readyState:4,muted:false,volume:1,
    currentTime:0,playbackRate:1,src:'file:///song.mp3',effectTarget:()=>({})
  }
  const create=require('node:vm').runInNewContext(await fs.readFile(join(__dirname,'../src/hit-player.js'),'utf8')+'\ncreateHitPlayer',{
    $:id=>ui[id],player,window:{addEventListener(){}},
    fetch:async url=>({ok:!!files[url],headers:{get:()=>null},arrayBuffer:async()=>files[url]}),
    setInterval:fn=>{timers.push(fn);return timers.length},
    clearInterval:()=>{},
    AbortController,DataView,Symbol,
    localStorage:store,tr:s=>dict[lang][s]||s,language:()=>lang,
    sound:{percussion:()=>({start(src){started.push(src.buffer.tag)},stop(){}}),hitTime:()=>0},
    Option:class{constructor(text,value){this.text=text;this.value=value}}
  })
  const controller=create(audio,()=>ctx,()=>{})
  const flush=async()=>{for(let i=0;i<6;i++)await new Promise(r=>setImmediate(r))}
  // Legacy waveHitSkinOnly='on' starts with preferMap unchecked
  assert.equal(ui.hitPreferMap.checked,false)
  controller.track({audio:'file:///song.mp3',map:'file:///a.osu',charts:[{name:'Normal',mode:0,file:'a.osu'}]})
  await flush()
  assert.equal(skinOnlyCalls.at(-1),true)
  assert.equal(ui.hitMapStatus.hidden,false)
  assert.equal(ui.hitMapStatus.textContent,'В этом треке найдены хитсаунды карты · 3')
  assert.equal(active.has('active'),false)

  // Toggle positive switch ON -> waveHitSkinOnly='off', skinOnly=false, status active
  started.length=0
  ui.hitPreferMap.checked=true
  ui.hitPreferMap.onchange()
  await flush()
  assert.equal(store.waveHitSkinOnly,'off')
  assert.equal(skinOnlyCalls.at(-1),false)
  assert.equal(active.has('active'),true)
  // After decode finishes, re-sync so schedule emits decoded buffers (silent WAV skipped, corrupt->skin-b, broken->synth)
  started.length=0
  controller.sync()
  assert.deepEqual(started,['SKNB','synth'])

  // Language switch re-translates status dynamically
  lang='zh'
  controller.translate()
  assert.equal(ui.hitMapStatus.textContent,'当前曲目已读取到谱面自带音效 · 3')

  // No map samples shows fallback notice and clears active class
  currentPayload={mapSampleCount:0,events:[[0,100,[0]]],sounds:[{bank:'normal',kind:'normal',skin:true}]}
  controller.track({audio:'file:///song2.mp3',map:'file:///b.osu',charts:[{name:'Normal',mode:0,file:'b.osu'}]})
  audio.src='file:///song2.mp3'
  await flush()
  assert.equal(ui.hitMapStatus.textContent,'当前曲目无谱面自带音效，使用全局打击音效')
  assert.equal(active.has('active'),false)
})
