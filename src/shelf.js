const shelf=(()=>{
  let playlists=[]
  try{
    const rows=JSON.parse(localStorage.playlists||'[]')
    if(Array.isArray(rows))playlists=rows.filter(p=>typeof p?.name==='string'&&Array.isArray(p.songs))
  }catch{console.warn('Invalid playlist storage')}
  let selected,adding,editing,snapshot,confirmDelete=false,localOnly=false,scroll=0
  let collections=[],collectionSearch='',collectionsLoaded=false
  let art,replacing,artistView
  const group=()=>['discover','owc','profile','playlists','collections','artist'].includes(filter)?filter:'Все'
  const personal=()=>filter==='playlists'&&!!selected&&!selected.mix
  const mixes=[
    ['frequent','Часто слушаю','headphones','После первых прослушиваний'],
    ['added','Недавно добавил','plus','Добавьте карты в osu!'],
    ['rediscover','Давно не включал','history','После 14 дней перерыва'],
    ['unplayed','Ещё не слушал','play','Вы всё послушали']
  ]
  function save(next){
    try{
      localStorage.playlists=JSON.stringify(next)
      window.dispatchEvent(new Event('wave-playlists-saved'))
      window.dispatchEvent(new Event('connect-library'))
      return true
    }
    catch{
      if($('nameList').open)$('artError').textContent=tr('Недостаточно места')
      else toast(tr('Недостаточно места'))
      return false
    }
  }
  function change(p,data){
    if(!save(playlists.map(item=>item===p?{...p,...data}:item)))return false
    Object.assign(p,data)
    return true
  }
  function usedKeys(p,resolve){
    return new Set(p.songs.map(row=>music.playlistKey(resolve(row)||row)))
  }
  function add(p,t){
    const resolve=music.index(all)
    if(usedKeys(p,resolve).has(music.playlistKey(resolve(t)||t)))return true
    if(!change(p,{songs:[...p.songs,music.ref(t)]}))return false
    if(!guide.saved(t))toast(tr('Добавлено в плейлист')+' · '+p.name)
    if(filter==='playlists')render(true)
    return true
  }
  function edit(p,t,mix){
    snapshot=mix?.map(music.ref)
    editing=p
    adding=t
    confirmDelete=false
    $('listHeading').textContent=tr(p?'Изменить плейлист':'Создать плейлист')
    $('listName').value=p?.name||''
    $('listName').setCustomValidity('')
    $('deleteList').textContent=tr('Удалить плейлист')
    $('deleteList').hidden=!p
    const songs=mix||(p?p.songs.map(music.index(all)).filter(t=>t&&!journal.hidden(t)):t?[t]:[])
    art.reset(p?.cover,mosaic(songs,p?.cover))
    $('nameList').showModal()
    $('listName').focus()
  }
  function choose(t){
    if(!t)return
    guide.picking(t)
    if(!playlists.length)return edit(null,t)
    adding=t
    $('songLabel').textContent=music.title(t)
    $('myLists').replaceChildren()
    const resolve=music.index(all),key=music.playlistKey(resolve(t)||t)
    for(const p of playlists){
      const b=tag('button',p.name)
      const added=usedKeys(p,resolve).has(key)
      b.disabled=added
      b.insertAdjacentHTML('beforeend',icon(added?'check':'plus'))
      b.onclick=()=>{$('chooseList').close();add(p,t)}
      $('myLists').append(b)
    }
    $('chooseList').showModal()
  }
  function open(p){
    if(p&&!selected)scroll=$('landing').scrollTop
    if(filter==='collections')collectionSearch=$('query').value
    localOnly=false
    selected=p
    $('query').value=''
    render()
  }
  let pickerIndex,pickerLibrary
  function matches(){
    const root=$('matches'),q=$('findSong').value.trim().toLowerCase()
    root.replaceChildren()
    if(pickerLibrary!==all){
      pickerLibrary=all
      pickerIndex=music.index(all)
    }
    const resolve=pickerIndex,used=usedKeys(selected,resolve)
    const songs=all.filter(t=>!journal.hidden(t)&&(!q||music.matches(t,q)))
    let offset=0
    function more(){
      for(const t of songs.slice(offset,offset+60)){
        const b=tag('button','','ranking')
        const thumb=tag('span','','thumb'),meta=tag('div','','meta')
        if(t.cover){
          const img=new Image()
          img.alt=''
          img.loading='lazy'
          img.src=t.cover
          img.onerror=()=>img.remove()
          thumb.append(img)
        }
        meta.append(tag('div',music.title(t)),tag('small',music.artist(t)))
        const key=music.playlistKey(resolve(t)||t)
        b.disabled=used.has(key)
        b.append(thumb,meta)
        b.insertAdjacentHTML('beforeend',icon(b.disabled?'check':'plus'))
        b.onclick=()=>{
          if(replacing){
            const songs=selected.songs.map(row=>row===replacing?music.ref(t):row)
            if(change(selected,{songs})){
              $('pickSongs').close()
              render(true)
            }
            return
          }
          if(!add(selected,t))return
          used.add(key)
          b.disabled=true
          b.lastChild.outerHTML=icon('check')
        }
        root.append(b)
      }
      offset+=60
    }
    root.scrollTop=0
    more()
    root.onscroll=()=>{
      if(offset<songs.length&&root.scrollHeight-root.scrollTop-root.clientHeight<150)more()
    }
    if(!root.childElementCount)root.append(tag('p',tr('Треков не найдено')))
  }
  function remove(t){
    if(!t.ref||!change(selected,{songs:selected.songs.filter(row=>row!==t.ref)}))return
    render(true)
  }
  function button(t){
    const removeHere=personal()
    const b=tournaments.button(removeHere?'close':'addTrack',removeHere?'Убрать из плейлиста':'В плейлист',()=>removeHere?remove(t):choose(t))
    b.classList.add('playlistAction')
    return b
  }
  function mosaic(tracks,cover){
    const sleeve=tag('div','','mosaic')
    for(const track of tracks.slice(0,tracks.length>=4?4:1)){
      const cell=tag('span','','thumb')
      if(track?.cover){
        const img=new Image()
        img.alt=''
        img.loading='lazy'
        img.src=track.cover
        img.onerror=()=>img.remove()
        cell.append(img)
      }
      sleeve.append(cell)
    }
    if(cover?.startsWith('data:image/webp;base64,')){
      const img=new Image()
      img.alt=''
      img.className='personalArt'
      img.src=cover
      img.onerror=()=>img.remove()
      sleeve.append(img)
    }
    return sleeve
  }
  function tile(root,p,resolve){
    const tracks=music.distinct(p.songs.map(resolve).filter(t=>t&&!journal.hidden(t)))
    const details=tr('Треки')+' · '+tracks.length.toLocaleString(language())+
      (filter==='collections'?'  ·  '+tr('Карт в osu!')+' '+p.count.toLocaleString(language()):'')
    const button=tag('button','','playlistTile')
    const sleeve=mosaic(tracks,p.cover)
    const meta=tag('div','','meta')
    meta.append(tag('div',p.name),tag('small',details))
    button.append(sleeve,meta)
    if(filter==='collections')button.append(tag('small',p.source))
    button.insertAdjacentHTML('beforeend',icon(filter==='collections'?'chevron':'list'))
    button.onclick=()=>open(p)
    root.append(button)
  }
  function gallery(root){
    artistView.gallery(root)
    const grid=tag('div','','mixGrid'),data=account.mixes()
    root.append(tag('h2',tr('Умные миксы')),grid)
    for(const [mix,name,shape,hint] of mixes){
      const songs=data[mix],b=tag('button','','mixTile')
      b.dataset.mix=mix
      const text=tag('div','','meta'),art=tag('div','','mixArt')
      art.innerHTML=icon(shape)
      const covers=songs.filter(t=>t.cover).slice(0,3)
      for(const t of covers.reverse()){
        const img=new Image()
        img.alt=''
        img.src=t.cover
        img.onerror=()=>img.remove()
        art.append(img)
      }
      text.append(tag('div',tr(name)),tag('small',songs.length?tr('Треки')+' · '+songs.length:tr(!all.length?'Добавьте карты в osu!':hint)))
      b.append(art,text)
      b.disabled=!songs.length
      b.onclick=()=>open({mix,name})
      grid.append(b)
    }
    const heading=tag('div','','shelfHeading')
    const create=tag('button',tr('Создать плейлист'),'accent')
    create.insertAdjacentHTML('afterbegin',icon('plus'))
    create.onclick=()=>edit()
    const load=tag('button',tr('Импорт'))
    load.id='importPlaylist'
    load.title=tr('Импорт плейлиста')+' · .osuwave'
    load.insertAdjacentHTML('afterbegin',icon('import'))
    load.onclick=async()=>{
      const data=await player.playlistFile('import').catch(()=>({error:true}))
      if(data?.error)return toast(tr('Не удалось открыть файл .osuwave'))
      if(data)review(data,'import')
    }
    heading.append(tag('h2',tr('Мои плейлисты')),load,create)
    root.append(heading)
    if(!playlists.length){
      const empty=tag('div','','emptyShelf')
      empty.innerHTML=icon('addTrack')
      empty.append(tag('p',tr('Нажмите на значок рядом с треком, чтобы добавить его в плейлист.')))
      root.append(empty)
    }
    const resolve=music.index(all)
    for(const p of playlists)tile(root,p,resolve)
  }
  function review(data,mode){
    const dialog=$('playlistReview'),name=$('reviewName'),list=$('reviewTracks'),confirm=$('reviewConfirm')
    const adding=mode==='import',sharing=mode==='export'
    const taken=s=>playlists.some(p=>p.name.toLowerCase()===s.toLowerCase())
    let value=data.name
    if(adding)for(let n=2;taken(value);n++){
      const suffix=' ('+n+')'
      value=data.name.slice(0,54-suffix.length).trimEnd()+suffix
    }
    $('reviewHeading').textContent=tr(adding?'Импорт плейлиста':sharing?'Поделиться плейлистом':'Не найдено на диске')
    name.value=value
    name.readOnly=!adding
    name.setCustomValidity('')
    name.oninput=()=>name.setCustomValidity('')
    const resolve=music.index(all)
    let found=0
    list.replaceChildren()
    for(const [i,row] of data.songs.entries()){
      const t=resolve(row),local=t&&t.source!=='превью'
      if(local)found++
      if(mode==='missing'&&t)continue
      const line=tag('div','','reviewSong'),text=tag('div','','meta')
      text.append(tag('div',music.title(row)),tag('small',music.artist(row)))
      line.append(tag('small',String(i+1)),text)
      if(mode==='missing'){
        const find=tag('button',tr('Найти трек'))
        find.type='button'
        find.onclick=()=>{dialog.close();pickSongs(row)}
        line.append(find)
      }else if(!sharing&&t)line.append(tag('small',tr(local?'На диске':'Превью'),local?'onDisk':''))
      else if(!sharing)line.append(tag('small',tr('Без ID')))
      if(local&&t.seconds)text.lastChild.textContent=clock(t.seconds)+' · '+music.artist(row)
      list.append(line)
    }
    $('reviewCount').textContent=tr('Треки')+' · '+list.childElementCount+(adding?'     '+tr('На диске')+' · '+found:'')
    $('reviewNote').textContent=tr(adding?'Создастся новый плейлист. Для недостающих карт доступны превью, если они есть на osu!.':
      sharing?'Отправьте другу файл .osuwave. В нём только название списка, треки, исполнители и ID карт. Музыка и обложки останутся на компьютере.':
      'У этих треков нет ID карты. Выберите запись из библиотеки или дождитесь совпадения по названию и исполнителю.')
    confirm.textContent=tr(adding?'Добавить плейлист':sharing?'Сохранить файл':'Закрыть')
    confirm.disabled=false
    dialog.querySelector('form').onsubmit=async e=>{
      e.preventDefault()
      if(adding){
        const title=name.value.trim()
        if(!title||taken(title)){
          name.setCustomValidity(tr('Введите другое название'))
          return name.reportValidity()
        }
        const p={name:title,songs:data.songs}
        if(!save([...playlists,p]))return $('reviewNote').textContent=tr('Недостаточно места')
        playlists.push(p)
        dialog.close()
        open(p)
      }else if(sharing){
        confirm.disabled=true
        const result=await player.playlistFile('export',{name:data.name,songs:data.songs}).catch(()=>({error:true}))
        confirm.disabled=false
        if(!result)return
        if(!result.saved)return $('reviewNote').textContent=tr('Не удалось сохранить файл .osuwave')
        dialog.close()
        toast(tr('Плейлист сохранён')+' · '+data.name)
      }else dialog.close()
    }
    dialog.onclose=()=>{
      if(dialog.open)return
      list.replaceChildren()
      dialog.querySelector('form').onsubmit=null
    }
    dialog.showModal()
    list.scrollTop=0
    if(adding)name.focus()
    else confirm.focus()
  }
  function syncCollections(lists,byPath){
    collectionsLoaded=true
    collections=lists.map(c=>({...c,songs:music.distinct(c.songs.map(audio=>byPath.get(audio)).filter(Boolean))}))
      .sort((a,b)=>collator.compare(a.name,b.name))
    if(filter==='collections'&&selected){
      selected=collections.find(c=>c.id===selected.id)
      if(!selected)$('query').value=collectionSearch
    }
  }
  function collectionGallery(root){
    const q=$('query').value.trim().toLowerCase()
    const matches=collections.filter(c=>c.name.toLowerCase().includes(q))
    $('count').textContent=matches.length.toLocaleString(language())
    for(const c of matches)tile(root,c,t=>t)
    if(matches.length)return
    if(collections.length)return root.append(tag('p',tr('Коллекции не найдены')))
    const empty=tag('div','','emptyShelf')
    empty.innerHTML=icon('collections')
    empty.append(tag('p',tr(!collectionsLoaded&&busy?'Читаем карты…':'Здесь появятся коллекции из osu!stable и osu!lazer. Создавайте и изменяйте их в игре.')))
    const folders=tag('button',tr('Папки'),'pink')
    folders.onclick=()=>$('settings').click()
    empty.append(folders)
    root.append(empty)
  }
  let previousPage
  function artistResult(q){
    const b=$('artistResult')
    const t=filter==='Все'&&artists.search(q,visible)
    b.hidden=!t
    if(!t)return
    b.innerHTML=icon('user')
    b.append(tag('span',artists.canonical(t.artist||t.artistUnicode)),tag('small',tr('К исполнителю')))
    b.insertAdjacentHTML('beforeend',icon('chevron'))
    b.onclick=()=>performer(t)
  }
  async function performer(t,directory=false){
    if(!music.artist(t))return
    const info=artists.identify(t)
    if(!info.artist)return
    const queue=!$('queuePane').hidden
    queuePanel.close()
    if(filter!=='artist'){
      previousPage={filter,selected,localOnly,queue,directory,q:$('query').value,y:$('list').scrollTop,landing:$('landing').scrollTop}
    }
    const page={info,name:info.artist,unicode:t.artistUnicode,catalogue:[],tab:'all',preview:t.source==='превью'&&t.setId?music.ref(t):null}
    filter='artist'
    selected=page
    localOnly=false
    $('query').value=''
    render()
    // The OWC catalogue is bundled. Opening an artist needs no API or login.
    await artistView.prepare(page)
    if(selected===page)render(true)
  }
  const updateArtistPlays=()=>artistView.summary()
  let pageKey=''
  function layout(preserve){
    const page=group(),lib=page==='Все',owc=tournaments.active()
    const albums=page==='artist'&&selected?.tab==='albums'&&!selected.record
    const landing=albums||!lib&&!owc&&!selected,game=page==='collections',browsing=game&&landing
    for(const b of document.querySelectorAll('nav button'))b.classList.toggle('active',b.dataset.page===(page==='artist'?'Все':page))
    $('artistResult').hidden=true
    $('artistPane').hidden=page!=='artist'
    $('artistNote').hidden=true
    $('officialAlbums').hidden=true
    $('albumEdition').hidden=true
    $('profileMenu').classList.toggle('active',page==='profile')
    for(const b of document.querySelectorAll('#sources [data-filter]'))b.classList.toggle('active',b.dataset.filter===filter)
    const discover=page==='discover'
    $('discoverPane').hidden=!discover
    $('landing').hidden=discover||!landing
    $('list').hidden=landing
    // Alternate animations on navigation only. Filtering, scrolling and
    // background library updates must not replay the transition.
    const key=[filter,!!selected,selected?.tab,!!selected?.record].join('/')
    if(key!==pageKey){
      const panel=$(discover?'discoverPane':landing?'landing':'list')
      panel.dataset.slide=panel.dataset.slide==='a'?'b':'a'
      pageKey=key
    }
    $('sources').hidden=!lib
    if(!lib)libraryUI.close()
    $('pool').hidden=!owc
    document.querySelector('.line').hidden=landing&&!game
    document.querySelector('.search').hidden=landing&&!game
    $('query').placeholder=tr(browsing?'Поиск по коллекциям':'Трек, исполнитель или маппер')
    $('landing').classList.toggle('collectionGallery',browsing)
    $('collectionInfo').hidden=!game||landing
    if(game&&selected){
      $('collectionInfo').textContent=selected.source+'  ·  '+tr('Карт в osu!')+' '+selected.count.toLocaleString(language())+
        (selected.missing?'  ·  '+tr('Не найдено на диске')+' '+selected.missing.toLocaleString(language()):'')
    }
    $('sort').hidden=!lib||filter==='hidden'
    $('back').hidden=lib||landing||page==='artist'
    $('playList').hidden=lib||landing
    $('editList').hidden=!personal()
    $('shareList').hidden=!personal()||!selected.songs.length
    $('reviewMissing').hidden=true
    $('addSongs').hidden=!personal()
    $('saveMix').hidden=!selected?.mix&&page!=='artist'
    $('localOnly').hidden=!selected||game||!!selected.mix
    $('localOnly').setAttribute('aria-pressed',String(localOnly))
    $('refresh').hidden=!game&&!!selected
    $('downloads').hidden=game||!!selected||!hasDownloads
    let heading=tr('Библиотека')
    if(filter==='hidden')heading=tr('Скрытые треки')
    else if(game)heading=selected?.name??tr('Коллекции')
    else if(owc)heading=tournaments.title()
    else if(selected)heading=personal()||page==='artist'?selected.name:tr(selected.name)
    $('libraryTitle').textContent=heading
    $('libraryTitle').title=$('libraryTitle').textContent
    if(discover){
      onlineSearch.show()
      return true
    }
    if(landing){
      const root=$('landing')
      const y=preserve?root.scrollTop:0
      root.replaceChildren()
      if(albums)artistView.songs(selected,localOnly)
      if(page==='owc')tournaments.gallery(root)
      if(page==='playlists')gallery(root)
      if(game)collectionGallery(root)
      if(page==='profile')account.draw(root,open)
      root.scrollTop=y
    }
    return landing
  }
  function tracks(){
    if(filter==='fav'){
      const local=all.filter(t=>music.contains(fav,t))
      const keys=new Set(local.flatMap(music.keys))
      const remaining=Object.values(previewLikes).filter(row=>!keys.has(music.favoriteKey(row)))
      return local.concat(remaining.map(music.index(all)).filter(Boolean))
    }
    if(!selected)return all
    if(filter==='artist')return artistView.songs(selected,localOnly)
    if(selected.mix)return account.mixes()[selected.mix]
    if(filter==='collections')return selected.songs
    const resolve=music.index(all)
    let missing=0
    const songs=selected.songs.map(row=>{
      const t=resolve(row)
      if(t)t.playlist=selected
      else if(row.shared)missing++
      return t
    }).filter(t=>t&&(!localOnly||t.source!=='превью'))
    if(personal()&&missing){
      $('reviewMissing').textContent=tr('Не найдено на диске')+' · '+missing+' ›'
      $('reviewMissing').hidden=false
    }
    return songs
  }
  function queueOrigin(track){
    if(filter==='artist')return {kind:'artist',name:selected.listName}
    if(track?.pool)return {kind:'owc',year:track.pool.year}
    if(filter==='collections'&&selected)return {kind:'collection',id:selected.id,name:selected.name}
    if(filter==='playlists'&&selected){
      if(selected.mix)return {kind:'mix',id:selected.mix}
      return {kind:'playlist',name:selected.name}
    }
    return {kind:filter}
  }
  function queueLabel(from){
    const name=typeof from?.name==='string'?from.name.slice(0,128):''
    if(from?.kind==='playlist'&&name)return tr('Плейлисты')+' · '+name
    if(from?.kind==='artist'&&name)return name
    if(from?.kind==='collection'&&name)return tr('Коллекции')+' · '+(collections.find(c=>c.id===from.id)?.name||name)
    if(from?.kind==='mix')return tr(mixes.find(m=>m[0]===from.id)?.[1]||'Плейлисты')
    if(from?.kind==='owc')return Number.isInteger(from.year)?'OWC '+from.year:'OWC'
    if(from?.kind==='fav')return tr('Любимые')
    if(from?.kind==='profile')return tr('Профиль')
    if(from?.kind==='stable'||from?.kind==='lazer')return 'osu!'+from.kind
    return tr('Библиотека')
  }
  async function navigate(page,query='',locate=false){
    queuePanel.close()
    previousPage=null
    filter=page
    selected=null
    $('query').value=query
    tournaments.reset()
    if(page==='owc')await tournaments.prepare()
    render(false,locate)
  }
  function pickSongs(row){
    replacing=row
    $('pickSongs').querySelector('h2').textContent=tr(row?'Найти трек':'Добавить треки')
    $('findSong').value=row?.title||''
    matches()
    $('pickSongs').showModal()
    $('findSong').focus()
  }
  function init(){
    art=createPlaylistArt()
    artistView=createArtistView({playlists,open:performer})
    $('artist').onclick=()=>performer(current)
    $('home').onclick=()=>navigate('Все')
    document.querySelectorAll('[data-page]').forEach(b=>b.onclick=()=>navigate(b.dataset.page))
    document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{
      if(b.dataset.filter!=='Все')libraryUI.close()
      if(group()!=='Все')return navigate(b.dataset.filter)
      filter=b.dataset.filter
      render()
    })
    $('saveTrack').onclick=()=>choose(current)
    $('newList').onclick=()=>{$('chooseList').close();edit(null,adding)}
    $('editList').onclick=()=>edit(selected)
    $('shareList').onclick=()=>review(selected,'export')
    $('reviewMissing').onclick=()=>review(selected,'missing')
    $('saveMix').onclick=()=>{
      if((!selected?.mix&&filter!=='artist')||!visible.length)return
      edit(null,null,visible)
      $('listHeading').textContent=tr('Сохранить как плейлист')
      $('listName').value=(filter==='artist'?selected.listName:tr(selected.name)).slice(0,54)
      $('listName').select()
    }
    $('addSongs').onclick=()=>pickSongs()
    $('findSong').oninput=matches
    $('pickSongs').onclose=()=>{
      pickerIndex=pickerLibrary=null
      replacing=undefined
      $('matches').onscroll=null
      $('matches').replaceChildren()
    }
    $('localOnly').onclick=()=>{localOnly=!localOnly;render()}
    $('back').onclick=async()=>{
      if(filter==='artist'&&previousPage){
        const from=previousPage
        previousPage=null
        filter=from.filter
        selected=from.selected
        localOnly=from.localOnly
        $('query').value=from.q
        render()
        $('list').scrollTop=from.y
        $('landing').scrollTop=from.landing
        viewport()
        if(from.queue)$('queueToggle').click()
        if(from.directory)artistView.showDirectory(true)
        return
      }
      const y=tournaments.active()?tournaments.previous():scroll
      await navigate(group(),filter==='collections'?collectionSearch:'')
      $('landing').scrollTop=y
    }
    $('playList').onclick=()=>{
      if(!visible.length)return
      startList(visible,visible[0])
    }
    $('deleteList').onclick=()=>{
      if(!confirmDelete){
        confirmDelete=true
        $('deleteList').textContent=tr('Удалить навсегда?')
        return
      }
      if(!save(playlists.filter(p=>p!==editing)))return
      playlists.splice(playlists.indexOf(editing),1)
      $('nameList').close()
      open(null)
    }
    $('listName').oninput=()=>$('listName').setCustomValidity('')
    $('nameList').querySelector('form').onsubmit=e=>{
      e.preventDefault()
      const name=$('listName').value.trim()
      if(!name||playlists.some(p=>p!==editing&&p.name.toLowerCase()===name.toLowerCase())){
        $('listName').setCustomValidity(tr('Введите другое название'))
        return $('listName').reportValidity()
      }
      if($('nameList').querySelector('form button').disabled)return
      const data={name,cover:art.value()||undefined}
      const p=editing||{...data,songs:snapshot||(adding?[music.ref(adding)]:[])}
      if(editing){
        if(!change(p,data))return
      }else{
        if(!save([...playlists,p]))return
        playlists.push(p)
      }
      $('nameList').close()
      if(adding){
        if(!guide.saved(adding))toast(tr('Добавлено в плейлист')+' · '+p.name)
        if(filter==='playlists')render(true)
      }else{
        if(filter==='artist'){
          previousPage=null
          filter='playlists'
          selected=null
          tournaments.reset()
        }
        open(p)
      }
    }
  }
  const featuredArtist=()=>filter==='artist'&&artists.featuredId(selected.name)?selected.name:null
  return {init,layout,tracks,button,group,personal,navigate,performer,artistResult,featuredArtist,updateArtistPlays,syncCollections,queueOrigin,queueLabel,emptyList:()=>personal()&&!selected.songs.length}
})()
