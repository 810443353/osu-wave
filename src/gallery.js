// Load the local catalog on demand. No images or profiles are requested at launch.
document.addEventListener('DOMContentLoaded',()=>{
  const dialog=$('artGallery'),stage=$('artStage'),rows=$('artRows'),query=$('artSearch')
  const year=$('artYear'),season=$('artSeason'),frame=$('artFrame'),credit=$('artByline')
  const controls=$('artNavigation'),seasons=['Все сезоны','Весна','Лето','Осень','Зима']
  let catalog,entries=[],position=0,previous,expand
  const fold=value=>String(value).normalize('NFKC').toLowerCase().replace(/[\s_-]+/g,'')
  const filename=work=>decodeURIComponent((work[1]||work[0]).split('/').pop().split('?')[0])
  function button(label,action){
    const b=tag('button',tr(label))
    b.onclick=action
    return b
  }
  function link(label,action,g,n){
    return button(label,async()=>{
      if(!await player.gallery(action,g,n).catch(()=>false))toast(tr('Ссылка недоступна'))
    })
  }
  function picture(box,url,name,large=false){
    if(!url){box.append(tag('span',tr('Смотреть в источнике')));return}
    const img=new Image()
    img.alt=name
    img.referrerPolicy='no-referrer'
    img.decoding='async'
    img.loading=large?'eager':'lazy'
    const waiting=tag('span',tr('Загрузка…'),'artWait')
    img.onload=()=>waiting.remove()
    img.onerror=()=>{
      if(img.parentElement===box)box.replaceChildren(tag('span',tr(large?'Не удалось показать изображение. Откройте результаты конкурса.':'Смотреть в источнике')))
    }
    box.append(img,waiting)
    img.src=url
  }
  function draw(){
    const term=fold(query.value)
    entries=[]
    rows.replaceChildren()
    rows.scrollTop=0
    catalog.forEach((contest,g)=>{
      if(year.value&&contest.year!==Number(year.value)||season.value&&contest.season!==Number(season.value))return
      const whole=!term||fold(contest.title+contest.year).includes(term)
      const group=tag('section'),grid=tag('div','','artGrid')
      contest.works.forEach((work,n)=>{
        const [banner,,name,user,alias]=work
        if(!whole&&!fold(name).includes(term)&&!fold(alias||'').includes(term)&&!fold(filename(work)).includes(term))return
        const index=entries.length
        const b=button('',()=>{previous=b;show(index,true)})
        const box=tag('div','','artCrop')
        picture(box,banner,name)
        const caption=tag('span',name)
        if(user===-1)caption.append(tag('small',tr('По имени файла')))
        b.title=[name,alias,filename(work)].filter(Boolean).join(' · ')
        b.append(box,caption)
        grid.append(b)
        entries.push({g,n,work,contest})
      })
      if(!grid.childElementCount&&!whole)return
      const top=tag('div','','artHeading')
      top.append(tag('strong',contest.title),tag('span',contest.year+' · '+grid.childElementCount+'/'+contest.works.length),link('Итоги на osu!','results',g))
      if(contest.drive)top.append(link('Архив сообщества','archive',g))
      group.append(top)
      if(!contest.works.length)group.append(tag('p',tr('Смотреть в источнике')))
      else group.append(grid)
      rows.append(group)
    })
    if(!rows.childElementCount)rows.append(tag('p',tr('Других работ нет. Попробуйте изменить фильтры.')))
  }
  function resize(){
    if(expand)expand.textContent=tr(document.fullscreenElement===stage?'Выйти из полноэкранного режима':'На весь экран')
  }
  async function back(){
    if(document.fullscreenElement===stage)await document.exitFullscreen().catch(()=>{})
    stage.hidden=true
    frame.replaceChildren()
    dialog.classList.remove('inArt')
    if(dialog.open)previous?.focus({preventScroll:true})
  }
  function show(index,initial=false){
    const backwards=index<position
    position=(index+entries.length)%entries.length
    const {contest,g,n,work}=entries[position]
    const [preview,original,name,id,alias]=work
    stage.hidden=false
    dialog.classList.add('inArt')
    frame.replaceChildren()
    picture(frame,original||preview,name,true)
    const by=id>0?link('', 'artist',g,n):tag('strong')
    by.textContent=name
    const line=tag('div')
    line.append(tag('span',tr('Художник')),by)
    if(alias)line.append(tag('small','@'+alias))
    if(id===-1)line.append(tag('small',tr('По имени файла')))
    const file=filename(work)
    if(id>0&&file.replace(/\.\w+$/,'')!==name&&file.length<44)line.append(tag('small',file))
    credit.replaceChildren(line,tag('span',contest.title+' · '+contest.year))
    const close=button('Назад в галерею',back)
    expand=button('',async()=>{
      try{
        if(document.fullscreenElement===stage)await document.exitFullscreen()
        else await stage.requestFullscreen()
      }catch{toast(tr('Не удалось открыть на весь экран'))}
    })
    resize()
    controls.replaceChildren(close,link('Итоги на osu!','results',g))
    if(original)controls.append(link('Открыть оригинал','original',g,n))
    const report=link('Сообщить об ошибке','report',g,n)
    report.title=tr('Открыть форму GitHub для исправления подписи или удаления работы. Заявки публичны.')
    controls.append(report)
    controls.append(expand)
    for(const dir of [-1,1]){
      const b=button(dir===-1?'←':'→',()=>show(position+dir))
      b.setAttribute('aria-label',tr(dir===-1?'Предыдущая работа':'Следующая работа'))
      b.disabled=entries.length<2
      controls.append(b)
    }
    if(initial)close.focus()
    else controls.children[controls.children.length-(backwards?2:1)].focus({preventScroll:true})
  }
  for(const field of [year,season])field.onchange=draw
  query.oninput=draw
  dialog.oncancel=e=>{if(!stage.hidden){e.preventDefault();back()}}
  dialog.onkeydown=e=>{
    if(stage.hidden||!['ArrowRight','ArrowLeft'].includes(e.key))return
    e.preventDefault()
    show(position+(e.key==='ArrowRight'?1:-1))
  }
  stage.onfullscreenchange=resize
  dialog.onclose=()=>{
    back()
    rows.replaceChildren()
    previous=null
    entries=[]
  }
  $('openGallery').onclick=async()=>{
    $('profileActions').hidePopover()
    catalog??=await player.gallery('list').catch(()=>null)
    if(!catalog)return toast(tr('Ссылка недоступна'))
    year.replaceChildren(new Option(tr('Все годы'),''),...Array.from(new Set(catalog.map(c=>c.year)),y=>new Option(y,y)))
    season.replaceChildren(...seasons.map((s,i)=>new Option(tr(s),i||'')))
    query.value=''
    $('artNote').textContent=tr('Работы из результатов конкурсов. Изображения загружаются с osu! при просмотре. Права остаются у художников.')
    dialog.showModal()
    draw()
    query.focus()
  }
})
