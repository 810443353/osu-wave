const account=(()=>{
  // A v0.8 lookup was public and cannot establish the signed-in identity.
  localStorage.removeItem('osuProfile')
  let owner=null,guest=null,syncing=false,searching=false,loggingIn=false
  const identity=(action,value)=>player.identity(action,value).catch(()=>({error:'failed'}))
  const stats=JSON.parse(localStorage.listening||'{"tracks":{},"days":{},"modes":{}}')
  let state,dirty=false,previous=0,historyLimit=0,storageWarning=false
  const local=()=>filter==='profile'&&!$('landing').hidden
  function save(){
    if(!dirty)return
    try{
      localStorage.listening=JSON.stringify(stats)
      dirty=storageWarning=false
    }catch{
      if(!storageWarning)toast(tr('Недостаточно места'))
      storageWarning=true
    }
  }
  function baseline(){
    if(!state)return
    state.now=performance.now()
    state.position=audio.currentTime
  }
  function reset(){
    state={seconds:0,counted:false}
    baseline()
  }
  // A repeat starts a new play for statistics, but continues the same history entry.
  function restartLoop(){
    const logged=state.logged
    reset()
    state.logged=logged
  }
  function tick(){
    if(!state||!current||current.source==='превью'||audio.paused||audio.seeking||!Number.isFinite(audio.duration))return
    if(audio.loop&&state.position>audio.duration-1&&audio.currentTime<1&&state.position>audio.currentTime)restartLoop()
    const sample=music.sample(state,audio.currentTime,performance.now(),audio.playbackRate,audio.duration)
    if(!sample)return
    scrobbler.tick(state,current,sample.seconds,audio.duration)
    music.record(stats,current,sample.seconds,sample.played,speed==='custom'?speeds.custom+'×':speed)
    if(sample.played&&filter==='artist')shelf.updateArtistPlays()
    const newEntry=!state.logged&&(state.seconds>=2||sample.played)
    if(newEntry){
      state.logged=true
      journal.record(current)
    }
    dirty=true
    if(newEntry||sample.played||performance.now()-previous>5000){
      previous=performance.now()
      save()
      const profile=local()&&!guest&&(!historyLimit||newEntry)
      const mixes=(newEntry||sample.played)&&filter==='playlists'&&!shelf.personal()
      if((profile||mixes)&&!$('landing').matches(':focus-within')&&!document.querySelector(':popover-open,dialog[open]'))render(true)
    }
  }
  let lastCheck=0,checkedId,checkVersion=0,badgeState=false,inFlight=false
  function showSupporter(){
    $('supportBadge').hidden=badgeState!==true
    const badge=$('profileSupporter')
    if(!badge)return
    badge.hidden=!badgeState
    badge.classList.toggle('verifiedSupport',badgeState===true)
    badge.textContent=badgeState===true?'♥ osu!wave Supporter':
      badgeState==='login'?tr('Для проверки Supporter войдите в osu!wave заново.'):
      badgeState==='offline'?tr('Не удалось проверить Supporter. Обновите профиль.'):''
  }
  async function refreshSupporter(explicit=false){
    if(checkedId!==owner?.id){
      checkedId=owner?.id
      checkVersion++
      lastCheck=0
      inFlight=badgeState=false
      showSupporter()
    }
    if(!owner||inFlight||Date.now()-lastCheck<(explicit?2000:30000))return
    const job=++checkVersion
    lastCheck=Date.now()
    inFlight=true
    const result=await player.connect('supporter').catch(()=>'offline')
    if(job!==checkVersion)return
    inFlight=false
    badgeState=result===true||result==='login'||result==='offline'?result:false
    showSupporter()
  }
  window.addEventListener('focus',()=>refreshSupporter(local()&&!guest))
  function updateMenu(){
    refreshSupporter()
    $('profileName').textContent=owner?.username||tr('Профиль')
    $('profileMenu').title=owner?.username||tr('Профиль')
    $('signIn').hidden=!!owner
    $('signOut').hidden=!owner
    const avatar=$('smallAvatar')
    if(owner?.avatar?.startsWith('https://a.ppy.sh/')){
      if(avatar.querySelector('img')?.src===owner.avatar)return
      const img=new Image()
      img.alt=''
      const profile=owner
      avatar.innerHTML=icon('user')
      img.onload=()=>{if(owner===profile)avatar.replaceChildren(img)}
      img.onerror=()=>{
        if(owner!==profile)return
        const fallback='https://a.ppy.sh/'+profile.id
        if(Number.isSafeInteger(profile.id)&&profile.id>0&&img.src!==fallback)img.src=fallback
      }
      img.src=owner.avatar
    }else avatar.innerHTML=icon('user')
  }
  function visit(person=null,history=false){
    historyLimit=history?50:0
    guest=person
    if(!guest&&!history)refreshSupporter(true)
    shelf.navigate('profile')
  }
  async function disconnect(){
    const result=await identity('logout')
    if(result?.error)return toast(tr('Не удалось выйти'))
    roomSession?.stop()
    owner=null
    updateMenu()
    visit()
  }
  async function refresh(manual){
    if(manual)refreshSupporter(true)
    if(syncing||!owner)return
    syncing=true
    const old=owner
    if(local())render(true)
    const result=await identity('refresh')
    syncing=false
    if(owner!==old)return
    if(result?.account){
      owner=result.account
      updateMenu()
      if(manual)toast(tr('Профиль обновлён'))
    }else if(manual)toast(tr('Проверьте ник и соединение. Профиль не удалось загрузить.'))
    if(local())render(true)
  }
  function search(){
    $('linkStatus').textContent=''
    $('connect').showModal()
    $('username').select()
  }
  function connected(profile){
    owner=profile
    updateMenu()
    visit()
    toast(tr('Вход выполнен')+' · '+profile.username)
    refresh(false)
  }
  async function signIn(){
    if(loggingIn){await identity('resume');return}
    loggingIn=true
    if(local())render(true)
    const result=await identity('site')
    loggingIn=false
    if(!result?.account){
      if(local())render(true)
      const error=tr(({port:'Порт 42819 занят. Закройте вторую копию плеера.',browser:'Не удалось открыть браузер. Проверьте браузер по умолчанию.',cancelled:'Время ожидания истекло или вход отменён.'})[result?.error]||'Войти не удалось. Попробуйте ещё раз.')
      toast(error)
      return error
    }
    connected(result.account)
  }
  function oauth(){
    if(loggingIn)return
    $('authStatus').textContent=''
    $('oauthSetup').hidden=false
    $('signin').showModal()
  }
  function init(){
    $('cancelClear').onclick=()=>$('clearHistory').close()
    $('confirmClear').onclick=()=>{
      $('clearHistory').close()
      if(journal.clear()){historyLimit=0;render()}
    }
    const menu=$('profileActions')
    $('profileMenu').onclick=()=>{
      const rect=$('profileMenu').getBoundingClientRect()
      menu.style.left=Math.max(8,rect.right-252)+'px'
    }
    for(const [id,action] of Object.entries({goHome:()=>visit(),goHistory:()=>visit(null,true),findUser:search,
      osuHome:()=>player.window('osu'),privacyButton:()=>$('privacy').showModal(),signIn,signOut:disconnect})){
      $(id).onclick=()=>{menu.hidePopover();action()}
    }
    $('oauthAlternative').onclick=()=>{$('privacy').close();oauth()}
    $('authPrivacy').onclick=()=>$('privacy').showModal()
    $('policy').onclick=()=>identity('policy')
    $('register').onclick=()=>identity('register')
    $('loopback').onclick=()=>$('loopback').select()
    $('connect').querySelector('form').onsubmit=async e=>{
      e.preventDefault()
      if(searching)return
      searching=true
      $('linkStatus').textContent=tr('Синхронизация…')
      const result=await player.profile($('username').value).catch(()=>null)
      searching=false
      if(!$('connect').open)return
      if(!result){
        $('linkStatus').textContent=tr('Проверьте ник и соединение. Профиль не удалось загрузить.')
        return
      }
      $('connect').close()
      visit(result)
    }
    $('signin').onclose=()=>{
      $('clientSecret').value=''
      if(loggingIn)identity('cancel')
    }
    $('signin').querySelector('form').onsubmit=async e=>{
      e.preventDefault()
      if(loggingIn)return
      loggingIn=true
      $('authStatus').textContent=tr('Подтвердите вход в браузере. Для отмены закройте окно.')
      $('oauthSetup').hidden=true
      const result=identity('login',{id:$('clientId').value.trim(),secret:$('clientSecret').value.trim()})
      $('clientSecret').value=''
      const data=await result
      loggingIn=false
      if(!data?.account){
        $('oauthSetup').hidden=false
        $('authStatus').textContent=tr(({client:'Проверьте Client ID, Client Secret и адрес возврата.',denied:'Вход отменён',
          cancelled:'Время ожидания истекло или вход отменён.',port:'Локальный порт 42819 занят.'})[data?.error]||'Войти не удалось. Попробуйте ещё раз.')
        return
      }
      $('signin').close()
      connected(data.account)
    }
    identity('info').then(result=>{
      $('loopback').value=result?.redirect||''
      owner=result?.account
      updateMenu()
      if(local())render(true)
      if(owner&&Date.now()-owner.updated>86400000)refresh(false)
    })
    audio.addEventListener('seeking',()=>{
      if(audio.loop&&state?.position>audio.duration-1&&audio.currentTime<0.15)restartLoop()
      else baseline()
    })
    for(const event of ['playing','seeked','ratechange'])audio.addEventListener(event,baseline)
    audio.addEventListener('timeupdate',tick)
    audio.addEventListener('pause',save)
    window.addEventListener('beforeunload',save)
  }
  function duration(seconds){
    const value=(n,unit)=>new Intl.NumberFormat(language(),{style:'unit',unit,unitDisplay:'short'}).format(n)
    if(seconds<60)return value(Math.floor(seconds),'second')
    const m=Math.floor(seconds/60)
    if(m<60)return value(m,'minute')
    return value(Math.floor(m/60),'hour')+' '+value(m%60,'minute')
  }
  function drawHistory(root){
    const history=journal.history()
    const full=historyLimit>0
    const header=tag('div','','historyHeading')
    if(full){
      header.append(tournaments.button('back','Вернуться в профиль',()=>visit()),tag('h2',tr('История')))
      const clear=tag('button',tr('Очистить'))
      clear.id='clearLog'
      clear.disabled=!history.length
      clear.onclick=()=>$('clearHistory').showModal()
      header.append(clear)
    }else{
      const more=tag('button',tr('Вся история'))
      more.id='showHistory'
      more.insertAdjacentHTML('beforeend',icon('chevron'))
      more.onclick=()=>visit(null,true)
      header.append(tag('h3',tr('Недавно слушал')),more)
    }
    root.append(header)
    if(!history.length)return root.append(tag('p',tr('Здесь появятся треки с диска после двух секунд воспроизведения.')))
    let day
    // Keep repeated plays distinct so the chosen occurrence starts at the right position.
    const tracks=history.map(entry=>{
      const t=journal.resolve(entry)
      return t&&{...t}
    })
    const playable=tracks.filter(t=>t&&!journal.hidden(t))
    for(const [index,entry] of history.slice(0,historyLimit||3).entries()){
      const date=new Date(entry.when)
      if(full&&day!==music.day(date)){
        day=music.day(date)
        root.append(tag('h3',date.toLocaleDateString(language(),{dateStyle:'long'}),'historyDay'))
      }
      const t=tracks[index],muted=t&&journal.hidden(t)
      const row=tag('button','','ranking historyTrack')
      const thumb=tag('span','','thumb'),meta=tag('div','','meta')
      if(t?.cover){
        const img=new Image()
        img.alt=''
        img.loading='lazy'
        img.src=t.cover
        img.onerror=()=>img.remove()
        thumb.append(img)
      }
      const stamp=date.toLocaleTimeString(language(),{hour:'2-digit',minute:'2-digit'})
      const reason=muted?'Трек скрыт':!t?'Нет на диске':''
      meta.append(tag('div',music.title(t||entry)),tag('small',[music.artist(t||entry),tr(reason)].filter(Boolean).join(' · ')))
      row.append(thumb,meta,tag('small',stamp))
      row.title=date.toLocaleString(language())
      row.disabled=!!reason
      row.onclick=()=>startList(playable,t)
      root.append(row)
    }
    if(full&&history.length>historyLimit){
      const more=tag('button',tr('Показать ещё'),'moreHistory')
      more.onclick=()=>{historyLimit+=50;render(true)}
      root.append(more)
    }
  }
  function draw(root,open){
    if(!guest&&historyLimit)return drawHistory(root)
    const profile=guest||owner
    const bar=tag('div','','profileNav')
    const home=tag('button',tr('Мой профиль'),guest?'':'active')
    home.onclick=()=>visit()
    const find=tag('button',tr('Поиск игроков'),guest?'active':'')
    find.insertAdjacentHTML('afterbegin',icon('search'))
    find.onclick=search
    bar.append(home,find,tournaments.button('shield','Данные и подключения',()=>$('privacy').showModal()))
    root.append(bar)
    const hero=tag('div','','profileHero')
    if(profile?.banner){
      const cover=new Image()
      cover.className='profileCover'
      cover.alt=''
      cover.src=profile.banner
      cover.onerror=()=>cover.remove()
      hero.append(cover)
    }
    const avatar=tag('div','','avatar')
    avatar.innerHTML=icon('user')
    if(profile){
      const photo=new Image()
      photo.alt=''
      photo.src=profile.avatar
      photo.onload=()=>avatar.replaceChildren(photo)
    }
    const name=tag('div','','identity')
    name.append(tag('h2',profile?.username||tr('Мой профиль')))
    hero.append(avatar,name)
    if(guest){
      name.append(tag('small',tr('Публичный профиль')))
      hero.append(tournaments.button('site','Открыть на osu!',()=>identity('visit',profile.id)))
    }else if(profile){
      const badge=tag('div','','profileSupporter')
      badge.id='profileSupporter'
      badge.hidden=true
      badge.setAttribute('role','status')
      name.append(badge)
      const updated=new Date(profile.updated).toLocaleString(language(),{dateStyle:'short',timeStyle:'short'})
      name.append(tag('small',syncing?tr('Синхронизация…'):profile.updated?tr('Обновлено')+' '+updated:tr('Войти удалось. Обновите подборки.')))
      const reload=tournaments.button('refresh','Обновить профиль',()=>refresh(true))
      const unlink=tournaments.button('unlink','Выйти из osu!wave',disconnect)
      reload.disabled=syncing
      hero.append(reload,unlink)
    }else{
        const link=tag('button',tr(loggingIn?'Вернуться к входу':'Войти через osu!'),'linkProfile')
      link.onclick=signIn
      name.append(link)
    }
    root.append(hero)
    if(!guest&&profile)showSupporter()
    if(profile){
      const links=tag('div','','osuLists')
      for(const [name,shape,songs] of [['Избранное osu!','heart',profile.favorites],['Часто играемые','cup',profile.played]]){
        const b=tag('button',tr(name))
        b.insertAdjacentHTML('afterbegin',icon(shape))
        b.append(tag('span',String(songs.length)))
        b.onclick=()=>open({name,songs})
        links.append(b)
      }
      root.append(links)
    }
    if(guest){
      const resolve=music.index(all)
      const list=guest.played.map(resolve).filter(t=>t&&!journal.hidden(t))
      root.append(tag('h3',tr('Часто играемые')))
      for(const row of list.slice(0,10)){
        const button=tag('button','','ranking')
        const image=new Image()
        image.className='thumb'
        image.alt=''
        if(row.cover)image.src=row.cover
        image.onerror=()=>image.remove()
        const meta=tag('div','','meta')
        meta.append(tag('div',music.title(row)),tag('small',music.artist(row)))
        button.append(image,meta,tag('small',tr(row.source)),tag('b','×'+row.ref.count))
        button.onclick=()=>startList(list,row)
        root.append(button)
      }
      if(!list.length)root.append(tag('p',tr('Треков не найдено')))
      return
    }
    const songs=journal.totals(stats).sort((a,b)=>b.plays-a.plays||b.time-a.time)
    const total=songs.reduce((n,t)=>n+t.time,0)
    const plays=songs.reduce((n,t)=>n+t.plays,0)
    const number=n=>n.toLocaleString(language())
    const summary=tag('div','','totals')
    for(const [label,value] of [['Время прослушивания',duration(total)],['Прослушивания',number(plays)],['Треки',number(songs.length)]]){
      const field=tag('div')
      field.append(tag('b',value),tag('small',tr(label)))
      summary.append(field)
    }
    root.append(summary)
    if(total>0){
      const recap=tag('button','osu!wave Wrapped')
      recap.id='wrappedButton'
      recap.insertAdjacentHTML('beforeend',icon('chevron'))
      recap.onclick=()=>wrapped.open(stats,journal,duration)
      root.append(recap)
    }
    drawHistory(root)
    const days=Array.from({length:7},(_,i)=>{
      const date=new Date()
      date.setDate(date.getDate()-6+i)
      return {date,time:stats.days[music.day(date)]||0}
    })
    const highest=Math.max(1,...days.map(d=>d.time))
    const graph=tag('div','','listeningGraph')
    const label=tag('h3',tr('За 7 дней'))
    label.append(tag('span',duration(days.reduce((n,d)=>n+d.time,0))))
    const bars=tag('div','','days')
    for(const {date,time} of days){
      const col=tag('div'),bar=tag('i')
      col.title=date.toLocaleDateString(language())+' · '+duration(time)
      bar.style.height=Math.round(51*time/highest)+'px'
      col.append(bar,tag('small',date.toLocaleDateString(language(),{weekday:'short'})))
      bars.append(col)
    }
    graph.append(label,bars)
    root.append(graph)
    const modes=Object.entries(stats.modes).sort((a,b)=>b[1]-a[1])
    const favorite=songs.find(t=>music.contains(fav,journal.resolve(t)||t))
    if(modes.length){
      const artists=new Map()
      for(const t of songs)if(t.artist)artists.set(t.artist,(artists.get(t.artist)||0)+t.time)
      const best=[...artists].sort((a,b)=>b[1]-a[1])[0]
      const details=tag('div','','facts')
      const mode=modes[0][0]
      for(const [label,value] of [['Исполнитель',best?.[0]],['Любимый режим',mode==='nm'?'1×':mode.toUpperCase()],['В топе любимых',favorite?.title]]){
        if(!value)continue
        const line=tag('div')
        line.append(tag('small',tr(label)),tag('b',value))
        line.title=value
        details.append(line)
      }
      root.append(details)
    }
    root.append(tag('h3',tr('Чаще всего слушаю')))
    const resolve=music.index(all)
    if(!songs.length)root.append(tag('p',tr('Включите полный трек. Здесь появится ваша история прослушивания.')))
    const playable=songs.map(resolve).filter(t=>t&&!journal.hidden(t))
    for(const row of songs.slice(0,20)){
      const track=resolve(row)
      const button=tag('button','','ranking')
      const thumb=tag('span','','thumb')
      if(track?.cover){
        const img=new Image()
        img.alt=''
        img.src=track.cover
        img.onerror=()=>img.remove()
        thumb.append(img)
      }
      const meta=tag('div','','meta')
      meta.append(tag('div',music.title(track||row)),tag('small',music.artist(track||row)))
      button.append(thumb,meta,tag('small',duration(row.time)),tag('b','×'+number(row.plays)))
      button.disabled=!track||journal.hidden(track)
      if(track&&journal.hidden(track))button.title=tr('Трек скрыт')
      button.onclick=()=>startList(playable,track)
      root.append(button)
    }
    root.append(tag('p',tr('Прослушивание засчитывается через 30 секунд или половину короткого трека. Превью не учитываются.')))
  }
  function counts(){
    const plays=new Map()
    for(const row of Object.values(stats.tracks)){
      const t=journal.resolve(row)
      if(t&&row.plays>0)plays.set(t.audio,(plays.get(t.audio)||0)+row.plays)
    }
    return plays
  }
  return {draw,init,reset,tick,save,updateMenu,counts,owner:()=>owner,signIn,mixes:()=>journal.mixes(stats)}
})()
