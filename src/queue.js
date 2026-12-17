function createQueuePanel(order){
  const pane=$('queuePane'),scroller=$('queueList'),menu=$('songActions')
  const content=tag('div','','queueBody'),height=62
  scroller.append(content)
  let actionTrack,drag,scroll=0,landingScroll=0,focused

  function show(open){
    if(open===!pane.hidden)return
    if(open){
      scroll=$('list').scrollTop
      landingScroll=$('landing').scrollTop
      focused=document.activeElement
    }
    $('browsePane').hidden=open
    pane.hidden=!open
    $('queueToggle').setAttribute('aria-expanded',String(open))
    if(open){
      draw(true)
      $('queueBack').focus({preventScroll:true})
    }else{
      $('list').scrollTop=scroll
      $('landing').scrollTop=landingScroll
      viewport()
      if(focused?.isConnected)focused.focus({preventScroll:true})
    }
  }
  function song(t){
    audioMatches.request(t)
    const cover=tag('span','','thumb'),text=tag('div','','meta')
    if(t.cover){
      const img=new Image()
      img.alt=''
      img.onerror=()=>img.remove()
      img.src=t.cover
      cover.append(img)
    }
    text.append(tag('div',music.title(t)),tag('small',music.artist(t)))
    return [cover,text]
  }
  function redrawAt(i){
    draw()
    if(i<0)return
    if(i*height<scroller.scrollTop)scroller.scrollTop=i*height
    if((i+1)*height>scroller.scrollTop+scroller.clientHeight)scroller.scrollTop=(i+1)*height-scroller.clientHeight
    mount()
    content.querySelector('[data-pos="'+i+'"] .queueGrip')?.focus({preventScroll:true})
  }
  function createRow(i){
    const t=order.at(i)
    const row=tag('div','','queueItem')
    row.setAttribute('role','listitem')
    row.setAttribute('aria-posinset',i+1)
    row.setAttribute('aria-setsize',order.remaining())
    row.style.top=i*height+'px'
    row.dataset.pos=i
    const grip=tag('button','','queueGrip')
    grip.innerHTML=icon('grip')
    grip.title=tr('Изменить порядок')+' · ↑ ↓'
    grip.setAttribute('aria-label',grip.title+' · '+music.title(t))
    grip.onkeydown=e=>{
      if(e.key!=='ArrowUp'&&e.key!=='ArrowDown')return
      e.preventDefault()
      const to=i+(e.key==='ArrowUp'?-1:1)
      if(order.move(i,to)){saveOrder();redrawAt(to)}
    }
    grip.onpointerdown=e=>{
      if(e.button!==0||drag)return
      scroller.setPointerCapture(e.pointerId)
      drag={i,to:i,id:e.pointerId}
      row.classList.add('lifting')
    }
    const play=tag('button','','queuePlay')
    play.append(...song(t))
    play.title=music.artist(t)+' — '+music.title(t)
    play.onclick=()=>{const next=order.jump(i);if(next)select(next,true)}
    const remove=tournaments.button('close','Убрать из очереди',()=>{
      order.remove(i)
      saveOrder()
      redrawAt(Math.min(i,order.remaining()-1))
    })
    remove.setAttribute('aria-label',tr('Убрать из очереди')+' · '+music.title(t))
    row.append(grip,play)
    const versions=versionButton(t)
    if(versions)row.append(versions)
    row.append(remove)
    return row
  }
  // Keep the DOM bounded even when the entire library is in the queue.
  function mount(){
    if(pane.hidden||!scroller.clientHeight)return
    const start=Math.max(0,Math.floor(scroller.scrollTop/height)-2)
    const end=Math.min(order.remaining(),Math.ceil((scroller.scrollTop+scroller.clientHeight)/height)+2)
    const mounted=new Set()
    for(const row of [...content.children]){
      const pos=Number(row.dataset.pos)
      if(pos<start||pos>=end)row.remove()
      else mounted.add(pos)
    }
    for(let i=start;i<end;i++)if(!mounted.has(i)){
      const row=createRow(i)
      if(i<Number(content.firstChild?.dataset.pos))content.prepend(row)
      else content.append(row)
    }
  }
  scroller.onscroll=mount
  new ResizeObserver(mount).observe(scroller)
  scroller.onpointermove=e=>{
    if(!drag||drag.id!==e.pointerId)return
    const rect=scroller.getBoundingClientRect()
    const y=e.clientY-rect.top
    if(y<20)scroller.scrollTop-=10
    if(y>rect.height-20)scroller.scrollTop+=10
    drag.to=Math.max(0,Math.min(order.remaining()-1,Math.floor((scroller.scrollTop+y)/height)))
    for(const row of content.children){
      const pos=Number(row.dataset.pos)
      row.classList.toggle('dropAbove',pos===drag.to&&pos<drag.i)
      row.classList.toggle('dropBelow',pos===drag.to&&pos>drag.i)
    }
  }
  scroller.onpointerup=e=>{
    if(!drag||drag.id!==e.pointerId)return
    const {i,to}=drag
    drag=null
    if(order.move(i,to))saveOrder()
    redrawAt(to)
  }
  scroller.onlostpointercapture=()=>{if(drag)draw()}
  function draw(reset=false){
    drag=null
    if(pane.hidden)return
    const n=order.remaining()
    $('queueNow').hidden=!current
    $('queueOrigin').textContent=$('queueOrigin').title=shelf.queueLabel(order.origin())
    $('queueCurrent').replaceChildren(...(current?song(current):[]))
    if(current){
      const versions=versionButton(current)
      if(versions)$('queueCurrent').append(versions)
      attach($('queueCurrent'),current)
    }
    $('queueCount').textContent=n.toLocaleString(language())
    $('queueEmpty').hidden=n!==0
    $('queueClear').disabled=!n
    scroller.hidden=!n
    content.style.height=n*height+'px'
    content.replaceChildren()
    if(reset)scroller.scrollTop=0
    mount()
  }
  const mapId=t=>t?.pool?.setId||t?.ref?.setId||t?.setId
  function attach(row,t){
    const b=tournaments.button('dots','Меню трека',()=>open())
    b.className='songMenu'
    b.setAttribute('aria-haspopup','true')
    function open(event){
      actionTrack=t
      $('copyMap').hidden=!(mapId(t)>0)
      $('openArtist').hidden=!music.artist(t)
      $('chooseVersion').hidden=!t.versions&&!t.recordings
      const box=b.getBoundingClientRect()
      if(!menu.matches(':popover-open'))menu.showPopover()
      menu.style.left=Math.max(6,Math.min((event?.clientX??box.right)-menu.offsetWidth,innerWidth-menu.offsetWidth-6))+'px'
      menu.style.top=Math.max(6,Math.min(event?.clientY??box.bottom,innerHeight-menu.offsetHeight-6))+'px'
      $('queueFirst').focus({preventScroll:true})
    }
    row.oncontextmenu=e=>{e.preventDefault();open(e)}
    row.append(b)
  }
  function enqueue(first){
    menu.hidePopover()
    if(!actionTrack||journal.hidden(actionTrack))return
    order.enqueue(actionTrack,first,roomSession?.hosting())
    if(!current)select(order.active())
    saveOrder()
    draw(true)
    toast(tr(first?'Следующий трек':'Добавлено в очередь')+' · '+music.title(actionTrack))
  }
  $('queueFirst').onclick=()=>enqueue(true)
  $('queueLast').onclick=()=>enqueue(false)
  $('queueOpen').onclick=()=>{menu.hidePopover();show(true)}
  $('chooseVersion').onclick=()=>{menu.hidePopover();chooseVersion(actionTrack)}
  $('openArtist').onclick=()=>{menu.hidePopover();shelf.performer(actionTrack)}
  $('editSongName').onclick=()=>{menu.hidePopover();editSongName(actionTrack)}
  $('copyMap').onclick=async()=>{
    menu.hidePopover()
    const copied=await player.copyMap(mapId(actionTrack)).catch(()=>false)
    toast(tr(copied?'Ссылка на карту скопирована':'Не удалось скопировать ссылку'))
  }
  $('hideTrack').onclick=()=>{
    menu.hidePopover()
    if(actionTrack)hideTrack(actionTrack)
  }
  $('queueToggle').onclick=()=>show(pane.hidden)
  $('queueBack').onclick=$('queueBrowse').onclick=()=>show(false)
  $('queueClear').onclick=()=>{order.clear();saveOrder();draw(true)}
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape'&&!pane.hidden&&!document.querySelector('dialog[open],:popover-open'))show(false)
  })
  return {draw,attach,close:()=>show(false)}
}
