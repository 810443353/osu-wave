const onlineSearch=(()=>{
  const modes=['osu!','osu!taiko','osu!catch','osu!mania']
  const statuses=['Graveyard','WIP','Pending','Ranked','Approved','Qualified','Loved']
  const genres=['Без указания','Видеоигры','Аниме','Рок','Поп','Другое','Новинки','Жанр 8',
    'Хип-хоп','Электронная музыка','Метал','Классическая музыка','Фолк','Джаз']
  const languages=['Без указания','Английский','Японский','Китайский','Инструментал','Корейский',
    'Французский','Немецкий','Шведский','Испанский','Итальянский','Русский','Польский','Другое']
  const defaults={query:'',mode:'0',status:'1',sort:'ranked_date:desc',mirror:'osudirect',
    genre:'',language:'',bpmFrom:'',bpmTo:'',starsFrom:'',starsTo:''}
  const defaultNoVideo=true
  const jobs=new Map(),local=new Map(),inputs={}
  let pane,overlay,results,notice,more,advanced,noVideo,started=false,ticket=0,params
  let loading=false,error='',backup=false,next=0,items=[],pendingPlay,deadline
  function loadPrefs(){
    try{
      const saved=JSON.parse(localStorage.getItem('discoverPrefs')||'null')
      if(saved&&typeof saved==='object'){
        const next={...defaults}
        for(const key of Object.keys(defaults))if(typeof saved[key]==='string')next[key]=saved[key]
        return {values:next,noVideo:typeof saved.noVideo==='boolean'?saved.noVideo:defaultNoVideo}
      }
    }catch{}
    return {values:{...defaults},noVideo:defaultNoVideo}
  }
  function savePrefs(){
    try{
      const data={...values(),noVideo:noVideo?.checked??defaultNoVideo}
      delete data.query
      localStorage.setItem('discoverPrefs',JSON.stringify(data))
    }catch{}
  }
  const button=(key,click,cls='')=>Object.assign(tag('button',tr(key),cls),{type:'button',onclick:click})
  function dropdown(parent,name,label,values,first){
    const select=inputs[name]=tag('select')
    select.setAttribute('aria-label',tr(label))
    if(first!=null)select.add(new Option(tr(label),''))
    values.forEach((v,i)=>{
      if(!v)return
      const [value,key]=Array.isArray(v)?v:[i+first,v]
      select.add(new Option(tr(key),value))
    })
    if(parent!==advanced)select.onchange=()=>search()
    parent.append(select)
  }
  function controls(){
    const firstBuild=Object.keys(inputs).length===0
    const prefs=firstBuild?loadPrefs():null
    const saved=firstBuild?prefs.values:values()
    const nv=firstBuild?prefs.noVideo:(noVideo?.checked??defaultNoVideo)
    const expanded=advanced&&!advanced.hidden
    const top=tag('div','','discoverBar'),bar=tag('div','','discoverBar')
    const query=inputs.query=tag('input')
    query.type='search'
    query.placeholder=tr('Карты, исполнители, мапперы, ссылка osu! или ID')
    query.title=query.placeholder
    query.onkeydown=e=>{
      if(e.key==='Enter'&&!e.isComposing){e.preventDefault();search()}
    }
    top.append(query,button('Поиск',()=>search(),'pink'),button('Открыть и слушать .osz',()=>open()))
    advanced=tag('div','','discoverBar discoverAdvanced')
    advanced.hidden=!expanded
    dropdown(bar,'mode','Все режимы',modes,0)
    dropdown(bar,'status','Все статусы',statuses,-2)
    dropdown(bar,'sort','Сортировка карт',[
      ['play_count:desc','Популярность'],['favourite_count:desc','По избранному'],
      ['ranked_date:desc','Недавно ранжированные'],['submitted_date:desc','Недавно загруженные'],
      ['bpm:desc','BPM ↓'],['bpm:asc','BPM ↑']
    ])
    dropdown(bar,'mirror','Зеркало',[['osudirect','osu.direct'],['catboy','catboy.best']])
    const check=tag('label',tr('Без видео'))
    noVideo=Object.assign(tag('input'),{type:'checkbox',checked:nv,onchange:savePrefs})
    check.prepend(noVideo)
    const expand=button('Расширенные фильтры',()=>{
      advanced.hidden=!advanced.hidden
      expand.setAttribute('aria-expanded',!advanced.hidden)
    })
    expand.setAttribute('aria-expanded',!advanced.hidden)
    bar.append(check,expand)
    dropdown(advanced,'genre','Жанр',genres,1)
    dropdown(advanced,'language','Язык',languages,1)
    for(const [name,key] of [['bpm','BPM'],['stars','Звёздность']]){
      const group=tag('div',tr(key))
      for(const end of ['From','To']){
        const field=inputs[name+end]=tag('input')
        Object.assign(field,{type:'number',min:0,step:'any',placeholder:tr(end==='From'?'От':'До')})
        field.setAttribute('aria-label',tr(key)+' '+field.placeholder)
        field.onkeydown=e=>{if(e.key==='Enter')search()}
        group.append(field)
      }
      advanced.append(group)
    }
    advanced.append(button('Сбросить',()=>{
      for(const [key,input] of Object.entries(inputs))if(key!=='query')input.value=defaults[key]??''
      noVideo.checked=defaultNoVideo
      savePrefs()
      search()
    }),button('Применить фильтры',()=>{expand.click();search()},'pink'))
    for(const [key,value] of Object.entries(saved))inputs[key].value=value
    notice=tag('small')
    notice.setAttribute('role','status')
    results=tag('div','','discoverResults')
    more=button('Ещё карты',()=>search(next))
    pane.replaceChildren(top,bar,advanced,notice,results,more)
  }
  function values(){
    return Object.fromEntries(Object.entries(inputs).map(([k,v])=>[k,v.value]))
  }
  async function search(offset=0){
    const seq=++ticket
    if(!offset){
      params=values()
      savePrefs()
      items=[]
      backup=false
      next=0
      pane.scrollTop=0
    }
    loading=true
    error=''
    draw()
    try{
      const data=await player.onlineSearch({...params,offset})
      if(seq!==ticket)return
      if(data.error)error=data.error
      else{
        const ids=new Set(items.map(s=>s.setId))
        for(const s of data.items)if(!ids.has(s.setId)){ids.add(s.setId);items.push(s)}
        next=data.hasMore?offset+data.amount:0
        backup=data.fallback
      }
    }catch{if(seq===ticket)error='network'}
    if(seq===ticket){loading=false;draw()}
  }
  function draw(){
    const reason=error==='rate_limit'?'Слишком много запросов':error==='timeout'?
      'Поиск занял слишком много времени':'Ошибка поиска. Проверьте сеть.'
    notice.textContent=loading?tr('Загрузка…'):error?tr(reason):
      [backup&&tr('Поиск через резервное зеркало')+' · catboy.best',!items.length&&tr('Карты не найдены')].filter(Boolean).join(' · ')
    notice.hidden=!notice.textContent
    more.hidden=loading||(!error&&!next)
    more.textContent=tr(error?'Повторить поиск':'Ещё карты')
    results.replaceChildren(...items.map(card))
    previewState()
  }
  function card(s){
    const id=s.setId,t=local.get(id),job=jobs.get(id)
    const row=tag('article','','discoverCard')
    row.dataset.osz=id
    const art=tag('div','♪','discoverArt')
    if(s.cover){
      const img=Object.assign(tag('img'),{loading:'lazy',alt:''})
      img.onerror=()=>img.remove()
      img.src=s.cover
      art.append(img)
    }
    const meta=tag('div','','discoverMeta')
    const title=tag('b',music.title(s))
    title.title=title.textContent
    const by=tag('div',music.artist(s)+' · '+tr('Маппер')+' '+s.creator)
    by.title=by.textContent
    const tags=tag('div')
    if(t)tags.append(tag('span',tr('В библиотеке')))
    if(s.status)tags.append(tag('span',tr(statuses[s.ranked+2])))
    tags.append(s.modes.map(m=>tr(modes[m])).join(' / '))
    meta.append(title,by,tags)
    const stats=tag('small',[
      '★ '+s.starsMin.toFixed(1)+'–'+s.starsMax.toFixed(1),Math.round(s.bpm)+' '+tr('BPM'),clock(s.length),
      '▶ '+s.playCount.toLocaleString(language()),'♥ '+s.favouriteCount.toLocaleString(language())
    ].join('   ·   '))
    stats.title=tr('Прослушивания')+' / '+tr('Число избранных')
    const actions=tag('div','','discoverBar')
    const listen=button('Превью',()=>{
      if(current?.audio===s.previewUrl)return $('play').click()
      const track={...s,mapper:s.creator,source:'превью',audio:s.previewUrl,added:Date.now(),discoverPreview:true}
      startList([track],track)
    },'discoverListen')
    listen.disabled=!s.hasAudioPreview
    actions.append(listen)
    if(t)actions.append(button('Играть',()=>startList([t],t),'pink'))
    if(job){
      const progress=tag('progress'),label=tag('small')
      const cancel=button('Отмена',()=>player.onlineCancel(id))
      actions.append(progress,label,cancel)
      job.update=p=>{
        if(p.total)progress.value=p.bytes/p.total
        else progress.removeAttribute('value')
        cancel.disabled=p.phase==='importing'
        label.textContent=cancel.disabled?tr('Импорт карты…'):(p.mirror||'')+' '+(p.total?
          Math.floor(100*p.bytes/p.total)+'%':(p.bytes/1048576).toFixed(1)+' MB')
      }
      job.update(job.payload)
    }else if(!s.downloadDisabled){
      if(!t)actions.append(button('Скачать и слушать',()=>download(id,true),'pink'),
        button('Скачать',()=>download(id,false)))
      actions.append(button('Сохранить .osz как…',()=>download(id,false,true)))
    }
    actions.append(button('Открыть на osu!',()=>player.map('set',id)))
    row.append(art,meta,stats,actions)
    return row
  }
  function previewState(){
    if(!started||pane.hidden)return
    for(const b of results.querySelectorAll('.discoverListen')){
      const active=current?.source==='превью'&&current.setId===Number(b.closest('article').dataset.osz)&&!audio.paused
      b.classList.toggle('active',active)
      b.textContent=tr(active?'Пауза':'Превью')
    }
  }
  function onProgress(p){
    const job=jobs.get(p.setId)
    if(!job)return
    job.payload=p
    job.update?.(p)
  }
  async function download(id,play,saveOnly=false){
    if(jobs.has(id))return
    jobs.set(id,{payload:{bytes:0}})
    draw()
    try{
      const result=await player.onlineDownload(id,{mirror:inputs.mirror.value,noVideo:noVideo.checked,saveOnly})
      if(!result.ok){
        if(result.error!=='cancelled')toast(tr(result.error==='size'?'Файл больше 256 МБ':'Ошибка скачивания'))
      }else if(play)handleImported({results:[result]})
      else toast(tr(saveOnly?'Файл .osz сохранён':'Карта добавлена'))
    }catch{toast(tr('Ошибка скачивания'))}
    finally{jobs.delete(id);draw()}
  }
  function findImported(){
    if(!pendingPlay)return
    let track=local.get(pendingPlay.setId)
    if(!track&&pendingPlay.dir){
      const dir=pendingPlay.dir.replaceAll('\\','/').replace(/^\/+/,'')+'/'
      track=all.find(t=>t.source!=='превью'&&music.copies(t).some(copy=>{
        if(!copy.audio?.startsWith('file:'))return false
        try{return decodeURIComponent(new URL(copy.audio).pathname).replace(/^\/+/,'').startsWith(dir)}
        catch{return false}
      }))
    }
    if(!track)return
    clearTimeout(deadline)
    pendingPlay=null
    startList([track],track)
    if(current===track)toast(tr('Импортировано и запущено')+' · '+music.title(track))
  }
  function handleImported(result){
    if(result.errors?.length)toast(tr('Ошибка импорта .osz')+' · '+result.errors.length)
    if(!result.results?.length)return
    clearTimeout(deadline)
    pendingPlay=result.results[0]
    deadline=setTimeout(()=>{pendingPlay=null;toast(tr('Карта не найдена в библиотеке'))},15000)
    // The scan may finish before the IPC promise resolves, especially for duplicates.
    findImported()
  }
  function onLibrarySync(tracks){
    local.clear()
    for(const t of tracks)if(t.source!=='превью'){
      for(const copy of music.copies(t)){
        if(copy.setId&&!local.has(copy.setId))local.set(copy.setId,t)
        for(const chart of copy.charts||[])if(chart.setId&&!local.has(chart.setId))local.set(chart.setId,t)
      }
    }
    findImported()
    if(started&&!pane.hidden)draw()
  }
  async function open(paths){
    try{handleImported(await player.importOszDirect(paths))}
    catch{toast(tr('Ошибка импорта .osz'))}
  }
  function translate(){
    overlay.textContent=tr('Отпустите для импорта и воспроизведения .osz')
    controls()
    if(started)draw()
  }
  function init(){
    pane=$('discoverPane')
    overlay=tag('div','','oszOverlay')
    overlay.hidden=true
    document.body.append(overlay)
    translate()
    for(const event of ['play','pause','ended','error'])audio.addEventListener(event,previewState)
    window.addEventListener('dragover',e=>{
      if(!e.dataTransfer.types.includes('Files'))return
      e.preventDefault()
      overlay.hidden=false
    })
    window.addEventListener('dragleave',e=>{if(!e.relatedTarget)overlay.hidden=true})
    window.addEventListener('drop',e=>{
      overlay.hidden=true
      if(!e.dataTransfer.types.includes('Files'))return
      e.preventDefault()
      const paths=[...e.dataTransfer.files].filter(f=>/\.osz$/i.test(f.name)).map(f=>player.pathForFile(f)).filter(Boolean)
      if(paths.length)open(paths)
    })
  }
  function show(){
    if(!started){started=true;search()}
    else draw()
  }
  return {init,show,onProgress,handleImported,onLibrarySync,translate}
})()
