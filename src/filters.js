function chartMatch(track,filters){
  function has(tags,value){
    if(!value)return true
    return value==='?'?!tags?.length:tags?.includes(value)
  }
  function matches(c){
    if(filters.mode&&String(c.mode)!==filters.mode)return false
    if(filters.name&&!c.name?.toLowerCase().includes(filters.name))return false
    if(filters.bpmFrom!=null&&!((c.high??c.bpm)>=filters.bpmFrom))return false
    if(filters.bpmTo!=null&&!((c.low??c.bpm)<=filters.bpmTo))return false
    if(filters.starsFrom!=null&&!(c.stars>=filters.starsFrom))return false
    if(filters.starsTo!=null&&!(c.stars<=filters.starsTo))return false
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
  function sync(songs){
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
  return {sync,display,include,apply:songs=>active&&allowed()?songs.filter(t=>chartMatch(t,state)):songs}
}
if(typeof module!=='undefined')module.exports={chartMatch}
