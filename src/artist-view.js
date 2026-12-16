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
  $('artistBack').onclick=()=>$('back').click()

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
  function listArtists(){
    const q=artists.norm(query.value),offline=only.getAttribute('aria-pressed')==='true'
    const visible=entries.filter(a=>(!offline||a.count)&&a.keywords.some(s=>s.includes(q)))
    $('directoryCount').textContent=visible.length?tr('Исполнители')+' · '+visible.length+' / '+entries.length:tr('Исполнители не найдены')
    const fragment=document.createDocumentFragment()
    const savedIds=new Set(pins.map(t=>id(t.artist)))
    for(const a of visible){
      const b=tag('button','','directoryArtist'),cover=tag('span',a.artist.slice(0,2),'directoryThumb')
      if(a.cover){
        const img=new Image()
        img.loading='lazy'
        img.alt=''
        img.src=a.cover
        img.onerror=()=>img.remove()
        cover.append(img)
      }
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

  // Use local beatmap artwork. An empty shelf suggests artists without pinning any.
  function gallery(root){
    const choices=pins.length?pins:artists.featured.map(artist=>({artist}))
    const heading=tag('div','','performerHeading')
    heading.append(tag('h2',tr(pins.length?'Любимые исполнители':'Исполнители')))
    const browse=tag('button','Featured Artists','browseArtists')
    browse.insertAdjacentHTML('beforeend',icon('chevron'))
    browse.onclick=()=>showDirectory()
    heading.append(browse)
    const strip=tag('div','','performerShelf')
    const covers=new Map()
    const targets=new Set(choices.map(t=>id(t.artist)))
    for(const song of all){
      if(!song.cover||song.source==='превью'||journal.hidden(song))continue
      const k=id(song.artist||song.artistUnicode||'')
      if(targets.has(k)&&!covers.has(k))covers.set(k,song.cover)
      if(covers.size===targets.size)break
    }
    function draw(){
      strip.replaceChildren()
      for(const row of choices.slice(0,expanded?choices.length:4)){
        const name=row.artist,b=tag('button','','performerTile')
        const disc=tag('span','','performerDisc'),cover=covers.get(id(name))
        disc.append(tag('b',name.slice(0,2)))
        if(cover){
          const img=new Image()
          img.alt=''
          img.src=cover
          img.onerror=()=>img.remove()
          disc.append(img)
        }
        b.title=name
        b.append(disc,tag('span',name==='Imperial Circus Dead Decadence'?'ICDD':name))
        b.onclick=()=>open(row)
        strip.append(b)
      }
    }
    root.append(heading,strip)
    if(choices.length>4){
      const toggle=tag('button',expanded?tr('Свернуть список'):tr('Все')+' ('+choices.length+')','expandArtists')
      toggle.onclick=()=>{
        expanded=!expanded
        toggle.textContent=expanded?tr('Свернуть список'):tr('Все')+' ('+choices.length+')'
        draw()
      }
      root.append(toggle)
    }
    draw()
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
    if(item.key==='online'&&!p.albums){
      if(p.loading)return
      p.loading=true
      const startTab=p.tab
      render(true)
      const groups=await player.artistData('songs',p.name).catch(()=>null)
      p.loading=false
      if(Array.isArray(groups)&&groups.length)p.albums=groups
      if(filter!=='artist'||active!==p)return
      if(!p.albums){
        render(true)
        return toast(tr('Не удалось получить музыку с osu!. Попробуйте ещё раз.'))
      }
      if(p.tab!==startTab)return render(true)
    }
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
      if(item.img){
        const thumb=tag('span','','albumArt'),img=new Image()
        img.alt=''
        img.src=item.img
        img.onerror=()=>img.remove()
        thumb.append(img)
        b.append(thumb)
      }else if(item.shape)b.innerHTML=icon(item.shape)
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
    p.date=snapshot?.date
  }
  const albumSelect=$('officialAlbums')
  albumSelect.onchange=()=>{
    active.album=Number(albumSelect.value)
    $('query').value=''
    render()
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
    if(p.library!==all){
      p.library=all
      p.resolve=music.index(all)
    }
    const rows=key<0?p.albums.flatMap(a=>a.songs):p.albums[key].songs
    const seen=new Set()
    for(const row of rows){
      const t=p.resolve(row)
      if(!t||journal.hidden(t)||seen.has(t.audio))continue
      seen.add(t.audio)
      option.songs.push(t)
    }
    option.album=labels[key]
    return option
  }
  function songs(p,localOnly){
    const counts=account.counts()
    const ranking=Array.isArray(p.ranking)?p.ranking:[]
    const data=artists.page(p.info,all,p.catalogue,counts,music,journal.hidden,p.preview,ranking)
    const top=data.local.filter(t=>counts.get(t.audio)>0).slice(0,10)
    const liked=data.songs.filter(t=>music.contains(fav,t))
    const options=[{key:'all',name:tr('Все треки'),songs:data.songs}]
    if(data.popular.length)options.push({key:'popular',name:tr('Популярные'),shape:'charts',songs:data.popular})
    if(artists.featuredId(p.name))options.push(online(p))
    if(top.length)options.push({key:'top',name:tr('Мой топ'),shape:'headphones',songs:top})
    if(liked.length)options.push({key:'liked',name:tr('Любимые'),shape:'heart',songs:liked})
    if(data.owc.length)options.push({key:'owc',name:'OWC',shape:'cup',songs:data.owc})
    data.albums.forEach((a,i)=>{
      const img=a.songs.find(t=>t.source!=='превью'&&t.cover)?.cover
      options.push({key:'album'+i,name:a.album,title:tr('Альбом')+' · '+a.album+' ('+a.year+')',shape:'disc',img,songs:a.songs})
    })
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
    const selected=options.find(t=>t.key===p.tab)||options[0]
    p.tab=selected.key
    p.listName=p.tab==='all'?p.name:p.tab.startsWith('album')?selected.name:p.name+' · '+(selected.album||selected.name)
    $('libraryTitle').textContent=selected.name
    $('libraryTitle').title=selected.title||selected.name
    drawTabs(p,options)
    banner(p,data)
    const songs=selected.songs
    p.installed=songs.filter(t=>t.source!=='превью')
    p.previews=songs.length-p.installed.length
    summary(counts)
    const note=$('artistNote')
    note.hidden=!['popular','top'].includes(p.tab)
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
