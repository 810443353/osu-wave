function bindNameSettings(){
  const field=$('titleMode'),artist=$('originalArtists'),second=$('showOriginal')
  const languages=['日本語','Русский','한국어','中文','English','Deutsch','Español','Français','Italiano',
    'Polski','Português','Українська','ไทย','Bahasa Indonesia','Suomi','Svenska','Türkçe','Tiếng Việt']
  const dialog=$('nameDialog'),lang=$('trackLanguage'),input=$('customTitle')
  const target=$('translationTarget'),fields={ru:$('translationRu'),en:$('translationEn'),ja:$('translationJa'),zh:$('translationZh')}
  let edits=new Map(),settings={}
  try{
    settings=JSON.parse(localStorage.waveNames)||{}
    edits=new Map(settings.edits||[])
  }catch{}
  field.value=['map','languages','original'].includes(settings.mode)?settings.mode:
    localStorage.originalTitles==='true'?'original':'map'
  artist.checked=localStorage.originalArtists==='true'
  second.checked=settings.alternate===true
  target.value=Object.hasOwn(fields,settings.target)?settings.target:''
  const rules=new Set(Array.isArray(settings.languages)?settings.languages:languages.slice(0,2))
  const auto=$('autoTranslate'),notice=$('translateState')
  let generation=0,timer
  auto.checked=localStorage.waveAutoTranslate==='1'
  function schedule(){
    const id=++generation
    clearTimeout(timer)
    notice.textContent=''
    if(!auto.checked||field.value!=='languages'||!target.value||audio.paused||
      !current?.audio?.startsWith('file:')||surface.saving())return
    const t=current,key=music.nameKey(t),to=target.value,edit=edits.get(key)
    const from=edit?.language||music.detected(t)
    if(!rules.has(from)||edit?.title||edit?.translations?.[to]||music.translations(t)?.[to]||
      ({ru:'Русский',en:'English',ja:'日本語',zh:'中文'})[to]===from)return
    timer=setTimeout(async()=>{
      if(dialog.open||audio.paused||current!==t||id!==generation)return
      notice.textContent='MyMemory…'
      const value=await player.translateTitle(t.audio,from,to).catch(()=>null)
      if(id!==generation||current!==t||dialog.open||edits.get(key)!==edit)return
      if(!value){notice.textContent=tr('Перевод недоступен. Сохранён оригинал.');return}
      edits.set(key,{...edit,translations:{...edit?.translations,[to]:value}})
      apply()
      notice.textContent=value
    },1600)
  }
  auto.onchange=()=>{
    localStorage.waveAutoTranslate=auto.checked?'1':'0'
    schedule()
  }
  for(const name of ['playing','pause','emptied'])audio.addEventListener(name,schedule)
  window.addEventListener('wave-power',schedule)
  for(const name of languages){
    const b=tag('button',name)
    b.setAttribute('aria-pressed',String(rules.has(name)))
    b.onclick=()=>{
      if(rules.has(name))rules.delete(name)
      else rules.add(name)
      b.setAttribute('aria-pressed',String(rules.has(name)))
      apply()
    }
    $('spellingLanguages').append(b)
  }
  function apply(first=false){
    $('languageRules').hidden=field.value!=='languages'
    $('translatePanel').hidden=!target.value
    music.setNames(field.value,artist.checked,{languages:rules,alternate:second.checked,edits,target:target.value})
    if(first)return
    schedule()
    try{
      localStorage.waveNames=JSON.stringify({mode:field.value,languages:[...rules],alternate:second.checked,edits:[...edits],target:target.value})
      localStorage.originalArtists=artist.checked
    }catch{toast(tr('Не удалось сохранить изменения'))}
    sourcesPanel.draw()
    sortLibrary()
    render(true)
    caption()
    queuePanel.draw(true)
    publish()
    shareTrack()
  }
  for(const element of [field,artist,second,target])element.onchange=()=>apply()
  apply(true)
  return track=>{
    if(!track)return
    const key=music.nameKey(track),edit=edits.get(key)
    const spelling=track.titleUnicode||track.title
    $('mapNames').textContent=[...new Set([spelling,track.title])].filter(Boolean).join(' · ')
    const detected=music.detected(track)
    lang.replaceChildren(new Option(tr('Автоматически')+' · '+(detected||tr('Не указано')),''),...languages.map(s=>new Option(s,s)))
    lang.value=edit?.language||''
    input.value=edit?.title||''
    for(const [key,el] of Object.entries(fields))el.value=edit?.translations?.[key]||''
    $('titleDictionary').open=field.value==='languages'&&!!target.value
    $('clearName').onclick=()=>{
      lang.value=input.value=''
      for(const el of Object.values(fields))el.value=''
      input.focus()
    }
    dialog.querySelector('form').onsubmit=e=>{
      e.preventDefault()
      const title=input.value.trim()
      const translations={}
      for(const [code,el] of Object.entries(fields))if(el.value.trim())translations[code]=el.value.trim()
      if(title||lang.value||Object.keys(translations).length)edits.set(key,{title,language:lang.value,translations})
      else edits.delete(key)
      dialog.close()
      apply()
    }
    dialog.showModal()
  }
}
function createSources(){
  const dialog=$('folders'),notice=$('folderNotice'),found=$('foundSources')
  const confirm=$('disconnectSource')
  let rows=[]
  const name=info=>info.type==='lazer'?'osu!lazer':info.type==='stable'?'osu!stable':info.type||'osu!'
  const number=n=>n.toLocaleString(language())
  const problems={
    missing:'Папка недоступна. Подключите диск или выберите новую папку.',
    denied:'Нет доступа. Проверьте права на чтение и обновите библиотеку.',
    database:'Не удалось прочитать client.realm. Закройте osu!lazer и повторите проверку.',
    read:'Не удалось прочитать папку. Проверьте путь и обновите библиотеку.',
    collections:'Музыка доступна. Для обновления коллекций закройте игру и повторите проверку.'
  }
  function message(key){
    notice.hidden=!key
    notice.textContent=key?tr(key):''
    if(!notice.hidden&&!dialog.open)toast(notice.textContent)
  }
  function reset(){
    found.replaceChildren()
    found.hidden=true
    message()
  }
  function disconnect(info){
    if(busy)return
    $('disconnectPath').textContent=info.root
    $('doDisconnect').onclick=()=>{
      if(busy)return
      confirm.close()
      load({disconnect:info.root})
    }
    confirm.showModal()
  }
  $('cancelDisconnect').onclick=()=>confirm.close()
  dialog.addEventListener('close',reset)
  $('findSources').onclick=async()=>{
    reset()
    $('findSources').disabled=true
    try{
      const candidates=await player.findSources()
      if(!dialog.open)return
      if(!candidates.length)return message('Новых папок в стандартных местах нет. Выберите папку вручную.')
      for(const info of candidates){
        const button=tag('button')
        const text=tag('span')
        text.append(tag('b',name(info)),tag('small',info.root))
        button.append(text,tag('b',tr('Добавить папку')))
        button.onclick=()=>load({connect:info.root})
        found.append(button)
      }
      found.hidden=false
    }catch{message(problems.read)}
    finally{$('findSources').disabled=busy}
  }
  function lock(value){
    for(const button of dialog.querySelectorAll('#findSources,#foundSources button,#roots button,#add,#rescan'))button.disabled=value
    $('doDisconnect').disabled=value
  }
  function describe(info,details){
    const stale=info.problem&&info.problem!=='collections'
    const facts=[]
    if(!stale||info.scanned){
      facts.push(tr('Треки')+' '+number(info.tracks))
      if(info.maps!=null)facts.push(tr('Карты')+' '+number(info.maps))
    }
    if(info.scanned){
      const time=new Date(info.scanned).toLocaleString(language(),{dateStyle:'short',timeStyle:'short'})
      facts.push(tr(stale?'Последние данные':'Проверено')+' '+time)
    }
    if(facts.length)details.append(tag('small',facts.join('   ·   ')))
    details.append(tag('span',info.root))
    const issues=[]
    if(info.problem)issues.push(tr(problems[info.problem]||problems.read))
    else if(!info.tracks)issues.push(tr('Нет доступных песен. Проверьте папку или установите карты в игре.'))
    if(info.skipped?.audio){
      const section=tag('details',null,'missingCharts')
      section.append(tag('summary',tr('Карты без доступного аудио')+' · '+number(info.skipped.audio),'folderIssue'))
      section.ontoggle=()=>{
        if(!section.open||section.childElementCount>1)return
        const items=info.skipped.missing
        if(!Array.isArray(items)||!items.length){
          section.append(tag('small',tr('Обновите библиотеку, чтобы получить список карт.')))
          return
        }
        const list=tag('ol')
        let offset=0
        const more=tag('button',tr('Показать ещё'))
        function page(){
          for(const item of items.slice(offset,offset+50)){
            const row=tag('li')
            row.append(tag('b',[item.artist,item.title].filter(Boolean).join(' — ')||item.file||'osu!'),
              tag('span',[item.difficulty,item.mapper,item.mapId?'#'+item.mapId:''].filter(Boolean).join(' · ')),
              tag('small',item.audio||tr('Имя аудиофайла не указано')))
            if(info.type==='stable')row.append(tag('span',item.file))
            if(Number.isSafeInteger(item.setId)&&item.setId>0){
              const link=tag('button','osu! ↗')
              link.onclick=()=>mapCommand('official',item.setId)
              row.append(link)
            }
            list.append(row)
          }
          offset+=50
          more.hidden=offset>=items.length
        }
        more.onclick=page
        section.append(list,more)
        page()
      }
      details.append(section)
    }
    if(info.skipped?.folders)issues.push(tr(problems.denied)+' ('+number(info.skipped.folders)+')')
    if(issues.length)details.append(tag('small',issues.join(' '),'folderIssue'))
    if(info.details?.length){
      const more=tag('details')
      more.append(tag('summary',tr('Технические подробности')),tag('span',info.details.join('\n')))
      details.append(more)
    }
  }
  function draw(){
    const roots=$('roots')
    roots.replaceChildren()
    for(const info of rows){
      const row=tag('div'),details=tag('span'),button=tag('button')
      details.append(tag('b',name(info)))
      describe(info,details)
      button.innerHTML=icon('close')
      button.title=tr('Отключить папку')
      button.onclick=()=>disconnect(info)
      button.setAttribute('aria-label',button.title+' · '+name(info))
      button.disabled=busy
      row.append(details,button)
      roots.append(row)
    }
    const example=current?.titleUnicode?current:all.find(t=>t.titleUnicode&&t.artistUnicode)||all.find(t=>t.titleUnicode||t.artistUnicode)
    $('nameExample').hidden=!example
    $('nameExample').textContent=example?[music.title(example),music.artist(example)].filter(Boolean).join(' — ')+
      (music.subtitle(example)?'\n'+music.subtitle(example):''):''
    lock(busy)
  }
  function update(result){
    rows=result.sourceInfo||result.roots.map(root=>({root,tracks:0}))
  }
  return {draw,update,lock,message,reset}
}
