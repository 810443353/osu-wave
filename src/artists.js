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
    },{
      artist:'Camellia',album:'PLANET//SHAPER',year:2015,source:'https://cametek.jp/planetshaper/',
      tracks:[[7,'Why do you hate me?',1854074,1612696,1547673],[11,"Exit This Earth's Atomosphere",517474,2605981],
        [12,'PLANET//SHAPER',346853,2435478,2646569],[13,'Racemization',541135,1977553,347765,2230761],[14,'R U Still xxxx?',384402,2078745]]
    },{
      artist:'Camellia',album:'Blackmagik Blazing',year:2019,source:'https://cametek.jp/black/',
      tracks:[[8,'KillerBeast',1019290],[9,'Blackmagik Blazing',1031157,2305779,2181386],
        [12,'We Could Get More Machinegun Psystyle! (And More Genre Switches)',1238488],[14,'NIGHTMARE CITY',1081656,2265802]]
    },{
      artist:'Camellia',album:'Tera I/O',year:2020,source:'https://wiki.cametek.jp/discography/albums/teraio',
      tracks:[[8,'M1LLI0N PP',1318077],[9,'Flamewall',1533028,1381606],[10,'BAD ACCESS (FROM A MOE MAID)',2561456]]
    },{
      artist:'DragonForce',album:'Ultra Beatdown',year:2008,source:'https://dragonforce.com/release/ultra-beatdown/',
      tracks:[[2,'The Fire Still Burns',1179256],[3,'Reasons to Live',1228734],[4,'Heartbreak Armageddon',1514452],
        [7,'Inside the Winter Storm',613814]]
    },{
      artist:'DragonForce',album:'Maximum Overload',year:2014,source:'https://dragonforce.com/release/maximum-overload/',
      tracks:[[1,'The Game',514176,2026217],[4,'Three Hammers',956144],[5,'Symphony of the Night',459901],
        [7,'Defenders',323059],[8,'Extraction Zone',903585],[10,'Ring of Fire',717015]]
    },{
      artist:'DragonForce',album:'Reaching into Infinity',year:2017,
      source:'https://dragonforce.com/2017/02/08/dragonforce-reveal-details-of-new-album-2/',
      tracks:[[2,'Ashes of the Dawn',786141],[4,'Astral Empire',615127,1877097],[7,'Midnight Madness',1136535],[8,'WAR!',621422]]
    },{
      artist:'DragonForce',album:'Extreme Power Metal',year:2019,source:'https://dragonforce.com/release/extreme-power-metal/',
      tracks:[[1,'Highway to Oblivion',1056699],[6,'Razorblade Meltdown',1627504],
        [8,'In A Skyforged Dream',1548246],[10,'My Heart Will Go On',2438988]]
    },{
      artist:'THE ORAL CIGARETTES',album:'UNOFFICIAL',year:2017,source:'https://theoralcigarettes.com/feature/5150',
      tracks:[[2,'CATCH ME',789885],[4,'5150',705655,818778,1587493]]
    },{
      artist:'THE ORAL CIGARETTES',album:'Kisses and Kills',year:2018,source:'https://theoralcigarettes.com/feature/4th_album',
      tracks:[[1,'Mou Ii kai?',807850,1269899],[2,'BLACK MEMORY',889313],[9,"ONE'S AGAIN",854184],[10,'ReI',754451,785858,889058]]
    },{
      artist:'Linkin Park',album:'Meteora',year:2003,source:'https://store.linkinpark.com/products/meteora-cd',
      tracks:[[9,'Breaking The Habit',860374,1113116],[13,'Numb',1044940]]
    },{
      artist:'Linkin Park',album:'Living Things',year:2012,source:'https://store.linkinpark.com/products/living-things-cd',
      tracks:[[1,'Lost In The Echo',2362729],[7,'VICTIMIZED',2290363]]
    },{
      artist:'Linkin Park',album:'The Hunting Party',year:2014,source:'https://store.linkinpark.com/collections/all/products/the-hunting-party-cd',
      tracks:[[3,'Guilty All The Same (feat. Rakim)',342472,1351724],[12,'A Line In The Sand',1772110]]
    },{
      artist:'Linkin Park',album:'From Zero',year:2024,source:'https://store.linkinpark.com/products/from-zero-deluxe-2-cd',
      tracks:[[2,'The Emptiness Machine',2246905],[4,'Heavy Is the Crown',2255629]]
    },{
      artist:'Ado',album:'狂言',year:2022,source:'https://sp.universal-music.co.jp/ado/kyogen/',
      tracks:[[11,'USSEEWA',1322727]]
    },{
      artist:'Ado',album:'Adoのベストアドバム · Disc 1',year:2025,source:'https://sp.universal-music.co.jp/ado/adonobestadobum/',
      tracks:[[1,'USSEEWA',1322727],[11,'New Genesis',1851189],[13,'RuLe',2282715]]
    }
  ]
  const norm=s=>String(s||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase()
  const credits=s=>String(s||'').split(/\s+(?:feat(?:uring)?|ft)\.?\s+/i).map(s=>s.trim())
  const names=new Map()
  for(const record of releases)for(const alias of [record.artist,...(record.aliases||[])])names.set(norm(alias),record.artist)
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
  // Only request artwork from sets already matched to this artist.
  function sleeves(name){
    const artist=lead(name),ids=new Set()
    for(const album of releases){
      if(album.artist!==artist)continue
      for(const [,,set] of album.tracks){
        ids.add(set)
        if(ids.size===2)return [...ids]
      }
    }
    return [...ids]
  }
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
  return {identify,search,page,canonical:lead,matches,featured,shelf,sleeves,install,browse,norm,featuredId:name=>directory.get(lead(name))}
})()
if(typeof module!=='undefined')module.exports=artists
