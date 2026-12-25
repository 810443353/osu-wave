(()=>{
  const names={play:'Играть / пауза',prev:'Предыдущий',next:'Следующий',ht:'HT · Half Time',
    nm:'1×',dt:'DT · Double Time',nc:'NC · Nightcore',mini:'Мини-плеер',bar:'Капсула на панели задач',full:'Библиотека'}
  let bindings={...shortcuts.defaults,...JSON.parse(localStorage.keys||'{}')}
  let openStudioCapsule
  if(!['win32','linux'].includes(player.platform)){
    $('studioBar').hidden=true
    delete names.bar
    $('bar').hidden=$('barFromMini').hidden=$('taskbarRow').hidden=$('capsuleTab').hidden=true
  }else{
    let display=capsuleView.read()
    try{display=capsuleView.read(JSON.parse(localStorage.capsuleDisplay))}catch{}
    const dialog=$('capsuleOptions'),slider=$('capsulePosition'),rail=$('capsuleRail')
    const sizes=$('capsuleSizes').querySelectorAll('button')
    const finishes=$('capsuleFinishes').querySelectorAll('button')
    function publishCapsule(){
      player.capsuleDisplay(display.finish==='auto'?{...display,finish:document.documentElement.dataset.look||'Desktop'}:display)
    }
    const themes=$('capsuleThemes').querySelectorAll('button')
    const alignment=$('capsuleAlign').querySelectorAll('button')
    const partButtons=$('capsuleParts').querySelectorAll('[data-part] button')
    for(const b of partButtons)b.onclick=()=>change({parts:{...display.parts,[b.parentNode.dataset.part]:b.value}})
    $('capsulePreset').onclick=()=>change({parts:display.parts?.frame?{frame:display.parts.frame}:null})
    function renderCapsule(){
      if(player.plasma){
        $('capsuleAlign').parentElement.hidden=slider.hidden=true
        slider.nextElementSibling.textContent=tr('Капсула появится автоматически. Переместить её можно в режиме редактирования панели KDE.')
      }
      capsuleView.draw(player.plasma?{...display,position:50}:display,true)
      const parts=capsuleView.parts(display)
      for(const b of partButtons)b.setAttribute('aria-pressed',String(parts[b.parentNode.dataset.part]===b.value))
      $('capsulePreset').disabled=!Object.keys(display.parts||{}).some(key=>key!=='frame')
      refreshSignal()
      for(const b of finishes)b.setAttribute('aria-pressed',String(b.dataset.finish===(display.finish||'')))
      for(const b of sizes)b.setAttribute('aria-pressed',String(b.dataset.size===display.size))
      for(const b of themes)b.setAttribute('aria-pressed',String(b.dataset.theme===display.theme))
      for(const b of alignment)b.setAttribute('aria-pressed',String(b.dataset.align===display.align))
      slider.value=display.position
      slider.style.setProperty('--progress',display.position+'%')
      slider.setAttribute('aria-valuetext',display.position===0?tr('Слева'):display.position===100?tr('Справа'):display.position+'%')
      $('capsuleTint').hidden=display.theme!=='custom'
      $('capsuleColor').value=display.color
      $('capsuleThemes').style.setProperty('--capsule-color',display.color)
    }
    function change(next){
      display=capsuleView.read({...display,...next})
      localStorage.capsuleDisplay=JSON.stringify(display)
      publishCapsule()
      renderCapsule()
    }
    for(const button of sizes)button.onclick=()=>change({size:button.dataset.size})
    for(const button of themes)button.onclick=()=>change({theme:button.dataset.theme,finish:null})
    for(const button of alignment)button.onclick=()=>{
      change({align:button.dataset.align})
      if(display.align==='free')slider.focus()
    }
    slider.oninput=()=>change({position:slider.valueAsNumber,align:'free'})
    $('capsuleColor').oninput=()=>change({color:$('capsuleColor').value,finish:null})
    $('capsuleReset').onclick=()=>change({...capsuleView.read(),parts:null,finish:null})
    $('capsuleDone').onclick=()=>$('capsuleControls').closest('dialog').close()
    // Share one live preview, including its drag handler, across all three views.
    function showCapsule(panel){
      panel.append($('capsuleControls'))
      renderCapsule()
      if(panel===dialog&&!dialog.open)dialog.showModal()
      syncSample()
    }
    function syncSample(){
      capsuleView.track(current?music.title(current):'osu!wave',current?music.artist(current):'osu!')
      rail.classList.toggle('playing',!audio.paused)
      $('barPlay').innerHTML=icon(audio.paused?'play':'pause')
      for(const img of [$('barGlow'),$('barCover')]){
        const src=current?.cover||'../mobile/android/res/drawable-nodpi/jacket0.png'
        if(img.getAttribute('src')!==src)img.src=src
      }
    }
    window.addEventListener('capsule-track',()=>{if(previewVisible)syncSample()})
    $('capsuleOpen').onclick=()=>showCapsule(dialog)
    $('capsuleTab').addEventListener('click',()=>showCapsule($('capsulePane')))
    openStudioCapsule=()=>showCapsule($('studioCapsule'))
    if(!player.plasma)capsuleView.drag(rail,()=>({travel:rail.clientWidth-$('pill').offsetWidth,position:display.position}),
      position=>change({position,align:'free'}))
    // Sample the music bus only while a visible face needs a live spectrum.
    let hostVisible=false,previewVisible=false,meter,timer
    function sendSignal(){
      const progress=audio.duration>0?Math.max(0,Math.min(1,audio.currentTime/audio.duration)):0
      const bins=meter?.read()
      // Remote previews bypass Web Audio. Indicate playback without routing them through a silent analyser.
      const levels=bins?capsuleView.bands(bins):!audio.paused&&!surface.saving()&&capsuleView.needsMeter(display)
        ?Array.from({length:19},(_,i)=>Math.round(140+95*Math.sin(i*1.6+audio.currentTime*6))):null
      if(previewVisible)capsuleView.signal(progress,levels)
      if(hostVisible)player.capsuleSignal(progress,levels)
    }
    function refreshSignal(){
      const active=previewVisible||hostVisible
      const wantMeter=active&&capsuleView.needsMeter(display)&&!audio.paused&&!surface.saving()
      if(wantMeter&&meter){sendSignal();return}
      clearInterval(timer)
      timer=null
      meter?.close()
      meter=null
      if(!active)return
      if(wantMeter){
        try{meter=audio.spectrum()}catch{}
        if(meter)timer=setInterval(sendSignal,80)
      }
      sendSignal()
    }
    new ResizeObserver(()=>{
      previewVisible=rail.offsetWidth>0&&!surface.hidden()
      if(previewVisible)syncSample()
      refreshSignal()
    }).observe(rail)
    window.addEventListener('wave-visibility',()=>{previewVisible=rail.offsetWidth>0&&!surface.hidden();refreshSignal()})
    window.addEventListener('capsule-visible',e=>{hostVisible=e.detail;refreshSignal()})
    window.addEventListener('wave-appearance',refreshSignal)
    for(const name of ['playing','pause','ended','emptied'])audio.addEventListener(name,refreshSignal)
    for(const name of ['timeupdate','seeked','durationchange'])audio.addEventListener(name,()=>{
      if((previewVisible||hostVisible)&&(display.parts?.wave==='progress'||(!meter&&capsuleView.needsMeter(display)&&!audio.paused&&!surface.saving())))sendSignal()
    })
    for(const button of finishes)button.onclick=()=>change({finish:button.dataset.finish})
    window.addEventListener('wave-look',()=>{
      if(display.finish==='auto'){publishCapsule();renderCapsule()}
    })
    publishCapsule()
  }
  const studioTabs=['studioPlayer','studioMini','studioBar']
  function studioTab(id){
    for(const key of studioTabs){
      const b=$(key),selected=key===id
      b.classList.toggle('active',selected)
      b.setAttribute('aria-pressed',String(selected))
      $(b.getAttribute('aria-controls')).hidden=!selected
    }
    if(id==='studioBar')openStudioCapsule?.()
  }
  for(const key of studioTabs)$(key).onclick=()=>studioTab(key)
  $('studio').addEventListener('close',()=>studioTab('studioPlayer'))
  studioTab('studioPlayer')
  let editing=null,failed=[],revision=0
  $('lang').value=language()
  $('global').checked=localStorage.global!=='false'
  let held='',typing=false,requested={}
  $('globalTyping').checked=localStorage.globalTyping==='true'
  $('mediaKeys').checked=localStorage.mediaKeys!=='false'
  const testing=()=>$('mediaHelp').open&&$('preferences').open&&!$('keyPane').hidden
  const reserved=combo=>$('mediaKeys').checked&&shortcuts.systemKey(combo)
  const conflict=(combo,id)=>reserved(combo)&&shortcuts.conflict(combo,id)
  const hint='Нажмите кнопку и любую клавишу. Повторный клик отменяет ввод. × снимает назначение.'
  function eligible(combo){
    return !reserved(combo)&&shortcuts.valid(combo)&&(!shortcuts.typing(combo)||$('globalTyping').checked)
  }
  function draw(){
    $('keyList').replaceChildren()
    $('typingRow').hidden=!$('global').checked||!Object.values(bindings).some(shortcuts.typing)
    $('typingWarning').hidden=$('typingRow').hidden||!$('globalTyping').checked
    $('reservedWarning').hidden=!Object.keys(names).some(id=>conflict(bindings[id],id))
    $('keyHint').textContent=tr(editing?'Нажмите сочетание':failed.length?'Клавиши уже заняты':hint)
    for(const [id,title] of Object.entries(names)){
      const row=tag('div'),button=tag('button',editing===id?'…':shortcuts.format(bindings[id]))
      button.dataset.key=id
      button.classList.toggle('recording',editing===id)
      button.classList.toggle('failed',failed.includes(id))
      button.title=tr(failed.includes(id)?'Клавиши уже заняты':'Нажмите сочетание')
      button.onclick=()=>{
        $('mediaHelp').open=false
        editing=editing===id?null:id
        apply()
      }
      const clear=tag('button','×','clearKey')
      clear.title=tr('Снять назначение')+' · '+tr(title)
      clear.setAttribute('aria-label',clear.title)
      clear.disabled=!bindings[id]
      clear.onclick=()=>{bindings[id]='';editing=null;apply()}
      const label=tag('span',tr(title))
      if(conflict(bindings[id],id)){
        label.append(tag('small',tr('Отключено')))
      }else if(bindings[id]&&!reserved(bindings[id])&&$('global').checked&&(!eligible(bindings[id])||failed.includes(id))){
        label.append(tag('small',tr('В плеере')))
      }
      row.append(label,button,clear)
      $('keyList').append(row)
    }
  }
  async function apply(change){
    const token=++revision
    $('miniPass').disabled=true
    held=''
    localStorage.globalTyping=$('globalTyping').checked
    if(!change)localStorage.keys=JSON.stringify(bindings)
    localStorage.global=$('global').checked
    draw()
    requested=$('global').checked&&!editing&&!typing&&!testing()?
      Object.fromEntries(Object.entries(bindings).filter(([id,key])=>names[id]&&eligible(key))):{}
    const result=await player.setup(language(),requested).catch(()=>Object.keys(requested))
    if(token===revision){
      if(change&&result.includes(change.id)){
        bindings[change.id]=change.previous
        const restore=apply()
        const restoring=revision
        await restore
        if(restoring===revision)$('keyHint').textContent=tr('Сочетание занято. Прежняя настройка сохранена.')
        return
      }
      if(change)localStorage.keys=JSON.stringify(bindings)
      failed=result
      draw()
      drawRecovery()
      if(failed.length&&!$('preferences').open)toast(tr('Клавиши уже заняты')+' · '+failed.map(id=>bindings[id]).join(', '))
    }
  }
  $('lang').onchange=()=>{
    editing=null
    localStorage.lang=$('lang').value
    setLanguage(localStorage.lang)
    drawAudio()
    segment.redraw()
    drawDiscord()
    scrobbler.draw()
    drawUpdate()
    drawSound()
    account.updateMenu()
    themes.translate()
    onlineSearch?.translate?.()
    hitPlayer?.translate?.()
    updateMini()
    tournaments.options()
    sortLibrary()
    caption()
    render(true)
    guide.sync()
    queuePanel.draw()
    apply()
  }
  const initial={pinned:false,fullscreen:false,auto:true,delay:1.6,text:true,position:'bottom-center',opacity:80,width:420,alpha:100}
  let mini={...initial}
  try{Object.assign(mini,JSON.parse(localStorage.miniDisplay||'{}'))}catch{}
  for(const key of ['width','alpha','delay','opacity']){
    const input=$('mini'+key[0].toUpperCase()+key.slice(1))
    input.value=Number.isFinite(mini[key])?mini[key]:initial[key]
    mini[key]=input.valueAsNumber
  }
  function drawRecovery(){
    const key=requested.full
    const safe=!!key&&!failed.includes('full')&&!shortcuts.systemKey(key)
    $('miniPass').disabled=!safe
    $('miniKeys').hidden=safe
    $('miniRecovery').textContent=safe?
      tr('Чтобы вернуть управление, нажмите {key} или выберите «Вернуть управление» в меню значка плеера.').replace('{key}',shortcuts.format(key)):
      tr('Для выхода нужна доступная глобальная клавиша «Библиотека».')
  }
  player.miniSupport().then(support=>{
    $('miniFullscreen').closest('label').hidden=!support.fullscreen
    $('miniAlpha').closest('label').hidden=!support.alpha
    $('miniClickDetails').hidden=!support.pass
    $('miniResetPosition').hidden=$('miniPin').hidden=$('miniPinned').closest('label').hidden=!support.position
    $('miniCompositor').hidden=support.position
    if(!support.position){
      document.addEventListener('pointerenter',()=>player.miniInside(true))
      document.addEventListener('pointerleave',()=>player.miniInside(false))
    }
  })
  function updateMini(action){
    $('miniFullscreen').checked=mini.fullscreen===true
    $('miniPinned').checked=mini.pinned
    $('miniPin').setAttribute('aria-pressed',String(mini.pinned))
    $('miniAuto').checked=mini.auto
    $('miniText').checked=mini.text
    $('miniDelay').value=mini.delay
    $('miniOpacity').value=mini.opacity
    $('miniPosition').value=mini.position
    for(const key of ['width','alpha']){
      const input=$('mini'+key[0].toUpperCase()+key.slice(1))
      input.value=mini[key]
      input.style.setProperty('--progress',100*(mini[key]-input.min)/(input.max-input.min)+'%')
    }
    $('widthValue').textContent=mini.width+' px'
    $('alphaValue').textContent=mini.alpha+'%'
    $('miniSample').style.width=100*mini.width/588+'%'
    $('miniSample').style.opacity=player.platform==='linux'?1:mini.alpha/100
    $('miniDelay').disabled=!mini.auto
    $('miniText').disabled=!mini.auto
    $('miniOpacity').disabled=$('miniPosition').disabled=!mini.auto||!mini.text
    $('delayValue').textContent=new Intl.NumberFormat(language(),{style:'unit',unit:'second',unitDisplay:'short',maximumFractionDigits:1}).format(mini.delay)
    $('opacityValue').textContent=mini.opacity+'%'
    $('miniDelay').style.setProperty('--progress',mini.delay*10+'%')
    $('miniOpacity').style.setProperty('--progress',mini.opacity+'%')
    document.documentElement.style.setProperty('--mini-opacity',mini.auto&&mini.text?mini.opacity/100:0)
    document.documentElement.dataset.caption=mini.position
    player.miniDelay(mini.auto?Math.round(mini.delay*1000):-1,mini.pinned,mini.width,mini.alpha,action,mini.fullscreen===true)
    localStorage.miniDisplay=JSON.stringify(mini)
  }
  for(const field of Object.keys(initial)){
    const input=$('mini'+field[0].toUpperCase()+field.slice(1))
    input.oninput=()=>{
      mini[field]=input.type==='checkbox'?input.checked:input.type==='range'?input.valueAsNumber:input.value
      updateMini()
    }
  }
  $('miniDefaults').onclick=()=>{mini={...initial};updateMini('reset')}
  let resetNotice
  $('miniResetPosition').onclick=()=>{
    updateMini('reset')
    clearTimeout(resetNotice)
    $('miniResetPosition').textContent=tr('Положение сброшено')
    resetNotice=setTimeout(()=>$('miniResetPosition').textContent=tr('Сбросить положение'),1500)
  }
  $('miniClickDetails').ontoggle=()=>{
    if($('miniClickDetails').open)$('miniClickDetails').scrollIntoView({block:'nearest'})
  }
  $('miniOpen').onclick=()=>{$('preferences').close();player.window('mini')}
  $('miniKeys').onclick=()=>{$('keyTab').click();$('global').focus()}
  $('miniPass').onclick=async()=>{
    const key=requested.full
    $('miniPass').disabled=true
    const opened=await player.miniPass(key).catch(()=>false)
    if(opened)$('preferences').close()
    else $('miniRecovery').textContent=tr('Не удалось включить сквозные клики. Проверьте сочетание для библиотеки.')
    if(!opened)$('miniKeys').hidden=false
    else drawRecovery()
  }
  for(const grip of document.querySelectorAll('.miniGrip')){
    let start,frame
    grip.onpointerdown=e=>{
      if(e.button!==0||!e.isPrimary)return
      e.preventDefault()
      grip.setPointerCapture(e.pointerId)
      start={x:e.screenX,w:window.innerWidth}
    }
    grip.onlostpointercapture=()=>{start=null}
    grip.onpointermove=e=>{
      if(!start||!grip.hasPointerCapture(e.pointerId))return
      const sign=grip.dataset.edge==='right'?1:-1
      const w=Math.round(start.w+(e.screenX-start.x)*sign)
      const next=Math.max(360,Math.min(w,588))
      if(next===mini.width)return
      mini.width=next
      frame??=requestAnimationFrame(()=>{
        frame=null
        updateMini(grip.dataset.edge)
      })
    }
  }
  $('miniPin').onclick=()=>{mini.pinned=!mini.pinned;updateMini()}
  updateMini()
  const bands=sound.frequencies.map((hz,i)=>{
    const column=tag('div'),input=tag('input'),value=tag('output')
    input.type='range'
    input.id='band'+i
    input.min=-9
    input.max=9
    input.setAttribute('aria-label',hz+' Hz')
    input.setAttribute('aria-orientation','vertical')
    value.htmlFor.add(input.id)
    column.append(value,input,tag('span',hz>=1000?hz/1000+'k':hz))
    $('bands').append(column)
    input.oninput=()=>{
      const custom=bands.map(b=>b.input.valueAsNumber)
      changeAudio({custom,preset:'custom'})
    }
    return {input,value}
  })
  function drawAudio(){
    const {fade,normalize,eq,custom,preset}=audio.prefs
    const seconds=new Intl.NumberFormat(language(),{style:'unit',unit:'second',unitDisplay:'short',maximumFractionDigits:1})
    $('fadeTime').value=fade
    paint($('fadeTime'))
    $('fadeValue').textContent=fade?seconds.format(fade):tr('Выкл.')
    $('fadeTime').setAttribute('aria-valuetext',$('fadeValue').textContent)
    $('fadeMax').textContent=seconds.format(12)
    $('normalize').checked=normalize
    $('eqEnabled').checked=eq
    $('equalizer').hidden=!eq
    $('eqPreset').value=preset
    const values=sound.presets[preset]||custom
    bands.forEach(({input,value},i)=>{
      const db=values[i]
      input.value=db
      value.textContent=(db>0?'+':'')+db
      input.setAttribute('aria-valuetext',db+' dB')
      input.title=sound.frequencies[i]+' Hz · '+value.textContent+' dB'
      input.style.setProperty('--pos',(db+9)/18*100+'%')
    })
  }
  function changeAudio(update){
    audio.configure(update)
    drawAudio()
  }
  $('fadeTime').oninput=()=>changeAudio({fade:$('fadeTime').valueAsNumber})
  $('normalize').onchange=()=>changeAudio({normalize:$('normalize').checked})
  $('eqEnabled').onchange=()=>changeAudio({eq:$('eqEnabled').checked})
  $('eqPreset').onchange=()=>changeAudio({preset:$('eqPreset').value})
  $('eqReset').onclick=()=>changeAudio({preset:'flat',custom:sound.presets.flat})
  drawAudio()
  const panes=['look','audio','mini','capsule','key','update']
  const prefs=$('preferences'),query=$('settingQuery'),matches=$('settingMatches')
  const help=$('playerHelp')
  $('helpOpen').onclick=()=>help.showModal()
  $('discordHelp').onclick=()=>{
    const instructions=$('discordInstructions')
    for(const entry of help.querySelectorAll('details'))entry.open=entry===instructions
    help.showModal()
    instructions.querySelector('summary').focus()
    instructions.scrollIntoView({block:'nearest'})
  }
  $('guideReplay').onclick=()=>{help.close();prefs.close();guide.start()}
  $('helpLibrary').onclick=()=>{help.close();$('librarySettings').click()}
  $('helpDiscord').onclick=()=>{help.close();reveal('look','discord')}
  $('helpUpdates').onclick=()=>{help.close();reveal('update','autoUpdates')}
  $('helpPrivacy').onclick=()=>$('privacy').showModal()
  let highlighted,flashTimer
  function clearSearch(){
    query.value=''
    matches.hidden=true
    matches.replaceChildren()
    prefs.style.removeProperty('height')
    highlighted?.classList.remove('settingFound')
    clearTimeout(flashTimer)
  }
  function tab(name){
    clearSearch()
    if(name!=='key')$('mediaHelp').open=false
    if(name!=='mini')$('miniClickDetails').open=false
    $('preferences').scrollTop=0
    for(const id of panes){
      $(id+'Tab').classList.toggle('active',name===id)
      $(id+'Pane').hidden=name!==id
    }
    if(editing){editing=null;apply()}
  }
  for(const name of panes)$(name+'Tab').onclick=()=>tab(name)
  $('preferences').onclose=()=>tab('look')
  $('miniSettings').onclick=()=>{
    if(innerWidth<=600)player.window('full')
    tab('mini')
    if(!prefs.open)prefs.showModal()
  }
  // Use the same names as the visible controls, and accept searches in all
  // three languages even when the interface uses a different one.
  async function manageApi(action,data){
    $('apiIssue').disabled=true
    $('apiNotice').textContent=''
    try{
      const grants=await player.localApi(action,data)
      $('apiGrants').replaceChildren(...grants.map(grant=>{
        const row=document.createElement('div'),button=document.createElement('button')
        row.textContent=grant.name+' · '+tr(grant.control?'Чтение и управление':'Только чтение')
        button.type='button'
        button.textContent=tr('Отозвать ключ')
        button.onclick=()=>manageApi('revoke',grant.id)
        row.append(button)
        return row
      }))
      if(action==='issue'){
        $('apiName').value=''
        $('apiControl').checked=false
        $('apiNotice').textContent=tr('Ключ скопирован')
      }
    }catch{$('apiNotice').textContent=tr('Не удалось обновить доступ')}
    finally{$('apiIssue').disabled=false}
  }
  $('localApi').ontoggle=()=>{if($('localApi').open)manageApi('list')}
  $('apiIssue').onclick=()=>{
    const name=$('apiName').value.trim()
    if(!name)return $('apiName').focus()
    manageApi('issue',{name,control:$('apiControl').checked})
  }
  $('supportAuthor').onclick=()=>player.window('support-'+language())
  const places={
    look:[
      ['lang','Язык','english русский 日本語 简体中文'],
      ['helpOpen','Справка','обучение подсказки помощь guide tour help getting started 使い方 チュートリアル'],
      ['librarySettings','Папки и названия треков','stable lazer maps songs источники карты библиотека метаданные оригинал sources metadata library ライブラリ'],
      ['discord','Показывать трек в Discord','presence activity активность дискорд подключения connections 連携'],
      ['localApi','Локальный API','plugins modules виджеты плагины websocket'],
      ['supportAuthor','Поддержать автора','supporter donate поддержка донат'],
      ['lastButton','Last.fm','lastfm scrobble scrobbling скробблинг подключения 連携'],
      ['capsuleOpen','Плеер на панели задач','капсула цвет размер темы положение capsule taskbar color position size themes'],
      ['cursorOpen','Курсор osu!wave','skin trail скин след マウス'],
      ['startup','Запускать при входе в систему','автозапуск вход пуск startup automatic launch login mini capsule 起動'],
      ['transferOpen','Перенос данных','экспорт импорт копия восстановление backup data restore transfer import export バックアップ'],
      ['powerSave','Энергосбережение','экономия батареи анимации power saver battery energy animations 省電力'],
      ['animations','Анимации интерфейса','анимация переходы плавность motion transition animations'],
      ['liveWave','Живая волна','визуализатор спектр эквалайзер visualizer spectrum waveform ビジュアライザー'],
      ['spin','Вращение пластинки'],['grain','Зернистость'],['dots','Пиксельный фон']
    ],
    audio:[
      ['fadeTime','Плавный переход','cross fade кроссфейд'],['normalize','Выравнивать громкость треков','нормализация normalization'],
      ['hits','Хитсаунды карты','hit sounds hitsounds hitsample сложность громкость скин синхронизация только скин разница 1:1 volume sync difficulty skin 音 ヒットサウンド предпочитать карты prefer beatmap map 优先 谱面 自带 打击音效'],
      ['toneShift','Сдвиг тона','полутоны высота звука тональность semitones pitch shift transpose 半音'],
      ['drums','Ударные в Nightcore','nc найткор'],['eqEnabled','Эквалайзер','eq bass пресет бас']
    ],
    mini:[
      ['miniWidth','Ширина окна','размер size resize'],['miniAlpha','Непрозрачность окна','прозрачность transparency'],
      ['miniPinned','Поверх окон','закрепить pin'],['miniFullscreen','Скрывать в полноэкранных приложениях','игры games full screen'],
      ['miniAuto','Скрывать кнопки'],['miniDelay','Задержка'],['miniText','Название и исполнитель','подпись'],
      ['miniPosition','Положение'],['miniOpacity','Непрозрачность текста','подпись прозрачность transparency'],
      ['miniClickDetails','Сквозные клики','мышь click through mouse passthrough'],
      ['miniResetPosition','Сбросить положение']
    ],
    key:[
      ['global','Работают в фоне','hotkeys бинды'],['mediaKeys','Медиаклавиши и Fn','wooting media keys'],
      ['mediaHelp','Проверить клавиши','диагностика test fn'],['globalTyping','Клавиши ввода в фоне'],
      ...Object.entries(names).map(([id,label])=>['key:'+id,label])
    ],
    update:[['checkUpdate','Проверить','github версия version'],['autoUpdates','Проверять автоматически'],
      ['updateAlerts','Уведомлять о новых версиях','notifications уведомления']]
  }
  function target(id){
    return id.startsWith('key:')?$('keyList').querySelector('[data-key="'+id.slice(4)+'"]'):$(id)
  }
  function reveal(pane,id){
    tab(pane)
    if(id==='toneShift'){
      prefs.close()
      $('speedMenu').showPopover()
      drawTone()
      return $(id).focus()
    }
    if(['helpOpen','librarySettings','capsuleOpen','cursorOpen'].includes(id))return $(id).click()
    const node=target(id)
    if(!node)return
    if(id==='miniClickDetails')node.open=true
    const control=node.querySelector('summary')||node
    highlighted=node.closest('label')||node.labels?.[0]||node
    highlighted.classList.add('settingFound')
    if(control.disabled)$(pane+'Tab').focus()
    else control.focus({preventScroll:true})
    highlighted.scrollIntoView({block:'nearest'})
    flashTimer=setTimeout(()=>highlighted.classList.remove('settingFound'),1900)
  }
  const clean=text=>text.normalize('NFKC').toLowerCase().replace(/ё/g,'е').replace(/[-–·!]/g,' ')
  const words=key=>Object.values(translations.get(key)||{ru:key}).join(' ')
  query.onfocus=()=>{
    if(editing){editing=null;apply()}
    $('mediaHelp').open=false
  }
  query.oninput=()=>{
    const terms=clean(query.value).trim().split(/\s+/)
    if(!terms[0])return clearSearch()
    if(matches.hidden)prefs.style.height=prefs.offsetHeight+'px'
    matches.replaceChildren()
    matches.hidden=false
    prefs.scrollTop=0
    const found=[]
    for(const [pane,items] of Object.entries(places)){
      const section=$(pane+'Tab').textContent
      const title=Array.from(translations.values()).find(row=>row[language()]===section)
      const context=Object.values(title||{}).join(' ')
      for(const [id,key,extra=''] of items){
        const node=target(id)
        if(!node||node.closest('[hidden]:not(#'+pane+'Pane)'))continue
        const own=clean(words(key)+' '+extra)
        const appearance=pane==='look'&&['capsuleOpen','cursorOpen','powerSave','animations','liveWave','spin','grain','dots'].includes(id)
        const full=own+' '+clean(context+(appearance?' '+words('Оформление'):''))
        if(!terms.every(term=>full.includes(term)))continue
        const button=tag('button')
        button.dataset.setting=id
        button.append(tag('span',tr(key)),tag('small',section))
        button.onclick=()=>reveal(pane,id)
        // A search for "mini" should lead to the player settings before the
        // similarly named shortcut. Keep explicit shortcut searches intact.
        const bySection=terms.every(term=>clean(context).includes(term))
        found.push({button,score:bySection?terms.length+1:terms.filter(t=>own.includes(t)).length})
      }
    }
    for(const row of found.sort((a,b)=>b.score-a.score))matches.append(row.button)
    if(!found.length)matches.append(tag('p',tr('Настройки не найдены')))
    matches.scrollTop=0
  }
  prefs.addEventListener('keydown',e=>{
    if(e.isComposing||matches.hidden)return
    if(e.key==='Escape'){
      e.preventDefault()
      clearSearch()
      return query.focus()
    }
    if(e.target===query&&e.key==='Enter'){
      e.preventDefault()
      return matches.querySelector('button')?.click()
    }
    if(!['ArrowDown','ArrowUp'].includes(e.key))return
    e.preventDefault()
    const next=e.key==='ArrowDown'
    const button=e.target===query?matches.querySelector(next?'button':'button:last-child'):next?e.target.nextElementSibling:e.target.previousElementSibling
    if(button)button.focus()
    else if(!next)query.focus()
  })
  let release,checkState='',timer
  const startupToggle=$('startup'),startupView=$('startupView')
  if(!['win32','linux'].includes(player.platform))startupView.querySelector('[value=bar]').remove()
  let startupState
  function drawStartup(){
    if(!startupState?.supported)return
    const {enabled,view,error,pending}=startupState
    $('startupBlock').hidden=false
    startupToggle.checked=enabled
    startupView.value=view
    $('startupLayout').hidden=!enabled
    $('startupInfo').classList.toggle('warning',!!(pending||error))
    $('startupInfo').textContent=error?tr('Не удалось изменить автозапуск.'):
      pending?tr('Проверьте разрешение на автозапуск в настройках системы.'):enabled?tr('Музыка останется на паузе.'):''
  }
  async function startupAction(write=false){
    startupToggle.disabled=startupView.disabled=true
    try{startupState=write?await player.startup(startupToggle.checked,startupView.value):await player.startup()}
    catch{if(startupState)startupState.error=true}
    startupToggle.disabled=startupView.disabled=false
    drawStartup()
  }
  startupToggle.onchange=startupView.onchange=()=>startupAction(true)
  $('lang').addEventListener('change',()=>queueMicrotask(drawStartup))
  startupAction()
  const auto=$('autoUpdates')
  auto.checked=localStorage.autoUpdates!=='false'
  const alerts=$('updateAlerts')
  alerts.checked=localStorage.updateAlerts!=='false'
  alerts.disabled=!auto.checked
  alerts.onchange=()=>{localStorage.updateAlerts=alerts.checked}
  player.updates('version').then(v=>{$('installedVersion').textContent=v}).catch(()=>{})
  let installing=false
  player.listen((id,value)=>{
    if(id==='updateProgress'&&installing)$('updateStatus').textContent=tr('Загрузка…')+' '+value+'%'
  })
  function drawUpdate(){
    $('openRelease').textContent=tr(installing?'Отмена':release?.installable?'Обновить':'Открыть на GitHub')
    if(installing){$('checkUpdate').disabled=true;return}
    const show=!!release&&localStorage.dismissedUpdate!==release.revision
    const label=tr(release?.sameVersion?'Доступна новая сборка':'Доступно обновление')
    $('updateLabel').textContent=label
    $('updateNotice').hidden=!show
    $('newVersion').textContent=release?.tag||''
    $('checkUpdate').disabled=checkState==='checking'
    $('openRelease').disabled=checkState==='checking'
    $('updateStatus').textContent=checkState==='checking'?tr('Проверяем обновления…')
      :checkState==='unavailable'?tr('Не удалось проверить обновления. Попробуйте позже.')
      :release?label+' · '+release.tag
      :checkState==='current'?tr('У вас последняя версия'):''
    $('releaseDetails').hidden=!release
    if(!release)return
    const n=release.notes
    const lines=n[language()]||n.en||n.default||n.ru||n.ja||n.zh||[tr('Подробности на странице релиза.')]
    $('updateNotes').replaceChildren(...lines.map(line=>tag('li',line)))
  }
  function schedule(ms){
    clearTimeout(timer)
    if(auto.checked&&!surface.saving())timer=setTimeout(()=>check(true),ms)
  }
  async function check(automatic=false){
    if(installing||checkState==='checking')return
    checkState='checking'
    drawUpdate()
    const result=await player.updates('check').catch(()=>null)
    checkState=result?.status||'unavailable'
    if(checkState!=='available')release=null
    if(checkState==='available'&&(!automatic||auto.checked))release=result
    drawUpdate()
    schedule(6*60*60*1000)
    if(automatic&&auto.checked&&alerts.checked&&!surface.saving()&&result?.status==='available'&&
       result.revision&&result.revision!==localStorage.dismissedUpdate&&result.revision!==localStorage.lastUpdateAlert){
      if(await player.updates('notify',result.revision).catch(()=>false))localStorage.lastUpdateAlert=result.revision
    }
  }
  auto.onchange=()=>{
    localStorage.autoUpdates=auto.checked
    alerts.disabled=!auto.checked
    schedule(0)
  }
  $('checkUpdate').onclick=()=>check()
  $('reviewUpdate').onclick=()=>{tab('update');if(!$('preferences').open)$('preferences').showModal()}
  $('dismissUpdate').onclick=()=>{localStorage.dismissedUpdate=release.revision;drawUpdate()}
  $('openRelease').onclick=async()=>{
    if(installing)return player.updates('cancel')
    if(!release?.installable)return player.updates('open')
    installing=true
    drawUpdate()
    $('updateStatus').textContent=tr('Загрузка…')
    const result=await player.updates('install',release.revision).catch(()=>null)
    if(result==='restart')return
    installing=false
    drawUpdate()
    schedule(6*60*60*1000)
    if(result!=='cancelled')$('updateStatus').textContent=tr('Не удалось установить обновление. Попробуйте ещё раз.')
  }
  schedule(12000)
  window.addEventListener('wave-power',()=>schedule(12000))
  $('globalTyping').oninput=$('global').oninput=()=>{editing=null;apply()}
  $('resetKeys').onclick=()=>{
    editing=null
    $('globalTyping').checked=false
    $('mediaKeys').checked=true
    bindings={...shortcuts.defaults}
    $('mediaKeys').onchange()
  }
  const field=el=>el?.matches?.('input,textarea,select,[contenteditable="true"]')
  function syncTyping(){
    const next=!!document.activeElement?.matches('input:not([type=checkbox],[type=range]),textarea,[contenteditable="true"]')&&document.hasFocus()
    if(next!==typing){typing=next;apply()}
  }
  window.addEventListener('blur',()=>{held='';syncTyping()})
  for(const name of ['focusin','focusout','focus'])window.addEventListener(name,()=>queueMicrotask(syncTyping))
  function assign(combo){
    if(!combo){$('keyHint').textContent=tr('Клавиша недоступна');return}
    if(conflict(combo,editing)){
      $('keyHint').textContent=tr('Клавиша управляет системой. Выберите другую или отключите медиаклавиши.')
      return
    }
    if(Object.keys(bindings).some(id=>id!==editing&&bindings[id]===combo)){
      $('keyHint').textContent=tr('Клавиши уже заняты')
      return
    }
    const change={id:editing,previous:bindings[editing]}
    bindings[editing]=combo
    editing=null
    apply(change)
  }
  function invoke(id){
    if(id==='bar')player.window('toggleBar')
    else if(id==='mini'||id==='full')player.window(id)
    else if(Object.hasOwn(speeds,id))setSpeed(id)
    else $(id).click()
  }
  const assigned=combo=>Object.keys(names).find(id=>bindings[id]===combo)
  function showKey(combo){
    const id=assigned(combo)
    const label=reserved(combo)?tr('Системная команда'):id?tr(names[id]):''
    $('mediaTest').textContent=[shortcuts.format(combo),label].filter(Boolean).join('  ·  ')
  }
  handleMedia=shortcuts.mediaRouter((combo,fallback,action)=>{
    if(testing())return showKey(combo)
    if(editing)return assign(combo)
    if(roomSession?.following()&&$('mediaKeys').checked)return roomSession.control(action||(fallback==='play'?'playpause':fallback))
    const bound=reserved(combo)?null:assigned(combo)
    if(bound&&bound!=='play')return invoke(bound)
    if(!current||(!bound&&!$('mediaKeys').checked))return
    if(bound==='play'&&fallback!=='play')return invoke('play')
    if(action==='play'){if(audio.paused)start();return}
    if(action==='pause')return outputs.pause()
    if(fallback==='stop'){
      outputs.pause()
      if(audio.readyState)audio.currentTime=0
      return
    }
    invoke(fallback)
  })
  $('mediaHelp').ontoggle=()=>{
    if(testing()){
      editing=null
      $('mediaTest').textContent='…'
    }
    apply()
  }
  window.addEventListener('blur',()=>{if(testing())$('mediaHelp').open=false})
  $('mediaKeys').onchange=()=>{
    localStorage.mediaKeys=$('mediaKeys').checked
    shortcuts.connectSession(navigator.mediaSession,handleMedia,$('mediaKeys').checked)
    apply()
  }
  shortcuts.connectSession(navigator.mediaSession,handleMedia,$('mediaKeys').checked)
  window.addEventListener('wave-resume',()=>{
    handleMedia.reset()
    shortcuts.connectSession(navigator.mediaSession,handleMedia,$('mediaKeys').checked)
    apply()
  })
  function handle(event,combo){
    if(testing()){
      if(['Escape','Tab','Enter','Space'].includes(combo))return
      if(combo&&!event.repeat)showKey(combo)
      if(shortcuts.mediaKey(combo))event.preventDefault()
      return
    }
    if(shortcuts.mediaKey(combo)&&(editing||assigned(combo)||$('mediaKeys').checked)){
      event.preventDefault()
      event.stopImmediatePropagation()
      if(!event.repeat)handleMedia(combo,'keyboard')
      return
    }
    if(editing){
      event.preventDefault()
      event.stopImmediatePropagation()
      if(!event.repeat)assign(combo)
      return
    }
    if(!combo||reserved(combo)||field(event.target)||document.querySelector('dialog[open]'))return
    const id=assigned(combo)
    if(!id)return
    event.preventDefault()
    event.stopImmediatePropagation()
    if(event.repeat||(requested[id]&&!failed.includes(id)))return
    invoke(id)
  }
  window.addEventListener('keydown',event=>{
    if(event.isComposing||['Fn','FnLock'].includes(event.key))return
    if(!event.repeat)held=''
    if(shortcuts.modifier(event.code)){
      if(!event.repeat&&[event.ctrlKey,event.shiftKey,event.altKey,event.metaKey].filter(Boolean).length===1)held=event.code
      if(editing)event.preventDefault()
      return
    }
    handle(event,shortcuts.accelerator(event))
  },true)
  window.addEventListener('keyup',event=>{
    const single=held&&held===event.code
    held=''
    if(single)handle(event,event.code)
  },true)
  apply()
})()
