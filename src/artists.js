// Only associate an album with curated beatmap sets. A folder, title or Source tag
// alone is not evidence that a map uses a particular album recording.
const artists=(()=>{
  const releases=[
    {
      artist:'xi',aliases:[],album:'Parousia',year:2011,source:'https://diversesystem.bandcamp.com/album/parousia',
      tracks:[
        [1,'Parousia',37333,291380],
        [2,'Finder Keepers',1291260],
        [3,'Evolve Cybernation',1532363],
        [5,'Blue Zenith',292301],
        [6,'Mirage Garden',319940],
        [7,'Ascension to Heaven',1301360,2198943,968656,2142914],
        [9,'Halcyon',20871],
        [12,'FREEDOM DiVE',39804,257607,147210,67277,2237410,1667560,1607703]
      ]
    },
    {
      artist:'xi',aliases:[],album:'World Fragments',year:2015,source:'https://worldfragments.diverse.jp/',
      tracks:[
        [1,'Aragami',225377],
        [2,'Double Helix',492726],
        [5,'over the top',479215,2072719,2298941,519505,1464866]
      ]
    },
    {
      artist:'Camellia',aliases:['かめりあ','かめりあ (Camellia)','Camellia (かめりあ)'],
      album:'crystallized',year:2015,source:'https://cametek.jp/crystallized/',
      tracks:[
        [1,'Rain of Amethyst',654372],
        [2,'Artificial Snow',902936],
        [4,'First Town Of This Journey',2372221,1568097],
        [6,'Light It Up',514601,983900,2399530],
        [7,'NUCLEAR-STAR',675779,2122404,1454619],
        [8,'crystallized',747778,399151,472088,440722]
      ]
    },
    {
      artist:'DJ SHARPNEL',aliases:['DJSharpnel'],
      album:'Cyclick',year:2010,source:'https://www.sharpnel.com/?p=209',
      tracks:[[4,'Gate Openerz',1435435,1506045],[11,'Entangle Night',2216137]]
    },
    {
      artist:'Imperial Circus Dead Decadence',aliases:['ICDD'],
      album:'黄泉より聴こゆ、皇国の燈と焔の少女。',year:2014,source:'https://imperialcircusdeaddecadence.bandcamp.com/album/--2',
      tracks:[
        [1,'Yomi yori Kikoyu, Koukoku no Tou to Honoo no Shoujo.',461744,575330,1778503,742961],
        [2,'Shinbatsu o Tadori Kyoukotsu ni Itaru',482382,2348607],
        [3,'Danzai No Honoo To Koibito-Tachi No Rondo',1012635]
      ]
    }
  ]
  const norm=s=>String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
  const credits=s=>String(s||'').split(/\s+(?:feat(?:uring)?|ft)\.?\s+/i).map(s=>s.trim())
  const names=new Map()
  for(const record of releases)for(const alias of [record.artist,...record.aliases])names.set(norm(alias),record.artist)
  const directory=new Map()
  function install(entries){
    const aliases=new Map()
    // osu! explicitly pairs some artist names with an alias using " / ".
    // A credit such as AC/DC, a substring or a conflicting alias is not a match.
    for(const [id,artist] of entries){
      if(!Number.isSafeInteger(id)||id<1||!artist)continue
      directory.set(artist,id)
      names.set(norm(artist),artist)
      for(const token of artist.split(' / ')){
        const key=norm(token)
        aliases.set(key,aliases.has(key)?null:artist)
      }
    }
    for(const [alias,name] of aliases)if(name&&!names.has(alias))names.set(alias,name)
  }
  function browse(tracks,hidden){
    const entries=new Map()
    for(const [artist,id] of directory)entries.set(artist,{id,artist,count:0,keywords:[]})
    for(const [key,name] of names)entries.get(name)?.keywords.push(key)
    for(const t of tracks){
      if(t.source==='превью'||hidden(t))continue
      const creditsHere=new Set()
      for(const credit of [t.artist,t.artistUnicode]){
        if(!credit)continue
        for(const name of credits(credit)){
          const entry=entries.get(canonical(name))
          if(!entry||creditsHere.has(entry))continue
          creditsHere.add(entry)
          entry.count++
          entry.cover||=t.cover
        }
      }
    }
    return [...entries.values()].sort((a,b)=>a.artist.localeCompare(b.artist,'en',{sensitivity:'base',numeric:true}))
  }
  const canonical=s=>names.get(norm(s))||s
  const lead=s=>canonical(credits(s)[0])
  function identify(t){
    const artist=lead(t.artist||t.artistUnicode)
    const keys=new Set([artist,lead(t.artistUnicode)].filter(Boolean).map(norm))
    return {artist,keys,albums:releases.filter(r=>keys.has(norm(r.artist)))}
  }
  function matches(info,t){
    return [t.artist,t.artistUnicode].some(s=>s&&credits(s).some(name=>info.keys.has(norm(canonical(name)))))
  }
  function search(query,tracks){
    const q=norm(query)
    if(q.length<2)return
    if(names.has(q))return {artist:names.get(q)}
    const artist=tracks.find(t=>norm(t.artist)===q||norm(t.artistUnicode)===q)
    if(artist)return artist
    for(const t of tracks)for(const credit of [t.artist,t.artistUnicode]){
      if(!credit)continue
      const name=credits(credit).find(s=>norm(s)===q)
      if(name)return {artist:name}
    }
  }
  function page(info,all,catalogue,plays,music,hidden,currentPreview,ranking=[]){
    const local=[],bySet=new Map(),used=new Set(),online=[]
    const installed=new Set()
    const songKey=t=>JSON.stringify([norm(canonical(t.artist)),norm(t.title)])
    for(const t of all){
      if(t.source==='превью'||!matches(info,t))continue
      for(const row of music.copies(t)){
        installed.add(songKey(row))
        if(!row.setId)continue
        if(!bySet.has(row.setId))bySet.set(row.setId,[])
        bySet.get(row.setId).push({row,t})
      }
      if(hidden(t))continue
      local.push(t)
    }
    local.sort((a,b)=>(plays.get(b.audio)||0)-(plays.get(a.audio)||0))
    function find(title,ids,mapId){
      for(const id of ids){
        const files=bySet.get(id)
        if(!files)continue
        const exact=mapId&&files.find(f=>f.row.mapId===mapId)
        const match=exact||files.find(f=>norm(f.row.title)===norm(title))
        if(match)return match.t
      }
    }
    const preview=music.index([])
    function unique(list){
      const seen=new Set()
      return list.filter(t=>!hidden(t)&&!seen.has(t.audio)&&seen.add(t.audio))
    }
    const albums=info.albums.map(release=>{
      const songs=[]
      for(const [number,title,...ids] of release.tracks){
        const t=find(title,ids)||preview({title,artist:release.artist,setId:ids[0]})
        if(hidden(t))continue
        songs.push({...t,albumNumber:number})
        if(t.source==='превью')online.push(t)
        for(const id of ids)used.add(id)
      }
      return {...release,songs}
    })
    const owc=[]
    for(const row of catalogue){
      if(!matches(info,row))continue
      const t=find(row.title,[row.setId],row.mapId)||preview(row)
      owc.push(t)
      if(!used.has(row.setId)&&t.source==='превью')online.push(t)
    }
    if(currentPreview&&!bySet.has(currentPreview.setId)&&!used.has(currentPreview.setId))online.push(preview(currentPreview))
    // Omit redundant teasers in All songs only. Never merge local recordings
    // by name or substitute a different map for a specific OWC slot or album.
    const extra=online.filter(t=>!installed.has(songKey(t)))
    const popular=ranking.map(row=>{
      const t=find(row.title,[row.setId])||preview(row)
      return {...t,mapPlays:row.plays}
    })
    return {local,albums,owc:unique(owc),popular:unique(popular),songs:unique([...local,...extra])}
  }
  const featured=[...new Set(releases.map(r=>r.artist))]
  function shelf(pins){
    const seen=new Set(),rows=[]
    function add(row,pinned){
      const key=norm(lead(row.artist))
      if(!key||seen.has(key))return
      seen.add(key)
      rows.push({...row,pinned})
    }
    for(const row of pins)add(row,true)
    for(const artist of featured)add({artist},false)
    return rows
  }
  return {identify,search,page,canonical:lead,matches,featured,shelf,install,browse,norm,featuredId:name=>directory.get(lead(name))}
})()
if(typeof module!=='undefined')module.exports=artists
