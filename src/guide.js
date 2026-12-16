function createGuide(){
  const strip=$('guideStrip'),root=$('guideRoot')
  const folders=$('folders'),picker=$('chooseList'),editor=$('nameList')
  const library=document.querySelector('[data-page="Все"]')
  let active=false,needsFolder=false,played=false,choosing,target
  function mark(node){
    if(node===target)return
    target?.classList.remove('guideTarget')
    target=node
    target?.classList.add('guideTarget')
  }
  function show(step,title,hint,node,dialog){
    if(dialog){
      if(strip.parentElement!==dialog)dialog.querySelector('h2').after(strip)
    }else if(strip.parentElement!==root)root.append(strip)
    const progress=needsFolder?step+' / 3':(step-1)+' / 2'
    for(const [id,value] of [['guideProgress',progress],['guideTitle',tr(title)],['guideHint',tr(hint)]]){
      if($(id).textContent!==value)$(id).textContent=value
    }
    strip.hidden=false
    mark(node)
  }
  function sync(){
    if(!active)return
    if(!all.length)needsFolder=true
    if(choosing&&editor.open)return show(3,'Добавьте трек в плейлист','Введите название и нажмите «Сохранить».',$('listName'),editor)
    if(choosing&&picker.open)return show(3,'Добавьте трек в плейлист','Выберите плейлист или создайте новый.',
      $('myLists').querySelector('button:enabled')||$('newList'),picker)
    choosing=null
    if(folders.open&&all.length)return show(2,'Карты найдены','Закройте окно папок, чтобы выбрать трек.',folders.querySelector('.exit'),folders)
    if(!all.length)return show(1,'Подключите папку с картами','Для stable выберите Songs, для lazer — папку с client.realm и files.',
      folders.open?$('add'):list.querySelector('button.pink')||$('settings'),folders.open?folders:null)
    if(played&&current&&current.source!=='превью')return show(3,'Добавьте трек в плейлист','Нажмите «+» рядом с названием текущего трека.',$('saveTrack'))
    const queued=$('browsePane').hidden
    if(queued||filter!=='Все')return show(2,'Вернитесь в библиотеку','Здесь можно выбрать музыку из osu!stable и osu!lazer.',queued?$('queueBack'):library)
    const row=rows.querySelector('[data-index="'+Math.ceil(list.scrollTop/rowHeight)+'"]')||rows.firstElementChild
    show(2,'Выберите трек',visible.length?'Нажмите на любую песню в библиотеке. Игра и вход в аккаунт не нужны.':
      'Попробуйте другой запрос или сбросьте фильтры.',row||$('query'))
  }
  function remember(value){
    try{localStorage.waveGuide=value}catch{}
  }
  function finish(state){
    active=false
    choosing=null
    mark(null)
    strip.hidden=true
    root.append(strip)
    remember(state)
  }
  function start(manual=true){
    active=true
    needsFolder=!all.length
    played=!!current&&!audio.paused&&current.source!=='превью'
    choosing=null
    remember('offered')
    if(manual)shelf.navigate('Все')
    sync()
  }
  async function auto(){
    if(await player.firstRun().catch(()=>false)&&!localStorage.waveGuide)start(false)
  }
  $('guideSkip').onclick=()=>finish('skipped')
  document.addEventListener('keydown',e=>{
    if(active&&e.key==='Escape'&&!e.defaultPrevented&&!document.querySelector('dialog[open],:popover-open'))finish('skipped')
  })
  audio.addEventListener('playing',()=>{
    if(active&&current&&current.source!=='превью'){played=true;sync()}
  })
  for(const dialog of [folders,picker,editor])dialog.addEventListener('close',sync)
  document.addEventListener('click',()=>{if(active)queueMicrotask(sync)})
  list.addEventListener('scroll',sync)
  $('query').addEventListener('input',sync)
  return {auto,start,sync,
    picking(t){
      // Row actions stop click propagation so they don't also start playback.
      if(active&&played){choosing=t;queueMicrotask(sync)}
    },
    saved(t){
      if(!active||!choosing||choosing!==t)return false
      finish('done')
      toast(tr('Готово! Трек сохранён в разделе «Плейлисты».'))
      return true
    }
  }
}
