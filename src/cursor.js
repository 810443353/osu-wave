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
      if(!Number.isInteger(state.size)||state.size<16||state.size>72||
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
  // Keep the real pointer. Only short-lived, non-interactive trail marks are painted.
  const marks=new Map()
  const textTypes=new Set(['text','search','number','password','email','url','tel'])
  let previous=-Infinity
  function clearTrail(){
    previous=-Infinity
    for(const [mark,timer] of marks){
      clearTimeout(timer)
      mark.remove()
    }
    marks.clear()
  }
  root.addEventListener('pointerleave',clearTrail)
  document.addEventListener('pointerleave',clearTrail)
  document.addEventListener('pointercancel',clearTrail)
  document.addEventListener('visibilitychange',clearTrail)
  window.addEventListener('blur',clearTrail)
  window.addEventListener('wave-power',clearTrail)
  byId('customCursor')?.addEventListener('change',clearTrail)
  document.addEventListener('pointermove',event=>{
    if(event.pointerType==='touch'||root.classList.contains('saving'))return
    const target=event.target
    const preview=target.id==='cursorTry'
    const state=preview?draft:saved
    if(!state?.trail||!preview&&!root.classList.contains('custom'))return
    const text=target.isContentEditable||target.tagName==='TEXTAREA'||target.tagName==='INPUT'&&textTypes.has(target.type)
    if(text||event.clientX<0||event.clientY<0||event.clientX>=innerWidth||event.clientY>=innerHeight)return clearTrail()
    if(event.timeStamp-previous<15)return
    previous=event.timeStamp
    const mark=document.createElement('i')
    mark.className='waveTrail'
    mark.setAttribute('aria-hidden','true')
    const size=Math.round(state.size*(state.tail ? .65 : .21))
    mark.style.cssText='width:'+size+'px;height:'+size+'px;left:'+event.clientX+'px;top:'+event.clientY+'px'
    if(state.tail)mark.style.background='center / contain no-repeat url("'+state.tail+'")'
    const layer=target.closest?.('dialog,[popover]')||document.body
    layer.append(mark)
    marks.set(mark,setTimeout(()=>{marks.delete(mark);mark.remove()},240))
  },{passive:true})

  const editor=byId('cursorEditor')
  if(!editor)return
  const skins=byId('cursorSkins')
  const point=byId('cursorPoint'),target=point.querySelector('i')
  const error=byId('cursorError'),open=byId('cursorImport'),save=byId('cursorApply')
  let revision=0
  let showSystem=()=>{}
  if(player.platform==='win32'){
    const test=byId('cursorTest'),keep=byId('cursorKeep'),restore=byId('cursorRestore')
    let status='off',timer,checking=false
    byId('systemCursor').hidden=false
    async function update(action='status'){
      if(checking)return
      checking=true
      clearTimeout(timer)
      test.disabled=keep.disabled=restore.disabled=true
      try{
        let value
        if(action==='test'){
          const size=draft.size
          value={size,x:Math.round(draft.x*(size-1)),y:Math.round(draft.y*(size-1)),image:render(bitmap,size)}
        }
        status=await player.systemCursor(action,value)
      }catch{status='error'}
      checking=false
      test.disabled=keep.disabled=restore.disabled=false
      if(status==='trial'&&!editor.open)return update('restore')
      test.hidden=status==='trial'||status==='active'
      restore.hidden=!test.hidden
      keep.hidden=status!=='trial'
      byId('cursorState').textContent=tr(status==='trial'?'Без подтверждения прежняя стрелка вернётся через 15 секунд.':
        status==='active'?'Стрелка Windows изменена до выхода из плеера. След виден только в плеере.':
        status==='error'?'Ошибка курсора. Проверьте схему указателей в настройках мыши Windows.':
        'Проба заменит обычную стрелку во всей Windows. Остальные указатели и сохранённая схема останутся прежними.')
      if(status==='trial')timer=setTimeout(()=>update(),15100)
    }
    test.onclick=()=>update('test')
    keep.onclick=()=>update('keep')
    restore.onclick=()=>update('restore')
    showSystem=()=>update()
    editor.addEventListener('close',()=>{if(status==='trial')update('restore')})
    byId('defaults').addEventListener('click',()=>update('restore'))
  }
  function draw(){
    byId('cursorName').textContent=draft.name
    byId('cursorSize').value=draft.size
    byId('cursorSize').style.setProperty('--progress',(draft.size-16)/56*100+'%')
    byId('cursorTrail').checked=draft.trail
    byId('cursorValue').textContent=draft.size+' px'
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
  byId('cursorTrail').onchange=e=>{draft.trail=e.target.checked;clearTrail()}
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
    try{localStorage.setItem(key,JSON.stringify(draft))}
    catch{error.textContent=tr('Не удалось сохранить курсор');error.hidden=false;return}
    await apply({...draft})
    const enabled=byId('customCursor')
    if(!enabled.checked)enabled.click()
    editor.close()
  }
  byId('defaults').addEventListener('click',()=>{
    localStorage.removeItem(key)
    apply(defaults())
  })
})()
