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
    $('reconnectImports').hidden=!info.managed
    $('doDisconnect').onclick=()=>{
      if(busy)return
      confirm.close()
      load(info.managed?'hideImports':{disconnect:info.root})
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
    else if(!info.tracks&&!info.managed)issues.push(tr('Нет доступных песен. Проверьте папку или установите карты в игре.'))
    if(info.skipped?.audio)issues.push(tr('Карты без доступного аудио')+' · '+number(info.skipped.audio))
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
      if(info.disabled){
        details.append(tag('small',tr('Импортированные карты скрыты')),tag('span',info.root))
        button.innerHTML=icon('plus')
        button.title=tr('Показать импортированные карты')
        button.onclick=()=>load('showImports')
      }else{
        describe(info,details)
        button.innerHTML=icon('close')
        button.title=tr('Отключить папку')
        button.onclick=()=>disconnect(info)
      }
      button.setAttribute('aria-label',button.title+' · '+name(info))
      button.disabled=busy
      row.append(details,button)
      roots.append(row)
    }
    const example=all.find(t=>t.titleUnicode&&t.artistUnicode)||all.find(t=>t.titleUnicode||t.artistUnicode)
    $('nameExample').hidden=!example
    $('nameExample').textContent=example?[music.title(example),music.artist(example)].filter(Boolean).join(' — '):''
    lock(busy)
  }
  function update(result){
    rows=result.sourceInfo||result.roots.map(root=>({root,tracks:0}))
  }
  return {draw,update,lock,message,reset}
}
