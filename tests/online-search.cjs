const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {crc32}=require('node:zlib')
const {parseSetId,buildOsuDirectQuery,normalizeSet,createService}=require('../src/online-search.cjs')
const {importSet,importSetDetailed,limit}=require('../src/map-import.cjs')

const raw={id:39804,title:'Test',title_unicode:'测试',artist:'Artist',creator:'Mapper',ranked:1,
  bpm:180,genre_id:3,language:{id:3},play_count:100,favourite_count:4,
  preview_url:'//b.ppy.sh/preview/39804.mp3',covers:{card:'https://assets.ppy.sh/card.jpg'},
  beatmaps:[{mode_int:0,total_length:150,difficulty_rating:5.2},{mode:'mania',difficulty_rating:7}]}
const params={query:'test',genre:3,language:'3',mode:'0',status:1,bpmFrom:180,bpmTo:'200',starsFrom:5,starsTo:6}
test('SetID, short and full links',()=>{
  for(const s of ['39804','#39804','osu.ppy.sh/beatmapsets/39804','https://osu.ppy.sh/beatmapsets/39804#osu/129891',
    'https://osu.ppy.sh/s/39804',' https://osu.ppy.sh/beatmapsets/39804 '])assert.equal(parseSetId(s),39804)
  for(const s of ['','0','#-1','9007199254740992','1.2','abc','https://foo.osu.ppy.sh/s/39804',
    'https://osu.ppy.sh@evil.org/s/39804','https://osu.ppy.sh/s/39804bad'])assert.equal(parseSetId(s),null)
})
test('numeric filters are isolated from keywords',()=>{
  assert.equal(buildOsuDirectQuery({query:' test '}),'test')
  assert.equal(buildOsuDirectQuery(params),'[genre_id = 3 AND language_id = 3 AND bpm >= 180 AND bpm <= 200 AND beatmaps.difficulty_rating >= 5 AND beatmaps.difficulty_rating <= 6] test')
  assert.equal(buildOsuDirectQuery({genre:'3]',language:15,starsFrom:-1,bpmTo:Infinity,bpmFrom:'2 OR true',query:'[test]'}),'test')
  assert.equal(buildOsuDirectQuery({starsFrom:0,starsTo:4.5}),'[beatmaps.difficulty_rating >= 0 AND beatmaps.difficulty_rating <= 4.5]')
})
test('primary parameters, metadata, pagination and trusted media',async()=>{
  let url
  const service=createService({request:async u=>{url=new URL(u);return Response.json([raw])}})
  const page=await service.search({...params,offset:24,amount:1})
  assert.equal(url.origin,'https://osu.direct')
  assert.deepEqual(Object.fromEntries(url.searchParams),{mode:'0',status:'1',sort:'play_count:desc',amount:'1',offset:'24',q:buildOsuDirectQuery(params)})
  assert.equal(page.hasMore,true)
  const [s]=page.items
  assert.deepEqual([s.setId,s.titleUnicode,s.starsMin,s.starsMax,s.modes,s.length,s.diffCount,s.status],
    [39804,'测试',5.2,7,[0,3],150,2,'ranked'])
  assert.equal(s.previewUrl,'https://b.ppy.sh/preview/39804.mp3')
  assert.equal(s.cover,raw.covers.card)
  const bad=normalizeSet({...raw,covers:{card:'https://assets.ppy.sh.evil.test/a',list:'file:///x'},preview_url:'https://user@b.ppy.sh/preview/39804.mp3'})
  assert.equal(bad.hasAudioPreview,false)
  assert.equal(bad.cover,'')
})
test('direct lookup and failed lookup fallback only return the requested set',async()=>{
  for(const fail of [true,false]){
    const calls=[]
    const service=createService({request:async url=>{
      calls.push(url)
      if(calls.length===1)return fail?new Response(null,{status:404}):Response.json(raw)
      return Response.json([{...raw,id:1},raw])
    }})
    const page=await service.search({query:'#39804'})
    assert.equal(calls[0],'https://osu.direct/api/v2/s/39804')
    assert.equal(calls.length,fail?2:1)
    assert.deepEqual(page.items.map(s=>s.setId),[39804])
  }
})
for(const code of [429,500,'offline','timeout','catboy'])test('backup search '+code+' filters a single difficulty and sorts locally',async()=>{
  let url
  const service=createService({request:async u=>{
    url=new URL(u)
    if(url.hostname==='osu.direct'){
      if(code==='offline')throw TypeError()
      if(code==='timeout')throw new DOMException('timeout','TimeoutError')
      return new Response(null,{status:code})
    }
    return Response.json([raw,{...raw,id:2,bpm:190},{...raw,id:3,genre_id:4},{...raw,id:4,ranked:-1},
      {...raw,id:5,beatmaps:[{mode_int:0,difficulty_rating:7},{mode_int:1,difficulty_rating:5}]}])
  }})
  const page=await service.search({...params,mirror:code==='catboy'?code:undefined,sort:'bpm:desc'})
  assert.equal(url.host,'catboy.best')
  assert.deepEqual(Object.fromEntries(url.searchParams),{query:'test',limit:'24',offset:'0',mode:'0',status:'1'})
  assert.equal(page.fallback,code!=='catboy')
  assert.deepEqual(page.items.map(s=>s.setId),[2,39804])
})
test('failure codes survive both sources',async()=>{
  const service=createService({request:async()=>new Response(null,{status:429})})
  await assert.rejects(service.search(),{code:'rate_limit'})
})

// Minimal stored ZIP with a chart and inert media placeholder.
function archive(id=39804){
  const files=[],directory=[]
  let offset=0
  for(const [key,value] of Object.entries({'test.osu':'osu file format v14\n[General]\nAudioFilename: sound.mp3\n[Metadata]\nBeatmapSetID:'+id+'\nTitle:Test\nArtist:A\n','sound.mp3':'placeholder'})){
    const name=Buffer.from(key),data=Buffer.from(value)
    const header=Buffer.alloc(30),entry=Buffer.alloc(46)
    header.writeUInt32LE(0x04034b50)
    header.writeUInt16LE(20,4)
    header.writeUInt32LE(crc32(data),14)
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
  end.writeUInt16LE(2,8)
  end.writeUInt16LE(2,10)
  end.writeUInt32LE(index.length,12)
  end.writeUInt32LE(offset,16)
  return Buffer.concat([...files,index,end])
}
async function fixture(t){
  const tempDir=await fs.mkdtemp(path.join(os.tmpdir(),'wave-test-'))
  t.after(()=>fs.rm(tempDir,{recursive:true,force:true}))
  return {tempDir,mapRoot:path.join(tempDir,'Beatmaps')}
}
const redirect=location=>new Response(null,{status:302,headers:{location}})
test('404 then 302, import, refresh, duplicate, cleanup',async t=>{
  const config=await fixture(t),calls=[],phases=[]
  let refresh=0
  const cdn='https://storage.osu.direct/test.osz'
  const service=createService({...config,refresh:()=>refresh++,request:async(url,options)=>{
    calls.push(url)
    assert.equal(options.headers['User-Agent'],'osu!wave/2.22')
    assert.equal(options.redirect,'manual')
    if(url===cdn)return new Response(archive())
    return url.includes('hinamizawa')?redirect(cdn):new Response(null,{status:404})
  }})
  for(const state of ['added','exists']){
    const result=await service.downloadAndImport(39804,{},p=>phases.push(p.phase))
    assert.deepEqual(result,{ok:true,state,setId:39804,dir:path.join(config.mapRoot,'39804'),mirror:'hinamizawa'})
  }
  assert.deepEqual(calls.slice(0,3),['https://osu.direct/api/d/39804?noVideo=1','https://mirror.hinamizawa.ai/api/v1/hinai/d/39804n',cdn])
  assert.equal(refresh,2)
  assert.ok(phases.includes('importing'))
  assert.equal(phases.at(-1),'done')
  assert.deepEqual(await fs.readdir(config.tempDir),['Beatmaps'])
})
test('reject unsafe redirects, loops, oversized bodies and invalid IDs',async t=>{
  const config=await fixture(t)
  for(const url of ['http://storage.osu.direct/x','file:///x','https://127.0.0.1/x','https://a@osu.direct/x','https://[::1]/','/loop']){
    let calls=0
    const service=createService({...config,request:async()=>{calls++;return redirect(url)}})
    await assert.rejects(service.downloadAndImport(1,{mirrorOrder:['osudirect']}),{code:'redirect'})
    assert.equal(calls,url==='/loop'?6:1)
  }
  const service=createService({...config,request:async()=>new Response(null,{headers:{'content-length':limit+1}})})
  await assert.rejects(service.downloadAndImport(1),{code:'size'})
  for(const id of [0,null,'1',Number.MAX_SAFE_INTEGER+1])await assert.rejects(service.downloadAndImport(id),{code:'invalid_id'})
})
test('wrong set is never published and selected mirror can include video',async t=>{
  const config=await fixture(t),seen=[]
  const service=createService({...config,request:async url=>{
    seen.push(url)
    return new Response(archive(39804))
  }})
  await assert.rejects(service.downloadAndImport(222,{mirror:'catboy',noVideo:false}))
  assert.deepEqual(seen,['https://catboy.best/d/222','https://osu.direct/api/d/222',
    'https://mirror.hinamizawa.ai/api/v1/hinai/d/222','https://api.nerinyan.moe/d/222'])
  assert.deepEqual(await fs.readdir(config.tempDir),[])
})
test('failed save preserves existing destination',async t=>{
  const config=await fixture(t),savePath=path.join(config.tempDir,'existing.osz')
  await fs.writeFile(savePath,'existing')
  const service=createService({...config,request:async()=>new Response('not a zip')})
  await assert.rejects(service.downloadAndImport(39804,{saveOnly:true,savePath}),{code:'map'})
  assert.equal(await fs.readFile(savePath,'utf8'),'existing')
  assert.deepEqual(await fs.readdir(config.tempDir),['existing.osz'])
})
test('abort signal cancels the entire chain',async t=>{
  const config=await fixture(t)
  let signal
  const service=createService({...config,request:(_,opts)=>new Promise((resolve,reject)=>{
    signal=opts.signal
    signal.addEventListener('abort',()=>reject(signal.reason))
    service.cancel(1)
  })})
  await assert.rejects(service.downloadAndImport(1),{code:'cancelled'})
  assert.ok(signal.aborted)
  assert.deepEqual(await fs.readdir(config.tempDir),[])
})
test('save only via dialog, multi-file import, duplicates and hash directory',async t=>{
  const config=await fixture(t),file=path.join(config.tempDir,'map.OSZ'),other=path.join(config.tempDir,'other.osz')
  let refresh=0
  const service=createService({...config,request:async()=>new Response(archive()),
    refresh:()=>refresh++,saveDialog:()=>({filePath:file}),openDialog:()=>[file,'relative.osz',config.tempDir,other,file]})
  await service.downloadAndImport(39804,{saveOnly:true})
  assert.deepEqual(await fs.readFile(file),archive())
  assert.equal(refresh,0)
  await fs.writeFile(other,archive(0))
  const {results,errors}=await service.importLocalOsz([])
  assert.equal(refresh,1)
  assert.equal(errors.length,2)
  assert.deepEqual(results.map(r=>r.state),['added','added','exists'])
  assert.match(path.basename(results[1].dir),/^[a-f0-9]{64}$/)
})
test('legacy importSet returns strings, detailed import honors hasSet',async t=>{
  const {mapRoot,tempDir}=await fixture(t),file=path.join(tempDir,'map.osz')
  await fs.writeFile(file,archive())
  assert.equal((await importSetDetailed(file,mapRoot,()=>true)).state,'exists')
  for(const state of ['added','exists'])assert.equal(await importSet(file,mapRoot,()=>false),state)
})
test('four nonempty translation columns',async()=>{
  const source=await fs.readFile(path.join(__dirname,'../src/i18n.js'),'utf8')
  const rows=source.split(String.fromCharCode(96))[1].split(/\r?\n/)
  assert.ok(rows.length>100)
  for(const row of rows){
    const cells=row.split('|')
    assert.equal(cells.length,4,row)
    assert.ok(cells.every(v=>v.trim()),row)
  }
})
