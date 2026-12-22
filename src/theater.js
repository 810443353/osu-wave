// A larger view of the existing transport. Never start another audio element.
const theater=(()=>{
  let mode='cover',frame,idle,meter,stamp=0,source='',artwork=''
  const view=()=>document.getElementById('sceneView')
  const visible=()=>view().open
  const local=()=>current?.audio?.startsWith('file:')&&!surface.saving()
  function stop(){
    cancelAnimationFrame(frame)
    frame=0
    meter?.close()
    meter=null
  }
  function draw(now){
    if(!meter||!visible()||surface.hidden()){frame=0;return}
    frame=audio.paused?0:requestAnimationFrame(draw)
    if(!audio.paused&&now-stamp<30)return
    stamp=now
    const canvas=$('spectrum'),c=canvas.getContext('2d')
    const dpr=window.devicePixelRatio||1
    const width=Math.round(canvas.clientWidth*dpr),height=Math.round(canvas.clientHeight*dpr)
    if(!width||!height)return
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    const levels=meter.levels(now,audio.paused),step=width/levels.length
    c.clearRect(0,0,canvas.width,canvas.height)
    for(let i=0;i<levels.length;i++){
      const level=levels[i],h=Math.max(3*dpr,height*.97*level)
      c.fillStyle=i/levels.length<=audio.currentTime/audio.duration?'#ff8fb7':'#fff4fc'
      c.globalAlpha=(117+level*130)/255
      c.fillRect(step*i,(height-h)/2,step*.57,h)
    }
  }
  function available(){
    if(!visible())return
    $('theaterStory').hidden=$('artModes').hidden||surface.saving()
    $('theaterMeter').disabled=!local()
    $('theaterMeter').title=tr(local()?'Визуализатор':surface.saving()?'Отключено в режиме энергосбережения':'Визуализатор доступен для локальных треков')
  }
  function select(next){
    if(!visible())return
    stop()
    mode=next
    if(mode==='meter'){
      try{if(local())meter=audio.spectrum()}catch{}
      if(!meter){
        mode='cover'
        if(local())toast(tr('Обработка звука недоступна'))
      }else frame=requestAnimationFrame(draw)
    }
    const story=mode==='story'
    const scene=$('scene')
    if(story)$('theaterMedia').append(scene)
    else if(scene.parentNode!==$('stageView'))$('stageView').append(scene)
    $('theaterRoot').dataset.mode=mode
    for(const [id,value] of [['theaterStatic','cover'],['theaterStory','story'],['theaterMeter','meter']]){
      $(id).setAttribute('aria-pressed',String(mode===value))
    }
    available()
  }
  function story(on){
    if(!visible())return
    if(on)select('story')
    else if(mode==='story')select('cover')
  }
  let drag
  const duration=()=>Number.isFinite(audio.duration)&&audio.duration>0?audio.duration:0
  const stampAt=seconds=>clock(seconds/audio.playbackRate)
  function progress(){
    if(!visible()||surface.hidden())return
    if(meter&&audio.paused&&!frame)frame=requestAnimationFrame(draw)
    const seek=$('theaterSeek'),end=duration()
    seek.disabled=!end||!!roomSession?.following()
    seek.max=end||1
    const time=drag?.source===source?seek.valueAsNumber:Math.min(end,audio.currentTime||0)
    if(!drag)seek.value=time
    paint(seek)
    $('theaterElapsed').textContent=stampAt(time)
    $('theaterDuration').textContent=stampAt(end)
    seek.setAttribute('aria-valuetext',stampAt(time)+' / '+stampAt(end))
  }
  function bindTimeline(){
    const seek=$('theaterSeek'),hint=$('theaterHint')
    function jump(seconds){
      if(!visible()||!duration()||roomSession?.following()||!Number.isFinite(seconds))return
      const time=Math.max(0,Math.min(duration(),seconds))
      if(segment.outside(time))segment.clear()
      audio.currentTime=time
      progress()
      wake()
    }
    function preview(event){
      if(seek.disabled)return
      const box=seek.getBoundingClientRect()
      const x=Math.min(box.width,Math.max(0,event.clientX-box.left))
      hint.textContent=stampAt(drag?seek.valueAsNumber:duration()*x/box.width)
      hint.style.left=x+'px'
      hint.hidden=false
    }
    seek.onpointermove=preview
    seek.onpointerleave=()=>{if(!drag)hint.hidden=true}
    // Let the native range handle dragging. Commit once on release so a
    // long scrub neither stutters nor sends each intermediate seek to a room.
    seek.onpointerdown=e=>{
      if(e.button!==0||seek.disabled||drag)return
      drag={id:e.pointerId,source}
      preview(e)
    }
    seek.oninput=()=>{
      if(!drag)return jump(seek.valueAsNumber)
      progress()
      hint.textContent=stampAt(seek.valueAsNumber)
    }
    function release(e){
      if(!drag||drag.id!==e.pointerId)return
      const same=source===drag.source
      drag=null
      hint.hidden=true
      if(same&&e.type==='pointerup')jump(seek.valueAsNumber)
      else progress()
    }
    for(const ev of ['pointerup','pointercancel'])window.addEventListener(ev,release,true)
    window.addEventListener('blur',()=>{drag=null;hint.hidden=true;progress()})
    seek.onkeydown=e=>{
      const delta=(e.shiftKey?1:5)*audio.playbackRate
      const steps={ArrowLeft:-delta,ArrowDown:-delta,ArrowRight:delta,ArrowUp:delta}
      if(!Object.hasOwn(steps,e.key))return
      e.preventDefault()
      jump(audio.currentTime+steps[e.key])
    }
  }
  function wake(){
    if(!visible())return
    clearTimeout(idle)
    $('theaterRoot').classList.remove('idle')
    if(!audio.paused&&!drag)idle=setTimeout(()=>{
      if(!drag&&!audio.paused)$('theaterRoot').classList.add('idle')
    },3500)
  }
  function state(){
    if(!visible())return
    $('theaterPlay').innerHTML=icon(audio.paused?'play':'pause')
    if(!frame&&meter&&!audio.paused&&!surface.hidden())frame=requestAnimationFrame(draw)
    progress()
    wake()
  }
  function track(t){
    $('theaterOpen').hidden=!t
    if(!visible())return
    if(!t){view().close();return}
    $('theaterTitle').textContent=music.title(t)
    $('theaterArtist').textContent=music.artist(t)
    lyricView.track(t)
    const cover=t.cover||'../dist/wave.png'
    if(artwork!==cover){
      artwork=cover
      // Local tracks already point at the map's original image. Only upgrade CDN previews.
      const full=cover.replace(/^(https:\/\/assets\.ppy\.sh\/beatmaps\/\d+\/covers\/)(cover|list)\.jpg$/,'$1$2@2x.jpg')
      $('theaterCover').src=full
      $('theaterBackdrop').src=full
    }
    if(source!==t.audio){
      $('theaterHint').hidden=true
      source=t.audio
      if(mode==='meter')select(local()?'meter':'cover')
      state()
    }
    available()
  }
  function open(){
    if(!current||innerWidth<=600||visible())return
    view().showModal()
    track(current)
    select($('stageView').hidden?'cover':'story')
    state()
  }
  function init(){
    lyricView.init()
    // The title-bar control belongs to the whole workspace. Cover expansion
    // stays in its own dialog and never changes the library or playlist.
    const page=document.documentElement, windowScreen=$('playerScreen')
    windowScreen.hidden=!document.fullscreenEnabled
    windowScreen.onclick=async()=>{
      try{
        if(document.fullscreenElement===page)await document.exitFullscreen()
        else await page.requestFullscreen()
      }catch{toast(tr('Не удалось открыть на весь экран'))}
    }
    function syncWindowScreen(){
      const on=document.fullscreenElement===page
      windowScreen.title=tr(on?'Выйти из полноэкранного режима':'На весь экран')
      windowScreen.setAttribute('aria-label',windowScreen.title)
      windowScreen.setAttribute('aria-pressed',String(on))
    }
    document.addEventListener('fullscreenchange',syncWindowScreen)
    syncWindowScreen()
    bindTimeline()
    const root=$('theaterRoot')
    $('theaterOpen').onclick=open
    $('theaterClose').onclick=()=>view().close()
    $('theaterStatic').onclick=()=>{
      if(mode==='story')$('artStatic').click()
      select('cover')
    }
    $('theaterMeter').onclick=()=>{
      if(mode==='story')$('artStatic').click()
      select('meter')
    }
    $('theaterStory').onclick=()=>{
      if(document.fullscreenElement)document.exitFullscreen().then(()=>$('artLive').click()).catch(()=>{})
      else $('artLive').click()
    }
    const cover=$('theaterCover')
    function fitOriginal(){
      if(!visible()||!cover.naturalWidth||artwork==='../dist/wave.png'){
        cover.style.removeProperty('--native-edge')
        return
      }
      // Never enlarge a small square crop beyond the normal deck size or native resolution.
      const edge=Math.min(cover.naturalWidth,cover.naturalHeight)/devicePixelRatio
      cover.style.setProperty('--native-edge',Math.max(edge,$('image').clientWidth||320)+'px')
    }
    cover.onload=fitOriginal
    window.addEventListener('resize',fitOriginal)
    cover.onerror=()=>{
      const src=cover.getAttribute('src')
      if(!src||!artwork||src==='../dist/wave.png')return
      cover.src=src===artwork?'../dist/wave.png':artwork
      $('theaterBackdrop').src=cover.src
    }
    $('theaterPrev').onclick=()=>$('prev').click()
    $('theaterNext').onclick=()=>$('next').click()
    $('theaterPlay').onclick=()=>$('play').click()
    $('theaterScreen').hidden=!document.fullscreenEnabled
    $('theaterScreen').onclick=async()=>{
      try{
        if(document.fullscreenElement)await document.exitFullscreen()
        else await root.requestFullscreen()
      }catch{$('theaterScreen').hidden=true}
    }
    document.addEventListener('fullscreenchange',()=>{
      const title=tr(document.fullscreenElement?'Выйти из полноэкранного режима':'На весь экран')
      $('theaterScreen').title=title
      $('theaterScreen').setAttribute('aria-label',title)
      wake()
    })
    for(const ev of ['pointermove','pointerdown','pointerup','pointercancel','focusin','wheel','change'])root.addEventListener(ev,wake)
    root.onkeydown=e=>{
      wake()
      if(e.target.closest('#lyricPanel'))return
      if(e.code==='Space'&&!e.repeat&&!e.target.matches('button:focus-visible')){
        e.preventDefault()
        $('play').click()
      }
    }
    root.ondblclick=e=>{if(!e.target.closest('button,#lyricPanel,#theaterTimeline,#theaterSound'))$('theaterScreen').click()}
    view().onclose=()=>{
      if(visible())return
      if(document.fullscreenElement===root)document.exitFullscreen().catch(()=>{})
      stop()
      drag=null
      $('theaterHint').hidden=true
      lyricView.close()
      clearTimeout(idle)
      $('stageView').append($('scene'))
      $('theaterBackdrop').removeAttribute('src')
      $('theaterCover').removeAttribute('src')
      source=artwork=''
      fitOriginal()
      mode='cover'
    }
    window.addEventListener('wave-power',()=>{
      if(surface.saving()&&mode==='meter')select('cover')
      available()
    })
    for(const ev of ['timeupdate','durationchange','emptied','seeked','ratechange'])audio.addEventListener(ev,progress)
    for(const ev of ['pause','playing'])audio.addEventListener(ev,state)
    window.addEventListener('wave-visibility',state)
    window.addEventListener('resize',progress)
  }
  return {init,open,story,track,available}
})()
