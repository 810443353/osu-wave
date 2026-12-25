const fs = require('node:fs'), path = require('node:path'), os = require('node:os')
const {join,resolve} = path
const {createHash}=require('node:crypto')
const {collectionIndex}=require('./collections.cjs')
const rates=require('./rates.cjs')
const chartTags=require('./chart-tags.cjs')
const {media}=require('./media-index.cjs')

function names(artist,title,originalArtist,originalTitle){
  const out={artist:artist||originalArtist,title:title||originalTitle}
  if(originalTitle&&originalTitle!==out.title)out.titleUnicode=originalTitle
  if(originalArtist&&originalArtist!==out.artist)out.artistUnicode=originalArtist
  return out
}

// Compare the local .osu checksum against stable's installed beatmap index.
// A loose Songs folder alone is insufficient for Connect.
function installedCharts(songs){
  const found=new Set()
  const file=join(path.dirname(songs),'osu!.db')
  try{
    if(path.basename(songs).toLowerCase()!=='songs'||fs.statSync(file).size>512*1024*1024)return found
    const db=fs.readFileSync(file)
    const marker=Buffer.from([11,32])
    for(let i=db.indexOf(marker);i>=0;i=db.indexOf(marker,i+2)){
      const hash=db.toString('latin1',i+2,i+34)
      if(/^[a-f0-9]{32}$/i.test(hash)&&db[i+34]===11)found.add(hash.toLowerCase())
    }
  }catch{}
  return found
}
// Folder timestamps catch additions and removals. A chart edited in place
// may leave the folder timestamp unchanged, so check the files as well.
function stamp(stat){
  return [stat.dev,stat.ino,stat.size,stat.mtimeMs,stat.ctimeMs,stat.birthtimeMs].join('/')
}
function matchesFolder(base,rows){
  try{
    if(!rows.files||stamp(fs.lstatSync(base))!==rows.directory)return false
    for(const [name,old] of rows.files){
      if(!name||path.basename(name)!==name)return false
      const info=fs.lstatSync(join(base,name),{throwIfNoEntry:false})
      if((info?.isFile()?stamp(info):null)!==old)return false
    }
    return true
  }catch{return false}
}
function missingChart(skipped,{artist,title,mapper,setId},chart,audio,file){
  const list=skipped.missing??=[]
  list.push({artist:artist||'',title:title||'',mapper:mapper||'',difficulty:chart.name||'',
    audio:audio||'',file:file||'',setId:setId>0?Number(setId):0,mapId:chart.mapId>0?Number(chart.mapId):0})
  skipped.audio=list.length
}

function stable(root, add, warnings,skipped,skins,index) {
  const collections=collectionIndex(root,null,warnings)
  const songs = fs.existsSync(join(root,'Songs')) ? join(root,'Songs') : root
  const installed=installedCharts(songs)
  for (const dir of fs.readdirSync(songs,{withFileTypes:true})) {
    if (!dir.isDirectory()) continue
    const base=join(songs,dir.name)
    const previous=index?.previous.get(base)
    function emit({track,checksum}){
      if(collections.active)collections.match(checksum,track.audio)
      add({...track,charts:[...track.charts],...(installed.has(checksum)?{installed:true}:{})})
    }
    if(previous&&!index.changed.has(dir.name.toLowerCase())&&(!index.warm||matchesFolder(base,previous))){
      index.next.set(base,previous)
      for(const row of previous)emit(row)
      continue
    }
    const records=[],before=skipped.audio
    const files=new Map()
    const local = file => {
      if(!file || /[:\\/]/.test(file)) return
      const full=join(base,file)
      const stat=fs.lstatSync(full,{throwIfNoEntry:false})
      if(index)files.set(file,stat?.isFile()?stamp(stat):null)
      if(stat?.isFile())return {path:full,size:stat.size,modified:stat.mtimeMs}
    }
    try {
      const folder=fs.lstatSync(base),added=folder.birthtimeMs
      for(const name of fs.readdirSync(base)){
        if(!/\.osu$/i.test(name)) continue
        const map=local(name)?.path
        if(!map) continue
        const bytes=fs.readFileSync(map)
        const data=bytes.toString('utf8')
        // V8 can keep the entire .osu file alive behind a captured substring.
        // Detach metadata before keeping it in the library, including Version
        // for every difficulty sharing the same audio.
        const get=k=>{
          const value=data.match(new RegExp('^'+k+':[ \\t]*(.*)$','mi'))?.[1].trim()
          return value?Buffer.from(value,'utf8').toString('utf8'):value
        }
        const expected=get('AudioFilename')?.replace(/^"|"$/g,'')
        const file=local(expected)
        if(!file){
          missingChart(skipped,{artist:get('Artist')||get('ArtistUnicode'),title:get('Title')||get('TitleUnicode')||name,
            mapper:get('Creator'),setId:get('BeatmapSetID')},{name:get('Version'),mapId:get('BeatmapID')},expected,path.relative(root,map))
          continue
        }
        const audio=file.path
        const checksum=(index||installed.size||collections.active)?createHash('md5').update(bytes).digest('hex'):''
        const track={audio,audioBytes:file.size,audioModified:file.modified,cover:local(data.match(/^(?:0|Background),\s*0,\s*"([^"]+)"/mi)?.[1])?.path,
          ...(Number(get('BeatmapSetID'))>0?{setId:Number(get('BeatmapSetID'))}:{}),
          ...(Number(get('BeatmapID'))>0?{mapId:Number(get('BeatmapID'))}:{}),
          ...names(get('Artist'),get('Title')||get('TitleUnicode')||name,get('ArtistUnicode'),get('TitleUnicode')),
          mapper:get('Creator'),source:'stable',added,map,
          charts:[{name:get('Version')||'',file:name,mode:Number(get('Mode')||0),
            ...(Number(get('BeatmapID'))>0?{mapId:Number(get('BeatmapID'))}:{}),
            ...(Number(get('WaveStars'))>0?{stars:Math.round(Number(get('WaveStars'))*100)/100}:{}),
            ...rates.tempo(data),
            ...chartTags([get('Tags'),get('Genre'),get('Language')].join(' '))}]}
        records.push({track,checksum})
        emit({track,checksum})
      }
      if(index&&before===skipped.audio){
        records.directory=stamp(folder)
        records.files=[...files]
        index.next.set(base,records)
      }
    } catch { skipped.folders++ }
  }
  return collections.finish()
}

function lazer(root,add,warnings,skipped,skins,index){
  const Realm=require('realm')
  const temp=fs.mkdtempSync(join(os.tmpdir(),'beatloop-'))
  let db
  try{
    const file=join(temp,'client.realm')
    fs.copyFileSync(join(root,'client.realm'),file)
    db=new Realm({path:file,readOnly:true})
    // Skin support is optional. Unknown schemas must not hide a music library.
    try{for(const item of require('./skin-index.cjs').collect(db))skins.push(item)}catch{}
    const collections=collectionIndex(root,db,warnings)
    const type=db.schema.some(s=>s.name==='BeatmapSet')?'BeatmapSet':'BeatmapSetInfo'
    for(const set of db.objects(type)){
      if(set.DeletePending) continue
      const added=Number(set.DateAdded)||0
      // Realm is shared with the game. Compare set revisions in a consistent
      // snapshot before opening metadata, file lists or local audio.
      const id=set.ID?.toString()
      const key=index&&JSON.stringify([id,set.OnlineID,added,Number(set.LastLocalUpdate),
        set.Files.length,Array.from(set.Beatmaps,b=>[b.Hash,b.MD5Hash,b.OnlineMD5Hash,b.OnlineID,b.StarRating,b.BPM])])
      function emit({track,hashes,difficulties}){
        if(collections.active)for(const [hash,original] of hashes)collections.match(hash,track.audio,original)
        add({...track,charts:[...track.charts]},difficulties)
      }
      const cached=index?.previous.get(key)
      if(cached&&cached.every(row=>{
        if(!index.warm&&!index.changed.has('files')&&!index.changed.has(path.basename(row.track.audio).toLowerCase()))return true
        const info=fs.statSync(row.track.audio,{throwIfNoEntry:false})
        return info?.isFile()&&(!index.warm||stamp(info)===row.audioStamp)
      })){
        index.next.set(key,cached)
        for(const row of cached)emit(row)
        continue
      }
      const records=[],before=skipped.audio
      const wanted=new Map()
      for(const beat of set.Beatmaps){
        const m=beat.Metadata, key=m?.AudioFile?.toLowerCase()
        if(!key){
          missingChart(skipped,{artist:m?.Artist,title:m?.Title,mapper:m?.Author?.Username,setId:set.OnlineID},
            {name:beat.DifficultyName,mapId:beat.OnlineID},'',beat.Hash)
          continue
        }
        const chart={name:beat.DifficultyName||'',file:beat.Hash,mode:beat.Ruleset?.OnlineID,...chartTags(m.Tags),
          ...(beat.OnlineID>0?{mapId:beat.OnlineID}:{}),
          ...(beat.BPM>0?{bpm:Math.round(beat.BPM*100)/100}:{}),
          ...(beat.StarRating>0?{stars:Math.round(beat.StarRating*100)/100}:{})}
        if(wanted.has(key)){
          wanted.get(key).difficulties++
          wanted.get(key).charts.push(chart)
          if(index||collections.active)wanted.get(key).hashes.push([beat.MD5Hash,beat.OnlineMD5Hash])
          continue
        }
        const h=beat.Hash
        const map=/^[a-f0-9]{64}$/i.test(h)?join(root,'files',h[0],h.slice(0,2),h):undefined
        wanted.set(key,{expected:m.AudioFile,...(set.OnlineID>0?{setId:set.OnlineID}:{localSet:String(set.ID)}),...(beat.OnlineID>0?{mapId:beat.OnlineID}:{}),
          charts:[chart],
          ...names(m.Artist,m.Title,m.ArtistUnicode,m.TitleUnicode),mapper:m.Author?.Username,map,difficulties:1,
          hashes:index||collections.active?[[beat.MD5Hash,beat.OnlineMD5Hash]]:[],
          image:m.BackgroundFile?.toLowerCase(),source:'lazer',installed:true,added})
      }
      const files=new Map(),assets=[],samples=[]
      const covers=new Set([...wanted.values()].map(item=>item.image))
      for(const item of set.Files){
        const name=item.Filename.toLowerCase()
        if(!wanted.has(name)&&/\.(wav|ogg|mp3)$/i.test(name)&&samples.length<1024){
          const h=item.File.Hash
          if(/^[a-f0-9]{64}$/i.test(h))samples.push([name,h])
          continue
        }
        if(!wanted.has(name) && !/\.(jpe?g|png|webp|gif|osb|mp4|m4v|avi|mkv|webm|mov|mpg|wmv)$/i.test(name)) continue
        const h=item.File.Hash
        if(!/^[a-f0-9]{64}$/i.test(h))continue
        if(wanted.has(name)||covers.has(name))files.set(name,join(root,'files',h[0],h.slice(0,2),h))
        if(!wanted.has(name)&&assets.length<6000)assets.push([name,h])
      }
      const resources=media(assets,samples)
      for(const [key,{expected,image,hashes,difficulties,...track}] of wanted){
        const audio=files.get(key)
        const stat=audio&&fs.statSync(audio,{throwIfNoEntry:false})
        if(!stat?.isFile()){
          for(const chart of track.charts)missingChart(skipped,track,chart,expected,chart.file)
          continue
        }
        const onlyCover=assets.length===1&&assets[0][0]===image
        const {sampleIndex}=resources
        const extra=onlyCover?(sampleIndex?{sampleIndex}:{}):resources
        const row={track:{...track,audio,audioBytes:stat.size,cover:files.get(image),...extra},hashes,difficulties,audioStamp:stamp(stat)}
        records.push(row)
        emit(row)
      }
      if(records.length&&before===skipped.audio)index?.next.set(key,records)
    }
    return collections.finish()
  }finally{
    db?.close()
    fs.rmSync(temp,{recursive:true,force:true})
  }
}

function scan(roots,report,index){
  let tick=0
  const tracks=new Map(),errors=[],collections=new Map(),warnings=[],skins=[]
  const skipped={audio:0,folders:0}
  let maps=0,type,problem
  for(const root of roots){
    try{
      const dir=resolve(root),isLazer=fs.existsSync(join(dir,'client.realm'))
      type=isLazer?'lazer':'stable'
      report?.({type,maps,tracks:tracks.size})
      const read=isLazer?lazer:stable
      const rows=read(dir,(t,count=1)=>{
        maps+=count
        if(report&&Date.now()-tick>160){tick=Date.now();report({type,maps,tracks:tracks.size})}
        if(!tracks.has(t.audio))tracks.set(t.audio,t)
        else{
          const first=tracks.get(t.audio)
          if(t.installed&&!first.installed){t.charts.push(...first.charts);tracks.set(t.audio,t);return}
          // lazer stores identical audio by hash, including files used by other sets.
          if(t.setId!==first.setId)t.charts=t.charts.map(chart=>({...chart,setId:t.setId||null}))
          first.charts.push(...t.charts)
        }
      },warnings,skipped,skins,index)
      for(const row of rows)collections.set(row.id,row)
    }catch(e){
      problem=['EACCES','EPERM'].includes(e.code)?'denied':
        ['ENOENT','ENOTDIR'].includes(e.code)?'missing':type==='lazer'?'database':'read'
      errors.push(root+' — '+e.message)
    }
  }
  return {tracks:rates.annotate([...tracks.values()]),errors,collections:[...collections.values()],warnings,maps,type,problem,skipped,skins}
}
// Separate from the instant first paint snapshot. Never restore positional
// references from disk: the previous run could have stopped between writes.
function loadGroups(file,root){
  try{
    const data=fs.readFileSync(file,'utf8')
    if(data.slice(0,64)!==createHash('sha256').update(data.slice(65)).digest('hex'))return
    const saved=JSON.parse(data.slice(65))
    if(saved.root!==root)return
    const groups=new Map()
    const base=resolve(root)
    const songs=fs.existsSync(join(base,'Songs'))?join(base,'Songs'):base
    for(const [key,rows,directory,files] of saved.groups){
      for(const row of rows){
        const {track}=row
        if(!track.audio)return
        for(const name of [track.audio,track.map,track.cover].filter(Boolean)){
          if(directory){
            if(track.source!=='stable'||path.dirname(key)!==songs||path.dirname(name)!==key||
              resolve(name)!==name||!files.some(([f,info])=>f===path.basename(name)&&info))return
          }else{
            const h=path.basename(name)
            if(track.source!=='lazer'||!/^[a-f0-9]{64}$/i.test(h)||name!==join(base,'files',h[0],h.slice(0,2),h))return
          }
        }
        rates.restoreSignature(track.charts[0],row.signature)
        delete row.signature
      }
      if(directory){rows.directory=directory;rows.files=files}
      groups.set(key,rows)
    }
    return {groups,positions:new Map()}
  }catch{return undefined}
}
function storeGroups(file,root,index){
  const temp=file+'.'+process.pid+'.tmp'
  try{
    const groups=[]
    for(const [key,rows] of index.next){
      const records=rows.map(row=>({...row,signature:rates.saveSignature(row.track.charts[0])}))
      groups.push([key,records,rows.directory,rows.files])
    }
    const data=JSON.stringify({root,groups})
    fs.writeFileSync(temp,createHash('sha256').update(data).digest('hex')+'\n'+data,{mode:0o600})
    fs.renameSync(temp,file)
  }catch{
    try{fs.unlinkSync(temp)}catch{}
  }
}
function indexPath(file,root){
  return file&&file+'-'+createHash('sha256').update(root).digest('hex').slice(0,24)
}
const indexes=new Map()
if(require.main===module)process.once('disconnect',()=>process.exit())

module.exports=scan
if(require.main===module) process.on('message',({roots,active,changes,indexFile,warm,report:track})=>{
  for(const root of indexes.keys())if(!active.includes(root))indexes.delete(root)
  let maps=0,tracks=0
  process.send(roots.map((root,i)=>{
    const publish=track?row=>process.send({progress:{type:row.type,source:i+1,sources:roots.length,
      maps:maps+row.maps,tracks:tracks+row.tracks}}):null
    const file=indexPath(indexFile,root)
    const cache=warm[i]&&file?loadGroups(file,root):changes[i]&&indexes.get(root)
    const index={warm:warm[i]===true,previous:cache?.groups||new Map(),next:new Map(),
      changed:new Set((changes[i]||[]).map(name=>name.toLowerCase()))}
    const result=scan([root],publish,index)
    if(result.errors.length)indexes.delete(root)

    result.reused=0
    for(const [key,rows] of index.next)if(index.previous.get(key)===rows)result.reused++
    publish?.({type:result.type,maps:result.maps,tracks:result.tracks.length})
    maps+=result.maps;tracks+=result.tracks.length
    if(!result.errors.length){
      // An unchanged recording is represented by its previous position, not
      // another copy of every difficulty and storyboard sent through IPC.
      const positions=new Map()
      result.tracks=result.tracks.map((t,position)=>{
        const previous=cache?.positions.get(t.audio)
        const fingerprint=createHash('sha256').update(JSON.stringify(t)).digest('base64')
        positions.set(t.audio,{position,fingerprint})
        return previous?.fingerprint===fingerprint?previous.position:t
      })
      indexes.set(root,{groups:index.next,positions})
      if(file&&(!cache||result.reused!==index.next.size||result.reused!==index.previous.size))
        storeGroups(file,root,index)
    }
    return result
  }))
})
