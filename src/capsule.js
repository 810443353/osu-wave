// The taskbar host and the preview use the same controls and dimensions.
const capsuleView=(()=>{
  const sizes={small:[128,28],normal:[162,32],large:[202,38]}
  const islands=['pulse','groove','duet','caption','artwork']
  const themes=[...islands,'cover','graphite','light','midnight','blossom','system','custom']
  const positions={left:0,center:50,right:100}
  const system=typeof matchMedia==='function'?matchMedia('(prefers-color-scheme: light)'):null
  const systemTheme=()=>system?.matches?'light':'graphite'
  system?.addEventListener('change',()=>{
    const pill=document.getElementById('pill')
    if(pill.dataset.system==='true')pill.dataset.theme=systemTheme()
  })
  const choices={frame:['pill','soft','square'],backdrop:['plain','fade','full'],jacket:['none','cover','record'],wave:['off','static','meter','progress'],text:['off','title','both']}
  function parts(value){
    const mobile=islands.includes(value.theme)
    const base={frame:'pill',backdrop:!mobile||value.theme==='groove'?'plain':value.theme==='artwork'?'full':'fade',
      jacket:!mobile?'cover':value.theme==='groove'?'record':'none',
      wave:['groove','pulse'].includes(value.theme)?'meter':'off',
      text:value.theme==='caption'?'title':value.theme==='duet'?'both':'off'}
    return {...base,...value.parts}
  }
  function read(value){
    const size=typeof value?.size==='string'&&Object.hasOwn(sizes,value.size)?value.size:'normal'
    const align=typeof value?.align==='string'&&Object.hasOwn(positions,value.align)?value.align:
      Number.isFinite(value?.position)?'free':'right'
    const finish=['auto','Desktop','Classic','Vinyl'].includes(value?.finish)?value.finish:null
    const selected=Object.fromEntries(Object.entries(choices).filter(([k,list])=>list.includes(value?.parts?.[k])).map(([k])=>[k,value.parts[k]]))
    return {...(Object.keys(selected).length?{parts:selected}:{}),...(finish?{finish}:{}),size,align,theme:themes.includes(value?.theme)?value.theme:'cover',
      color:typeof value?.color==='string'&&/^#[a-fA-F0-9]{6}$/.test(value.color)?value.color:'#584873',
      position:positions[align]??Math.max(0,Math.min(100,Math.round(value.position)))}
  }
  function transport(settings){
    const face=parts(settings)
    return !islands.includes(settings.theme)&&face.wave==='off'&&face.text==='off'
  }
  function needsMeter(settings){
    return parts(settings).wave==='meter'||(transport(settings)&&!settings.parts?.wave)
  }
  // Aggregate contiguous bands so a narrow peak cannot fall between samples.
  function bands(bins){
    let start=3
    return Array.from({length:19},(_,i)=>{
      const end=Math.min(bins.length,Math.round(4*220**((i+1)/19)))
      let peak=0
      while(start<end)peak=Math.max(peak,bins[start++])
      return peak
    })
  }
  function draw(value,sample=false){
    const settings=read(value)
    const pill=document.getElementById('pill')
    const custom=Object.keys(settings.parts||{}).some(k=>k!=='frame')
    pill.classList.toggle('island',!custom&&islands.includes(settings.theme))
    pill.classList.toggle('composed',custom)
    pill.classList.toggle('transport',transport(settings))
    pill.classList.toggle('waveDisabled',settings.parts?.wave==='off')
    for(const [key,v] of Object.entries(parts(settings)))pill.dataset[key]=v
    const finish=settings.finish==='auto'?document.documentElement.dataset.look||'Desktop':settings.finish
    if(finish)pill.dataset.finish=finish
    else delete pill.dataset.finish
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
  function track(title,artist){
    document.getElementById('islandTitle').textContent=title||'osu!wave'
    document.getElementById('islandArtist').textContent=artist||''
  }
  function signal(progress,levels){
    const wave=document.getElementById('islandWave')
    if(!wave)return
    const mini=document.getElementById('barMini')
    for(let i=0;i<5;i++){
      const bar=mini.children[i]
      if(levels)bar.style.transform='scaleY('+Math.max(.14,...levels.slice(i*4,i*4+4).map(n=>n/255))+')'
      else bar.style.removeProperty('transform')
    }
    const bars=wave.children
    for(let i=0;i<bars.length;i++){
      const bar=bars[i]
      bar.style.setProperty('--level',levels?Math.max(.09,levels[i]/255):parseFloat(bar.style.height)/100)
      bar.classList.toggle('elapsed',(i+.5)/bars.length<=progress)
    }
  }
  return {sizes,read,draw,drag,track,parts,signal,needsMeter,bands}
})()
if(typeof module!=='undefined')module.exports=capsuleView
if(typeof document!=='undefined'){
  document.getElementById('pill').innerHTML=`
    <div id="jacketDisc" aria-hidden="true"></div>
    <div id="islandFace" aria-hidden="true">
      <div id="islandText"><strong id="islandTitle"></strong><span id="islandArtist"></span></div>
      <div id="islandWave"></div>
    </div>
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
    <button id="barLike" data-icon="heart" aria-pressed="false" title="В любимые" hidden></button>
    <button id="barSound" data-icon="volume" aria-controls="barLevel" aria-expanded="false" title="Громкость"></button>`
  for(const [i,height] of [15,35,57,38,77,98,61,44,66,34,21,50,87,68,31,42,18,33,12].entries()){
    const bar=document.createElement('i')
    bar.style.height=height+'%'
    document.getElementById('islandWave').append(bar)
  }
}
