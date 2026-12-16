// The taskbar host and the preview use the same controls and dimensions.
const capsuleView=(()=>{
  const sizes={small:[128,28],normal:[162,32],large:[202,38]}
  const themes=['cover','graphite','light','midnight','blossom','system','custom']
  const positions={left:0,center:50,right:100}
  const system=typeof matchMedia==='function'?matchMedia('(prefers-color-scheme: light)'):null
  const systemTheme=()=>system?.matches?'light':'graphite'
  system?.addEventListener('change',()=>{
    const pill=document.getElementById('pill')
    if(pill.dataset.system==='true')pill.dataset.theme=systemTheme()
  })
  function read(value){
    const size=typeof value?.size==='string'&&Object.hasOwn(sizes,value.size)?value.size:'normal'
    const align=typeof value?.align==='string'&&Object.hasOwn(positions,value.align)?value.align:
      Number.isFinite(value?.position)?'free':'right'
    return {size,align,theme:themes.includes(value?.theme)?value.theme:'cover',
      color:typeof value?.color==='string'&&/^#[a-fA-F0-9]{6}$/.test(value.color)?value.color:'#584873',
      position:positions[align]??Math.max(0,Math.min(100,Math.round(value.position)))}
  }
  function draw(value,sample=false){
    const settings=read(value)
    const pill=document.getElementById('pill')
    pill.dataset.system=String(settings.theme==='system')
    pill.dataset.theme=settings.theme==='system'?systemTheme():settings.theme
    pill.style.setProperty('--capsule-color',settings.color)
    if(sample){
      const [width,height]=sizes[settings.size]
      pill.style.setProperty('--pill-width',width+'px')
      pill.style.setProperty('--pill-height',height+'px')
      pill.style.left='calc('+settings.position+'% - '+width*settings.position/100+'px)'
    }
  }
  // Pointer capture keeps a drag alive as the window itself moves under the mouse.
  function drag(handle,origin,move){
    let start,dragged=false
    handle.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return
      dragged=false
      const {travel,position}=origin()
      if(!(travel>0))return
      start={x:e.screenX,travel,position,last:position}
      handle.setPointerCapture(e.pointerId)
    }
    handle.onlostpointercapture=()=>{start=null}
    handle.onpointermove=e=>{
      if(!start||!handle.hasPointerCapture(e.pointerId))return
      const delta=e.screenX-start.x
      if(!dragged&&Math.abs(delta)<4)return
      dragged=true
      const next=Math.max(0,Math.min(100,Math.round(start.position+100*delta/start.travel)))
      if(next!==start.last){start.last=next;move(next)}
    }
    handle.addEventListener('click',e=>{
      if(dragged&&e.detail){
        dragged=false
        e.preventDefault()
        e.stopImmediatePropagation()
      }
    },true)
  }
  return {sizes,read,draw,drag}
})()
if(typeof module!=='undefined')module.exports=capsuleView
if(typeof document!=='undefined'){
  document.getElementById('pill').innerHTML=`
    <img id="barGlow" alt="" aria-hidden="true">
    <button id="barReturn" data-win="full" aria-label="Открыть библиотеку"><img id="barCover" alt="" draggable="false"></button>
    <button id="barMini" data-win="mini" title="Мини-плеер" aria-label="Открыть мини-плеер">
      <i></i><i></i><i></i><i></i><i></i>
    </button>
    <div id="barMedia">
      <button id="barPrev" data-icon="prev" title="Предыдущий"></button>
      <button id="barPlay" data-icon="play" title="Играть / пауза"></button>
      <button id="barNext" data-icon="next" title="Следующий"></button>
    </div>
    <input id="barLevel" type="range" min="0" max="100" aria-label="Громкость" hidden>
    <button id="barSound" data-icon="volume" aria-controls="barLevel" aria-expanded="false" title="Громкость"></button>`
}
