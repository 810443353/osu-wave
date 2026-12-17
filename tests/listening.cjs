const test=require('node:test')
const assert=require('node:assert/strict')
const create=require('../src/listening.js')
const music=require('../src/music.js')
const recordings=require('../src/recordings.js')
const queue=require('../src/play-order.js')
const [a,b,c]=[1,2,3].map(i=>({title:'Song '+i,artist:'Author',source:'lazer',setId:i,mapId:10*i,audio:'file:///'+i,added:10*i}))
const stable={...a,source:'stable',mapId:11,audio:'file:///stable/song.mp3'}
const merged={...a,stableCopy:stable}
const preview={...a,source:'превью',audio:'https://b.ppy.sh/preview/1.mp3'}
test('moved history entries rebuild their lookup after the source changes',()=>{
  const journal=create({},music)
  const old={...a,audio:'file:///moved'}
  journal.sync([a])
  assert.equal(journal.resolve(old),a)
  journal.sync([b])
  assert.equal(journal.resolve(old),undefined)
  journal.sync([stable])
  assert.equal(journal.resolve(old),stable)
})
test('power saver defers recording comparisons without forgetting pending candidates',async()=>{
  const rows=[a,b].map(t=>({...t,title:'Test',audioBytes:300000}))
  let decodes=0
  const engine=recordings.create({},async()=>{decodes++},()=>{})
  engine.prepare(rows)
  engine.request(rows[0])
  engine.pause(true)
  await new Promise(resolve=>setTimeout(resolve,410))
  assert.equal(decodes,0)
  engine.pause(false)
  await new Promise(resolve=>setTimeout(resolve,410))
  assert.equal(decodes,2)
})
test('hiding a featured artist preview persists and leaves unrelated map previews available',()=>{
  const storage={}
  const t=music.featuredTrack({title:'Aragami',artist:'xi',artistId:727,featureId:1,audio:'https://assets.ppy.sh/artists/727/xi.mp3'})
  const first=create(storage,music)
  first.sync([])
  first.hide(t)
  const next=create(storage,music)
  next.sync([])
  assert.ok(next.hidden(t))
  assert.ok(!next.hidden(preview))
  next.restore(next.list()[0].hiddenRef)
  assert.ok(!next.hidden(t))
})

test('recording comparison checks the full overlap, ignoring level, padding and chart tempo',async()=>{
  const sound=new Float32Array(8000*18)
  let seed=5
  for(let i=0;i<sound.length;i++)sound[i]=((seed=Math.imul(seed,1664525)+1013904223|0)/2147483648)
  const later=new Float32Array(sound.length+400)
  later.set(sound.map(x=>x*.7),400)
  const edit=sound.slice()
  edit.subarray(8000*11).reverse()
  const sample=recordings.sample(sound)
  assert.ok(recordings.same(sample,recordings.sample(later)))
  assert.ok(!recordings.same(sample,recordings.sample(edit)))
  assert.ok(!recordings.same(sample,recordings.sample(sound.subarray(0,8000*13))))
  assert.equal(recordings.sample(new Float32Array(sound.length).fill(.25)),undefined)
  const rows=[a,b,c].map((t,i)=>({...t,audioBytes:300000,title:i?' song  1 ':a.title,bpm:i?128:256}))
  const [group]=recordings.candidates([...rows,preview,{...rows[0],audio:'https://example.com/song'}]).values()
  assert.equal(group.rows.length,3)
  const hit=await recordings.check(group,t=>[sound,later,edit][t.setId-1],()=>true)
  assert.deepEqual(hit.groups,[[0,1]])
  assert.deepEqual(hit.seconds,[18,18.05,18])
  const cache=recordings.create({waveRecordings:JSON.stringify([[group.name,hit]])})
  assert.deepEqual(cache.prepare(rows.reverse())[0].map(t=>t.setId),[1,2])
  rows[0].audioModified=8
  assert.deepEqual(cache.prepare(rows),[])
  // Unlinked speed ladders may also occur within one set.
  assert.equal(recordings.candidates(rows.map(t=>({...t,setId:1}))).size,1)
  assert.equal(recordings.candidates(rows.map(t=>({...t,versions:rows}))).size,0)
  assert.equal(await recordings.check(group,()=>sound,()=>false),undefined)
})

test('a short replacement in a long song stays separate even when the average matches',()=>{
  const base=new Float32Array(2000*120)
  let seed=25
  for(let i=0;i<base.length;i++)base[i]=(seed=Math.imul(seed,1664525)+1013904223|0)/2147483648
  const edit=base.slice()
  edit.subarray(2000*54,2000*56).reverse()
  assert.ok(!recordings.same(base,edit))
  const label=title=>recordings.label({...a,title})
  assert.equal(label('Tune （１．２５ｘ）'),label('Tune'))
  for(const name of ['Tune (Club Remix)','Tune (Live)','Tune (DJ Edit) [1.25x]']){
    assert.notEqual(label('Tune'),label(name))
  }
})

function recording(rate){
  const pcm=new Float32Array(Math.round(24*8000/rate))
  for(let i=0;i<pcm.length;i++){
    const n=i*rate,x=n*.000125
    pcm[i]=.33*Math.sin(x*(378+x*17))+.23*Math.sin(x*1093)+.2*Math.sin(x*239+Math.floor(n/500))
  }
  return pcm
}

test('duration and BPM alone cannot merge edits, 1x wins over longer HT and a currently playing DT copy',async()=>{
  const rows=[.75,1,1.11,1.38,1.38].map((rate,i)=>({
    ...a,title:['Tune (HT)','Tune','Tune (1.11x)','Tune [1,38×]','Tune (Speed up ver.)'][i],
    audio:'file:///'+i,setId:i+10,mapId:i+100,audioBytes:300000,charts:[{bpm:rate*180}],
    visuals:i===0,rateValue:rate
  }))
  const [g]=recordings.candidates(rows).values()
  assert.equal(g.rows.length,5)
  const hit=await recordings.check(g,t=>{
    const pcm=recording(t.rateValue)
    if(t.setId===14)pcm.subarray(pcm.length/2).reverse()
    return pcm
  },()=>true)
  assert.deepEqual(hit.groups,[[0,1,2,3]])
  const matches=recordings.create({waveRecordings:JSON.stringify([[g.name,hit]])}).prepare(rows)
  const local=music.dedupe(rows)
  const {unique}=music.mergeRecordings(local,matches,{},rows[3])
  assert.deepEqual(unique.map(t=>t.setId),[11,14])
  const [main]=unique
  assert.ok(main.original&&main.fileRate===1)
  assert.ok(!music.matches(main,'speed up'))
  assert.ok(music.matches(main,'1.11x'))
  assert.ok(Math.abs(music.position(rows[3],main,10)-13.8)<.001)
  const changed=music.mergeRecordings(local,matches,{[main.recordingId]:rows[0].audio}).unique[0]
  assert.equal(changed.audio,rows[0].audio)
  assert.equal(music.position(main,changed,12),16)
  assert.equal(music.paths(unique).get(rows[3].audio),main)
  const q=queue(),saved=queue()
  q.start(rows,rows[3])
  assert.equal(saved.restore(q.snapshot(),unique),main)
  assert.equal(saved.remaining(),1)
})

test('only altered files never acquire a fabricated original, while an explicit 1x wins over plain files',async()=>{
  const rows=[1.11,1.38,1].map((rate,i)=>({
    ...a,title:['Tune - 1.11x','Tune x1.38','Tune [1.0x]'][i],
    audio:'file:///'+i,setId:1,mapId:10+i,audioBytes:300000,rateValue:rate
  }))
  const match=async tracks=>{
    const [g]=recordings.candidates(tracks).values()
    const hit=await recordings.check(g,t=>recording(t.rateValue),()=>true)
    const matches=recordings.create({waveRecordings:JSON.stringify([[g.name,hit]])}).prepare(tracks)
    const {unique}=music.mergeRecordings(music.dedupe(tracks),matches)
    assert.equal(unique.length,1)
    return unique[0]
  }
  const onlyFast=await match(rows.slice(0,2))
  assert.equal(onlyFast.markedRate,1.11)
  assert.ok(!onlyFast.recordings.some(r=>r.original))
  const original=await match([...rows,{...rows[0],audio:'file:///5',mapId:15,title:'Tune',rateValue:.8}])
  assert.ok(original.original&&original.audio===rows[2].audio)
})

test('a speed ladder can join a separate original without losing maps or overwriting manual choices',()=>{
  const slower={...a,rate:{id:'local',bpm:150,preferred:true}}
  const faster={...a,audio:'file:///4',mapId:40,rate:{id:'local',bpm:250}}
  const normal={...b,title:a.title}
  const local=music.dedupe([slower,faster,normal])
  const matches=[[{...local.unique[0],fileRate:.75,seconds:32},{...normal,fileRate:1,original:true,seconds:24}]]
  const [main]=music.mergeRecordings(local,matches).unique
  assert.equal(main.audio,normal.audio)
  assert.equal(main.recordings.length,3)
  assert.equal(main.recordings.find(r=>r.audio===faster.audio).fileRate,1.25)
  const select=value=>music.mergeRecordings(local,matches,{[main.recordingId]:value})
  const changed=select(faster.audio)
  assert.deepEqual(changed.unique.map(t=>t.audio),[faster.audio])
  assert.equal(changed.alias.get(normal.audio).audio,faster.audio)
  assert.equal(music.index(changed.unique)(music.ref(slower)).audio,faster.audio)
  const split=select('split')
  assert.equal(split.unique.length,3)
  assert.equal(split.alias.size,0)
  assert.equal(music.defaultVersion([slower,{...faster,rate:{ratio:1}}]).audio,faster.audio)
})

test('cross-set matches preserve saved references, favorites, playback, profile totals and reversible choices',()=>{
  const x={...a,seconds:18},y={...b,title:a.title,seconds:19}
  const input=[x,y,c],groups=[[x,y]],local=music.dedupe(input)
  const {unique,alias}=music.mergeRecordings(local,groups)
  const [main]=unique
  assert.equal(unique.length,2)
  assert.equal(main.audio,y.audio)
  assert.equal(alias.get(x.audio),main)
  assert.equal(music.paths(unique).get(x.audio),main)
  assert.ok(music.contains(new Set([music.key(x)]),main))
  assert.ok(music.sameTrack(main,x))
  const resolved=input.map(music.ref).map(music.index(unique))
  assert.deepEqual(music.distinct(resolved).map(t=>t.audio),[y.audio,c.audio])
  const q=queue(),saved=queue()
  q.start(input,x)
  assert.equal(saved.restore(q.snapshot(),unique),main)
  assert.equal(saved.remaining(),1)
  const paths=music.paths(unique)
  assert.equal(q.refresh(t=>paths.get(t.audio)||alias.get(t.audio)),main)
  assert.equal(q.remaining(),1)
  const j=create({},music)
  j.sync(input)
  j.record(x)
  j.hide(x)
  j.sync(unique)
  assert.equal(j.resolve(j.history()[0]),main)
  assert.ok(j.hidden(y)&&j.hidden({...preview,setId:y.setId}))
  j.restore(j.list()[0].hiddenRef)
  const stats={tracks:{a:{...music.ref(x),time:5,plays:1},b:{...music.ref(y),time:8,plays:2}}}
  assert.deepEqual(j.totals(stats),[{...music.ref(y),time:13,plays:3}])
  assert.deepEqual(j.mixes(stats).frequent,[main])
  const id=main.recordingId
  assert.equal(music.mergeRecordings(local,groups,{},x).unique[0].audio,x.audio)
  assert.equal(music.mergeRecordings(local,groups,{[id]:x.audio}).unique[0].audio,x.audio)
  const split=music.mergeRecordings(local,groups,{[id]:'split'}).unique
  assert.equal(split.length,3)
  assert.ok(!music.sameTrack(split[0],split[1]))
  j.sync(split)
  assert.deepEqual(j.totals(stats).map(row=>row.plays),[1,2])
  assert.equal(local.alias.size,0)
  assert.equal(groups[0][0],x)
})

test('local maps without IDs and both clients remain reachable through source filters and collections',()=>{
  const {chartMatch}=require('../src/filters.js')
  const s={...stable,title:a.title+' (Cut Ver.)',seconds:61,audioBytes:300000,setId:undefined,mapId:undefined,mapper:'Alice',charts:[{mode:3,bpm:256}]}
  const l={...b,seconds:62,audioBytes:310000,title:s.title,mapper:'Bob',charts:[{mode:0,bpm:128}]}
  const group=[...recordings.candidates([s,l]).values()][0]
  const {unique}=music.mergeRecordings(music.dedupe([s,l]),[group.rows])
  const [main]=unique
  assert.equal(unique.length,1)
  assert.equal(music.index(unique)(music.ref(s)).audio,l.audio)
  assert.ok(music.contains(new Set([s.audio]),main))
  assert.ok(music.matches(main,'alice'))
  assert.ok(music.matches(main,'cut ver.'))
  assert.equal(recordings.label({...s,title:a.title+' (Short ver.)'}),recordings.label(l))
  assert.notEqual(recordings.label({...s,title:a.title+' (Remix)'}),recordings.label(l))
  assert.ok(chartMatch(main,{mode:'3',bpmFrom:200}))
  assert.ok(!chartMatch(main,{mode:'0',bpmFrom:200}))
  assert.equal(music.paths(unique).get(s.audio).audio,s.audio)
  assert.equal(music.forSource(main,'stable').audio,s.audio)
  assert.equal(music.forSource(main,'lazer').audio,l.audio)
  const collected=music.distinct([music.paths(unique).get(s.audio),main])
  assert.equal(collected.length,1)
  const saved=queue(),restored=queue()
  saved.start([s,l,c],s)
  assert.equal(restored.restore(saved.snapshot(),[main,c]).audio,s.audio)
  assert.equal(restored.remaining(),1)
})

test('rate variants collapse before shuffle, saved lists, history, hiding and queue restoration',()=>{
  const normal={...a,rate:{id:'song',bpm:160,preferred:true}}
  const fast={...a,audio:'file:///fast',mapId:17,rate:{id:'song',bpm:210}}
  const faster={...fast,audio:'file:///faster',mapId:18,rate:{id:'song',bpm:255}}
  const input=[fast,normal,faster,{...stable,mapId:normal.mapId},b]
  const {unique,alias}=music.dedupe(input)
  const [main]=unique
  assert.equal(unique.length,2)
  assert.equal(main.audio,normal.audio)
  assert.equal(main.versions.length,3)
  assert.equal(alias.get(fast.audio),main)
  assert.equal(music.paths(unique).get(faster.audio),main)
  assert.equal(music.paths(unique).get(stable.audio).audio,stable.audio)
  const resolved=[fast,normal,faster].map(music.ref).map(music.index(unique))
  assert.equal(music.distinct(resolved).length,1)
  assert.ok(resolved.every(t=>t.audio===normal.audio))
  const j=create({},music)
  j.sync(input)
  j.record(fast)
  j.hide(faster)
  j.sync(unique)
  assert.equal(j.resolve(j.history()[0]),main)
  assert.ok(j.hidden(normal)&&j.hidden(stable)&&j.hidden(fast))
  j.restore(j.list()[0].hiddenRef)
  assert.deepEqual(j.mixes({tracks:{}}).added,[b,main])
  const q=queue()
  q.start([fast,b,faster,normal,c],faster)
  const restored=queue()
  assert.equal(restored.restore(q.snapshot(),[...unique,c]),main)
  assert.equal(restored.remaining(),1)
  assert.equal(restored.step(-1),b)
  q.refresh(t=>alias.get(t.audio)||music.paths(unique).get(t.audio)||t)
  assert.equal(q.active(),main)
  assert.equal(q.remaining(),1)
  assert.equal(music.dedupe(input,{song:17}).unique[0].audio,fast.audio)
  assert.equal(music.dedupe(input,{song:'split'}).unique.length,4)
})

test('hiding a stable copy removes the merged song and its preview, but not a second recording',()=>{
  const storage={}
  const j=create(storage,music)
  const variant={...a,mapId:12,audio:'file:///live'}
  j.sync([merged,variant,b])
  j.hide(stable)
  for(const t of [a,stable,merged,preview])assert.ok(j.hidden(t))
  assert.equal(j.hidden(variant),false)
  assert.equal(j.hide(merged),undefined)
  assert.equal(j.list().length,1)
  const restart=create(storage,music)
  restart.sync([stable,b])
  assert.ok(restart.hidden(stable))
  restart.sync([])
  assert.equal(restart.list()[0].title,a.title)
  assert.ok(restart.restore(restart.list()[0].hiddenRef))
  restart.sync([merged])
  assert.equal(restart.hidden(stable),false)
})
test('preview becomes installed and a recording can move without losing its history',()=>{
  const j=create({},music)
  assert.equal(j.record(preview),false)
  const row=j.hide(preview)
  j.sync([a])
  assert.ok(j.hidden(a))
  j.restore(row)
  j.record(a)
  const moved={...a,audio:'file:///moved'}
  j.sync([moved])
  assert.equal(j.resolve(j.history()[0]),moved)
  j.sync([])
  assert.equal(j.resolve(j.history()[0]),undefined)
})
test('distinct audio sizes and ambiguous names do not conceal another recording',()=>{
  const j=create({},music)
  const known={...a,audioBytes:20}
  j.sync([known])
  j.hide(known)
  const other={...a,audioBytes:100,audio:'file:///other'}
  j.sync([other])
  assert.equal(j.hidden(other),false)
  const x={...other,mapId:21,audioBytes:20},y={...x,mapId:22,audio:'file:///extra'}
  j.sync([x,y])
  assert.ok(!j.hidden(x)&&!j.hidden(y))
})
test('mixes use plays for ranking and recent history for rediscovery, and ignore hidden songs',()=>{
  const j=create({},music)
  const now=Date.now(),old=now-15*86400000
  const stats={tracks:{a:{...music.ref(a),plays:3},b:{...music.ref(b),plays:6}}}
  j.sync([merged,b,c,preview])
  j.record(stable,old)
  j.record(b,old)
  j.record(b,now)
  assert.deepEqual(j.mixes(stats,now),{frequent:[b,merged],added:[c,b,merged],rediscover:[merged],unplayed:[c]})
  const row=j.hide(stable)
  assert.deepEqual(j.mixes(stats,now),{frequent:[b],added:[c,b],rediscover:[],unplayed:[c]})
  assert.equal(j.history().length,3)
  j.restore(row)
  j.clear()
  assert.equal(j.history().length,0)
  assert.deepEqual(j.mixes(stats,now).frequent,[b,merged])
  assert.deepEqual(j.mixes(stats,now).rediscover,[])
})
test('mixes stay bounded and do not reorder the library',()=>{
  const j=create({},music)
  const items=Array.from({length:300},(_,i)=>({...a,audio:'file:///'+i,added:i,mapId:i+1}))
  j.sync(items)
  const result=j.mixes({tracks:{}})
  assert.equal(result.added.length,50)
  assert.equal(result.added[0].added,299)
  assert.equal(new Set(result.unplayed).size,50)
  assert.notDeepEqual(j.mixes({tracks:{}},0).unplayed,j.mixes({tracks:{}},86400000).unplayed)
  assert.equal(items[0].added,0)
})
test('storage failures never silently remove hidden tracks or history',()=>{
  let failures=0
  const storage={waveHistory:'broken',waveHidden:'null'}
  const j=create(storage,music,()=>failures++)
  j.sync([a,b])
  j.record(a)
  const row=j.hide(a)
  const saved=create(storage,music)
  assert.equal(saved.history().length,1)
  Object.defineProperties(storage,{
    waveHistory:{set(){throw Error('quota')}},
    waveHidden:{set(){throw Error('quota')}}
  })
  assert.equal(j.restore(row),false)
  assert.equal(j.clear(),false)
  assert.equal(j.history().length,1)
  assert.ok(j.hidden(a))
  assert.equal(failures,2)
})
test('exclude removes past, future, shuffled and explicitly queued copies, respecting stop at end',()=>{
  const q=queue(()=>0),j=create({},music)
  j.sync([merged,b,c])
  q.start([stable,b,merged,c],b)
  q.enqueue(stable,false)
  q.shuffle(true)
  j.hide(merged)
  assert.equal(q.exclude(j.hidden),b)
  assert.equal(q.remaining(),1)
  assert.equal(q.step(1),c)
  assert.equal(q.step(-1),b)
  assert.equal(q.exclude(t=>t===b),c)
  assert.equal(q.exclude(()=>true),undefined)
  assert.equal(q.step(1),undefined)
  assert.equal(q.nextTrack(),undefined)
  q.start([a,b,c],c)
  q.clear()
  assert.equal(q.exclude(t=>t===c),undefined)
  assert.equal(q.active(),undefined)
  q.shuffle(false)
  q.start([a,b,c],c)
  assert.equal(q.exclude(t=>t===c),a)
  q.start([a,b,c],c)
  q.clear()
  assert.equal(q.exclude(t=>t===c),undefined)
})
