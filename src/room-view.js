// A listener has a temporary deck so that the host cannot edit the local
// queue, speed, per-track pitch, repeat mode or saved resume position.
roomSession=(()=>{
  const dialog=$('room'),status=$('roomStatus')
  let session,mode='',host=false,code='',live=false,held=false,guest,guestTone=0
  const roomName=()=>language()==='zh'?tr('Слушаете вместе'):'Listen Together'
  const roomLabel=()=>language()==='zh'?'一起听房间':'Listening Room'
  function translateRoom(){
    $('openRoom').title=$('roomHeading').textContent=$('roomPrivacyHeading').textContent=roomName()
    if(!live){
      $('roomBadge').textContent=roomLabel()
      $('roomBadge').title=roomName()
    }
  }
  $('lang').addEventListener('change',()=>queueMicrotask(translateRoom))
  translateRoom()
  let frame,received=0,local,lookup,library,sequence=0,cache,reading=false
  const hosting=()=>!!session&&host&&live
  const following=()=>!!session&&!host&&live
  let directState='off',receiver,heldPosition
  const guestPlaying=()=>following()&&(receiver?!!frame?.playing&&!held&&!receiver.muted:guest&&!guest.paused)
  function localState(){
    const rate=frame?.rate||1
    const speed=rate===1?'nm':rate===1.5?(frame.preserve?'dt':'nc'):rate===.75?(frame.preserve?'ht':'dc'):'custom'
    const remote=frame?.song?waveRoom.position(frame,performance.now()-received):0
    const position=local?guest.currentTime:held&&heldPosition?.key===lookup?heldPosition.time:remote
    return {key:lookup,track:local,song:frame?.song,playing:!!guestPlaying(),duration:frame?.duration,
      position,rate,speed,preserve:frame?.preserve,tone:frame?.tone}
  }
  function directChange(state,element){
    queueMicrotask(publishLocal)
    directState=state
    receiver=element
    if(state==='off'&&!host&&!local)lookup=undefined
    if(receiver){
      receiver.onpause=()=>{if(receiver===element&&following())control('pause')}
      const sink=outputs.state().selected
      if(sink)receiver.setSinkId(sink).then(volume,()=>control('pause'))
      volume()
    }
    updatePlayButton()
  }
  const invited=()=>session&&host&&mode==='waiting'&&discordToggle.checked&&$('roomDiscord').checked
  const invitation=()=>invited()?code:undefined
  const message=s=>{status.textContent=s?tr(s):''}
  const hide=(id,hidden)=>{$(id).hidden=hidden}
  const localSong=t=>t?.audio?.startsWith('file:')&&waveRoom.ref(t)
  let canChoose=false,partner=''
  function badge(song){
    const tag=$('roomBadge')
    const info=[tr(host?'Ведущий комнаты':'Гость комнаты'),partner,song?.title,
      !host&&canChoose?tr('Можно выбирать треки'):''].filter(Boolean).join(' · ')
    const text=live?tr('Слушаете вместе')+'  ·  '+info:roomLabel()
    if(tag.textContent!==text)tag.textContent=text
    tag.title=text
    tag.classList.toggle('live',live)
    $('openRoom').classList.toggle('inRoom',live)
  }
  function pick(song){
    const ref=waveRoom.ref(song)
    if(!ref)return toast(tr('Выберите скачанную карту с номером osu!'))
    if(!session?.pick(ref.setId,ref.mapId))return toast(tr('Выбор трека недоступен. Проверьте разрешение ведущего и версию плеера.'))
    held=false
    $('roomHold').textContent=tr('Пауза')
    toast(tr('Запрос отправлен ведущему'))
  }
  function skip(delta){
    if(!session?.skip(delta))toast(tr('Выбор трека недоступен. Проверьте разрешение ведущего и версию плеера.'))
  }
  let page=0,shared=[],rendered='',indexed,available
  function drawQueue(list){
    const tracks=lastResult?.tracks
    const playing=host?current:frame?.song
    const key=JSON.stringify([language(),host,canChoose,playing?.setId,playing?.mapId,list])
    if(key===rendered&&indexed===tracks)return
    rendered=key
    const songs=$('roomSongs')
    songs.replaceChildren()
    hide('roomQueue',!list)
    if(!list){page=0;indexed=available=undefined;return}
    if(!host&&(!available||indexed!==tracks)){
      available=new Set()
      indexed=tracks
      for(const t of tracks||[]){
        if(!t.audio?.startsWith('file:')||t.source==='превью'||journal.hidden(t))continue
        available.add(t.setId)
        for(const chart of t.charts||[])available.add(chart.setId)
      }
    }
    const {start,total,items}=list
    page=start/waveRoom.pageSize
    const end=start+items.length
    $('roomRange').textContent=(start+1)+'–'+end+' / '+total
    for(const id of ['roomPrev','roomMore'])hide(id,total<=waveRoom.pageSize)
    $('roomPrev').disabled=start===0
    $('roomMore').disabled=end===total
    songs.start=start+1
    songs.scrollTop=0
    for(const [i,t] of items.entries()){
      const row=tag('li'),meta=tag('div'),name=t.title||'#'+t.setId
      row.classList.toggle('playing',playing?.setId===t.setId&&(!t.mapId||playing.mapId===t.mapId))
      meta.title=[t.artist,name].filter(Boolean).join(' — ')
      meta.append(tag('b',name),tag('small',t.artist))
      const thumb=tag('img')
      thumb.className='roomThumb'
      thumb.alt=''
      thumb.loading='lazy'
      thumb.referrerPolicy='no-referrer'
      thumb.onerror=()=>thumb.hidden=true
      thumb.src=roomImage(t)
      row.append(tag('span',String(start+i+1)),thumb,meta)
      if(host||canChoose){
        const play=tag('button')
        play.innerHTML=icon('play')
        play.title=tr('Играть')+' · '+name
        play.setAttribute('aria-label',play.title)
        play.onclick=()=>host?chooseHost(t.setId,t.mapId,true):pick(t)
        row.append(play)
      }
      if(!host){
        if(available.has(t.setId))row.append(tag('span',tr('На диске')))
        else{
          const button=tag('button',tr('Скачать на osu!'))
          button.setAttribute('aria-label',button.textContent+' · '+meta.title)
          button.onclick=()=>player.map('set',t.setId)
          row.append(button)
        }
      }
      songs.append(row)
    }
  }
  function changePage(delta){
    if(!live)return
    if(host)drawQueue(waveRoom.page(shared,page+delta))
    else session.requestPage(page+delta)
  }
  $('roomPrev').onclick=()=>changePage(-1)
  $('roomMore').onclick=()=>changePage(1)
  function queueChanged(){
    if(hosting()){
      shared=lineup.roomTracks($('roomShareList').checked).filter(t=>!journal.hidden(t)).map(localSong).filter(Boolean)
      if(dialog.open)drawQueue(waveRoom.page(shared,page))
      notify()
    }else if(following()){
      indexed=undefined
      if(dialog.open)drawQueue(frame?.upcoming)
    }
  }
  function volume(){
    if(receiver){
      receiver.volume=audio.volume
      receiver.muted=audio.muted||held||!frame?.song||outputs.state().blocked||outputs.state().selected!==(receiver.sinkId||'')
    }
    if(guest){
      guest.volume=audio.volume
      guest.muted=audio.muted
    }
    $('roomVolume').value=audio.muted?0:Math.round(audio.volume*100)
    paint($('roomVolume'))
  }
  audio.addEventListener('volumechange',volume)
  $('roomVolume').oninput=()=>changeVolume($('roomVolume').value)
  function resetDeck(){
    ++sequence
    lookup=local=library=frame=undefined
    if(!guest)return
    guest.pause()
    guest.removeAttribute('src')
    guest.load()
  }
  function ensureDeck(){
    if(!guest){
      const element=()=>document.createElement('audio')
      guest=createDecks(element(),element,{waveSound:localStorage.waveSound},sound)
      guest.init({context:()=>outputs.effects(),changed:()=>{},unavailable:()=>message('Обработка звука недоступна'),
        pitch:()=>guestTone,level:surface.level,analyze:surface.analyze,next:()=>undefined,segment:()=>true})
      guest.addEventListener('loadedmetadata',align)
      for(const name of ['playing','pause','seeked','error'])guest.addEventListener(name,()=>publishLocal(name==='seeked'))
      guest.addEventListener('play',updatePlayButton)
      guest.addEventListener('pause',updatePlayButton)
      guest.addEventListener('error',()=>{if(following()&&guest.error)missing()})
    }
    guest.configure({...audio.prefs,fade:0})
    volume()
  }
  function control(action){
    if(!following()||action&&!['play','pause','stop','playpause'].includes(action))return
    queueMicrotask(publishLocal)
    const wasHeld=held
    held=action==='play'?false:action==='pause'||action==='stop'?true:!held
    if(held&&!wasHeld&&frame?.song)heldPosition={key:lookup,time:waveRoom.position(frame,performance.now()-received)}
    if(!held)heldPosition=undefined
    $('roomHold').textContent=tr(held?'Догнать':'Пауза')
    if(receiver){
      if(!held&&receiver.paused)receiver.play().catch(()=>control('pause'))
      volume()
      updatePlayButton()
      return message(held?'Вы на паузе':'Слушаете вместе')
    }
    if(held){guest.pause();message('Вы на паузе')}
    else align()
  }
  audio.addEventListener('output-interrupted',()=>{if(following())control('pause')})
  function missing(){
    guest.pause()
    local=undefined
    message('Нет этой записи. Ждём следующий трек.')
    hide('roomMap',!frame?.song)
  }
  let lastCorrection=-Infinity
  function align(){
    if(!following()||!frame?.song||!local||!guest.readyState||guest.error)return
    if(!Number.isFinite(guest.duration)||Math.abs(guest.duration-frame.duration)>.25)return missing()
    if(held)return
    const output=outputs.state()
    if(output.blocked||output.selected!==(guest.sinkId||'')){
      control('pause')
      message('Выберите доступный аудиовыход у громкости')
      return
    }
    const position=waveRoom.position(frame,performance.now()-received)
    guest.preservesPitch=frame.preserve
    if(guest.playbackRate!==frame.rate)guest.defaultPlaybackRate=guest.playbackRate=frame.rate
    if(guestTone!==frame.tone){guestTone=frame.tone;guest.refreshPitch()}
    if(!frame.playing||position>=guest.duration)guest.pause()
    const tolerance=frame.playing ? .2 : .04
    const drift=Math.abs(guest.currentTime-position)
    // Let the decoder settle after a seek instead of restarting it on every packet.
    const now=performance.now()
    if(drift>tolerance&&(!frame.playing||guest.paused||drift>1.25||now-lastCorrection>1800)){
      guest.currentTime=position
      lastCorrection=now
    }
    if(frame.playing&&position<guest.duration&&guest.paused){
      const id=sequence
      guest.play().catch(e=>{if(id===sequence&&following()&&e.name!=='AbortError')control('pause')})
    }
    message(frame.playing?'Слушаете вместе':'Ведущий на паузе')
  }
  function roomImage(song,large=false){
    return 'https://assets.ppy.sh/beatmaps/'+Number(song.setId)+'/covers/'+(large?'cover':'list@2x')+'.jpg'
  }
  function display(s,cover){
    if(following())queueMicrotask(publishLocal)
    const song=s?.song
    $('roomTitle').textContent=song?.title||tr('Ожидание локальной карты')
    if(live)badge(song)
    $('roomArtist').textContent=song?.artist||''
    const next=$('roomNext')
    next.textContent=s?.next&&!s.upcoming?tr('Следующий трек')+' · '+[s.next.artist,s.next.title].filter(Boolean).join(' — '):''
    if(dialog.open)drawQueue(host?waveRoom.page(shared,page):s?.upcoming)
    $('roomProgress').value=song?s.time/s.duration:0
    $('roomPosition').textContent=song?clock(s.time/s.rate)+' / '+clock(s.duration/s.rate):'—'
    $('roomSpeed').textContent=song?s.rate+'× · '+tr('Сдвиг тона')+' '+(s.tone>0?'+':'')+s.tone:''
    const art=$('roomCover')
    if(!cover&&song?.setId)cover=roomImage(song,true)
    if((cover||'')!==(art.dataset.cover||'')){
      art.dataset.cover=cover||''
      art.innerHTML=icon('disc')
      if(cover?.startsWith('file:')||cover?.startsWith('https://assets.ppy.sh/beatmaps/')){
        const img=new Image()
        img.alt='';img.referrerPolicy='no-referrer'
        img.onerror=()=>{if(img.parentElement===art)art.innerHTML=icon('disc')}
        img.src=cover
        art.replaceChildren(img)
      }
    }
  }
  async function follow(s,latency,allowed,selectable){
    if(!following())return
    canChoose=allowed&&selectable
    hide('roomSkip',!allowed)
    if(!s.song){
      if(frame||local)resetDeck()
      if(receiver)receiver.muted=true
      hide('roomMap',true)
      display()
      return message('Ожидание локальной карты')
    }
    frame=s
    received=performance.now()-latency
    const key=s.hash+'/'+s.song.setId
    const tracks=lastResult?.tracks
    if(directState!=='off'&&lookup===key&&library===tracks){
      display(s)
      volume()
      updatePlayButton()
      return message(!receiver?'Подключаем прямой звук…':held?'Вы на паузе':s.playing?'Слушаете вместе':'Ведущий на паузе')
    }
    if(lookup===key&&library===tracks){
      display(s,local?.cover)
      return align()
    }
    if(receiver)receiver.muted=true
    guest.pause()
    lookup=key
    library=tracks
    const id=++sequence
    local=undefined
    display(s)
    message('Сверяем запись…')
    hide('roomMap',true)
    async function attach(t){
      if(sequence!==id||!t)return
      session.needAudio(null)
      lookup=key
      if(!await outputs.ready()){
        if(sequence===id){lookup=undefined;control('pause')}
        return
      }
      if(sequence!==id)return
      const sink=outputs.state().selected
      if(guest.sinkId!==sink){
        try{await guest.setSinkId(sink)}catch{if(sequence===id){lookup=undefined;control('pause')}return}
      }
      if(sequence!==id)return
      local=t
      display(frame,t.cover)
      guest.src=t.audio
    }
    for(const t of waveRoom.candidates(tracks||[],s.song)){
      if(journal.hidden(t))continue
      const hash=await player.roomHash(t.audio).catch(()=>null)
      if(sequence!==id)return
      if(hash!==s.hash)continue
      return attach(t)
    }
    if(session.needAudio(s.hash)){
      volume()
      return message(receiver?'Слушаете вместе':'Подключаем прямой звук…')
    }
    missing()
  }
  async function chooseHost(setId,mapId,manual=false){
    if(!hosting()||!manual&&!$('roomAllowSkip').checked)return false
    const ref={setId,mapId}
    const match=list=>waveRoom.pickTrack(list.filter(t=>!journal.hidden(t)),ref)
    const track=match(lineup.roomTracks(true))||match(lastResult?.tracks||[])
    if(!track){message('Трек недоступен у ведущего');return false}
    message('Слушаете вместе')
    select(lineup.choose(track),true)
    return true
  }
  let beforeMod,singleSong,rateTimer
  function clearRate(){
    beforeMod=singleSong=null
    clearTimeout(rateTimer)
  }
  function applyMod(rate,preserve,all){
    if(!hosting()||!current)return
    beforeMod??={id:speed,custom:speeds.custom,pitch:audio.preservesPitch}
    singleSong=all?null:current.audio
    const id=rate===1?'nm':rate===1.5?(preserve?'dt':'nc'):rate===.75?(preserve?'ht':'dc'):'custom'
    if(id==='custom')speeds.custom=rate
    setSpeed(id,preserve)
    session.pulse()
  }
  function requestRate(rate,preserve){
    clearTimeout(rateTimer)
    const owner=session
    rateTimer=setTimeout(()=>{
      if(owner===session&&following()&&!session.rate(rate,preserve,true))
        toast(tr('Выбор трека недоступен. Проверьте разрешение ведущего и версию плеера.'))
    },135)
  }
  function snapshot(guestPage){
    if(singleSong&&current&&singleSong!==current.audio)applyMod(1,true,true)
    const t=current,song=localSong(t)
    if(!song||!audio.readyState||audio.error||!Number.isFinite(audio.duration)){
      if(dialog.open)display()
      return {song:null}
    }
    if(cache?.url!==t.audio){
      if(!reading){
        reading=true
        const owner=session
        player.roomHash(t.audio).catch(()=>null).then(hash=>{
          reading=false
          if(hosting()&&owner===session&&current===t){
            cache={url:t.audio,hash}
            session.pulse()
          }
        })
      }
      return {song:null}
    }
    if(!cache.hash)return {song:null}
    badge(song)
    const data={song,hash:cache.hash,time:audio.currentTime,duration:audio.duration,
      playing:!audio.paused&&!audio.ended&&!audio.seeking&&audio.readyState>=2,
      tone:tonePrefs.value(t),preserve:audio.preservesPitch,rate:audio.playbackRate,
      upcoming:waveRoom.page(shared,guestPage)}
    if(dialog.open)display(data,t.cover)
    return data
  }
  let timer
  function notify(){
    if(!hosting())return
    clearTimeout(timer)
    timer=setTimeout(()=>session?.pulse(),55)
  }
  for(const name of ['playing','pause','waiting','seeked','ratechange','ended','error','emptied'])audio.addEventListener(name,notify)
  function discordChanged(){
    $('roomDiscord').disabled=!discordToggle.checked
    if(!discordToggle.checked)$('roomDiscord').checked=false
    $('roomDiscordHint').textContent=tr(discordToggle.checked?
      'Любой, кто видит активность, сможет запросить вход. Вы подтверждаете его вручную.':
      'Сначала включите показ трека в Discord в настройках.')
  }
  const labels={connecting:'Соединяемся…',waiting:'Вы ведущий. Отправьте код другу.',request:'Слушатель просит войти',
    pending:'Ждём подтверждения ведущего',reconnecting:'Повторное подключение…',expired:'Срок приглашения истёк',
    ended:'Комната закрыта',failed:'Нет соединения. Проверьте код и сеть.',left:''}
  function show(){
    const signed=!!waveRoom.member(account.owner())
    hide('roomLogin',signed)
    hide('roomEntry',!signed||!!session)
    if(!dialog.open&&innerWidth>=600)dialog.showModal()
    if(live){
      if(host)snapshot()
      else drawQueue(frame?.upcoming)
    }
  }
  function change(next,digits,member){
    queueMicrotask(publishLocal)
    const wasHost=host
    if(next==='live'&&!host)outputs.pause()
    mode=next
    live=next==='live'
    partner=member?.username||''
    if(!live){canChoose=false}
    badge()
    const done=['failed','expired','ended','left'].includes(next)
    if(done){
      clearTimeout(timer)
      session=cache=null
      const restore=beforeMod
      clearRate()
      if(restore){speeds.custom=restore.custom;setSpeed(restore.id,restore.pitch)}
      host=false
      code=$('roomCode').value=$('roomInput').value=''
      $('roomDiscord').checked=false
      resetDeck()
    }
    if(!done&&!live&&!host)resetDeck()
    hide('roomEntry',!done)
    hide('roomPath',true)
    hide('roomBadge',done)
    $('roomBadge').classList.toggle('waiting',mode==='request')
    if(!live){
      shared=[]
      drawQueue()
    }
    $('roomBadge').title=roomName()+' · '+tr(live?'Слушаете вместе':labels[next]||'В комнате')
    hide('roomInvite',!host||mode!=='waiting')
    hide('roomVerify',!['request','pending'].includes(mode))
    const visible=member&&(live||mode==='request'||mode==='pending')
    hide('roomMember',!visible)
    $('roomMember').textContent=visible?tr(host?'Гость комнаты':'Ведущий комнаты')+' · '+member.username+' (#'+member.id+')':''
    hide('roomDecision',!host)
    hide('roomShareControl',!host||!live)
    hide('roomListControl',!host||!live)
    hide('roomGuide',live)
    if(done)$('roomShareList').checked=false
    if(!live||host)hide('roomSkip',true)
    if(done)$('roomAllowSkip').checked=false
    $('roomDigits').textContent=digits||''
    hide('roomTrack',!live)
    hide('roomSound',host)
    hide('roomQueueHint',!host)
    hide('roomMap',true)
    hide('roomActions',done)
    $('roomLeave').textContent=tr(host?'Закрыть комнату':'Выйти из комнаты')
    $('roomClose').title=tr(done?'Закрыть':'К плееру')
    $('roomClose').setAttribute('aria-label',$('roomClose').title)
    message(live?(host?'Слушаете вместе':'Сверяем запись…'):labels[next])
    if(mode==='waiting'){
      $('roomCode').value=waveRoom.displayCode(code)
      discordChanged()
    }
    if(mode==='request'){
      if(!dialog.open)toast(tr('Слушатель просит войти'))
      show()
    }
    if(live){
      if(host)queueChanged()
      display()
      if(!host){
        ensureDeck()
        $('roomHold').textContent=tr(held?'Догнать':'Пауза')
      }
    }
    updatePlayButton()
    if(done&&!dialog.open&&next!=='left')toast(tr(labels[next]))
    if(wasHost){
      audio.reconcile()
      shareTrack()
    }
  }
  async function peerFactory(id,network){
    await import('../node_modules/peerjs/dist/peerjs.min.js')
    const config=waveRoom.ice(window.peerjs.util.defaultConfig,network)
    return new window.peerjs.Peer(id,{secure:true,debug:0,config})
  }
  function begin(isHost,value){
    if(session)return
    const profile=waveRoom.member(account.owner())
    if(!profile)return show()
    if(!waveRoom.validCode(value))return message('Проверьте код комнаты')
    if(isHost&&!localSong(current))return message('Выберите скачанную карту с номером osu!')
    const relay=value.startsWith('ow2-')
    const network={url:$('roomTurn').value.trim(),user:$('roomUser').value.trim(),
      password:$('roomPassword').value,only:$('roomRelay').checked}
    if(!relay&&!waveRoom.ice({iceServers:[]},network)){
      $('roomNetwork').open=true
      return message('Проверьте адрес, логин и пароль TURN')
    }
    $('roomPassword').value=''
    host=isHost
    held=false
    code=value
    $('roomInput').value=''
    directState='off'
    const factory=relay?(_,route)=>createRelayPeer(isHost,value,route):id=>peerFactory(id,network)
    session=createRoomLink({host,code,profile,direct:relay?{source:()=>audio.roomSource(),change:directChange}:null,peerFactory:factory,change,onFrame:follow,snapshot,
      canSkip:()=>hosting()&&$('roomAllowSkip').checked,
      onRate:applyMod,onPick:chooseHost,onPickFailed:()=>toast(tr('Трек недоступен у ведущего')),
      onSkip:delta=>$(delta===1?'next':'prev').click()})
    session.start()
  }
  function invite(value){
    if(session||!discordToggle.checked||!waveRoom.validCode(value))return
    $('roomPassword').value=''
    $('roomInput').value=waveRoom.displayCode(value)
    message('Приглашение из Discord. Подтвердите вход.')
    show()
  }
  const stop=()=>session?.finish()
  $('roomSignIn').onclick=async()=>{
    $('roomSignIn').disabled=true
    message('Войдите в браузере…')
    try{
      const error=await account.signIn()
      message(error||'')
    }finally{
      $('roomSignIn').disabled=false
      if(dialog.open)show()
    }
  }
  $('openRoom').onclick=()=>{if($('profileActions').matches(':popover-open'))$('profileActions').hidePopover();show()}
  $('roomBadge').onclick=show
  for(const id of ['roomTurn','roomUser','roomPassword','roomRelay']){
    $(id).addEventListener('input',()=>{
      if($('roomTurn').value.trim()||$('roomRelay').checked)$('roomDirect').checked=true
    })
  }
  $('roomCreate').onclick=()=>begin(true,waveRoom.newCode($('roomDirect').checked))
  $('roomJoin').onsubmit=e=>{e.preventDefault();begin(false,waveRoom.parseCode($('roomInput').value))}
  $('roomCopy').onclick=async()=>{
    if(await player.copyRoom(code).catch(()=>false))message('Код скопирован')
    else $('roomCode').select()
  }
  $('roomCode').onclick=e=>e.target.select()
  $('roomAdmit').onclick=()=>session?.accept()
  $('roomReject').onclick=()=>session?.reject()
  $('roomLeave').onclick=stop
  $('roomHide').onclick=()=>dialog.close()
  $('roomMap').onclick=()=>{if(following()&&frame?.song)player.map('set',frame.song.setId)}
  $('roomHold').onclick=()=>control()
  $('roomAllowSkip').onchange=()=>{
    session?.pulse()
  }
  $('roomShareList').onchange=()=>{page=0;queueChanged()}
  $('roomPreviousTrack').onclick=()=>session?.skip(-1)
  $('roomNextTrack').onclick=()=>session?.skip(1)
  $('roomDiscord').onchange=shareTrack
  // A queued close event can arrive after a Discord invitation reopens the dialog.
  function dismiss(){
    $('roomPassword').value=''
    $('roomInput').value=''
    if(!session)message('')
  }
  $('roomClose').onclick=()=>{dismiss();dialog.close()}
  dialog.oncancel=dismiss
  dialog.onclose=()=>{if(!dialog.open)dismiss()}
  window.addEventListener('pagehide',stop)
  function unsupported(){
    $('roomDiscord').checked=false
    $('roomDiscord').disabled=true
    const hint=tr('Discord не принял приглашение. Отправьте код другу.')
    $('roomDiscordHint').textContent=hint
    if(!dialog.open)toast(hint)
  }
  return {localState,requestRate,clearRate,following,guestPlaying,hosting,control,pick,skip,discordChanged,invitation,invite,stop,unsupported,queueChanged}
})()
