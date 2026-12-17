(()=>{
  const engine=createTransfer(music,shortcuts,sound,capsuleView)
  const modal=$('transferView'),status=$('dataStatus'),review=$('dataReview')
  const controls=['dataExport','dataImport','dataRestore','dataLegacy','dataMode','dataApply'].map($)
  let pending
  async function snapshot(){
    account.save()
    savePosition()
    const out=engine.pack(localStorage,all)
    const themes=JSON.parse(localStorage.designs||'[]')
    // Convert user-chosen local wallpapers to embedded artwork. Never fetch a remote resource.
    for(const theme of out.settings.designs){
      const src=themes.find(t=>t.id===theme.id)?.photo
      if(!src?.startsWith('file:')||!/\.(png|jpe?g|webp)$/i.test(src))continue
      const img=new Image()
      img.src=src
      await img.decode()
      const canvas=document.createElement('canvas')
      const scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight))
      canvas.width=Math.max(1,Math.round(img.naturalWidth*scale))
      canvas.height=Math.max(1,Math.round(img.naturalHeight*scale))
      canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height)
      theme.photo=canvas.toDataURL('image/webp',.9)
    }
    return JSON.stringify(out)
  }
  function note(){
    $('dataNote').textContent=tr($('dataMode').value==='replace'?
      'Текущая библиотека плеера и оформление будут заменены. Глобальные клавиши нужно включить заново. Файлы osu! останутся на месте.':
      'Плейлисты с одинаковым названием объединятся. Для общих счётчиков берём большее значение. Ваши настройки останутся.')
  }
  function inspect(input,created){
    const summary=engine.plan(input,localStorage,all,false)
    $('dataSource').hidden=!created
    $('dataSource').textContent=created?tr('Копия до v2.0')+' · '+new Date(created).toLocaleDateString(language()):''
    const counts=$('dataCounts')
    counts.replaceChildren()
    for(const [name,value] of [['Плейлисты',input.lists.length],['Плейлисты с тем же именем',summary.conflicts],
      ['Любимые песни',input.favorites.length],['История',input.history.length],['Треки',summary.total],['Нет на диске',summary.missing]]){
      const cell=tag('div',tr(name))
      cell.append(tag('b',value.toLocaleString(language())))
      counts.append(cell)
    }
    pending=input
    note()
    review.hidden=false
  }
  async function action(kind){
    for(const node of controls)node.disabled=true
    status.textContent='…'
    try{
      if(kind==='apply'){
        if(!pending)throw Error('No file')
        const wasPlaying=!audio.paused
        audio.pause()
        try{
          const previous=await snapshot()
          const {values}=engine.plan(pending,localStorage,all,$('dataMode').value==='replace')
          if(!(await player.transfer('backup',previous))?.saved)throw Error('Backup failed')
          if(!modal.open){
            if(wasPlaying)start()
            return
          }
          restoringData=true
          engine.apply(localStorage,values)
          location.reload()
        }catch(e){
          restoringData=false
          if(wasPlaying)start()
          throw e
        }
        return
      }
      review.hidden=true
      pending=null
      const result=await player.transfer(kind,kind==='export'?await snapshot():undefined)
      if(result?.error)throw Error('Transfer failed')
      status.textContent=result?.saved?tr('Сохранено'):''
      if(kind==='legacy'){
        if(!result?.settings)throw Error('No snapshot')
        $('dataMode').value='merge'
        inspect(engine.pack(result.settings,all),result.created)
      }else if(result?.data){
        $('dataMode').value=kind==='restore'?'replace':'merge'
        inspect(engine.read(result.data))
      }
    }catch{status.textContent=tr('Ошибка переноса. Проверьте файл и свободное место.')}
    finally{for(const node of controls)node.disabled=false}
  }
  $('transferOpen').onclick=async()=>{
    review.hidden=true
    status.textContent=''
    $('dataRestore').hidden=$('dataLegacy').hidden=true
    modal.showModal()
    const [restore,legacy]=await Promise.all(['has','hasLegacy'].map(key=>player.transfer(key).catch(()=>false)))
    $('dataRestore').hidden=restore!==true
    $('dataLegacy').hidden=legacy!==true
  }
  modal.onclose=()=>{pending=null}
  $('dataMode').onchange=note
  for(const kind of ['Export','Import','Restore','Legacy','Apply'])$('data'+kind).onclick=()=>action(kind.toLowerCase())
})()
