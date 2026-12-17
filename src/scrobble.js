// Consume only elapsed playback measured by music.sample, never the seek position.
// No events are collected before the user opts in. A single record is sent per play.
function createScrobbler(post,changed,now=()=>Date.now()/1000){
  let state,play,started,elapsed=0,announced=false,sent=false
  function update(next){
    if(!next)return
    if(state?.name!==next.name)play=null
    if(!next.save)elapsed=0
    if(!next.live)announced=false
    state=next
    changed(next)
  }
  function tick(id,song,seconds,duration){
    if(!state?.name||(!state.save&&!state.live)||!song||song.source==='превью'||song.featureId||
       !Number.isFinite(duration)||duration<=0||!Number.isFinite(seconds)||seconds<=0)return
    const artist=song.artist||song.artistUnicode,title=song.title||song.titleUnicode
    if(!artist||!title)return
    if(id!==play){
      play=id
      started=Math.floor(now()-seconds)
      elapsed=0
      announced=sent=false
    }
    const data=()=>({artist,track:title,duration,timestamp:started})
    if(state.live&&!announced){
      announced=true
      post('now',data())
    }
    if(!state.save||duration<=30||sent)return
    elapsed+=seconds
    if(elapsed>=Math.min(240,duration/2)){
      sent=true
      post('scrobble',data())
    }
  }
  return {update,tick,draw:()=>{if(state)changed(state)}}
}
if(typeof module!=='undefined')module.exports=createScrobbler
const scrobbler=typeof document==='undefined'?null:(()=>{
  const send=(action,data)=>player.lastfm(action,data).catch(()=>null)
  const dialog=$('lastDialog'),entry=$('lastButton'),live=$('lastLive'),save=$('lastSave')
  const failures={
    unconfigured:'Общий вход пока недоступен. Можно подключить личные ключи.',
    keys:'Проверьте API Key и Shared Secret от Last.fm.',
    approve:'Сначала разрешите доступ на Last.fm.',
    auth:'Не удалось подключиться. Проверьте сеть и повторите вход.',
    expired:'Last.fm отозвал доступ. Подключитесь снова.',
    retry:'Прослушивания в очереди. Повторим отправку позже.',
    ignored:'Last.fm пропустил запись.',
    limit:'Очередь Last.fm заполнена.',
    disk:'Не удалось обновить сохранённое подключение.',
    live:'Не удалось обновить текущий трек.'
  }
  let info
  const service=createScrobbler(send,s=>{
    info=s
    entry.hidden=$('lastPrivacy').hidden=false
    entry.textContent=s.name?'Last.fm · '+s.name:'Last.fm'
    $('lastInfo').textContent=$('lastPrivacy').textContent
    $('lastService').hidden=!s.shared
    $('lastMethod').hidden=!s.canSwitch
    $('lastPersonal').checked=!s.shared
    $('lastSetup').hidden=!s.setup
    $('lastStorage').hidden=!s.persistent
    $('lastOptions').hidden=!s.name
    $('lastAction').disabled=s.busy
    $('lastCancel').hidden=!s.pending
    $('lastState').textContent=[s.name,s.busy?tr('Загрузка…'):s.pending?tr('Разрешите доступ в браузере и вернитесь в плеер.'):null,
      s.failure?tr(failures[s.failure]):null,s.persistent?null:tr('Подключение и очередь сохранятся только до закрытия плеера.')].filter(Boolean).join(' · ')
    $('lastAction').textContent=tr(s.name?'Отключить профиль':s.pending?'Подтвердить вход':'Подключить')
    live.checked=s.live
    save.checked=s.save
    $('lastQueued').textContent=tr('Ожидают отправки')+' · '+s.queued
    $('lastRetry').hidden=!s.queued
  })
  async function act(action,value){
    const response=await send(action,value)
    if(response)service.update(response)
    else if(info)service.draw()
  }
  function resumeLogin(){
    if(dialog.open&&info?.pending&&!info.busy)act('confirm')
  }
  // Return from the browser once per focus event. The manual button remains
  // available for browsers on a second screen and delayed approvals.
  window.addEventListener('focus',resumeLogin)
  entry.onclick=()=>{dialog.showModal();resumeLogin()}
  function clearKeys(){$('lastKey').value=$('lastSecret').value=''}
  dialog.addEventListener('close',clearKeys)
  $('lastPersonal').onchange=()=>{clearKeys();act('personal',$('lastPersonal').checked)}
  $('lastRegister').onclick=()=>act('register')
  $('lastAction').onclick=()=>{
    if(info.setup){
      const key=$('lastKey').value.trim(),secret=$('lastSecret').value.trim()
      clearKeys()
      return act('connect',{key,secret})
    }
    if(info.name&&info.queued&&!window.confirm(tr('Удалить неотправленные прослушивания?')))return
    act(info.name?'disconnect':info.pending?'confirm':'connect')
  }
  live.onchange=()=>act('live',live.checked)
  save.onchange=()=>{
    if(!save.checked&&info.queued&&!window.confirm(tr('Удалить неотправленные прослушивания?'))){save.checked=true;return}
    act('save',save.checked)
  }
  $('lastCancel').onclick=()=>act('cancel')
  $('lastRetry').onclick=()=>act('retry')
  act('status')
  return service
})()
