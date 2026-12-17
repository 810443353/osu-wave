// A larger view of the existing transport. Never start another audio element.
const theater=(()=>{
  let mode='cover',frame,idle,meter,stamp=0,source=''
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
    if(!meter||!visible()||surface.hidden()||audio.paused){frame=0;return}
    frame=requestAnimationFrame(draw)
    if(now-stamp<30)return
    stamp=now
    const canvas=$('spectrum'),c=canvas.getContext('2d')
    const data=meter.read()
    c.clearRect(0,0,canvas.width,canvas.height)
    // Space bins logarithmically so bass and vocals both get room.
    const count=120,scale=data.length*2/meter.rate
    for(let i=0;i<count;i++){
      const lo=Math.floor(scale*40*Math.pow(400,i/count))
      const hi=Math.max(lo+1,Math.floor(scale*40*Math.pow(400,(i+1)/count)))
      let level=0
      for(let j=lo;j<Math.min(hi,data.length);j++)level=Math.max(level,data[j])
      const h=7+level*level/465
      c.fillStyle=i/120<=audio.currentTime/audio.duration?'#ff8fb7':'#fff4fc'
      c.globalAlpha=.46+level*.002
      c.fillRect(12*i+2,76-h/2,7,h)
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
    if(!audio.paused)idle=setTimeout(()=>$('theaterRoot').classList.add('idle'),2350)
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
    if(source!==t.audio){
      $('theaterHint').hidden=true
      source=t.audio
      const cover=t.cover||'assets/wave.svg'
      $('theaterCover').src=cover
      $('theaterBackdrop').src=cover
      if(mode==='meter'&&!local())select('cover')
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
    $('theaterCover').onerror=()=>{
      if($('theaterCover').getAttribute('src')!=='assets/wave.svg')$('theaterCover').src='assets/wave.svg'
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
    for(const ev of ['pointermove','pointerdown','focusin','wheel','change'])root.addEventListener(ev,wake)
    root.onkeydown=e=>{
      wake()
      if(e.target.closest('#lyricPanel'))return
      if(e.code==='Space'&&!e.repeat&&!e.target.matches('button:focus-visible')){
        e.preventDefault()
        $('play').click()
      }
    }
    root.ondblclick=e=>{if(!e.target.closest('button,#lyricPanel,#theaterTimeline'))$('theaterScreen').click()}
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
      source=''
      mode='cover'
    }
    window.addEventListener('wave-power',()=>{
      if(surface.saving()&&mode==='meter')select('cover')
      available()
    })
    for(const ev of ['timeupdate','durationchange','emptied','seeked','ratechange'])audio.addEventListener(ev,progress)
    for(const ev of ['pause','playing'])audio.addEventListener(ev,state)
    window.addEventListener('wave-visibility',state)
  }
  return {init,open,story,track,available}
})()
