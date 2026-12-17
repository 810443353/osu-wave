const visuals=(()=>{
  let key='',revision=0,scene,handle,drawn=-1,last=0,active=false
  let suspended=false
  const screenSmall=matchMedia('(max-width:600px)')
  const canvas=document.getElementById('scene'),ctx=canvas.getContext('2d',{alpha:false})
  const video=document.getElementById('mapVideo')
  const textures=new Map(),tints=new Map()
  let pixels=0
  function texture(name,color){
    const src=scene.urls[name]
    if(!src)return
    let image=textures.get(name)
    if(!image){
      image=new Image()
      image.onload=redraw
      image.src=src
      textures.set(name,image)
    }
    if(!image.complete||!image.naturalWidth)return
    if(!color||color.every(n=>n===255))return image
    const id=name+':'+color.join(',')
    if(tints.has(id))return tints.get(id)
    const area=image.width*image.height
    if(tints.size>=512||pixels+area>12000000)releaseTints()
    const result=document.createElement('canvas')
    result.width=image.width
    result.height=image.height
    const c=result.getContext('2d')
    c.fillStyle='rgb('+color.join(',')+')'
    c.fillRect(0,0,result.width,result.height)
    c.globalCompositeOperation='multiply'
    c.drawImage(image,0,0)
    c.globalCompositeOperation='destination-in'
    c.drawImage(image,0,0)
    pixels+=area
    tints.set(id,result)
    return result
  }
  function releaseTints(){
    for(const c of tints.values())c.width=c.height=0
    tints.clear()
    pixels=0
  }
  function redraw(){
    drawn=-1
    if(active&&scene&&!surface.hidden()&&!handle)handle=requestAnimationFrame(draw)
  }
  function rest(){
    cancelAnimationFrame(handle)
    handle=0
    video.pause()
    releaseTints()
  }
  function display(on){
    active=on
    $('artStatic').classList.toggle('active',!on)
    $('artLive').classList.toggle('active',on)
    $('artStatic').setAttribute('aria-pressed',String(!on))
    $('artLive').setAttribute('aria-pressed',String(on))
    $('stageView').hidden=!on
    theater.story(on)
    $('art').classList.toggle('animated',on)
    if(on)redraw()
    else{
      rest()
      textures.clear()
    }
  }
  function reset(){
    display(false)
    $('flashWarning').close()
    video.removeAttribute('src')
    video.load()
    scene=null
    canvas.width=canvas.height=0
  }
  async function track(t){
    const id=t?.map?t.map+'|'+t.visuals+'|'+t.added:''
    if(key===id)return
    suspended=false
    key=id
    const token=++revision
    reset()
    $('artModes').hidden=true
    $('artLive').disabled=false
    if(!id||surface.saving())return
    const exists=await player.story(t.audio,false).catch(()=>false)
    if(token!==revision)return
    $('artModes').hidden=!exists
    theater.available()
  }
  function fit(img,width,height){
    const scale=Math.max(scene.width/width,480/height)
    ctx.drawImage(img,320-width*scale/2,240-height*scale/2,width*scale,height*scale)
  }
  function draw(now){
    handle=0
    if(!active||!scene||surface.hidden())return
    if(!audio.paused)handle=requestAnimationFrame(draw)
    const t=audio.currentTime*1000
    if(!audio.paused&&now-last<1000/(screenSmall.matches?30:60)-1)return
    last=now
    const hasVideo=scene.video&&!video.error&&video.readyState>=1
    const pos=hasVideo?(t-scene.video.offset)/1000:0
    const playing=hasVideo&&pos>=0&&pos<video.duration
    if(playing){
      video.playbackRate=audio.playbackRate
      if(!video.seeking&&Math.abs(video.currentTime-pos)>(audio.paused ? 0.025 : 0.12))video.currentTime=pos
      if(!audio.paused&&video.paused&&!audio.seeking)video.play().catch(()=>{})
    }
    if(!playing||audio.paused||audio.seeking)video.pause()
    if(t===drawn&&!video.seeking)return
    drawn=t
    ctx.setTransform(canvas.width/scene.width,0,0,canvas.height/480,canvas.width/2-320*canvas.width/scene.width,0)
    ctx.fillStyle='#080709'
    ctx.fillRect(-110,0,860,480)
    if(playing&&video.readyState>=2)fit(video,video.videoWidth,video.videoHeight)
    else if(scene.wall){
      const image=texture(scene.wall)
      if(image)fit(image,image.width,image.height)
    }
    for(const s of scene.sprites){
      if(t>=s.start&&t<=s.end)storyboard.paint(ctx,s,t,texture)
      else if(t<s.start&&s.start-t<800)texture(storyboard.frame(s,s.start))
    }
  }
  function unavailable(){
    reset()
    $('artModes').hidden=true
    theater.available()
    toast(tr('Сториборд недоступен или формат видео не поддерживается'))
  }
  async function show(){
    if(surface.saving())return toast(tr('Отключено в режиме энергосбережения'))
    if(scene)return display(true)
    const token=revision
    $('artLive').disabled=true
    try{
      const data=await player.story(current.audio,true)
      if(token!==revision)return
      if(!data)return unavailable()
      const parsed=storyboard.parse(data.text)
      const sprites=parsed.sprites.filter(s=>data.urls[storyboard.frame(s,s.start)])
      const clip=data.urls[parsed.video?.name]
      if(!sprites.some(s=>s.end>s.start)&&!clip)return unavailable()
      const wall=sprites.some(s=>s.name===parsed.bg)?null:parsed.bg
      scene={urls:data.urls,sprites,wall,video:clip?parsed.video:null,width:data.wide||clip?854:640}
      canvas.width=scene.width*1.5
      canvas.height=720
      if(clip){
        video.muted=true
        video.onerror=()=>{
          if(token!==revision||!scene)return
          if(!sprites.length)unavailable()
          else scene.video=null
        }
        video.onloadeddata=video.onseeked=redraw
        video.src=clip
      }
      if(data.warning)$('flashWarning').showModal()
      else display(true)
    }catch{if(token===revision)unavailable()}
    finally{if(token===revision)$('artLive').disabled=false}
  }
  function init(){
    window.addEventListener('wave-power',()=>{
      if(surface.saving()){
        suspended=active
        $('artModes').hidden=true
        if(suspended){
          $('sceneView').close()
          display(false)
        }else{
          revision++
          reset()
        }
      }else if(suspended&&scene){
        suspended=false
        $('artModes').hidden=false
        display(true)
      }else{
        // A map may have changed or a pending story load may have been cancelled.
        key=''
        track(current)
      }
    })
    $('artStatic').title=tr('Обложка')
    $('artLive').title=tr('Сториборд')
    $('artStatic').onclick=()=>display(false)
    $('artLive').onclick=show
    $('showScene').onclick=()=>{$('flashWarning').close();display(true)}
    $('skipScene').onclick=()=>$('flashWarning').close()
    $('flashWarning').onclose=()=>{if(!active&&scene)reset()}
    $('stageView').onclick=()=>{
      if(screenSmall.matches)return display(false)
      theater.open()
    }
    screenSmall.onchange=()=>{if(screenSmall.matches)$('sceneView').close()}
    audio.addEventListener('pause',()=>{video.pause();redraw()})
    for(const name of ['playing','seeked'])audio.addEventListener(name,redraw)
    window.addEventListener('wave-visibility',()=>surface.hidden()?rest():redraw())
  }
  return {init,track}
})()
