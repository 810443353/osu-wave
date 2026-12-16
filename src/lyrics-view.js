const lyricView=(()=>{
  let source='',data,visibleLines,active=-2,token=0,confirm=false
  const showing=()=>!$('lyricPanel').hidden
  function edit(on){
    confirm=false
    $('lyricEditor').hidden=!on
    $('lyricEdit').setAttribute('aria-expanded',String(on))
    $('lyricWarning').hidden=true
    $('lyricLines').hidden=on
    if(!on)tick(true)
  }
  function tick(force=false){
    if(!showing()||!visibleLines?.synced||$('lyricLines').hidden)return
    const list=$('lyricLines')
    const index=lyrics.position(visibleLines.lines,audio.currentTime*1000-data.delay)
    if(index===active&&!force)return
    list.children[active]?.classList.remove('now')
    active=index
    const line=list.children[index]
    line?.classList.add('now')
    const y=line?list.clientHeight/2-line.offsetTop-line.offsetHeight/2:list.clientHeight/2
    list.style.setProperty('--shift',Math.round(y)+'px')
  }
  function render(){
    const variant=data.version,raw=data.files[variant]
    const paired=variant!=='original'&&!!data.files.original&&!!raw
    $('lyricHint').textContent=tr(Object.keys(data.files).length?
      'Выберите версию и добавьте свой файл. Для двух строк нужны совпадающие таймкоды.':
      'Откройте локальный файл LRC с таймкодами или обычный TXT.')
    $('lyricVersion').value=variant
    for(const option of $('lyricVersion').options){
      const label={original:'Оригинал',english:'Английский перевод',latin:'Ромадзи'}[option.value]
      option.textContent=tr(label)+(data.files[option.value]?'  ✓':'')
    }
    $('lyricPair').hidden=!paired
    $('lyricBoth').checked=data.both
    $('lyricDelay').value=data.delay/1000
    $('lyricRemove').hidden=$('lyricDone').hidden=!raw
    $('lyricEdit').hidden=!raw
    const list=$('lyricLines')
    list.replaceChildren()
    const primary=raw&&lyrics.parse(raw)
    visibleLines=primary&&paired&&data.both?lyrics.pair(primary,lyrics.parse(data.files.original)):primary
    $('lyricTiming').hidden=!visibleLines?.synced
    list.classList.toggle('synced',!!visibleLines?.synced)
    list.scrollTop=0
    active=-2
    if(visibleLines){
      const frag=document.createDocumentFragment()
      for(const row of visibleLines.lines){
        const line=tag('div',row.text||'♪')
        if(row.secondary)line.append(tag('small',row.secondary))
        frag.append(line)
      }
      list.append(frag)
    }
  }
  async function act(action,keepOpen=false){
    const id=++token
    const prefs={version:$('lyricVersion').value,both:$('lyricBoth').checked,
      delay:Math.round(Number($('lyricDelay').value)*1000)||0}
    const result=await player.lyrics(source,action,prefs).catch(()=>({error:true}))
    if(id!==token||!showing()||!result)return
    if(result.error){
      edit(true)
      $('lyricWarning').textContent=tr('Не удалось открыть текст. Выберите LRC или TXT в UTF-8 до 128 КБ.')
      $('lyricWarning').hidden=false
      return
    }
    data=result
    render()
    edit(keepOpen||!visibleLines)
  }
  function close(){
    token++
    $('lyricPanel').hidden=true
    $('theaterRoot').classList.remove('withLyrics')
    $('lyricToggle').setAttribute('aria-pressed','false')
    $('lyricLines').replaceChildren()
    visibleLines=data=null
    source=''
  }
  function load(){
    token++
    source=current.audio
    data={version:'original',both:false,delay:0,files:{}}
    render()
    edit(true)
    act('get')
  }
  function track(t){
    const allowed=t.audio?.startsWith('file:')
    $('lyricToggle').disabled=!allowed
    $('lyricToggle').title=tr(allowed?'Текст песни':'Только для локальных треков')
    if(!allowed)close()
    else if(showing()&&source!==t.audio)load()
  }
  function init(){
    $('lyricToggle').onclick=()=>{
      if(showing())return close()
      $('lyricPanel').hidden=false
      $('theaterRoot').classList.add('withLyrics')
      $('lyricToggle').setAttribute('aria-pressed','true')
      load()
    }
    $('lyricClose').onclick=close
    $('lyricEdit').onclick=()=>edit($('lyricEditor').hidden)
    $('lyricDone').onclick=()=>edit(false)
    $('lyricVersion').onchange=()=>{
      // A slot without a file is just a pending import. Keep the saved choice intact.
      const version=$('lyricVersion').value
      if(data?.files[version])return act('prefs',true)
      data.version=version
      render()
      edit(true)
    }
    $('lyricDelay').onchange=$('lyricBoth').onchange=()=>act('prefs',true)
    $('lyricImport').onclick=()=>act('import')
    $('lyricRemove').onclick=()=>{
      if(confirm)return act('remove',true)
      confirm=true
      $('lyricWarning').textContent=tr('Убрать эту версию текста из плеера?')
      $('lyricWarning').hidden=false
    }
    for(const ev of ['timeupdate','seeked','playing'])audio.addEventListener(ev,()=>tick())
    window.addEventListener('resize',()=>tick(true))
  }
  return {init,track,close}
})()
