function bindLibraryModes(){
  const text=(ru,en,ja,zh)=>language()==='ru'?ru:language()==='ja'?ja:language()==='zh'?zh:en
  const picker=$('modePicker'),opener=$('modeOpen'),allButton=document.querySelector('[data-filter="Все"]')
  const field=$('filterMode'),buttons=[]
  const names=['osu!','osu!taiko','osu!catch','osu!mania']
  const allName=()=>text('Все режимы','All modes','すべてのモード','全部模式')
  const label=()=>text('Режим игры','Game mode','ゲームモード','游戏模式')
  const grid=picker.querySelector('.modeGrid'),reset=picker.querySelector('[data-mode=""]')
  const girl=new Image()
  // Mode previews are media, separate from window transitions and the UI motion preference.
  const motion=$('modeMotion')
  let autoplay=localStorage.modeMotion!=='paused',playing=false
  let frame=0,last=null,elapsed=null
  function redraw(now){
    if(picker.hidden||surface.hidden())return
    if(last===null||now-last>=32){
      if(playing)elapsed=(elapsed??0)+(last===null?0:now-last)
      last=now
      for(const b of buttons){
        const canvas=b.querySelector('canvas'),mode=Number(b.dataset.mode)
        const seconds=elapsed===null?[.69,.49,1.31,.84][mode]:elapsed/1000
        drawModeScene(canvas.getContext('2d'),mode,seconds,girl)
      }
    }
    if(playing)frame=requestAnimationFrame(redraw)
  }
  function resume(){
    cancelAnimationFrame(frame)
    last=null
    if(!picker.hidden&&!surface.hidden()&&girl.naturalWidth)frame=requestAnimationFrame(redraw)
  }
  function updateMotion(){
    const symbol=playing?'pause':'play'
    if(motion.dataset.symbol!==symbol){
      motion.dataset.symbol=symbol
      motion.innerHTML=icon(symbol)
    }
    motion.title=playing?text('Приостановить анимации режимов','Pause mode previews','モードのプレビューを一時停止','暂停模式预览'):
      text('Запустить анимации режимов','Play mode previews','モードのプレビューを再生','播放模式预览')
    motion.setAttribute('aria-label',motion.title)
  }
  motion.onclick=()=>{
    playing=!playing
    // A one-off play request in energy saver lasts only until the picker closes.
    if(!surface.saving()){
      autoplay=playing
      localStorage.modeMotion=playing?'play':'paused'
    }
    updateMotion()
    resume()
  }
  function expand(show){
    picker.hidden=!show
    for(const b of [opener,allButton])b.setAttribute('aria-expanded',String(show))
    if(show){
      elapsed=null
      playing=autoplay&&!surface.saving()
      sync()
      if(!girl.src)girl.src='assets/catch-girl.png'
    }
    resume()
  }
  girl.onload=resume
  window.addEventListener('wave-visibility',resume)
  window.addEventListener('wave-power',()=>{
    playing=autoplay&&!surface.saving()
    updateMotion()
    resume()
  })
  const close=()=>expand(false)
  const dismiss=()=>{close();opener.focus({preventScroll:true})}
  $('modeClose').onclick=dismiss
  function select(key){
    dismiss()
    field.value=key
    field.dispatchEvent(new Event('input',{bubbles:true}))
  }
  reset.onclick=()=>select('')
  for(const key of ['0','3','2','1']){
    const b=document.createElement('button')
    b.type='button'; b.dataset.mode=key
    b.innerHTML='<span><i aria-hidden="true"><b></b><b></b><b></b></i>'+names[key]+
      (key==='0'?'<small>stable / lazer</small>':'')+'</span><canvas aria-hidden="true" width="600" height="360"></canvas>'
    b.onclick=()=>select(key)
    grid.append(b);buttons.push(b)
  }
  function sync(){
    updateMotion()
    picker.setAttribute('aria-label',label())
    picker.querySelector('strong').textContent=label()
    reset.textContent=allName()
    $('modeClose').title=text('Закрыть','Close','閉じる','关闭')
    opener.title=label()+' · '+(names[field.value]||allName())
    opener.setAttribute('aria-label',opener.title)
    opener.classList.toggle('chosen',!!field.value)
    for(const button of [reset,...buttons])button.setAttribute('aria-pressed',String(field.value===button.dataset.mode))
  }
  function toggle(e){
    expand(picker.hidden)
    if(!picker.hidden&&e.detail===0)(buttons.find(b=>b.dataset.mode===field.value)||buttons[0]).focus()
  }
  for(const el of [opener,allButton]){
    el.setAttribute('aria-expanded','false')
    el.onkeydown=e=>{
      if(e.key==='ArrowDown'){e.preventDefault();e.stopPropagation();expand(true);buttons[0].focus()}
    }
  }
  // Programmatic All clicks (e.g. URL import) must not open the selector.
  allButton.addEventListener('click',e=>{if(e.isTrusted)toggle(e);else close()})
  opener.onclick=toggle
  document.addEventListener('keydown',e=>{
    if(!picker.hidden&&e.key==='Escape'&&!document.querySelector('dialog[open]')){
      e.preventDefault();e.stopPropagation();dismiss()
    }
  },true)
  picker.onkeydown=e=>{
    e.stopPropagation()
    const i=buttons.indexOf(document.activeElement)
    const next={ArrowDown:(i+2)%4,ArrowUp:(i+2)%4,ArrowLeft:(i+3)%4,ArrowRight:(i+1)%4,Home:0,End:3}[e.key]
    if(next!==undefined){e.preventDefault();buttons[next].focus()}
  }
  sync()
  const status=$('libraryStatus'),retry=status.querySelector('button')
  let failure='',scanning=false
  retry.onclick=()=>load('refresh')
  function show(title,detail=''){
    status.hidden=false;status.classList.toggle('failed',!!failure)
    status.querySelector('strong').textContent=title
    const small=status.querySelector('small')
    small.hidden=!detail;small.textContent=small.title=detail
    retry.hidden=!failure;retry.textContent=text('Повторить','Retry','再試行','重试')
  }
  const numbers=(maps,tracks)=>maps.toLocaleString(language())+text(' карт',' maps',' 譜面',' 张谱面')+' · '+tracks.toLocaleString(language())+text(' треков',' tracks',' 曲',' 首曲目')
  return {close,sync,scanning:()=>scanning,
    begin(action,count){
      scanning=true;failure=''
      status.classList.toggle('first',!count)
      if(!count&&$('list').querySelector('p'))$('list').replaceChildren()
      if(action==='auto')return
      show(action==='cache'?text('Читаем сохранённую библиотеку','Reading saved library','保存したライブラリを読込中','正在读取已保存的曲库'):
        action==='versions'||action==='matches'?text('Объединяем версии','Grouping versions','バージョンを整理中','正在合并版本'):
        text('Ищем карты','Looking for beatmaps','譜面を検索中','正在查找谱面'),count?text('Можно слушать музыку','You can keep listening','再生は続けられます','可继续听歌'):'')
    },
    progress(row){
      if(!scanning)return
      const origin=row.type?'osu!'+row.type:'osu!'
      show(text('Проверяем ','Scanning ','読込中 ','正在扫描 ')+origin+(row.sources>1?' · '+row.source+'/'+row.sources:''),numbers(row.maps,row.tracks))
    },
    group(result){
      const bad=result.sourceInfo?.find(s=>s.errors)
      failure=bad?.root||result.errors?.[0]||''
      if(!failure)show(text('Собираем библиотеку','Organizing library','ライブラリを整理中','正在整理曲库'),numbers((result.sourceInfo||[]).reduce((n,s)=>n+(s.maps||0),0),result.tracks.length))
    },
    fail(message){failure=message||'osu!'},
    finish(action,count){
      scanning=false
      if(failure)show(text('Не всё удалось прочитать','Some files could not be read','一部のファイルを読めません','部分文件无法读取'),failure)
      else status.hidden=true
      if(!count&&action!=='cache'&&!$('list').hidden&&!$('list').querySelector('p'))render(true)
    }}
}
