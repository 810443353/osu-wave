(()=>{
  const root=document.documentElement
  const byId=id=>document.getElementById(id)
  const key='waveCursor'
  const defaults=()=>({name:'osu!wave',size:30,x:2/28,y:2/30,corner:true,trail:false})
  const clamp=n=>Math.min(1,Math.max(0,n))
  const valid=url=>typeof url==='string'&&url.length<130000&&/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(url)
  function read(){
    try{
      const state=JSON.parse(localStorage.getItem(key))
      if(!Number.isInteger(state.size)||state.size<16||state.size>128||
         ![state.x,state.y].every(n=>Number.isFinite(n)&&n>=0&&n<=1)||
         (state.image&&!valid(state.image))||(state.tail&&!valid(state.tail)))return defaults()
      return state
    }catch{return defaults()}
  }
  async function load(url){
    const img=new Image()
    img.src=url
    await img.decode()
    return img
  }
  function render(img,size,middle){
    const canvas=document.createElement('canvas')
    canvas.width=canvas.height=size
    const ctx=canvas.getContext('2d')
    const ratio=size/Math.max(img.naturalWidth,img.naturalHeight)
    function draw(bitmap,scale){
      const w=bitmap.naturalWidth*scale,h=bitmap.naturalHeight*scale
      ctx.drawImage(bitmap,(size-w)/2,(size-h)/2,w,h)
    }
    draw(img,ratio)
    if(middle)draw(middle.img,ratio*middle.ratio)
    const pixels=ctx.getImageData(0,0,size,size).data
    let visible=0
    for(let i=3;i<pixels.length;i+=4)if(pixels[i]>40)visible++
    if(visible<3)throw Error('Invisible cursor')
    return canvas.toDataURL()
  }
  function style(img,state){
    const point=n=>Math.round((state.size-1)*n)
    return 'url("'+render(img,state.size)+'") '+point(state.x)+' '+point(state.y)
  }
  const builtin=load('assets/cursor.svg')
  let saved=read(),stamp=0,draft,bitmap
  async function apply(state){
    const id=++stamp
    saved=state
    root.classList.remove('skinCursor','skinArrow')
    root.style.removeProperty('--customShape')
    if(!state.image&&state.size===30&&state.corner)return
    try{
      const img=await (state.image?load(state.image):builtin)
      if(id!==stamp)return
      root.style.setProperty('--customShape',style(img,state))
      root.classList.add(state.image?'skinCursor':'skinArrow')
    }catch{saved=defaults()}
  }
  apply(saved)
  window.addEventListener('storage',e=>{if(e.key===key)apply(read())})
  // The native cursor handles normal motion. The trail is a single, short
  // history of pointer samples, painted only while the pointer is moving.
  const path=[],life=145
  let mark,canvas,trailState,texture,frame=0,press,pressed,release,pressState
  function overlay(name,layer){
    const el=document.createElement('div')
    el.className=name
    el.setAttribute('aria-hidden','true')
    layer.append(el)
    return el
  }
  function place(el,x,y){
    el.style.transform='translate3d('+x+'px,'+y+'px,0)'
  }
  function clearTrail(){
    if(frame)cancelAnimationFrame(frame)
    frame=0
    path.length=0
    mark?.remove()
    mark=canvas=trailState=null
  }
  function clearPress(){
    clearTimeout(release)
    pressed?.classList.remove('wavePressed')
    press?.remove()
    press=pressed=pressState=null
  }
  function resetPointer(){
    clearTrail()
    clearPress()
  }
  function drawTrail(now){
    frame=0
    while(path.length&&now-path[0].at>life)path.shift()
    if(!path.length||!mark.isConnected||root.classList.contains('saving'))return clearTrail()
    const head=path.at(-1),size=trailState.size
    const textured=texture?.complete&&texture.naturalWidth
    const width=size*(textured ? .65:.21)
    let left=head.x,right=head.x,top=head.y,bottom=head.y
    for(const p of path){
      left=Math.min(left,p.x);right=Math.max(right,p.x)
      top=Math.min(top,p.y);bottom=Math.max(bottom,p.y)
    }
    left=Math.floor(left-width)
    top=Math.floor(top-width)
    // Grow in small blocks instead of allocating a full-window HiDPI surface.
    const block=n=>Math.ceil(n/128)*128
    const w=block(right-left+width),h=block(bottom-top+width)
    if(canvas.width<w)canvas.width=w
    if(canvas.height<h)canvas.height=h
    place(mark,head.x,head.y)
    place(canvas,left-head.x,top-head.y)
    const ctx=canvas.getContext('2d')
    ctx.clearRect(0,0,canvas.width,canvas.height)
    ctx.fillStyle='#ff80ab'
    let previous=path[0]
    for(const p of path){
      const dx=p.x-previous.x,dy=p.y-previous.y
      const steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)/Math.max(1,width*.12)))
      for(let j=1;j<=steps;j++){
        const f=j/steps
        const age=now-previous.at-(p.at-previous.at)*f
        const strength=clamp(1-age/life)
        const d=width*(.32+.68*strength)
        const x=previous.x+dx*f-left,y=previous.y+dy*f-top
        ctx.globalAlpha=strength*strength*(textured ? .53:.4)
        if(textured)ctx.drawImage(texture,x-d/2,y-d/2,d,d)
        else{
          ctx.beginPath()
          ctx.arc(x,y,d/2,0,2*Math.PI)
          ctx.fill()
        }
      }
      previous=p
    }
    frame=requestAnimationFrame(drawTrail)
  }
  function trail(e,state,layer){
    if(mark&&(trailState!==state||mark.parentNode!==layer))clearTrail()
    if(!mark){
      trailState=state
      mark=overlay('waveTrail',layer)
      canvas=document.createElement('canvas')
      mark.append(canvas)
      place(mark,e.clientX,e.clientY)
      texture=null
      if(state.tail){
        texture=new Image()
        texture.src=state.tail
      }
    }
    const samples=e.getCoalescedEvents?.()
    const now=performance.now()
    for(const sample of samples?.length?samples:[e]){
      const p={x:sample.clientX,y:sample.clientY,at:now+sample.timeStamp-e.timeStamp}
      if(p.x<0||p.y<0||p.x>=innerWidth||p.y>=innerHeight)continue
      // Collapse excess input samples without losing the start of each curve.
      if(path.length>1&&p.at-path.at(-2).at<3)path[path.length-1]=p
      else path.push(p)
    }
    if(path.length>128)path.splice(0,path.length-128)
    if(!frame)frame=requestAnimationFrame(drawTrail)
  }
  function expand(e,state,layer){
    clearPress()
    if(root.classList.contains('still'))return
    const img=state.image
    const size=img?state.size:26
    const hotspot=n=>Math.round((size-1)*(img?n:.5))
    const x=hotspot(state.x),y=hotspot(state.y)
    press=overlay('wavePress',layer)
    pressState=state
    const face=document.createElement('i')
    face.style.cssText='width:'+size+'px;height:'+size+'px;left:-'+x+'px;top:-'+y+'px;transform-origin:'+x+'px '+y+'px'
    if(img)face.style.backgroundImage='url("'+img+'")'
    else{
      press.classList.add('pulse')
      release=setTimeout(clearPress,250)
    }
    press.append(face)
    place(press,e.clientX,e.clientY)
  }
  function pointer(e){
    if(e.pointerType==='touch'||root.classList.contains('saving'))return
    const target=e.target
    const preview=target.id==='cursorTry'
    const state=preview?draft:saved
    const enabled=state&&(preview||root.classList.contains('custom'))
    if(!enabled||(!press&&!state.trail&&e.type==='pointermove')){
      if(mark||press)resetPointer()
      return
    }
    if(target.isContentEditable||target.matches('textarea,input:not([type]),input:is([type=text],[type=search],[type=number],[type=password],[type=email],[type=url],[type=tel]),#cursorPoint')||
       e.clientX<0||e.clientY<0||e.clientX>=innerWidth||e.clientY>=innerHeight)return resetPointer()
    const layer=target.closest('dialog,[popover]')||document.body
    if(e.type==='pointerdown')expand(e,state,layer)
    if(press&&(pressState!==state||press.parentNode!==layer))clearPress()
    if(press&&state.image){
      if(pressed!==target){
        pressed?.classList.remove('wavePressed')
        pressed=target
        pressed.classList.add('wavePressed')
      }
      place(press,e.clientX,e.clientY)
    }
    if(state.trail&&e.type==='pointermove')trail(e,state,layer)
    else if(!state.trail&&mark)clearTrail()
  }
  document.addEventListener('pointermove',pointer,{passive:true,capture:true})
  document.addEventListener('pointerdown',pointer,{passive:true,capture:true})
  document.addEventListener('pointerup',()=>{
    if(!press||!pressState.image)return
    press.classList.add('released')
    clearTimeout(release)
    release=setTimeout(clearPress,145)
  },true)
  root.addEventListener('pointerleave',resetPointer)
  for(const name of ['pointerleave','pointercancel','visibilitychange'])document.addEventListener(name,resetPointer)
  for(const name of ['blur','wave-power','wave-visibility'])window.addEventListener(name,resetPointer)
  document.addEventListener('close',e=>{
    if(!e.target.open&&(e.target.contains(mark)||e.target.contains(press)))resetPointer()
  },true)
  byId('customCursor')?.addEventListener('change',resetPointer)

  const editor=byId('cursorEditor')
  if(!editor)return
  const skins=byId('cursorSkins')
  const point=byId('cursorPoint'),target=point.querySelector('i')
  const error=byId('cursorError'),open=byId('cursorImport'),save=byId('cursorApply')
  let revision=0
  let persistent=saved.windows===true
  let showSystem=()=>{}
  let shapeChanged=()=>{},syncTrail=()=>{}
  async function saveChoice(){
    try{draft.windows=persistent;localStorage.setItem(key,JSON.stringify(draft))}
    catch{error.textContent=tr('Не удалось сохранить курсор');error.hidden=false;return false}
    await apply({...draft})
    const enabled=byId('customCursor')
    if(!enabled.checked)enabled.click()
    return true
  }
  if(player.platform==='win32'){
    const test=byId('cursorTest'),keep=byId('cursorKeep'),restore=byId('cursorRestore')
    let status='off',timer,checking=false,shape,restoreRequested=false
    byId('systemCursor').hidden=false
    const hasTrail=()=>!!(editor.open?draft:saved).trail&&!root.classList.contains('saving')
    syncTrail=()=>{
      if(status==='trial'||status==='active')player.systemCursor('trail',hasTrail()).catch(()=>{})
    }
    // A changed image or hotspot needs its own 15 second confirmation.
    shapeChanged=()=>{
      if(shape&&['image','tail','size','x','y'].some(k=>shape[k]!==draft[k]))update('restore')
    }
    async function update(action='status'){
      if(action==='restore'){
        persistent=false
        if(saved.windows){
          delete saved.windows
          try{localStorage.setItem(key,JSON.stringify(saved))}catch{localStorage.removeItem(key)}
        }
      }
      if(checking){
        if(action==='restore')restoreRequested=true
        return
      }
      checking=true
      clearTimeout(timer)
      test.disabled=keep.disabled=restore.disabled=true
      try{
        let value
        const startup=action==='resume'
        if(action==='test'||startup){
          const state=startup?saved:draft
          const size=state.size
          const img=startup?await (state.image?load(state.image):builtin):bitmap
          shape={...state}
          value={size,x:Math.round(state.x*(size-1)),y:Math.round(state.y*(size-1)),image:render(img,size),
            trail:hasTrail(),tail:state.tail,hand:state.image?null:render(await load('assets/target.svg'),26)}
        }
        status=await player.systemCursor(startup?'test':action,value)
        if(startup&&status==='trial'&&persistent&&!restoreRequested)status=await player.systemCursor('keep')
        if(status==='active'&&action==='keep'&&!restoreRequested){
          persistent=true
          if(!await saveChoice())restoreRequested=true
        }
      }catch{status='error'}
      checking=false
      test.disabled=keep.disabled=restore.disabled=false
      if(status!=='trial'&&status!=='active')shape=null
      if(restoreRequested||status==='trial'&&!editor.open){
        restoreRequested=false
        return update('restore')
      }
      syncTrail()
      test.hidden=status==='trial'||status==='active'
      restore.hidden=!test.hidden
      keep.hidden=status!=='trial'
      save.textContent=tr(status==='active'?'Готово':'Только в плеере')
      byId('cursorState').textContent=tr(status==='trial'?'Нажмите «Запомнить» за 15 секунд, чтобы включать этот курсор при запуске osu!wave.':
        status==='active'?'Курсор Windows сохранён. При выходе вернётся прежний, при следующем запуске включится выбранный.':
        status==='error'?'Ошибка курсора. Проверьте схему указателей в настройках мыши Windows.':
        'Включите курсор в Windows. Нажмите «Запомнить», чтобы применять его при каждом запуске плеера.')
      if(status==='trial')timer=setTimeout(()=>update(),15100)
    }
    function resume(){
      if(!persistent||!saved.windows||!byId('customCursor').checked||editor.open||checking)return
      if(document.hasFocus())update('resume')
      else window.addEventListener('focus',resume,{once:true})
    }
    if(persistent)setTimeout(resume,100)
    test.onclick=()=>update('test')
    keep.onclick=()=>update('keep')
    restore.onclick=()=>update('restore')
    showSystem=()=>update()
    editor.addEventListener('close',()=>{if(status==='trial')update('restore');else syncTrail()})
    window.addEventListener('wave-power',syncTrail)
    byId('customCursor').addEventListener('change',e=>{if(!e.target.checked)update('restore')})
    byId('defaults').addEventListener('click',()=>update('restore'))
  }
  function draw(){
    shapeChanged()
    byId('cursorName').textContent=draft.name
    byId('cursorSize').value=draft.size
    byId('cursorSize').style.setProperty('--progress',(draft.size-16)/112*100+'%')
    byId('cursorTrail').checked=draft.trail
    byId('cursorValue').textContent=Number((draft.size/64).toFixed(2))+'× · '+draft.size+' px'
    byId('cursorAnchor').value=draft.corner?'corner':draft.x===.5&&draft.y===.5?'center':'manual'
    point.querySelector('img').src=render(bitmap,96)
    target.style.left=draft.x*100+'%'
    target.style.top=draft.y*100+'%'
    byId('cursorTry').style.cursor=style(bitmap,draft)+',default'
  }
  async function change(state){
    const id=++revision
    const img=await (state.image?load(state.image):builtin)
    if(id!==revision)return
    // Validate the final image even at the smallest selectable size.
    render(img,16)
    draft=state
    bitmap=img
    error.hidden=true
    draw()
  }
  let catalogRevision=0
  async function listSkins(){
    if(!editor.open)return
    const id=++catalogRevision
    skins.hidden=true
    const names=await player.listCursors().catch(()=>[])
    if(!editor.open||id!==catalogRevision)return
    skins.length=1
    names.forEach((name,index)=>skins.add(new Option(name,String(index))))
    skins.hidden=!names.length
  }
  window.addEventListener('wave-skins',listSkins)
  editor.addEventListener('close',()=>{catalogRevision++;revision++;clearTrail()})
  byId('cursorOpen').onclick=async()=>{
    await change({...saved}).catch(()=>change(defaults()))
    editor.showModal()
    showSystem()
    await listSkins()
  }
  open.onclick=()=>choose()
  skins.onchange=()=>{if(skins.value!=='')choose(Number(skins.value))}
  async function choose(index){
    const id=++revision
    open.disabled=save.disabled=skins.disabled=true
    try{
      const data=await player.pickCursor(index)
      if(!data||!editor.open||id!==revision)return
      if(data.error)throw Error('cursor')
      const img=await load(data.base.data)
      const middle=data.middle&&{img:await load(data.middle.data),ratio:data.base.scale/data.middle.scale}
      const state={...draft,name:data.name,image:render(img,128,middle),corner:!data.centered,
        x:data.centered ? .5 : 0,y:data.centered ? .5 : 0,tail:null}
      if(data.trail){
        try{state.tail=render(await load(data.trail.data),64)}catch{}
      }
      if(id===revision)await change(state)
    }catch{
      error.textContent=tr('Не удалось открыть курсор. Выберите скин с cursor.png или видимый PNG до 1024 × 1024 и 2 МБ.')
      error.hidden=false
    }finally{open.disabled=save.disabled=skins.disabled=false;skins.value=''}
  }
  byId('cursorSize').oninput=e=>{draft.size=e.target.valueAsNumber;draw()}
  byId('cursorTrail').onchange=e=>{draft.trail=e.target.checked;clearTrail();syncTrail()}
  byId('cursorAnchor').onchange=e=>{
    draft.corner=e.target.value==='corner'
    draft.x=draft.y=draft.corner?0:.5
    if(draft.corner&&!draft.image){draft.x=2/28;draft.y=2/30}
    draw()
  }
  point.onclick=e=>{
    const box=point.getBoundingClientRect()
    draft.x=e.detail?clamp((e.clientX-box.left)/box.width):.5
    draft.y=e.detail?clamp((e.clientY-box.top)/box.height):.5
    draft.corner=false
    draw()
  }
  byId('cursorReset').onclick=()=>change(defaults())
  save.onclick=async()=>{
    if(await saveChoice())editor.close()
  }
  byId('defaults').addEventListener('click',()=>{
    localStorage.removeItem(key)
    apply(defaults())
  })
})()
