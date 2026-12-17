(()=>{
  const el=id=>document.getElementById(id)
  const record=el('record'),deck=record.parentElement,toggle=el('recordToggle'),edit=el('recordEdit')
  const editor=el('recordEditor'),color=el('recordColor'),file=el('recordFile'),save=el('recordSave')
  const choices=[...el('recordChoices').children],error=el('recordError')
  const key='waveRecordLabel',defaults=()=>({design:'classic',color:'#f5769d'})
  let draft,revision=0
  function read(){
    try{
      const data=JSON.parse(localStorage.getItem(key))
      if(!/^#[a-f0-9]{6}$/i.test(data.color)||!choices.some(b=>b.dataset.design===data.design))return defaults()
      if(data.design==='photo'&&(typeof data.photo!=='string'||data.photo.length>420000||
         !/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(data.photo)))return defaults()
      return data
    }catch{return defaults()}
  }
  function show(parent,state){
    parent.style.setProperty('--ink',state.color)
    const label=parent.querySelector('.label')
    label.dataset.design=state.design
    label.style.backgroundImage=state.design==='photo'?'url("'+state.photo+'")':''
  }
  function expand(open){
    deck.classList.toggle('pulled',open)
    toggle.setAttribute('aria-expanded',String(open))
    toggle.setAttribute('aria-label',tr(open?'Убрать пластинку':'Выдвинуть пластинку'))
    edit.hidden=!open
  }
  show(record,read())
  toggle.onclick=()=>expand(edit.hidden)
  document.addEventListener('pointerdown',e=>{
    if(!edit.hidden&&!editor.open&&!record.contains(e.target))expand(false)
  },true)
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!edit.hidden&&!document.querySelector('dialog[open],:popover-open')){
      if(document.activeElement===edit)toggle.focus()
      expand(false)
    }
  })
  window.addEventListener('storage',e=>{if(e.key===key)show(record,read())})
  function refresh(){
    error.hidden=true
    color.value=draft.color
    for(const button of choices)button.setAttribute('aria-pressed',String(button.dataset.design===draft.design))
    show(editor,draft)
  }
  edit.onclick=()=>{
    if(edit.hidden)return
    draft=read()
    refresh()
    editor.showModal()
  }
  for(const button of choices)button.onclick=()=>{
    if(button===el('recordPick'))return file.click()
    revision++
    save.disabled=false
    draft={design:button.dataset.design,color:draft.color}
    refresh()
  }
  color.oninput=()=>{draft.color=color.value;refresh()}
  file.onchange=async()=>{
    const input=file.files[0]
    file.value=''
    if(!input)return
    const id=++revision
    save.disabled=true
    let image
    try{
      if(!['image/png','image/jpeg','image/webp'].includes(input.type)||input.size>8*1024*1024)throw Error()
      image=await createImageBitmap(input)
      if(id!==revision||!editor.open)return
      const canvas=document.createElement('canvas'),side=Math.min(image.width,image.height)
      canvas.width=canvas.height=256
      const ctx=canvas.getContext('2d')
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(image,(image.width-side)/2,(image.height-side)/2,side,side,0,0,256,256)
      draft={design:'photo',color:draft.color,photo:canvas.toDataURL()}
      refresh()
    }catch{
      if(id!==revision)return
      error.textContent=tr('PNG, JPG или WebP до 8 МБ')
      error.hidden=false
    }finally{
      image?.close()
      if(id===revision)save.disabled=false
    }
  }
  el('recordReset').onclick=()=>{
    revision++
    save.disabled=false
    draft=defaults()
    refresh()
  }
  save.onclick=()=>{
    try{localStorage.setItem(key,JSON.stringify(draft))}
    catch{error.textContent=tr('Не удалось сохранить оформление пластинки');error.hidden=false;return}
    show(record,draft)
    editor.close()
  }
  editor.addEventListener('close',()=>{
    revision++
    draft=null
    save.disabled=false
    show(editor,defaults())
  })
  el('defaults').addEventListener('click',()=>{
    localStorage.removeItem(key)
    show(record,defaults())
    expand(false)
  })
})()
