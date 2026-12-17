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

function stable(root, add, warnings,skipped) {
  const collections=collectionIndex(root,null,warnings)
  const songs = fs.existsSync(join(root,'Songs')) ? join(root,'Songs') : root
  for (const dir of fs.readdirSync(songs,{withFileTypes:true})) {
    if (!dir.isDirectory()) continue
    const base=join(songs,dir.name)
    const local = file => {
      if(!file || /[:\\/]/.test(file)) return
      const full=join(base,file)
      const stat=fs.lstatSync(full,{throwIfNoEntry:false})
      if(stat?.isFile())return {path:full,size:stat.size,modified:stat.mtimeMs}
    }
    try {
      const added=fs.statSync(base).birthtimeMs
      for(const name of fs.readdirSync(base)){
        if(!/\.osu$/i.test(name)) continue
        const map=local(name)?.path
        if(!map) continue
        const bytes=fs.readFileSync(map)
        const data=bytes.toString('utf8')
        const get=k=>data.match(new RegExp('^'+k+':[ \\t]*(.*)$','mi'))?.[1].trim()
        const file=local(get('AudioFilename')?.replace(/^"|"$/g,''))
        if(!file){skipped.audio++;continue}
        const audio=file.path
        if(collections.active)collections.match(createHash('md5').update(bytes).digest('hex'),audio)
        add({audio,audioBytes:file.size,audioModified:file.modified,cover:local(data.match(/^(?:0|Background),\s*0,\s*"([^"]+)"/mi)?.[1])?.path,
          ...(Number(get('BeatmapSetID'))>0?{setId:Number(get('BeatmapSetID'))}:{}),
          ...(Number(get('BeatmapID'))>0?{mapId:Number(get('BeatmapID'))}:{}),
          ...names(get('Artist'),get('Title')||get('TitleUnicode')||name,get('ArtistUnicode'),get('TitleUnicode')),
          mapper:get('Creator'),source:'stable',added,map,
          charts:[{name:get('Version')||'',file:name,mode:Number(get('Mode')||0),
            ...(Number(get('BeatmapID'))>0?{mapId:Number(get('BeatmapID'))}:{}),...rates.tempo(data),
            ...chartTags([get('Tags'),get('Genre'),get('Language')].join(' '))}]})
      }
    } catch { skipped.folders++ }
  }
  return collections.finish()
}

function lazer(root,add,warnings,skipped,skins){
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
      const wanted=new Map()
      for(const beat of set.Beatmaps){
        const m=beat.Metadata, key=m?.AudioFile?.toLowerCase()
        if(!key)continue
        const chart={name:beat.DifficultyName||'',file:beat.Hash,mode:beat.Ruleset?.OnlineID,...chartTags(m.Tags),
          ...(beat.OnlineID>0?{mapId:beat.OnlineID}:{}),
          ...(beat.BPM>0?{bpm:Math.round(beat.BPM*100)/100}:{}),
          ...(beat.StarRating>0?{stars:Math.round(beat.StarRating*100)/100}:{})}
        if(wanted.has(key)){
          wanted.get(key).difficulties++
          wanted.get(key).charts.push(chart)
          if(collections.active)wanted.get(key).hashes.push([beat.MD5Hash,beat.OnlineMD5Hash])
          continue
        }
        const h=beat.Hash
        const map=/^[a-f0-9]{64}$/i.test(h)?join(root,'files',h[0],h.slice(0,2),h):undefined
        wanted.set(key,{...(set.OnlineID>0?{setId:set.OnlineID}:{localSet:String(set.ID)}),...(beat.OnlineID>0?{mapId:beat.OnlineID}:{}),
          charts:[chart],
          ...names(m.Artist,m.Title,m.ArtistUnicode,m.TitleUnicode),mapper:m.Author?.Username,map,difficulties:1,
          hashes:collections.active?[[beat.MD5Hash,beat.OnlineMD5Hash]]:[],
          image:m.BackgroundFile?.toLowerCase(),source:'lazer',added})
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
      for(const [key,{image,hashes,difficulties,...track}] of wanted){
        const audio=files.get(key)
        const stat=audio&&fs.statSync(audio,{throwIfNoEntry:false})
        if(!stat?.isFile()){skipped.audio+=difficulties;continue}
        for(const [hash,original] of hashes)collections.match(hash,audio,original)
        const onlyCover=assets.length===1&&assets[0][0]===image
        const {sampleIndex}=resources
        const extra=onlyCover?(sampleIndex?{sampleIndex}:{}):resources
        add({...track,audio,audioBytes:stat.size,cover:files.get(image),...extra},difficulties)
      }
    }
    return collections.finish()
  }finally{
    db?.close()
    fs.rmSync(temp,{recursive:true,force:true})
  }
}

function scan(roots){
  const tracks=new Map(),errors=[],collections=new Map(),warnings=[],skins=[]
  const skipped={audio:0,folders:0}
  let maps=0,type,problem
  for(const root of roots){
    try{
      const dir=resolve(root),isLazer=fs.existsSync(join(dir,'client.realm'))
      type=isLazer?'lazer':'stable'
      const read=isLazer?lazer:stable
      const rows=read(dir,(t,count=1)=>{
        maps+=count
        if(!tracks.has(t.audio))tracks.set(t.audio,t)
        else{
          const first=tracks.get(t.audio)
          // lazer stores identical audio by hash, including files used by other sets.
          if(t.setId!==first.setId)for(const chart of t.charts)chart.setId=t.setId||null
          first.charts.push(...t.charts)
        }
      },warnings,skipped,skins)
      for(const row of rows)collections.set(row.id,row)
    }catch(e){
      problem=['EACCES','EPERM'].includes(e.code)?'denied':
        ['ENOENT','ENOTDIR'].includes(e.code)?'missing':type==='lazer'?'database':'read'
      errors.push(root+' — '+e.message)
    }
  }
  return {tracks:rates.annotate([...tracks.values()]),errors,collections:[...collections.values()],warnings,maps,type,problem,skipped,skins}
}
module.exports=scan
if(require.main===module) process.once('message',roots=>{
  process.send(roots.map(root=>scan([root])),()=>process.exit())
})
