// Queue, transport, shortcuts and the playback clock stay in the normal desktop player.
;(()=>{
  if(!player.connect)return
  const dialog=$('phoneDialog')
  let saved=false,enabled=false,running=false,remote=false,polling=false,sending=false,seek=false,invite='',timer,syncTimer
  const failure=()=>tr('Не удалось подключиться. Проверьте сеть и библиотеку.')
  const api=(action,data)=>player.connect(action,data)
  function backup(){
    const {lists,favorites}=createTransfer(music,shortcuts,sound,capsuleView).pack(localStorage,all)
    const frequent=account.mixes().frequent.map(({title,artist,setId,mapId})=>({title,artist,setId,mapId}))
    return {order:all.filter(t=>t.audio?.startsWith('file:')).map(t=>t.audio),format:'osu-wave-data',version:1,lists:lists.map(({name,songs})=>({name,songs})),favorites,
      frequent:{name:tr('Часто слушаю'),songs:frequent}}
  }
  function playback(){
    return {audio:current?.audio,ms:audio.currentTime*1000||0,play:!audio.paused,rate:audio.playbackRate,
      volume:audio.muted?0:audio.volume,seek}
  }
  function mark(value){
    remote=!!value
    $('phoneOutput').classList.toggle('active',remote)
    $('phoneOutput').textContent=remote?'✓ osu!wave Connect':'osu!wave Connect'
  }
  let peerStop,peerState=false,generation=0
  async function share(on){
    if(peerState===on)return
    peerState=on
    const request=++generation
    peerStop?.()
    peerStop=null
    if(!on)return
    const code=await api('peer')
    if(request!==generation)return
    if(typeof code!=='string'){peerState=false;return}
    peerStop=WavePeer.host(code,req=>api('peerRead',req).then(data=>data instanceof Uint8Array?data:null))
  }
  let mode='',allowed=0,scanned=false,cloudEnabled=false,changing=false,confirmation='',openId=0
  let lastState={},revision=0
  const message=key=>{ $('phoneStatus').textContent=key?tr(key):'' }
  function rules(open){
    $('qrRules').hidden=!open
    $('qrInfo').setAttribute('aria-expanded',String(open))
    if(open)$('qrRules').scrollIntoView({block:'nearest'})
  }
  $('qrInfo').onclick=()=>rules($('qrRules').hidden)
  function confirmAccess(action=''){
    confirmation=action
    $('phoneConfirm').hidden=!action
    if(action){
      $('phoneManage').hidden=true
      $('phoneConfirmYes').textContent=tr(action==='new'?'Заменить телефон':'Забыть телефон')
      $('phoneCancel').focus()
    }
  }
  function qr(state){
    const canvas=$('phoneQR')
    canvas.hidden=!state.qr
    document.querySelector('.connectArt').hidden=!canvas.hidden
    if(invite===state.link)return
    invite=state.link
    if(!state.qr){
      canvas.width=0
      return
    }
    const ctx=canvas.getContext('2d')
    // Keep every module aligned with physical pixels, including at 125% scaling.
    const modules=state.qr.length+8,scale=Math.max(1,Math.floor(244*devicePixelRatio/modules))
    canvas.width=canvas.height=modules*scale
    canvas.style.width=canvas.width/devicePixelRatio+'px'
    ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle='black'
    state.qr.forEach((row,y)=>row.forEach((v,x)=>{if(v)ctx.fillRect((x+4)*scale,(y+4)*scale,scale,scale)}))
  }
  function stage(s){
    if(s.peer)return 'approve'
    if(s.connected&&!s.recent)return 'idle'
    if(s.connected)return s.remote?'remote':s.online?'controls':'connected'
    if(s.remembered)return 'paired'
    if(s.host)return s.expiresAt?'invite':'expired'
    if(!scanned)return 'checking'
    if(!allowed)return 'empty'
    if(saved)return 'saved'
    if(!$('phoneNetwork').value)return 'network'
    return 'setup'
  }
  const lanText=(ru,en,ja,zh)=>language()==='ru'?ru:language()==='ja'?ja:language()==='zh'?zh:en
  $('lanAllow').onclick=async()=>{
    $('lanAllow').disabled=true
    try{await api(['unchecked','unknown'].includes(lastState.lan?.home)?'inspectLan':'allowLan',{language:language(),remove:lastState.lan?.home==='saved'})}
    finally{await act('state')}
  }
  $('lanRemember').onclick=async()=>{
    $('lanRemember').disabled=true
    try{await api('rememberLan',{language:language()})}
    finally{await act('state')}
  }
  function lanHelp({host,port,lan},step){
    const remember=$('lanRemember')
    remember.hidden=!lan?.grant
    $('lanResult').hidden=remember.hidden||!lan?.grantError
    if(!remember.hidden){
      remember.disabled=!!lan.asking
      remember.textContent=(lan.grant?lanText('Удалить правило','Remove firewall rule','ルールを削除','删除防火墙规则'):
        lanText('Разрешать всегда','Always allow','常に許可','始终允许'))+' · '+lan.device
      $('lanResult').textContent=lanText('Проверьте правила firewalld. Изменения могли примениться частично.','Check firewalld. Changes may be incomplete.','firewalld の設定を確認してください。','请检查 firewalld 规则，更改可能只生效了一部分。')
    }
    const show=lan?.subnet&&step!=='approve'&&!!lan.home
    $('lanAccess').hidden=!show
    if(show){
      const on=lan.home==='saved'
      $('lanAllow').disabled=!!lan.asking
      $('lanAllow').classList.toggle('connectPrimary',!on)
      $('lanAllow').textContent=lan.asking?lanText('Ожидание подтверждения…','Waiting for approval…','承認待ち…','正在等待确认…'):
        ['unchecked','unknown'].includes(lan.home)?lanText('Проверить firewalld','Check firewalld','firewalld を確認','检查 firewalld'):
        on?lanText('Удалить правило сети','Remove network rule','ネットワークルールを削除','删除网络规则'):
        lanText('Разрешить в домашней сети','Allow on home network','ホームネットワークで許可','允许在家庭网络中访问')
      $('lanStatus').textContent=(on?lanText('Постоянный доступ','Always allowed','常に許可','始终允许'):
        lan.home==='unchecked'?lanText('Только если нет связи · система может запросить пароль','Only if connection fails · Linux may request your password','接続できない場合のみ · パスワードを求められることがあります','仅在无法连接时使用 · Linux 可能会要求输入密码'):
        lan.home==='partial'?lanText('Правило сохранено частично. Повторите настройку','Incomplete rule. Retry setup','設定を再試行','规则保存不完整，请重新设置'):
        lan.home==='unknown'||lan.failed?lanText('Проверьте firewalld','Check firewalld','firewalld を確認','请检查 firewalld'):
        lanText('Для всех устройств домашней сети','For all devices on your trusted LAN','信頼できるネットワーク内の全端末','适用于受信任局域网中的所有设备'))+' · '+lan.subnet+' · TCP '+port
    }
    const box=$('lanHelp')
    box.hidden=!lan||!['invite','paired','idle','expired'].includes(step)
    if(box.hidden){box.open=false;box.dataset.key='';return}
    const key=[host,port,lan.zone,language()].join('/')
    if(box.dataset.key!==key){
      box.dataset.key=key
      $('lanNote').textContent=host+':'+port+' · '+lanText('Проверьте, что оба устройства в одной сети и файрвол разрешает подключение с телефона.','Check that both devices share a network and the firewall allows the phone.','同じネットワークに接続し、ファイアウォールでスマホからの接続を許可してください。','请确认两台设备连接到同一网络，并且防火墙允许手机连接。')
    }
    $('lanTitle').textContent='TCP '+port+' · '+(lan.waiting?lanText('Нет входящих подключений','No incoming connections','接続がありません','没有传入连接'):lanText('Помощь с подключением','Connection help','接続ヘルプ','连接帮助'))
  }
  function draw(state){
    lastState=state
    phoneCatalog(state)
    running=!!state.host
    if(running)saved=!!state.remembered
    mark(state.remote)
    share(!!(state.remembered&&state.p2p))
    if(running&&!timer)timer=setInterval(tick,700)
    if(!running&&timer){clearInterval(timer);timer=null}
    const step=stage(state)
    const changed=step!==mode
    mode=step
    const badge=$('phoneConnect')
    if(state.recent||step==='approve'||step==='invite'){
      badge.dataset.state=remote?'remote':state.connected?'connected':step
    }else delete badge.dataset.state
    badge.title=tr(remote?'Звук на телефоне':state.recent?'Телефон подключён':step==='approve'?'Введите код с телефона':'Подключить телефон')
    if(!dialog.open)return
    if(changed){
      message('')
      confirmAccess()
      $('phoneCode').value=''
      $('phoneAllow').disabled=true
      $('phoneInternet').open=false
      document.querySelector('.connectBody').scrollTop=0
    }
    const pages={
      checking:['Проверяем библиотеку','Дождитесь окончания поиска карт.'],
      empty:['Добавьте музыку на ПК','Откройте папку osu!stable или osu!lazer с установленными картами. Превью по ссылке передать нельзя.'],
      network:['Нет локальной сети','Подключите компьютер и телефон к одному роутеру и повторите проверку.'],
      saved:['Телефон сохранён','Вернитесь в сеть, где вы связывали устройства. Затем откройте «С ПК» на телефоне.'],
      setup:['Музыка с ПК на телефоне','Аккаунт синхронизирует список песен. QR по Wi-Fi позволяет слушать музыку в обе стороны и сохранять треки с ПК на телефоне.'],
      invite:['Отсканируйте QR-код','В osu!wave на телефоне нажмите «Сканировать QR-код» или откройте «С ПК» → «Подключиться по QR». Затем введите здесь шесть цифр с телефона.'],
      approve:['Введите код с телефона','Сверьте отпечаток на обоих экранах. Если он совпадает, введите шесть цифр с телефона.'],
      expired:['Нужен новый QR-код','Приглашение истекло или запрос отклонён. Создайте новый код и отсканируйте его ещё раз.'],
      idle:['Нет ответа от телефона','Откройте «С ПК» на телефоне. Если соединение прервалось, отключите сеанс на телефоне и подключитесь снова.'],
      paired:['Телефон привязан','Откройте «С ПК» на телефоне и выберите свой компьютер. Для доступа к библиотеке оставьте плеер открытым.'],
      connected:['Телефон подключён','Выбирайте треки на телефоне. Чтобы передать звук с компьютера, включите «Управление с ПК» на телефоне.'],
      controls:['Телефон готов','Включите локальный трек на скорости 1×. Очередь и управление останутся на компьютере.'],
      remote:['Звук на телефоне','Управляйте музыкой на компьютере. При потере связи звук вернётся на ПК.']
    }
    const [title,copy]=pages[step]
    if(changed)$('phoneHeading').textContent=tr(title)
    if(changed)$('phoneIntro').textContent=tr(copy)
    const left=Math.max(0,Math.ceil((state.expiresAt-Date.now())/1000))
    $('phoneInfo').textContent=step==='invite'||step==='approve'
      ? tr('Осталось')+' · '+Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
      : !scanned?'osu!wave':tr('Доступно треков')+' · '+(state.count??allowed).toLocaleString(language())
    $('phoneSetup').hidden=step!=='setup'
    $('phoneMissing').hidden=!['empty','network','checking'].includes(step)
    $('phoneFolders').hidden=step!=='empty'
    $('phoneRetry').hidden=step==='checking'
    $('phoneSaved').hidden=running||!saved
    $('phoneRestore').disabled=!allowed
    $('phoneInternet').hidden=step!=='setup'
    $('phoneSession').hidden=!running
    lanHelp(state,step)
    $('phoneInvite').hidden=step!=='invite'
    $('phoneNearbyHint').hidden=!state.nearby
    $('phoneCopy').hidden=!state.link
    $('phoneApprove').hidden=step!=='approve'
    $('phoneManage').hidden=step==='approve'||!!confirmation
    $('phonePeer').textContent=state.peer?state.check+'  ·  '+state.peer:''
    $('phoneLinked').hidden=!state.connected&&!state.remembered
    $('phoneSharing').hidden=!state.remembered
    $('phoneShare').checked=!!state.p2p
    $('phoneRoute').hidden=!state.online&&!remote
    $('phoneRoute').textContent=tr(remote?'Вернуть звук на ПК':'Звук на телефоне')
    $('phoneSync').hidden=!state.recent
    $('phoneNew').classList.toggle('connectPrimary',step==='expired')
    $('phoneOff').textContent=tr(state.remembered?'Отключить и забыть':state.connected?'Отключить':'Отмена')
    qr(state)
    if(changed&&step==='approve')$('phoneCode').focus()
    if(step==='invite'&&!state.qr)message('Скопируйте приглашение и вставьте его в Connect на телефоне.')
  }
  function report(error){
    const errors={
      library:'Проверьте папки osu! и дождитесь окончания поиска карт.',
      address:'Сеть изменилась. Выберите доступную сеть в настройках подключения.',
      endpoint:'Проверьте внешний адрес и TCP-порт.',
      account:'Войдите в тот же аккаунт osu!, что и при привязке.',
      expired:'Срок привязки истёк. Забудьте телефон и подключите его заново.',
      storage:'На этом ПК доступен только один сеанс.'
    }
    $('phoneStatus').textContent=errors[error]?tr(errors[error]):failure()
  }
  async function act(action,payload){
    if(changing)return
    const read=action==='state'||action==='summary'
    const id=++revision
    if(!read)changing=true
    try{
      const state=await api(action,payload)
      if(id!==revision)return
      if(!state||state.error){report(state?.error);return}
      if(action==='route'&&!state.remote){
        message('Выберите локальный трек и скорость 1×.')
        return
      }
      if(action==='stop')saved=false
      if(action!=='summary'||!dialog.open)draw(state)
      if(action==='answer'&&!state.connected&&payload.code!=='no')message('Код не подошёл или время истекло.')
      if(action==='refresh'&&payload.manual)message('Каталог обновлён')
      if(action==='new')message('')
      if(action==='restore'&&!running)report()
      return state
    }catch{report()}
    finally{if(!read)changing=false}
  }
  async function heartbeat(){
    if(!remote||sending)return
    sending=true
    const state=playback()
    seek=false
    try{
      const result=await api('heartbeat',state)
      if(!result?.remote&&remote){mark(false);toast(tr('Звук возвращён на ПК'))}
    }finally{sending=false}
  }
  async function cloudState(){
    if(!cloudEnabled)return
    const state=await api('cloud')
    $('phoneCloud').hidden=!state
    $('cloudDelete').hidden=!state||state==='login'
    const notes={
      empty:'Нет установленных карт для синхронизации.',
      login:'Для облачной библиотеки войдите через osu! заново на обоих устройствах.',
      cooldown:'Лимит запросов. Синхронизация продолжится автоматически.',
      offline:'Синхронизация недоступна. Можно использовать QR.',
      limit:'Список слишком большой. Используйте QR.'
    }
    $('cloudState').textContent=state?notes[state]?tr(notes[state]):tr('Библиотека телефона')+' · '+state:''
  }
  $('cloudDelete').onclick=async()=>{
    if(!confirm(tr('Удалить облачный список и остановить синхронизацию до следующего входа?')))return
    if(await api('cloud-remove'))await cloudState()
    else $('cloudState').textContent=failure()
  }
  async function tick(){
    if(polling)return
    polling=true
    try{
      await heartbeat()
      await act(dialog.open?'state':'summary')
    }catch{report()}
    finally{polling=false}
  }
  async function library(){
    const info=await api('library')
    allowed=info?.count||0
    scanned=!!info?.ready
  }
  let watch
  dialog.addEventListener('close',()=>{
    openId++
    clearInterval(watch)
    rules(false)
    confirmAccess()
    $('phoneCode').value=''
    $('phoneCloud').open=false
    qr({})
  })
  async function open(){
    $('outputMenu').hidePopover?.()
    if(dialog.open)return
    const id=++openId
    mode=''
    message('')
    $('phoneStart').disabled=true
    try{
      const [options,identity,addresses]=await Promise.all([api('options'),player.identity('info'),api('addresses'),library()])
      if(id!==openId)return
      saved=options.saved
      $('phoneRemember').disabled=!options.secure
      $('phoneTemporary').hidden=options.secure
      $('phoneTemporary').textContent=tr('Хранилище ключей недоступно. После выхода потребуется новый QR-код.')
      if(!options.secure)$('phoneRemember').checked=false
      $('phoneRemember').onchange()
      $('phoneNearby').parentElement.hidden=!identity?.account?.id
      if(!identity?.account?.id)$('phoneNearby').checked=false
      const previous=$('phoneNetwork').value
      $('phoneNetwork').replaceChildren(...addresses.map(ip=>new Option(ip,ip)))
      if(addresses.includes(previous))$('phoneNetwork').value=previous
      dialog.showModal()
      await act('state')
      if(id!==openId)return
      if(!mode)draw(lastState)
      $('phoneStart').disabled=false
      if(cloudEnabled){
        cloudState()
        watch=setInterval(cloudState,3000)
      }
    }catch{if(!dialog.open)dialog.showModal();report()}
  }
  async function restore(){
    if(!enabled||running)return
    saved=(await api('options')).saved
    if(saved&&!running){
      await library()
      if(allowed&&!running)await act('restore',{backup:backup()})
    }
  }
  function sync(){
    if(!enabled)return
    clearTimeout(syncTimer)
    syncTimer=setTimeout(async()=>{
      if(changing){sync();return}
      try{
        if(cloudEnabled)api('cloud-sync',{...backup(),frequent:account.mixes().frequent.map(t=>t.audio)})
        if(dialog.open)await library()
        if(running)await act('refresh',{backup:backup()})
        else{
          await restore()
          if(dialog.open&&!running)await act('state')
        }
      }catch{report()}
    },500)
  }
  $('phoneShare').onchange=()=>act('sharing',{enabled:$('phoneShare').checked})
  $('phoneRemember').onchange=()=>{
    const remember=$('phoneRemember').checked
    $('phoneP2P').disabled=!remember
    if(!remember)$('phoneP2P').checked=false
    $('phoneDirect').hidden=!remember
  }
  $('phoneStart').onclick=async()=>{
    const remember=$('phoneRemember').checked
    const endpoint=remember?$('phoneHost').value.trim():''
    if(endpoint&&!$('phonePort').checkValidity()){
      $('phoneInternet').open=$('phoneDirect').open=true
      $('phonePort').reportValidity()
      return
    }
    $('phoneStart').disabled=true
    message('Создаём QR-код…')
    try{
      await act('start',{nearby:$('phoneNearby').checked,p2p:remember&&$('phoneP2P').checked,remember,remote:endpoint,
        port:+$('phonePort').value,host:$('phoneNetwork').value,rate:+$('phoneRate').value,backup:backup()})
    }catch{report()}
    finally{$('phoneStart').disabled=false}
  }
  $('phoneRetry').onclick=async()=>{
    if(!allowed&&!busy)await load('refresh')
    dialog.addEventListener('close',open,{once:true})
    dialog.close()
  }
  $('phoneFolders').onclick=()=>{
    dialog.close()
    $('preferences').close()
    $('settings').click()
  }
  $('phoneRestore').onclick=()=>restore().catch(()=>report())
  $('phoneForget').onclick=()=>confirmAccess('stop')
  $('phoneOff').onclick=()=>saved?confirmAccess('stop'):act('stop')
  $('phoneNew').onclick=()=>lastState.connected||saved?confirmAccess('new'):act('new')
  $('phoneCancel').onclick=()=>{confirmAccess();draw(lastState)}
  $('phoneConfirmYes').onclick=()=>{
    const action=confirmation
    confirmAccess()
    if(action)act(action)
  }
  $('phoneCopy').onclick=async()=>{
    if(invite)message(await api('copy')===true?'Приглашение скопировано':'Создайте новый QR-код.')
  }
  const input=$('phoneCode')
  input.oninput=()=>{
    input.value=input.value.replace(/\D/g,'').slice(0,6)
    $('phoneAllow').disabled=input.value.length!==6
  }
  input.onkeydown=e=>{
    if(e.key==='Enter'){e.preventDefault();$('phoneAllow').click()}
  }
  $('phoneAllow').onclick=()=>{
    if(!/^\d{6}$/.test(input.value))return
    act('answer',{code:input.value})
    input.value=''
    $('phoneAllow').disabled=true
  }
  $('phoneDeny').onclick=()=>act('answer',{code:'no'})
  $('phoneRoute').onclick=()=>act(remote?'local':'route',playback())
  $('phoneSync').onclick=()=>act('refresh',{backup:backup(),manual:true})
  window.addEventListener('connect-library',sync)
  $('outputs').addEventListener('click',()=>{if(remote)act('local')})
  for(const name of ['play','pause','seeked','volumechange','loadedmetadata','ratechange']){
    audio.addEventListener(name,()=>{
      if(name==='seeked')seek=true
      heartbeat()
    })
  }
  api('enabled').then(async ok=>{
    if(!ok)return
    enabled=true
    $('phoneLibrary').hidden=false
    cloudEnabled=!!(await api('features'))?.cloud
    $('cloudPrivacy').hidden=!cloudEnabled
    for(const id of ['phoneOutput','phoneSettings','phoneConnect']){$(id).hidden=false;$(id).onclick=open}
    sync()
  })
})()
