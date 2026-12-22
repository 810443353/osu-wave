const $=id=>document.getElementById(id)
const level=$('barLevel')
const cover=$('barCover')
const sound=$('barSound')
let art
let display=capsuleView.read()
function appearance(value){
  display=capsuleView.read(value)
  capsuleView.draw(display)
}
capsule.style(appearance)
capsule.signal(capsuleView.signal)
capsuleView.drag($('barReturn'),()=>({
  travel:Number(document.documentElement.style.getPropertyValue('--pill-travel')),
  position:Number(document.documentElement.style.getPropertyValue('--pill-position')||display.position)
}),position=>capsule.action('position',position))

function drawVolume(){
  level.style.setProperty('--progress',level.value+'%')
  sound.innerHTML=icon(+level.value?'volume':'silent')
  sound.title=tr('Громкость')+' '+level.value+'% · '+tr(level.hidden?'Показать ползунок':'Скрыть ползунок')
  sound.setAttribute('aria-label',sound.title)
}
sound.onclick=()=>{
  level.hidden=!level.hidden
  $('barMedia').hidden=!level.hidden
  sound.setAttribute('aria-expanded',String(!level.hidden))
  drawVolume()
}
level.oninput=()=>{
  drawVolume()
  capsule.action('volume',Number(level.value))
}
$('pill').onwheel=e=>{
  e.preventDefault()
  level.value=Number(level.value)-Math.sign(e.deltaY)*5
  level.oninput()
}
document.oncontextmenu=e=>{e.preventDefault();capsule.action('menu')}
document.onauxclick=e=>{if(e.button===1)capsule.action('hide')}
for(const id of ['Prev','Play','Next','Like'])$('bar'+id).onclick=()=>capsule.action(id.toLowerCase())
for(const button of document.querySelectorAll('[data-win]'))button.onclick=()=>capsule.action(button.dataset.win)
const glow=$('barGlow')
cover.onerror=()=>{
  cover.removeAttribute('src')
  glow.removeAttribute('src')
}
capsule.listen(state=>{
  appearance(state.capsuleDisplay)
  capsuleView.track(state.title,state.artist)
  if(state.language!==language())setLanguage(state.language)
  document.documentElement.classList.toggle('custom',state.customCursor)
  document.documentElement.classList.toggle('saving',!!state.saving)
  document.documentElement.classList.toggle('still',!!state.still)
  document.body.classList.toggle('playing',state.playing)
  $('barReturn').title=state.label+' · '+tr('Библиотека')+' · '+tr('Потяните за обложку для перемещения')
  const like=$('barLike')
  like.hidden=typeof state.liked!=='boolean'
  like.setAttribute('aria-pressed',String(!!state.liked))
  like.title=tr(state.liked?'Убрать из любимых':'В любимые')
  like.setAttribute('aria-label',like.title)
  $('barMini').title=state.label+' · '+tr('Мини-плеер')
  $('barPlay').innerHTML=icon(state.playing?'pause':'play')
  if(art!==state.cover){
    art=state.cover
    for(const image of [cover,glow]){
      if(art)image.src=art
      else image.removeAttribute('src')
    }
  }
  if(!level.matches(':active'))level.value=state.volume
  drawVolume()
})

capsule.panel((action,x,y)=>{
  if(action==='enter'||action==='leave')$('pill').classList.toggle('panelHover',action==='enter')
  if(action==='up'||action==='down'){
    level.value=Number(level.value)+(action==='up'?5:-5)
    level.oninput()
  }
  if(action!=='click')return
  const px=x*innerWidth/1000,target=document.elementFromPoint(px,y*innerHeight/1000)
  if(target===level){
    const box=level.getBoundingClientRect()
    level.value=Math.round((px-box.left)*100/box.width)
    level.oninput()
  }else target?.closest('button')?.click()
})
