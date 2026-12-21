function chartMatch(track,filters){
  function has(tags,value){
    if(!value)return true
    return value==='?'?!tags?.length:tags?.includes(value)
  }
  function matches(c){
    if(filters.mode&&String(c.mode)!==filters.mode)return false
    if(filters.name&&!c.name?.toLowerCase().includes(filters.name))return false
    const high=c.high??c.bpm,low=c.low??c.bpm
    if(filters.bpmFrom!=null&&!(Number.isFinite(high)&&high>=filters.bpmFrom))return false
    if(filters.bpmTo!=null&&!(Number.isFinite(low)&&low<=filters.bpmTo))return false
    if(filters.starsFrom!=null&&!(Number.isFinite(c.stars)&&c.stars>=filters.starsFrom))return false
    if(filters.starsTo!=null&&!(Number.isFinite(c.stars)&&c.stars<=filters.starsTo))return false
    return has(c.genre,filters.genre)&&has(c.lang,filters.lang)
  }
  // Every condition must hold on the same difficulty of the playing file.
  const rows=track.recordings&&!track.split?track.recordings:[track]
  return rows.some(t=>t.charts?.some(matches)||t.stableCopy?.charts?.some(matches)||
    !t.charts?.length&&!t.stableCopy?.charts?.length&&matches({}))
}
function bindChartFilters(){
  const panel=$('filtersPane'),toggle=$('filtersOpen'),clear=$('filterReset')
  const mode=$('filterMode'),genre=$('filterGenre'),lang=$('filterLang'),name=$('diffName')
  const fields=['bpmFrom','bpmTo','starsFrom','starsTo']
  let state={},active=false,tags={genre:[],lang:[]}
  const formatRange=(a,b)=>a==null?'≤ '+b:b==null?'≥ '+a:a===b?a:a+'–'+b
  function options(){
    for(const [el,values] of [[genre,tags.genre],[lang,tags.lang]]){
      const saved=el.value
      el.replaceChildren(new Option(tr('Все'),''),...values.map(s=>new Option(s,s)),new Option(tr('Не указано'),'?'))
      el.value=saved
      if(el.selectedIndex<0)el.selectedIndex=0
    }
  }
  const tempo=$('tempoRead'),status=$('tempoStatus')
  let raw=[],running=false,stop=false,remaining=0,noTiming=0,message='',detail=''
  function showTempo(){
    const saving=surface.saving()
    tempo.disabled=running?stop:saving||busy
    tempo.hidden=!running&&!remaining
    tempo.textContent=tr(running?'Пауза':'Уточнить BPM из файлов lazer')
    if(running)status.textContent=detail
    else if(remaining&&saving)status.textContent=tr('Отключите энергосбережение для анализа')
    else if(message)status.textContent=tr(message)+detail
    else if(remaining)status.textContent=remaining.toLocaleString(language())
    else status.textContent=tr('Изменения BPM учтены')+(noTiming?' · '+tr('Без таймингов')+' '+noTiming:'')
  }
  function pendingTempos(){
    let total=0
    remaining=0
    noTiming=0
    for(const t of raw){
      if(t.source!=='lazer')continue
      for(const chart of t.charts||[]){
        if(!chart.file)continue
        total++
        if(chart.noTiming)noTiming++
        else if(!Number.isFinite(chart.low)||!Number.isFinite(chart.high))remaining++
      }
    }
    $('tempoTools').hidden=!total
    showTempo()
  }
  tempo.onclick=async()=>{
    if(running){stop=true;showTempo();return}
    if(busy||surface.saving())return
    running=true
    stop=false
    message=''
    detail='…'
    showTempo()
    const charts=new Map()
    for(const t of raw)if(t.source==='lazer')for(const c of t.charts||[]){
      if(!c.file)continue
      if(!charts.has(c.file))charts.set(c.file,[])
      charts.get(c.file).push(c)
    }
    try{
      let action='start'
      for(;;){
        const result=await player.tempoBatch(action)
        if(!result)throw Error('library changed')
        for(const [file,low,high] of result.changes||[]){
          for(const chart of charts.get(file)||[]){
            if(low===undefined)chart.noTiming=true
            else{chart.low=low;chart.high=high}
          }
        }
        if(result.stopped||result.done===result.total){
          detail=''
          if(result.unsaved)message='Не удалось сохранить кэш BPM'
          else if(result.stopped)message='Сканирование приостановлено'
          else if(result.skipped){message='Пропущено карт';detail=' · '+result.skipped}
          break
        }
        detail=result.done.toLocaleString(language())+' / '+result.total.toLocaleString(language())
        showTempo()
        action=stop||surface.saving()?'stop':'next'
      }
    }catch{message='Повторите после обновления библиотеки';detail=''}
    finally{
      running=false
      pendingTempos()
      if(allowed()&&active)render(true)
    }
  }
  window.addEventListener('wave-power',()=>{
    if(running&&surface.saving())stop=true
    showTempo()
  })
  function sync(songs,tracks){
    if(raw!==tracks){
      raw=tracks
      if(!running)message=detail=''
      pendingTempos()
    }
    const genres=new Set(),languages=new Set()
    for(const t of songs){
      for(const row of t.recordings&&!t.split?music.copies(t):[t,t.stableCopy]){
        for(const c of row?.charts||[]){
          if(c.genre)for(const value of c.genre)genres.add(value)
          if(c.lang)for(const value of c.lang)languages.add(value)
        }
      }
    }
    tags={genre:[...genres].sort(),lang:[...languages].sort()}
    options()
    read()
  }
  function read(){
    state={mode:mode.value,genre:genre.value,lang:lang.value,name:name.value.trim().toLowerCase()}
    for(const id of fields){
      const value=$(id).valueAsNumber
      if(Number.isFinite(value))state[id]=value
    }
    active=Object.values(state).some(value=>value!=='')
  }
  function allowed(){
    return shelf.group()==='Все'&&filter!=='hidden'
  }
  function display(count){
    libraryUI.sync()
    toggle.hidden=!allowed()
    clear.hidden=!active||!allowed()
    toggle.classList.toggle('active',active)
    if(!clear.hidden){
      const summary=[]
      if(state.mode)summary.push(mode.selectedOptions[0].textContent)
      for(const [a,b,unit] of [['bpmFrom','bpmTo','BPM'],['starsFrom','starsTo','★']]){
        if(state[a]!=null||state[b]!=null)summary.push(formatRange(state[a],state[b])+' '+unit)
      }
      if(state.name)summary.push(name.value.trim())
      for(const field of [genre,lang])if(field.value)summary.push(field.value==='?'?tr('Не указано'):field.value)
      clear.querySelector('span').textContent=summary.join(' · ')
    }
    const invalid=state.bpmFrom>state.bpmTo||state.starsFrom>state.starsTo||fields.some(id=>!$(id).validity.valid)
    $('filtersDone').disabled=invalid
    $('filterTotal').textContent=invalid?tr('Проверьте границы диапазона'):tr('Треки')+' · '+count.toLocaleString(language())
  }
  function clearFields(){
    for(const el of panel.querySelectorAll('input,select'))el.value=''
    read()
  }
  function reset(){
    clearFields()
    render()
  }
  function include(track){
    if(!active||chartMatch(track,state))return
    const saved=Array.from(panel.querySelectorAll('input,select'),el=>[el,el.value])
    clearFields()
    return ()=>{
      for(const [el,value] of saved)el.value=value
      read()
      render()
    }
  }
  function place(){
    const rect=toggle.getBoundingClientRect()
    panel.style.left=Math.max(8,rect.right-panel.offsetWidth)+'px'
    panel.style.top=Math.max(10,Math.min(rect.bottom+8,innerHeight-panel.offsetHeight-12))+'px'
  }
  panel.ontoggle=()=>{
    if(!panel.matches(':popover-open'))return
    showTempo()
    options()
    place()
  }
  panel.oninput=()=>{read();render()}
  $('resetCharts').onclick=clear.onclick=reset
  $('filtersDone').onclick=()=>panel.hidePopover()
  window.addEventListener('resize',()=>{
    if(!panel.matches(':popover-open'))return
    if(innerWidth<600)panel.hidePopover()
    else place()
  })
  return {sync,display,include,showTempo,apply:songs=>active&&allowed()?songs.filter(t=>chartMatch(t,state)):songs}
}
if(typeof module!=='undefined')module.exports={chartMatch}
