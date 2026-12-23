const {ipcRenderer:ipc}=require('electron')
window.addEventListener('DOMContentLoaded',()=>{
  const el=id=>document.getElementById(id)
  const seek=el('seek'),volume=el('volume')
  let state,drag
  const bars=[]
  if(document.documentElement.dataset.view==='wave'){
    for(let i=0;i<42;i++){
      const bar=document.createElement('i')
      bar.style.height=(20+Math.abs(Math.sin(i*.72)*Math.cos(i*.19))*80)+'%'
      bars.push(bar)
      el('bars').append(bar)
    }
  }
  const send=(...args)=>ipc.send('widget',...args)
  el('connect').onclick=()=>send('connect')
  for(const id of ['like','previous','next'])el(id).onclick=()=>send(id)
  el('play').onclick=()=>send(state.playing?'pause':'play')
  volume.onchange=()=>send('volume',+volume.value)
  seek.oninput=()=>{drag??=state.trackId}
  seek.onpointercancel=()=>{drag=null}
  seek.onchange=()=>{
    if(drag===state?.trackId)send('seek',+seek.value,drag)
    drag=null
  }
  const clock=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')
  function paint(){
    if(!state)return
    if(!drag)seek.value=state.positionMs+(state.playing?Math.max(0,Date.now()-state.sampledAt)*state.rate:0)
    for(const [i,bar] of bars.entries())bar.classList.toggle('heard',i*state.durationMs<+seek.value*bars.length)
    el('time').textContent=clock(seek.value)+' / '+clock(state.durationMs)
  }
  setInterval(paint,100)
  ipc.on('notice',(_,text)=>{el('notice').textContent=text})
  ipc.on('cover',(_,url)=>{el('cover').style.backgroundImage=url?'url('+url+')':''})
  ipc.on('snapshot',(_,s)=>{
    state=s
    document.body.classList.toggle('playing',!!s?.playing)
    el('controls').disabled=!s
    el('notice').textContent=s?'':'Нет подключения'
    el('title').textContent=s?.title||'osu!wave'
    el('artist').textContent=s?.artist||''
    if(!s){
      drag=null
      el('cover').style.backgroundImage=''
      el('time').textContent=''
      for(const bar of bars)bar.classList.remove('heard')
      seek.value=volume.value=0
      return
    }
    el('play').textContent=s.playing?'Ⅱ':'▶'
    el('like').textContent=s.liked?'♥':'♡'
    el('like').disabled=s.liked==null
    seek.disabled=!s.canSeek||s.guest||!s.durationMs
    seek.max=s.durationMs
    if(!volume.matches(':active'))volume.value=s.volume
    paint()
  })
})
