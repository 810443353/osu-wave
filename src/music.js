const music=(()=>{
  // Display preferences are independent of identity, lookup and scrobbling.
  let titles='map',artists=false,languages=new Set(),edits=new Map(),alternate=false,target=''
  // Exact title translations only. Never replace fragments, names or remix tags.
  const dictionary=new Map()
  for(const [ja,en,ru,zh] of [
    ['星の海','Sea of Stars','Море звёзд','星之海'],['君の知らない物語','A Story You Never Knew','История, о которой ты не знаешь','你所不知道的故事'],
    ['さようなら','Goodbye','До свидания','再见'],['夢地図','Map of Dreams','Карта снов','梦想地图'],
    ['ゴーストルール','Ghost Rule','Призрачное правило','幽灵法则'],['アストロノート','Astronaut','Космонавт','宇航员'],
    ['狐の嫁入り',"The Fox’s Wedding",'Лисья свадьба','狐狸出嫁'],['シルエット','Silhouette','Силуэт','剪影'],
    ['冬に咲く華','A Flower Blooming in Winter','Цветок, распустившийся зимой','冬日绽放的花'],
    ['神っぽいな','God-ish','Прямо как бог','像神一样呐'],['リモコン','Remote Control','Пульт управления','遥控器'],
    ['ヴァンパイア','Vampire','Вампир','吸血鬼'],['嘘の火花','Sparks of Lies','Искры лжи','谎言的火花'],
    ['夢のつぼみ','Buds of Dreams','Бутоны мечты','梦的花蕾'],['雨音ノイズ','Rain Noise','Шум дождя','雨声噪音'],
    ['春待ちクローバー','Clover Waiting for Spring','Клевер в ожидании весны','等待春天的三叶草'],
    ['もういいかい？','Are You Ready Yet?','Уже можно?','好了吗？'],['流れ星','Shooting Star','Падающая звезда','流星'],
    ['新時代','New Era','Новая эра','新时代'],['夜に駆ける','Racing into the Night','Бег навстречу ночи','向夜晚奔去'],
    ['星','Star','Звезда','星'],['花火','Fireworks','Фейерверк','烟花'],['花','Flower','Цветок','花']
  ]){
    const row={ja,en,ru,zh}
    for(const text of Object.values(row))dictionary.set(text.normalize('NFKC').toLowerCase(),row)
  }
  const translations=t=>dictionary.get((t.titleUnicode||t.title||'').normalize('NFKC').trim().toLowerCase())
  function setNames(mode,originalArtists,options={}){
    titles=mode===true?'original':mode
    artists=originalArtists
    languages=new Set(options.languages||[])
    edits=options.edits||new Map()
    alternate=!!options.alternate
    target=['ru','en','ja','zh'].includes(options.target)?options.target:''
  }
  // An override belongs to a recording, not all songs that share a mapset.
  const nameKey=t=>JSON.stringify([key(t),t?.artist,t?.title])
  const edit=t=>edits.size&&t?edits.get(nameKey(t)):undefined
  function detected(t){
    const tags=new Set()
    for(const row of [t,t?.stableCopy]){
      for(const chart of row?.charts||[])for(const lang of chart.lang||[])tags.add(lang)
    }
    if(tags.size)return tags.size===1?[...tags][0]:''
    // Kana can distinguish Japanese. Han alone and Cyrillic alone are
    // ambiguous, so keep the original spelling unless a user chooses.
    const text=t?.titleUnicode||''
    return /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text)&&
      !/[\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Hangul}]/u.test(text)?'日本語':''
  }
  function title(t){
    if(!t)return ''
    const custom=edit(t)
    if(custom?.title)return custom.title
    const original=t.titleUnicode||t.title||''
    if(titles==='original')return original
    if(titles==='languages'){
      if(!languages.has(custom?.language||detected(t)))return original
      if(target){
        const saved=custom?.translations?.[target]
        return typeof saved==='string'&&saved||translations(t)?.[target]||original
      }
    }
    return t.title||original
  }
  function subtitle(t){
    const raw=t?.titleUnicode||t?.title
    return alternate&&raw&&raw!==title(t)?raw:''
  }
  const artist=t=>(artists&&t?.artistUnicode)||t?.artist||t?.artistUnicode||''
  const matches=(t,q)=>[t.title,edit(t)?.title,t.artist,t.titleUnicode,t.artistUnicode,t.mapper,t.stableCopy?.mapper,
    t.stableCopy?.titleUnicode,t.stableCopy?.artistUnicode].join(' ').toLowerCase().includes(q)||
    !!(edit(t)?.translations&&Object.values(edit(t).translations).some(s=>typeof s==='string'&&s.toLowerCase().includes(q)))||
    !!(titles==='languages'&&target&&title(t).toLowerCase().includes(q))||
    !!(t.recordings&&!t.split&&copies(t).some(row=>[row.title,row.titleUnicode,row.artistUnicode,row.mapper].join(' ').toLowerCase().includes(q)))
  const label=t=>[t.artist,t.title].map(s=>String(s||'').trim().toLowerCase()).join('|')
  const key=t=>t?.setId?'set:'+t.setId:t?.featureId?'artist:'+t.featureId:t?.shared&&!t.audio?'shared:'+label(t):t?.audio
  // A set can contain unrelated recordings with identical names. Hearts use
  // a difficulty ID, shared by copies of that recording across installations.
  function favoriteKey(t){
    if(!t?.setId||t.featureId)return key(t)
    if(t.mapId>0)return 'map:'+t.setId+':'+t.mapId
    return t.source!=='превью'&&t.audio?t.audio:key(t)
  }
  function keys(t){
    if(!t)return []
    const ids=new Set()
    for(const row of copies(t)){
      ids.add(favoriteKey(row))
      ids.add(key(row)) // legacy set-only heart, narrowed on library load
      if(row.setId)for(const id of chartIds(row))ids.add('map:'+row.setId+':'+id)
    }
    return [...ids]
  }
  const contains=(set,t)=>!!t&&set.size>0&&(set.has(favoriteKey(t))||set.has(key(t))||keys(t).some(id=>set.has(id)))
  function migrateHearts(fav,tracks,previews,last){
    let changed=false
    const groups=new Map()
    for(const track of tracks)for(const t of copies(track)){
      if(!t.setId||t.source==='превью')continue
      const id=key(t),next=favoriteKey(t)
      if(t.audio&&next!==t.audio&&fav.delete(t.audio)){fav.add(next);changed=true}
      if(!fav.has(id))continue
      if(!groups.has(id))groups.set(id,new Map())
      const files=groups.get(id)
      if(!files.has(track)||t.audio===last)files.set(track,t)
    }
    for(const [id,files] of groups){
      if(files.size<2)continue
      const rows=[...files.values()],map=previews[id]?.mapId
      const selected=rows.find(t=>map&&chartIds(t).has(map))||rows.find(t=>t.audio===last)||rows[0]
      fav.delete(id)
      fav.add(favoriteKey(selected))
      delete previews[id]
      changed=true
    }
    return changed
  }
  // Resolve a playlist row against the current library first. A local
  // recording may have many difficulties, while a set may have many files.
  function playlistKey(t){
    if(t.audio&&t.source!=='превью')return t.audio
    return t.setId?'set:'+t.setId+':'+(t.mapId||label(t)):key(t)
  }
  function ref(t){
    const {setId,mapId,title,artist,mapper}=t
    if(t.featureId)return {artist,title,featureId:t.featureId,artistId:t.artistId,audio:t.audio,cover:t.cover}
    const row=setId?{setId,mapId,title,artist,mapper}:{audio:t.audio,title,artist,mapper}
    if(t.titleUnicode)row.titleUnicode=t.titleUnicode
    if(t.artistUnicode)row.artistUnicode=t.artistUnicode
    return row
  }
  // Only Featured Artist assets on the matching public osu! artist path may
  // become a playable preview. Re-check saved references when reopening.
  function featuredTrack(row){
    const {artistId,featureId}=row
    if(!Number.isSafeInteger(artistId)||artistId<1||!Number.isSafeInteger(featureId)||featureId<1)return null
    function asset(raw,extension){
      if(typeof raw!=='string'||raw.length>2048)return
      try{
        const url=new URL(raw)
        if(url.origin!=='https://assets.ppy.sh'||url.username||url.password||url.search||url.hash||
          !url.pathname.startsWith('/artists/'+artistId+'/')||!extension.test(url.pathname)||/%(?:2f|5c|00)/i.test(url.pathname))return
        return url.href
      }catch{}
    }
    const audio=asset(row.audio,/\.mp3$/i)
    if(!audio||!row.title||!row.artist)return null
    return {...ref(row),audio,cover:asset(row.cover,/\.(?:jpg|jpeg|png|webp)$/i),source:'превью'}
  }
  // A set may contain several different recordings with identical titles.
  // The two clients can also pick different difficulties for a single file.
  function chartIds(t){
    const ids=new Set()
    if(t.mapId>0)ids.add(t.mapId)
    for(const c of t.charts||[])if(c.mapId>0&&(c.setId===undefined||c.setId===t.setId))ids.add(c.mapId)
    return ids
  }
  function paired(stable,lazer){
    const pairs=new Map()
    const byId=new Map()
    for(const t of lazer)for(const id of chartIds(t))byId.set(id,byId.has(id)?null:t)
    for(const s of stable){
      const matches=new Set([...chartIds(s)].map(id=>byId.get(id)).filter(Boolean))
      if(matches.size>1)continue
      let [l]=matches
      const legacy=!s.charts?.some(c=>c.mapId)||!lazer[0]?.charts?.some(c=>c.mapId)
      if(!l&&legacy&&stable.length===1&&lazer.length===1&&s.artist&&s.title&&label(s)===label(lazer[0]))l=lazer[0]
      if(!l||pairs.has(l))continue
      // Older snapshots lack sizes. Never collapse known different files.
      if(s.audioBytes!=null&&l.audioBytes!=null&&s.audioBytes!==l.audioBytes)continue
      pairs.set(l,s)
    }
    return pairs
  }
  function dedupe(tracks,preferences={}){
    const games=new Map(),alias=new Map(),merged=new Map()
    for(const t of tracks){
      if(!t.setId||!['lazer','stable'].includes(t.source))continue
      if(!games.has(t.setId))games.set(t.setId,[])
      games.get(t.setId).push(t)
    }
    for(const group of games.values()){
      if(group.length<2)continue
      const stable=group.filter(t=>t.source==='stable')
      const lazer=group.filter(t=>t.source==='lazer')
      for(const [l,s] of paired(stable,lazer)){
        const song={...l,stableCopy:s,added:Math.max(l.added||0,s.added||0)}
        merged.set(l,song)
        alias.set(s.audio,song)
      }
    }
    for(const t of tracks){
      if(!t.setId||!['osu!wave','превью'].includes(t.source))continue
      const group=games.get(t.setId)
      if(!group)continue
      const choice=group.filter(g=>t.source==='превью'||label(g)===label(t))
      const match=group.find(g=>t.mapId&&g.mapId===t.mapId)||choice.find(g=>g.source==='lazer')||choice[0]
      if(match)alias.set(t.audio,alias.get(match.audio)||merged.get(match)||match)
    }
    const rows=tracks.filter(t=>!alias.has(t.audio)).map(t=>merged.get(t)||t)
    const groups=new Map()
    for(const t of rows){
      const id=t.rate?.id
      if(!id)continue
      if(!groups.has(id))groups.set(id,[])
      groups.get(id).push(t)
    }
    const primary=new Map()
    for(const [id,versions] of groups){
      if(versions.length<2)continue
      versions.sort((a,b)=>a.rate.bpm-b.rate.bpm)
      const preference=preferences[id]
      if(preference==='split'){
        for(const t of versions)primary.set(t.audio,{...t,versions,split:true})
        continue
      }
      const pick=versions.find(t=>preference===(t.mapId||t.audio))||defaultVersion(versions)
      const main={...pick,versions,added:Math.max(...versions.map(t=>t.added||0))}
      if(pick.stableCopy)main.stableCopy={...pick.stableCopy,rate:pick.rate,versions}
      primary.set(pick.audio,main)
      for(const row of versions){
        if(row!==pick)alias.set(row.audio,main)
        if(row.stableCopy)alias.set(row.stableCopy.audio,main)
      }
    }
    for(const [path,t] of alias)alias.set(path,primary.get(t.audio)||alias.get(t.audio)||t)
    const unique=rows.filter(t=>!alias.has(t.audio)).map(t=>primary.get(t.audio)||t)
    return {unique,alias}
  }
  function defaultVersion(versions){
    return versions.find(t=>t.rate.ratio===1)||versions.find(t=>t.rate.original)||
      versions.find(t=>t.rate.preferred)||versions[0]
  }
  // An existing speed pack can itself match another map. Keep every
  // underlying file available in the same version picker.
  function expand(t){
    if(!t.versions)return [{...t}]
    return t.versions.map(v=>{
      const factor=v.rate.bpm/t.rate.bpm
      return {...v,seconds:t.seconds/factor,fileRate:(t.fileRate||1)*factor,
        markedRate:v.rate.ratio,original:v.rate.original||t.original&&factor===1}
    })
  }
  function position(from,to,time){
    if(!time||from.audio===to.audio)return time
    const files=to.recordings||from.recordings
    if(files){
      const rate=t=>files.find(v=>v.audio===t.audio||v.stableCopy?.audio===t.audio)?.fileRate||1
      return time*rate(from)/rate(to)
    }
    if(from.rate&&to.rate&&from.rate.id===to.rate.id)return time*from.rate.bpm/to.rate.bpm
    return time
  }
  // Apply audio matches after pairing stable/lazer and resolving rate packs.
  // Keep the original rows for mapping playlists, collections and history.
  function mergeRecordings(library,groups,choices={},playing){
    if(!groups.length)return library
    const {unique}=library,alias=new Map(library.alias),replace=new Map(),extra=[]
    for(const group of groups){
      const recordings=group.flatMap(expand)
      const recordingId='audio:'+recordings.map(r=>r.audio).sort()[0]
      const choice=choices[recordingId]
      const scaled=recordings.some(r=>r.fileRate&&r.fileRate!==1)
      if(scaled)for(const r of recordings)r.fileRate??=1
      recordings.sort((a,b)=>Number(b.fileRate===1)-Number(a.fileRate===1)||
        Number(!!b.original)-Number(!!a.original)||
        (a.fileRate||1)-(b.fileRate||1)||Number(!!b.visuals)-Number(!!a.visuals)||b.seconds-a.seconds||
        Number(b.source==='lazer')-Number(a.source==='lazer'))
      // The old pack resolves aliases to one file. Rebuild them after
      // expanding so that choosing a different speed (or splitting) works.
      for(const row of recordings){
        if(alias.delete(row.audio))extra.push(row)
      }
      if(choice==='split'){
        for(const row of recordings){
          const item={...row,recordings,recordingId,split:true}
          replace.set(row.audio,item)
          if(row.stableCopy){
            item.stableCopy={...row.stableCopy,recordings,recordingId,split:true,seconds:row.seconds,fileRate:row.fileRate}
            alias.set(row.stableCopy.audio,item)
          }
        }
        continue
      }
      const pick=recordings.find(r=>choice===r.audio)||
        recordings.find(r=>r.rate&&choices[r.rate.id]===(r.mapId||r.audio))||
        recordings.find(r=>!scaled&&playing&&(r.audio===playing.audio||r.stableCopy?.audio===playing.audio))||recordings[0]
      const root={...pick,recordings,recordingId,added:Math.max(...recordings.map(t=>t.added||0))}
      const raw=copies(root)
      const other=raw.find(t=>t.source!==root.source&&['stable','lazer'].includes(t.source))
      if(other)root[other.source+'Copy']={...other,recordings,recordingId,seconds:other.seconds||pick.seconds,
        fileRate:other.fileRate||recordings.find(v=>v.stableCopy?.audio===other.audio)?.fileRate}
      replace.set(pick.audio,root)
      for(const row of raw)if(row.audio!==pick.audio)alias.set(row.audio,root)
    }
    for(const [path,t] of alias)alias.set(path,replace.get(t.audio)||alias.get(t.audio)||t)
    return {unique:unique.concat(extra).filter(t=>!alias.has(t.audio)).map(t=>replace.get(t.audio)||t),alias}
  }
  function copies(t){
    if(t.recordings&&!t.split)return t.recordings.flatMap(v=>v.stableCopy?[v,v.stableCopy]:[v])
    if(!t.versions||t.split)return t.stableCopy?[t,t.stableCopy]:[t]
    return t.versions.flatMap(v=>v.stableCopy?[v,v.stableCopy]:[v])
  }
  function distinct(list){
    const seen=new Set()
    return list.filter(t=>{
      const id=t.recordingId||(t.versions&&t.rate.id)
      if(!id||t.split)return true
      if(seen.has(id))return false
      seen.add(id)
      return true
    })
  }
  function forSource(t,source){
    return t.source===source?t:source==='stable'?t.stableCopy:source==='lazer'?t.lazerCopy:undefined
  }
  function sameTrack(a,b){
    return !!a&&!!b&&(a.audio===b.audio||a.stableCopy?.audio===b.audio||b.stableCopy?.audio===a.audio||
      !!a.recordings&&!a.split&&copies(a).some(t=>t.audio===b.audio)||
      !!b.recordings&&!b.split&&copies(b).some(t=>t.audio===a.audio))
  }
  function paths(tracks){
    const result=new Map()
    for(const t of tracks){
      for(const copy of copies(t))result.set(copy.audio,t.fileRate?t:forSource(t,copy.source)||t)
    }
    return result
  }
  function index(tracks){
    const byPath=new Map(),maps=new Map(),sets=new Map(),names=new Map()
    const indexed=new Set()
    function remember(table,key,t){
      table.set(key,table.has(key)&&table.get(key)!==t?null:t)
    }
    // Files from a friend have no paths. Only use a name if it is unambiguous.
    let shared
    function byTitle(row){
      if(!shared){
        shared=new Map()
        for(const t of tracks){
          if(t.source==='превью')continue
          for(const copy of copies(t)){
            const id=label(copy)
            shared.set(id,shared.has(id)&&shared.get(id)!==t?null:t)
          }
        }
      }
      return shared.get(label(row))
    }
    for(const t of tracks){
      if(t.source==='превью')continue
      for(const copy of copies(t)){
        byPath.set(copy.audio,t)
        if(copy.mapId)remember(maps,copy.setId+':'+copy.mapId,t)
        for(const chart of copy.charts||[]){
          if(!chart.mapId)continue
          const set=chart.setId===undefined?copy.setId:chart.setId
          if(!set)continue
          indexed.add(set)
          remember(maps,set+':'+chart.mapId,t)
          if(set!==copy.setId)remember(sets,set,t)
        }
        if(copy.setId)remember(sets,copy.setId,t)
        remember(names,(copy.setId||'')+':'+label(copy),t)
      }
      if(t.setId)remember(sets,t.setId,t)
      remember(names,(t.setId||'')+':'+label(t),t)
    }
    return row=>{
      if(row.featureId){
        const preview=featuredTrack(row)
        if(!preview)return null
        const match=byTitle(row)
        return {...(match||preview),ref:row}
      }
      const exact=byPath.get(row.audio)||maps.get(row.setId+':'+row.mapId)
      const strict=row.mapId&&indexed.has(row.setId)
      const local=row.shared&&!row.setId?byTitle(row):exact||(!strict&&(
        names.get(row.setId+':'+label(row))||sets.get(row.setId)||
        (row.setId&&names.get(':'+label(row)))))
      if(local)return {...local,ref:row}
      if(!row.setId)return null
      return {...row,source:'превью',ref:row,audio:'https://b.ppy.sh/preview/'+row.setId+'.mp3',
        cover:'https://assets.ppy.sh/beatmaps/'+row.setId+'/covers/cover.jpg'}
    }
  }
  function day(date=new Date()){
    return [date.getFullYear(),date.getMonth()+1,date.getDate()].join('-')
  }
  function record(data,t,seconds,played,mode,date){
    const id=key(t)
    if(!id||t.source==='превью'||!Number.isFinite(seconds)||seconds<=0)return
    const row=data.tracks[id]??={...ref(t),time:0,plays:0}
    row.time+=seconds
    if(played)row.plays++
    data.modes[mode]=(data.modes[mode]||0)+seconds
    const today=day(date)
    data.days[today]=(data.days[today]||0)+seconds
    // Keep counters for new months. Older per-song totals cannot be dated reliably.
    const [year,month,d]=today.split('-')
    const periods=data.periods??={}
    const bucket=periods[year+'-'+month.padStart(2,'0')]??={tracks:{},modes:{},days:{}}
    const pair=bucket.tracks[id]??=[0,0]
    pair[0]+=seconds
    if(played)pair[1]++
    bucket.modes[mode]=(bucket.modes[mode]||0)+seconds
    bucket.days[d]=(bucket.days[d]||0)+seconds
  }
  function sample(state,position,now,speed,duration){
    const delta=position-state.position
    const elapsed=(now-state.now)/1000
    state.position=position
    state.now=now
    const seconds=Math.min(elapsed,delta/speed)
    if(!Number.isFinite(seconds)||seconds<=0||delta/speed>elapsed+0.75)return
    state.seconds+=seconds
    const played=!state.counted&&state.seconds>=Math.min(30,duration/(2*speed))
    if(played)state.counted=true
    return {seconds,played}
  }
  return {ref,key,keys,favoriteKey,migrateHearts,playlistKey,contains,featuredTrack,dedupe,defaultVersion,position,mergeRecordings,index,forSource,sameTrack,paths,day,record,sample,title,subtitle,nameKey,detected,translations,artist,setNames,matches,copies,distinct}
})()
if(typeof module!=='undefined')module.exports=music
