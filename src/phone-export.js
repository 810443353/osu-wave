(()=>{
  const dialog=$('exportDialog'),rows=$('exportRows'),search=$('exportSearch'),master=$('exportAll')
  const summary=$('exportSummary'),pc=$('exportPc'),send=$('exportSend'),save=$('exportSave'),cancel=$('exportCancel'),progress=$('exportProgress')
  const selected=new Set(),picked=new Set()
  let songs=[],lists=[],matches=[],byList=false,running=false
  const group=()=>byList?lists:songs
  const marked=()=>byList?picked:selected
  function update(){
    const total=new Set(selected)
    for(const list of picked)for(const url of list.songs)total.add(url)
    summary.textContent=tr('Выбрано треков')+' · '+total.size+(picked.size?'   /   '+tr('Плейлисты')+' · '+picked.size:'')
    pc.disabled=send.disabled=save.disabled=!total.size||running
    master.checked=marked().size===group().length&&!!group().length
    master.indeterminate=!!marked().size&&!master.checked
    master.disabled=!group().length
  }
  function more(){
    const start=rows.childElementCount
    for(const item of matches.slice(start,start+100)){
      const line=tag('label','','line'),check=tag('input'),info=tag('div')
      check.type='checkbox'
      const value=byList?item:item.audio
      check.checked=marked().has(value)
      check.onchange=()=>{
        if(check.checked)marked().add(value)
        else marked().delete(value)
        update()
      }
      const title=byList?item.name:music.title(item)
      const note=byList?tr('Треки в архиве')+' · '+item.songs.length+(item.missing?'   /   '+tr('Недоступно')+' · '+item.missing:''):music.artist(item)
      line.title=title+' — '+note
      info.append(tag('b',title),tag('small',note))
      const art=tag('div','','exportArt')
      const covers=byList?item.art:[item.cover]
      for(const path of covers){
        if(!path)continue
        const thumb=tag('img')
        thumb.alt=''
        thumb.loading='lazy'
        thumb.src=path
        thumb.onerror=()=>thumb.remove()
        art.append(thumb)
      }
      if(art.childElementCount===4)art.classList.add('collage')
      if(!art.childElementCount)art.innerHTML=icon(byList?'playlists':'library')
      line.append(check,art,info)
      rows.append(line)
    }
  }
  rows.onscroll=()=>{if(rows.scrollHeight-rows.scrollTop-rows.clientHeight<140)more()}
  function render(){
    const q=search.value.trim().toLowerCase()
    matches=group().filter(t=>!q||(byList?t.name.toLowerCase().includes(q):music.matches(t,q)))
    rows.replaceChildren()
    rows.scrollTop=0
    more()
    if(!matches.length)rows.append(tag('p',tr(q?'Нет совпадений':byList?'Нет локальных плейлистов':'Нет локальных треков')))
    update()
  }
  function tab(value){
    byList=value
    $('exportSongs').setAttribute('aria-pressed',String(!value))
    $('exportLists').setAttribute('aria-pressed',String(value))
    $('exportMaster').lastElementChild.textContent=tr(value?'Все плейлисты':'Вся локальная библиотека')+' · '+group().length
    search.value=''
    search.placeholder=tr(value?'Поиск плейлиста':'Поиск по названию или исполнителю')
    search.setAttribute('aria-label',search.placeholder)
    render()
  }
  master.onchange=()=>{
    marked().clear()
    if(master.checked)for(const item of group())marked().add(byList?item:item.audio)
    render()
  }
  search.oninput=render
  $('exportSongs').onclick=()=>tab(false)
  $('exportLists').onclick=()=>tab(true)
  function openExport(){
    songs=all.filter(t=>['stable','lazer'].includes(t.source)&&t.audio?.startsWith('file:///')&&!journal.hidden(t))
    const resolve=music.index(all.filter(t=>['stable','lazer'].includes(t.source)&&t.audio?.startsWith('file:///')))
    lists=JSON.parse(localStorage.playlists||'[]').map(p=>{
      const tracks=p.songs.map(resolve).filter(Boolean)
      const urls=tracks.map(t=>t.audio)
      const art=p.cover?[p.cover]:tracks.slice(0,4).map(t=>t.cover).filter(Boolean)
      return {name:p.name,songs:urls,missing:p.songs.length-urls.length,art:art.length===4?art:art.slice(0,1)}
    }).filter(p=>p.songs.length)
    selected.clear()
    picked.clear()
    $('exportShow').hidden=true
    $('exportPick').hidden=pc.hidden=send.hidden=save.hidden=false
    tab(false)
    dialog.showModal()
    search.focus()
  }
  $('phoneExport').onclick=openExport
  for(const id of ['foldersExportPc','transferExportPc']){
    const btn=$(id)
    if(btn)btn.onclick=()=>{
      for(const modal of ['folders','transferView','preferences'])
        if($(modal)?.open)$(modal).close()
      openExport()
    }
  }
  $('exportClose').onclick=()=>dialog.close()
  dialog.oncancel=e=>{if(running)e.preventDefault()}
  dialog.onclose=()=>{rows.replaceChildren();songs=[];lists=[];matches=[];picked.clear();selected.clear()}
  $('exportShow').onclick=()=>player.phoneExport('show')
  cancel.onclick=()=>{cancel.disabled=true;player.phoneExport('cancel')}
  pc.onclick=()=>start('save-pc')
  send.onclick=()=>start('send')
  save.onclick=()=>start('save')
  async function start(action){
    if(running)return
    running=true
    cancel.hidden=progress.hidden=false
    cancel.disabled=true
    $('exportPick').hidden=pc.hidden=send.hidden=save.hidden=$('exportClose').hidden=true
    progress.removeAttribute('value')
    summary.textContent=tr(action==='send'?'Подготовка музыки':'Выберите папку для архива')
    const timer=setInterval(async()=>{
      const s=await player.phoneExport('status')
      if(!running||!s?.title)return
      cancel.disabled=!!s.cancelled
      if(s.bytes){
        progress.max=s.bytes
        progress.value=s.sent
        summary.textContent=s.waiting?tr('Подтвердите приём на телефоне'):tr('Передача на телефон')+' · '+Math.floor(100*s.sent/s.bytes)+'%'
        return
      }
      progress.max=s.total
      progress.value=s.done
      summary.textContent=(s.done+1)+' / '+s.total+' · '+s.title
    },240)
    let result
    try{result=await player.phoneExport(action,{songs:[...selected],lists:[...picked].map(({name,songs})=>({name,songs}))})}
    catch{result={error:'file'}}
    finally{
      clearInterval(timer)
      running=false
      cancel.hidden=progress.hidden=true
      $('exportClose').hidden=false
    }
    if(result?.delivered){
      summary.textContent=tr('Музыка передана на телефон')
    }else if(result?.folder){
      $('exportShow').hidden=false
      summary.textContent=tr('Готово. Треков')+' · '+result.tracks+(result.skins?'   /   '+tr('Скины')+' · '+result.skins:'')
    }else if(result?.parts){
      $('exportShow').hidden=false
      summary.textContent=tr('Готово. Архивов')+' · '+result.parts
    }else{
      $('exportPick').hidden=pc.hidden=send.hidden=save.hidden=false
      update()
      const reasons={offline:'Откройте osu!wave на телефоне и подключитесь через Connect',declined:'Телефон отклонил передачу',
        timeout:'Время ожидания истекло',failed:'Телефон не смог импортировать музыку'}
      if(reasons[result?.error])summary.textContent=tr(reasons[result.error])
      else if(!result?.cancelled)summary.textContent=tr(result?.error==='selection'?'Обновите библиотеку или выберите меньше треков':
        result?.error==='space'?'Недостаточно места':action==='save-pc'?'Не удалось экспортировать папку':'Не удалось сохранить ZIP')+(result?.title?' · '+result.title:'')
    }
  }
})()
