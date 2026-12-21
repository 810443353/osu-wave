const {test} = require('node:test')
const assert = require('node:assert/strict')
const {encode} = require('./export-library.cjs')
const {plan,charts,volumes} = require('./export-audio.cjs')

const first = {title:'Sky', artist:'Wave', setId:1, mapId:10, audio:'file:///private/one.mp3', cover:'secret'}
const other = {...first,title:'Moon',titleUnicode:'月',audio:'file:///private/two.mp3',mapId:11}
const library = {tracks:[[first,other],[first]], roots:['secret'],
  collections:[[{name:'Mix',songs:[other.audio,first.audio,'missing']}]]}
const backup = {format:'osu-wave-data',version:1,settings:{token:'secret'},
  lists:[{name:'Night',songs:[other,first,other]}],favorites:[first,{setId:99,title:'',artist:''}]}

test('portable library preserves track order, repeated entries and map IDs without paths',()=>{
  const {payload,unresolved} = encode(library,backup)
  assert.doesNotMatch(payload,/secret|private|file:|audio|cover|settings/)
  const data = JSON.parse(payload)
  assert.equal(data.format,'osu!wave-library')
  assert.deepEqual(data.lists.map(l=>l.songs.map(s=>s.mapId)),[[10,11],[11,10],[11,10,11]])
  assert.equal(data.lists[1].songs[0].title,'月')
  assert.deepEqual(data.favorites.map(s=>s.setId),[1,99])
  assert.equal(unresolved,1)
})
test('standalone index and invalid inputs',()=>{
  assert.equal(encode(library).tracks,2)
  assert.throws(()=>encode(library,{...backup,version:2}))
  assert.throws(()=>encode({tracks:[]}))
  assert.throws(()=>encode(library,{...backup,favorites:Array(50001).fill(first)}))
})

test('favorites export resolves difficulties without guessing ambiguous sets',()=>{
  const song = {...first, charts:[{mapId:10},{mapId:12},{setId:2,mapId:13}]}
  const data = {tracks:[[song,other,song]]}
  const fav = {...backup,favorites:[{setId:1},{setId:1,mapId:12},{setId:2,mapId:13}]}
  const result = plan(data,fav,true)
  assert.deepEqual(result.rows,[song])
  assert.equal(result.summary.unresolved,1)
  assert.equal(plan(data,undefined,false).rows.length,2)
  assert.throws(()=>plan(data,undefined,true))
  const maps = charts(song,true).map(([,buf])=>buf.toString())
  assert.equal(maps.length,3)
  assert.match(maps[2],/BeatmapSetID:2\r\nBeatmapID:13/)
  for(const text of maps) {
    assert.match(text,/AudioFilename: audio.m4a/)
    assert.match(text,/WaveCompact:1/)
    assert.match(text,/cover.jpg/)
    assert.doesNotMatch(text,/private|file:|secret/)
  }
})

test('mobile volumes split between recordings and include one catalog',t=>{
  const fs=require('node:fs'), path=require('node:path')
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wave-test-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const {payload}=encode(library,backup)
  const batch=volumes(dir,payload,20)
  for(const id of [1,2,3]) batch.add(id,[['audio.m4a',Buffer.alloc(10)],['map-0.osu',Buffer.from('test')]])
  assert.equal(batch.finish(),3)
  assert.equal(fs.readdirSync(dir).length,3)
  for(const id of [1,2,3]){
    const data=fs.readFileSync(path.join(dir,'Phone-000'+id+'.zip'))
    assert.equal(data.includes('catalog.waveindex'),id===1)
    assert.equal(data.includes(payload),id===1)
    assert.equal(data.readUInt16LE(data.length-12),id===1?3:2)
    assert.ok(data.includes('00000'+id+'/audio.m4a'))
    assert.ok(data.includes('00000'+id+'/map-0.osu'))
  }
})
test('empty transfers emit no files and 65 recordings require two volumes',t=>{
  const fs=require('node:fs'), path=require('node:path')
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wave-test-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const batch=volumes(dir,encode(library).payload)
  assert.equal(batch.finish(),0)
  assert.deepEqual(fs.readdirSync(dir),[])
  for(let n=1;n<=65;n++) batch.add(n,[['audio.m4a',Buffer.from('test')]])
  assert.equal(batch.finish(),2)
})
