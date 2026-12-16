function createPlaylistArt(){
  const file=$('coverInput'),canvas=$('coverCrop'),ctx=canvas.getContext('2d')
  const zoom=$('coverZoom'),size=canvas.width,submit=$('nameList').querySelector('form button')
  let original,image,revision=0,x,y,drag
  function draw(){
    if(!image)return
    const scale=+zoom.value*size/Math.min(image.width,image.height)
    const w=scale*image.width,h=scale*image.height
    const left=Math.max(size-w,Math.min(x*size-w/2,0))
    const top=Math.max(size-h,Math.min(y*size-h/2,0))
    ctx.clearRect(0,0,size,size)
    ctx.imageSmoothingQuality='high'
    ctx.drawImage(image,left,top,w,h)
    x=(left+w/2)/size
    y=(top+h/2)/size
  }
  function update(){
    canvas.hidden=$('cropOptions').hidden=!image
    $('coverFallback').hidden=!!image
    $('autoArt').hidden=!original&&!image
    $('coverHint').hidden=!!image
    $('artError').textContent=''
    submit.disabled=false
    file.value=''
    x=y=.5
    zoom.value=1
    draw()
  }
  function release(){
    revision++
    image?.close()
    image=drag=original=null
  }
  function reset(cover,collage){
    release()
    original=cover
    $('coverFallback').replaceChildren(collage)
    update()
  }
  $('nameList').onclose=()=>{
    if($('nameList').open)return
    release()
    $('coverFallback').replaceChildren()
    ctx.clearRect(0,0,size,size)
    file.value=''
  }
  $('pickArt').onclick=()=>file.click()
  $('autoArt').onclick=()=>{
    release()
    $('coverFallback').querySelector('.personalArt')?.remove()
    update()
  }
  file.onchange=async()=>{
    const input=file.files[0]
    if(!input)return
    const request=++revision
    submit.disabled=true
    try{
      if(!['image/png','image/jpeg','image/webp'].includes(input.type)||input.size>8*1024*1024)throw Error()
      const bitmap=await createImageBitmap(input)
      if(request!==revision){bitmap.close();return}
      image?.close()
      image=bitmap
      update()
    }catch{
      if(request!==revision)return
      file.value=''
      submit.disabled=false
      $('artError').textContent=tr('PNG, JPG или WebP до 8 МБ')
    }
  }
  zoom.oninput=draw
  canvas.onpointerdown=e=>{
    if(e.button!==0)return
    canvas.setPointerCapture(e.pointerId)
    drag={id:e.pointerId,x:e.clientX,y:e.clientY}
  }
  canvas.onpointermove=e=>{
    if(drag?.id!==e.pointerId)return
    x+=(e.clientX-drag.x)/canvas.clientWidth
    y+=(e.clientY-drag.y)/canvas.clientHeight
    drag.x=e.clientX
    drag.y=e.clientY
    draw()
  }
  canvas.onlostpointercapture=()=>{drag=null}
  canvas.onkeydown=e=>{
    const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
    if(!delta)return
    e.preventDefault()
    x+=delta[0]*.03
    y+=delta[1]*.03
    draw()
  }
  return {reset,value:()=>image?canvas.toDataURL('image/webp',.87):original}
}
