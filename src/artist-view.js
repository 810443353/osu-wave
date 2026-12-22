function createArtistView({playlists,open}){
  let active,expanded=false,ranking,requests=0
  let pins=[]
  const id=name=>artists.norm(artists.canonical(name))
  const directory=player.artistData('directory').then(entries=>{
    artists.install(entries)
    if(filter==='Все'&&$('query').value)render(true)
    return true
  }).catch(()=>false)
  try{
    const rows=JSON.parse(localStorage.waveArtists||'[]')
    if(Array.isArray(rows))pins=rows.filter(t=>typeof t?.artist==='string'&&t.artist.trim())
  }catch{}
  const saved=name=>pins.some(t=>id(t.artist)===id(name))
  const tabs=$('artistChoices')
  function star(){
    const on=saved(active.name),b=$('starArtist')
    b.setAttribute('aria-pressed',String(on))
    b.title=tr(on?'Убрать из любимых исполнителей':'Добавить в любимые исполнители')
    b.setAttribute('aria-label',b.title+' · '+active.name)
  }
  function togglePin(p){
    const next=saved(p.name)?pins.filter(r=>id(r.artist)!==id(p.name)):
      [{artist:p.name,artistUnicode:p.unicode},...pins]
    try{localStorage.waveArtists=JSON.stringify(next)}
    catch{return toast(tr('Не удалось сохранить изменения'))}
    pins=next
  }
  $('starArtist').onclick=()=>{togglePin(active);star()}
  $('artistBack').onclick=()=>{
    if(active?.tab==='albums'&&active.record){
      const key=active.record
      active.record=null
      $('query').value=''
      render()
      $('landing').scrollTop=active.albumScroll||0
      $('landing').querySelector('[data-album="'+key+'"]')?.focus({preventScroll:true})
    }else $('back').click()
  }

  const box=$('artistDirectory'),query=$('findArtist'),only=$('artistOffline'),rows=$('directoryRows')
  let entries=[],restoreY=0
  async function showDirectory(returning=false){
    if(!await directory)return toast(tr('Ссылки недоступны'))
    if(!returning){
      query.value=''
      only.setAttribute('aria-pressed','false')
      restoreY=0
    }
    entries=artists.browse(all,journal.hidden)
    listArtists()
    box.showModal()
    rows.scrollTop=restoreY
    query.focus()
  }
  const preview=music.index([])
  function artwork(container,name,preferred){
    const urls=new Set([preferred,...artists.sleeves(name).map(setId=>preview({setId}).cover)].filter(Boolean))
    if(!urls.size)return
    const img=new Image(),sources=urls.values()
    img.loading='lazy'
    img.alt=''
    img.src=sources.next().value
    img.onerror=()=>{
      const next=sources.next().value
      if(next&&img.isConnected)img.src=next
      else img.remove()
    }
    container.append(img)
  }
  function listArtists(){
    const q=artists.norm(query.value),offline=only.getAttribute('aria-pressed')==='true'
    const visible=entries.filter(a=>(!offline||a.count)&&a.keywords.some(s=>s.includes(q)))
    $('directoryCount').textContent=visible.length?tr('Исполнители')+' · '+visible.length+' / '+entries.length:tr('Исполнители не найдены')
    const fragment=document.createDocumentFragment()
    const savedIds=new Set(pins.map(t=>id(t.artist)))
    for(const a of visible){
      const b=tag('button','','directoryArtist'),cover=tag('span',a.artist.slice(0,2),'directoryThumb')
      artwork(cover,a.artist,a.cover)
      b.title=a.artist
      b.append(cover,tag('span',a.artist))
      if(savedIds.has(id(a.artist)))b.insertAdjacentHTML('beforeend',icon('star'))
      if(a.count)b.append(tag('small',tr('На диске')+' · '+a.count))
      b.insertAdjacentHTML('beforeend',icon('chevron'))
      b.onclick=()=>{
        restoreY=rows.scrollTop
        box.close()
        open(a,true)
      }
      fragment.append(b)
    }
    rows.replaceChildren(fragment)
    rows.scrollTop=0
  }
  query.oninput=listArtists
  query.onkeydown=e=>{
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();rows.firstElementChild?.click()}
  }
  only.onclick=()=>{
    only.setAttribute('aria-pressed',String(only.getAttribute('aria-pressed')!=='true'))
    listArtists()
  }
  // The dialog close event can run after an immediate back navigation.
  box.onclose=()=>{if(!box.open){rows.replaceChildren();entries=[]}}

  // Keep the curated order stable when a listener adds a favorite.
  function gallery(root){
    const featured=artists.shelf([]),favorites=artists.shelf(pins).filter(row=>row.pinned)
    const heading=tag('div','','performerHeading')
    heading.append(tag('h2','Featured Artists'))
    const browse=tag('button',tr('Все исполнители'),'browseArtists')
    browse.insertAdjacentHTML('beforeend',icon('chevron'))
    browse.onclick=()=>showDirectory()
    heading.append(browse)
    const strip=tag('div','','performerShelf featuredShelf')
    const savedStrip=tag('div','','performerShelf favoriteShelf')
    const covers=new Map()
    const targets=new Set([...featured,...favorites].map(t=>id(t.artist)))
    for(const song of all){
      if(!song.cover||song.source==='превью'||journal.hidden(song))continue
      const k=id(song.artist||song.artistUnicode||'')
      if(targets.has(k)&&!covers.has(k))covers.set(k,song.cover)
      if(covers.size===targets.size)break
    }
    function remember(song){
      const k=id(song?.artist||song?.artistUnicode||'')
      if(!targets.has(k)||covers.has(k))return
      const cover=preview(song)?.cover
      if(cover)covers.set(k,cover)
    }
    if(current?.source==='превью')remember(current)
    for(const key in previewLikes){
      if(covers.size===targets.size)break
      remember(previewLikes[key])
    }
    function draw(container,choices){
      container.replaceChildren()
      for(const row of choices){
        const name=row.artist,b=tag('button','','performerTile')
        const disc=tag('span','','performerDisc'),cover=covers.get(id(name))
        disc.append(tag('b',name.slice(0,2)))
        artwork(disc,name,cover)
        b.title=name
        if(row.pinned){
          disc.insertAdjacentHTML('beforeend',icon('star'))
          b.setAttribute('aria-label',name+' · '+tr('Любимый исполнитель'))
        }
        b.append(disc,tag('span',name==='Imperial Circus Dead Decadence'?'ICDD':name))
        b.onclick=()=>open(row)
        container.append(b)
      }
    }
    draw(strip,featured)
    const savedHeading=tag('div','','performerHeading')
    savedHeading.append(tag('h2',tr('Мои любимые артисты')))
    root.append(heading,strip,savedHeading,savedStrip)
    if(!favorites.length){
      savedStrip.append(tag('p',tr('Нажмите звезду в профиле артиста, чтобы добавить его сюда.'),'emptyArtists'))
      return
    }
    const drawFavorites=()=>draw(savedStrip,expanded?favorites:favorites.slice(0,8))
    if(favorites.length>8){
      const toggle=tag('button',expanded?tr('Свернуть список'):tr('Все')+' ('+favorites.length+')','expandArtists')
      toggle.onclick=()=>{
        expanded=!expanded
        toggle.textContent=expanded?tr('Свернуть список'):tr('Все')+' ('+favorites.length+')'
        drawFavorites()
      }
      root.append(toggle)
    }
    drawFavorites()
  }
  function arrows(){
    if($('artistPane').hidden||tabs.hidden)return
    $('earlierLists').hidden=tabs.scrollLeft<2
    $('laterLists').hidden=tabs.scrollWidth-tabs.clientWidth-tabs.scrollLeft<2
  }
  new ResizeObserver(arrows).observe(tabs)
  tabs.onscroll=arrows
  $('earlierLists').onclick=()=>{tabs.scrollLeft-=tabs.clientWidth*.68}
  $('laterLists').onclick=()=>{tabs.scrollLeft+=tabs.clientWidth*.68}
  function reveal(b){
    const offset=b.offsetLeft-tabs.scrollLeft
    if(offset<30)tabs.scrollLeft+=offset-30
    else if(offset+b.offsetWidth>tabs.clientWidth-30)tabs.scrollLeft+=offset+b.offsetWidth-tabs.clientWidth+30
    arrows()
  }
  async function pick(p,item){
    if((item.key==='online'||item.fetch)&&!p.albums){
      if(p.loading)return
      p.loading=true
      const startTab=p.tab,startRecord=p.record
      render(true)
      const groups=await player.artistData('songs',p.name).catch(()=>null)
      p.loading=false
      if(Array.isArray(groups)&&groups.length)p.albums=groups
      if(filter!=='artist'||active!==p)return
      if(!p.albums){
        render(true)
        return toast(tr('Не удалось получить музыку с osu!. Попробуйте ещё раз.'))
      }
      if(p.tab!==startTab||p.record!==startRecord)return render(true)
    }
    if(item.record)p.albumScroll=$('landing').scrollTop
    p.fromMaps=false
    p.record=item.record
    p.tab=item.key
    $('query').value=''
    render()
    const b=tabs.querySelector('[aria-pressed=true]')
    if(b){reveal(b);b.focus({preventScroll:true})}
  }
  function drawTabs(p,options){
    const x=active===p?tabs.scrollLeft:0
    tabs.replaceChildren()
    for(const item of options){
      const b=tag('button')
      b.dataset.section=item.key
      b.title=item.title||item.name
      b.disabled=!!item.disabled
      b.setAttribute('aria-pressed',String(p.tab===item.key))
      if(item.shape)b.innerHTML=icon(item.shape)
      b.append(tag('span',item.name))
      b.onclick=()=>pick(p,item)
      tabs.append(b)
    }
    tabs.hidden=options.length<2
    $('artistRail').hidden=tabs.hidden
    tabs.scrollLeft=x
    arrows()
  }
  function banner(p,data){
    active=p
    const back=$('artistBack')
    back.title=tr(p.record?'К списку альбомов':'Назад')
    back.setAttribute('aria-label',back.title)
    $('artistName').textContent=$('artistName').title=p.name
    star()
    const cover=data.local.find(t=>t.cover)?.cover||p.albums?.[p.album??0]?.songs[0]?.cover||p.albums?.[0]?.songs[0]?.cover||data.songs.find(t=>t.cover)?.cover
    const img=$('artistImage')
    if(cover&&img.getAttribute('src')!==cover){
      img.hidden=false
      img.onerror=()=>{img.hidden=true}
      img.src=cover
    }else if(!cover){img.hidden=true;img.removeAttribute('src')}
  }
  function summary(counts){
    if(filter!=='artist'||!active)return
    counts??=account.counts()
    const plays=active.installed.reduce((n,t)=>n+(counts.get(t.audio)||0),0)
    const stats=$('artistStats')
    stats.replaceChildren()
    for(const [label,n] of [['На диске',active.installed.length],['Превью',active.previews],['Мои прослушивания',plays]]){
      if(!n&&label==='Превью')continue
      const part=tag('span',tr(label)+' ')
      part.append(tag('b',n.toLocaleString(language())))
      stats.append(part)
    }
  }
  async function prepare(p){
    ranking??=player.artistData('popular').catch(()=>null)
    const [catalogue,snapshot]=await Promise.all([tournaments.prepare().catch(()=>[]),ranking,directory])
    p.catalogue=catalogue||[]
    p.ranking=snapshot?.artists?.[p.name]
    p.date=snapshot?.dates?.[p.name]||snapshot?.date
  }
  const albumSelect=$('officialAlbums')
  albumSelect.onchange=()=>{
    active.album=Number(albumSelect.value)
    $('query').value=''
    render()
  }
  function resolveOfficial(p,rows){
    if(p.library!==all){
      p.library=all
      p.resolve=music.index(all)
    }
    const seen=new Set(),songs=[]
    for(const row of rows){
      const t=p.resolve(row)
      if(!t||journal.hidden(t)||seen.has(t.audio))continue
      seen.add(t.audio)
      songs.push(t)
    }
    return songs
  }
  function online(p){
    const option={key:'online',name:tr(p.loading?'Загрузка…':'Музыка с osu!'),disabled:p.loading,
      title:tr('Получить список альбомов и превью с osu!'),shape:'disc',songs:[]}
    if(p.tab!=='online'||!p.albums)return option
    const labels=p.albums.map(a=>a.title||tr('Отдельные треки'))
    const key=p.album??-1
    if(p.albums.length>1){
      albumSelect.hidden=false
      albumSelect.replaceChildren(...[tr('Все альбомы'),...labels].map((s,i)=>new Option(s,i-1)))
      albumSelect.value=String(key)
    }
    const rows=key<0?p.albums.flatMap(a=>a.songs):p.albums[key].songs
    option.songs=resolveOfficial(p,rows)
    option.album=labels[key]
    return option
  }
  const edition=$('albumEdition')
  edition.onchange=()=>{
    active.fromMaps=edition.value==='maps'
    $('query').value=''
    render()
  }
  function amount(n){
    const tail=n%10
    const key=n%100>=11&&n%100<=14?'{n} треков':tail===1?'{n} трек':tail>=2&&tail<=4?'{n} трека':'{n} треков'
    return tr(key).replace('{n}',n)
  }
  function releases(p,data){
    const records=data.albums.map((a,i)=>({
      key:'album'+i,name:a.album,year:a.year,songs:a.songs,
      cover:a.songs.find(t=>t.source!=='превью'&&t.cover)?.cover||a.songs.find(t=>t.cover)?.cover
    }))
    for(const [i,a] of (p.albums||[]).entries()){
      const songs=resolveOfficial(p,a.songs)
      const cover=a.songs.find(t=>t.cover)?.cover||songs.find(t=>t.cover)?.cover
      // Reuse a sleeve for matching releases, never splice two track lists.
      const match=a.title&&records.find(r=>!r.official&&!r.online&&artists.norm(r.name)===artists.norm(a.title)&&
        r.songs.some(t=>a.songs.some(s=>artists.norm(t.title)===artists.norm(s.title))))
      const entry={key:'official'+i,name:a.title||tr('Отдельные треки'),songs,cover,official:true}
      if(match){
        match.online=entry
        match.cover=cover||match.cover
      }else records.push(entry)
    }
    return records
  }
  function showAlbums(p,records){
    const root=$('landing')
    const heading=tag('div','','performerHeading')
    heading.append(tag('h2',tr('Альбомы')))
    if(artists.featuredId(p.name)&&!p.albums){
      const more=tag('button',tr(p.loading?'Загрузка…':'Загрузить с osu!'))
      more.title=tr('Получить список альбомов и превью с osu!')
      more.disabled=!!p.loading
      more.onclick=()=>pick(p,{key:'albums',fetch:true})
      heading.append(more)
    }
    root.append(heading)
    if(!records.length)return root.append(tag('p',tr('В каталоге пока нет альбомов этого исполнителя.')))
    const grid=tag('div','','albumGrid')
    for(const item of records){
      const b=tag('button','','albumTile'),art=tag('span','','albumSleeve')
      b.dataset.album=item.key
      if(item.online||item.official)b.dataset.online=item.online?.key||item.key
      art.innerHTML=icon('disc')
      if(item.cover){
        const img=new Image()
        img.alt=''
        img.loading='lazy'
        img.onerror=()=>img.remove()
        img.src=item.cover
        art.append(img)
      }
      const detail=(item.year||'osu!')+'  ·  '+amount((item.online||item).songs.length)
      b.append(art,tag('span',item.name),tag('small',detail))
      b.title=item.name+' · '+detail
      b.onclick=()=>pick(p,{key:'albums',record:item.key})
      grid.append(b)
    }
    root.append(grid)
  }
  function songs(p,localOnly){
    const counts=account.counts()
    const ranking=Array.isArray(p.ranking)?p.ranking:[]
    const data=artists.page(p.info,all,p.catalogue,counts,music,journal.hidden,p.preview,ranking)
    if(p.albums){
      const urls=new Set(data.songs.map(t=>t.audio))
      const titles=new Set(data.songs.map(t=>artists.norm(t.title)))
      for(const t of resolveOfficial(p,p.albums.flatMap(a=>a.songs))){
        if(urls.has(t.audio)||t.source==='превью'&&titles.has(artists.norm(t.title)))continue
        data.songs.push(t)
      }
    }
    const top=data.local.filter(t=>counts.get(t.audio)>0).slice(0,10)
    const liked=data.songs.filter(t=>music.contains(fav,t))
    const options=[{key:'all',name:tr('Все треки'),songs:data.songs},
      {key:'albums',name:tr('Альбомы'),shape:'disc',songs:data.songs}]
    if(data.popular.length)options.push({key:'popular',name:tr('Популярные'),shape:'charts',songs:data.popular})
    if(artists.featuredId(p.name))options.push(online(p))
    if(top.length)options.push({key:'top',name:tr('Мой топ'),shape:'headphones',songs:top})
    if(liked.length)options.push({key:'liked',name:tr('Любимые'),shape:'heart',songs:liked})
    if(data.owc.length)options.push({key:'owc',name:'OWC',title:tr('Треки исполнителя из подборок osu! World Cup'),shape:'cup',songs:data.owc})
    if(data.local.length>1&&!data.albums.length){
      const recent=[...data.local].sort((a,b)=>(b.added||0)-(a.added||0)).slice(0,20)
      options.push({key:'recent',name:tr('Недавно добавил'),shape:'history',songs:recent})
    }
    if(playlists.length){
      const resolve=music.index(data.local)
      for(const list of playlists){
        const subset=music.distinct(list.songs.map(resolve).filter(t=>t&&artists.matches(p.info,t)&&!journal.hidden(t)))
        if(subset.length)options.push({key:'list:'+list.name,name:list.name,shape:'playlists',songs:subset})
      }
    }
    const section=options.find(t=>t.key===p.tab)||options[0]
    p.tab=section.key
    const records=p.tab==='albums'?releases(p,data):[]
    const record=records.find(item=>item.key===p.record)
    if(record?.online){
      edition.hidden=false
      edition.replaceChildren(new Option(tr('Музыка с osu!')+' · '+amount(record.online.songs.length),'online'),
        new Option(tr('Из карт')+' · '+amount(record.songs.length),'maps'))
      edition.value=p.fromMaps?'maps':'online'
    }
    const selected=record?.online&&!p.fromMaps?record.online:record||section
    p.listName=p.tab==='all'?p.name:record&&!selected.official?record.name:p.name+' · '+(selected.album||selected.name)
    $('libraryTitle').textContent=selected.name
    $('libraryTitle').title=selected.title||selected.name
    drawTabs(p,options)
    banner(p,data)
    const songs=selected.songs
    p.installed=songs.filter(t=>t.source!=='превью')
    p.previews=songs.length-p.installed.length
    summary(counts)
    if(p.tab==='albums'&&!p.record){
      showAlbums(p,records)
      return []
    }
    const note=$('artistNote')
    note.hidden=!['popular','top','owc'].includes(p.tab)&&!record
    if(record)note.textContent=tr('Альбом')+' · '+(record.year||'osu!')
    if(p.tab==='owc')note.textContent=selected.title
    if(p.tab==='popular')note.textContent=tr('По числу игр на картах каталога osu!wave')+' · '+p.date
    if(p.tab==='top')note.textContent=tr('По вашим прослушиваниям на этом устройстве')
    const tracks=localOnly?p.installed:songs
    return p.tab==='top'?tracks.map(t=>({...t,myPlays:counts.get(t.audio)})):tracks
  }
  async function links(name,action='links'){
    const request=++requests,box=$('resourceDialog'),body=$('resourceRows')
    $('resourceArtist').textContent=name
    body.replaceChildren(tag('p',tr('Загрузка…')))
    if(!box.open)box.showModal()
    let data=await player.artistData(action,name).catch(()=>null)
    const failed=action==='more'&&!data
    if(failed)data=await player.artistData('links',name).catch(()=>null)
    if(request!==requests||!box.open)return
    body.replaceChildren()
    if(!data)return body.append(tag('p',tr('Ссылки недоступны')))
    if(failed)body.append(tag('p',tr('Не удалось загрузить ссылки с osu!')))
    for(const [group,caption] of [['profile','Ссылки'],['album','Альбомы'],['search','Найти исполнителя']]){
      const entries=data.links.filter(t=>t.group===group)
      if(!entries.length)continue
      body.append(tag('h3',tr(caption)))
      for(const {label,url} of entries){
        const b=tag('button')
        b.title=url
        b.append(tag('span',label),tag('small',new URL(url).hostname))
        b.insertAdjacentHTML('beforeend',icon(group==='search'?'search':'site'))
        b.onclick=async()=>{
          if(!await player.artistData('open',name,{group,label}).catch(()=>false))b.lastElementChild.replaceWith(tag('small',tr('Ссылки недоступны')))
        }
        body.append(b)
      }
      if(group==='profile'&&data.canLoad){
        const load=tag('button',tr('Загрузить ссылки с osu!'),'moreProfiles')
        load.onclick=()=>links(name,'more')
        body.append(load)
      }
    }
  }
  $('artistLinks').onclick=()=>links(active.name)
  return {gallery,songs,prepare,summary,showDirectory}
}
