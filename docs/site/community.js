// Simulated playback only. This page never connects to a desktop player.
const byId=id=>document.getElementById(id)
const songs=[['absolute','nuphory','absolute.jpg'],['A Capriccio in Blue','BilliumMoto & Silentroom','owc-2026.jpg'],['Killing Time','F A K E S','owc-2025.jpg']]
const play=byId('demo-play'),bars=document.querySelectorAll('.demo-bars i')
const strip=play.closest('.demo-strip'),like=byId('demo-like'),volume=byId('demo-volume'),level=byId('demo-level')
const liked=new Set(),stage=strip.parentElement,seek=byId('demo-seek')
const output=byId('sample-event')
let lastState
function inspect(state){
  const entries=Object.entries(state)
  output.replaceChildren('{\n',...entries.map(([key,value],i)=>{
    const row=document.createElement('span')
    const data=document.createElement('b')
    data.textContent=JSON.stringify(value)
    if(lastState&&lastState[key]!==value)data.className='changed'
    row.append('  "'+key+'": ',data,i===entries.length-1?'\n':',\n')
    return row
  }),'}')
  lastState=state
}
let track=0,tick=11,timer
if(seek)seek.oninput=()=>{tick=+seek.value;progress()}
function progress(){
  if(seek)seek.value=tick
  for(const [i,bar] of bars.entries())bar.classList.toggle('heard',i<tick)
}
function updateDemo(){
  const [title,artist,cover]=songs[track]
  byId('song-name').textContent=title
  byId('song-artist').textContent=artist
  for(const id of ['demo-cover','demo-glow']){
    const image=byId(id)
    if(!image.src.endsWith('/'+cover))image.src=new URL(cover,image.src).href
  }
  play.setAttribute('aria-pressed',String(!!timer))
  like.setAttribute('aria-pressed',String(liked.has(track)))
  if(output)inspect({title,artist,playing:!!timer,liked:liked.has(track),volume:+level.value})
  strip.classList.toggle('running',!!timer)
  progress()
}
function stepDemo(delta){
  track=(track+delta+songs.length)%songs.length
  tick=0
  updateDemo()
}
play.onclick=()=>{
  if(timer){clearInterval(timer);timer=null}
  else timer=setInterval(()=>{if(++tick>bars.length)stepDemo(1);else progress()},1100)
  updateDemo()
}
byId('demo-next').onclick=()=>stepDemo(1)
byId('demo-prev').onclick=()=>stepDemo(-1)
like.onclick=()=>{
  if(liked.has(track))liked.delete(track)
  else liked.add(track)
  updateDemo()
}
volume.onclick=()=>{
  level.hidden=!level.hidden
  strip.querySelector('.demo-media').hidden=!level.hidden
  volume.setAttribute('aria-expanded',String(!level.hidden))
}
level.oninput=updateDemo
strip.addEventListener('pointerdown',e=>{
  if(stage.dataset.view==='wave'&&e.pointerType!=='mouse'&&!strip.classList.contains('revealed')){
    strip.classList.add('revealed')
    strip.addEventListener('click',event=>event.stopPropagation(),{capture:true,once:true})
  }
})
document.addEventListener('pointerdown',e=>{
  if(!strip.contains(e.target))strip.classList.remove('revealed')
})
for(const button of document.querySelectorAll('.demo-layouts button'))button.onclick=()=>{
  stage.dataset.view=button.dataset.layout
  strip.classList.remove('revealed')
  for(const other of button.parentElement.children)other.setAttribute('aria-pressed',String(button===other))
}
updateDemo()

const form=byId('listing-form')
if(form){
  const card=byId('card-preview'),shots=byId('screenshots'),folder=byId('shot-path')
  const images=byId('shot-preview')
  shots.addEventListener('input',()=>{
    for(const image of images.children)URL.revokeObjectURL(image.src)
    images.replaceChildren()
    const files=[...shots.files]
    const valid=!files.length||files.every(file=>file.size>0&&file.size<=2*1024*1024)&&
      validScreenshots(files.map(f=>f.name))
    shots.setCustomValidity(valid?'':shots.nextElementSibling.textContent)
    if(!valid){shots.reportValidity();return}
    for(const file of files){
      const image=new Image()
      image.alt=file.name
      image.onerror=()=>{
        if(!images.contains(image))return
        shots.setCustomValidity(shots.nextElementSibling.textContent)
        shots.reportValidity()
        preview()
      }
      image.src=URL.createObjectURL(file)
      images.append(image)
    }
  })
  function preview(){
    byId('ready').hidden=byId('invalid').hidden=true
    const data=new FormData(form)
    const field=key=>data.get(key).trim()
    const item={name:field('name'),description:field('description'),repository:field('repository'),
      tag:field('tag'),platforms:data.getAll('platforms'),access:field('access')}
    if(shots.files.length)item.screenshots=Array.from(shots.files,f=>f.name)
    const file=shots.validity.valid&&extensionFile(item)
    folder.hidden=!file||!item.screenshots
    if(!folder.hidden)folder.querySelector('code').textContent='extensions/screens/'+file.slice(0,-5)+'/'
    card.hidden=!file
    if(file){
      card.querySelector('h3').textContent=item.name
      card.querySelector('span').textContent=item.repository+' · '+item.tag
      card.querySelector('p').textContent=item.description
      byId('preview-meta').textContent=[...item.platforms,form.elements.access.selectedOptions[0].text].join(' · ')
    }
    return {file,item}
  }
  form.oninput=preview
  form.onsubmit=event=>{
    event.preventDefault()
    const {file,item}=preview()
    if(!file){byId('invalid').hidden=false;return}
    const link=document.createElement('a')
    link.download=file
    link.href=URL.createObjectURL(new Blob([JSON.stringify(item,null,2)+'\n'],{type:'application/json'}))
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),30000)
    byId('ready').hidden=false
  }
  form.querySelector('button').disabled=false
}
