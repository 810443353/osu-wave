// Amplitude envelopes of the public song previews, one hexadecimal digit per bar.
const tracks = [
  {"id":2665984,"title":"A Capriccio in Blue","artist":"BilliumMoto & Silentroom","seconds":10,"shape":"14668a876677777887779877879988889898a89898aecccebaeedfdbbbbcbcbbbbcbbcbbbdbcdccddcdacbbbcbbbccbbcbbbcccccbdccbbccccbcccaa88765332111"},
  {"id":2665952,"title":"absolute","artist":"nuphory","seconds":10,"shape":"18dd77dedacfdbbeddaedeadedbdfddbecdbdcbadda9dfaabeaabebbadda9dfa9ceaabeddadedadeebcfdcbfceaddeaeedccedccfaabdca9eda9cea9ab6555321111"},
  {"id":2654516,"title":"Killing Time","artist":"F A K E S","seconds":10,"shape":"12dc999ec987bb9d889ac98eb98adb97b9876956ea899db9fa877eb999b767795bc888db9c9a99e9799d9887567d799fb58d757cb998e9897745eb888b6473211111"},
  {"id":2662195,"title":"The World Stands Frozen","artist":"UNDEAD CORPORATION","seconds":10,"shape":"27bdbcbcb9daecddcddcabbccdbcccbbdcbcbbcdbaae9bdaacdaefefdddddbacaadcadabbcbaccdbdbcbe9cccaacaeb8ccd7bbcbbb6bdbb967ddaa856a9865432111"},
  {"id":295647,"title":"Industrial Nation","artist":"Jerico","seconds":10,"shape":"16c9b674ba9b6cc97a8aaca677f8b79da68c8d8a8767b685c9959a9c99685dba89cb76c7a9a9565d8b5bea78b7d8c7769cca8ae93ba8baa577a8779b754634321111"}
]

const find = selector => document.querySelector(selector)
const player = find('.player')
const audio = find('#audio')
const play = find('#play')
const seek = find('#seek')
const waveform = find('#waveform')
const art = find('#art')
const time = find('#time')
const error = find('#error')
let selected = 0
let position = 0
let attempt = 0
let frame

function clock(seconds) {
  return Math.floor(seconds/60) + ':' + String(Math.floor(seconds%60)).padStart(2,'0')
}
function progress(value) {
  const ratio = Math.min(1, value / Number(seek.max))
  position = value
  seek.value = value
  time.textContent = clock(value)
  seek.setAttribute('aria-valuetext', clock(value))
  seek.parentNode.style.setProperty('--progress', (ratio * 100) + '%')
  const n = Math.round(ratio * waveform.childElementCount)
  for(let i=0; i<waveform.childElementCount; i++) {
    waveform.children[i].classList.toggle('heard', i<n)
  }
}
function tick() {
  progress(audio.currentTime)
  if(!audio.paused) frame=requestAnimationFrame(tick)
}
function state(playing) {
  player.classList.toggle('playing', playing)
  play.setAttribute('aria-label', playing ? play.dataset.pause : play.dataset.play)
  cancelAnimationFrame(frame)
  if(playing) tick()
}
function select(index) {
  attempt++
  audio.pause()
  audio.removeAttribute('src')
  audio.load()
  error.hidden = true
  selected = (index + tracks.length) % tracks.length
  const song = tracks[selected]
  find('#track').textContent = song.title
  find('#artist').textContent = song.artist
  find('#sleeve').href = 'https://osu.ppy.sh/beatmapsets/'+song.id
  const nextCover = 'https://assets.ppy.sh/beatmaps/'+song.id+'/covers/list@2x.jpg'
  if(art.src !== nextCover) {
    art.hidden = true
    art.src = nextCover
  }
  seek.max = song.seconds
  find('#end').textContent = clock(song.seconds)
  waveform.replaceChildren(...Array.from(song.shape, value => {
    const bar = document.createElement('i')
    bar.style.height = (parseInt(value,16)*6.5)+'%'
    return bar
  }))
  progress(0)
}
async function start() {
  error.hidden = true
  const id = ++attempt
  if(!audio.hasAttribute('src') || audio.error) {
    audio.src = 'https://b.ppy.sh/preview/'+tracks[selected].id+'.mp3'
    if(position > 0) audio.currentTime = position
  }
  try {
    await audio.play()
  } catch(e) {
    if(id===attempt && e.name!=='AbortError') {
      error.hidden = false
      state(false)
    }
  }
}
audio.volume = 0.55
audio.onloadedmetadata = () => {
  if(!Number.isFinite(audio.duration)) return
  seek.max = audio.duration
  find('#end').textContent = clock(Math.round(audio.duration))
}
audio.onplaying = () => state(true)
audio.onpause = () => state(false)
audio.onended = () => {
  state(false)
  progress(0)
  audio.currentTime = 0
}
audio.onerror = () => {
  if(audio.hasAttribute('src')) error.hidden = false
  state(false)
}
play.onclick = () => audio.paused ? start() : audio.pause()
find('#prev').onclick = () => { select(selected-1); start() }
find('#next').onclick = () => { select(selected+1); start() }
seek.oninput = () => {
  const value = Number(seek.value)
  progress(value)
  if(audio.hasAttribute('src')) audio.currentTime=value
}
art.onload = () => { art.hidden = false }
art.onerror = () => { art.hidden = true }
if(art.complete && !art.naturalWidth) art.hidden = true
select(0)

const items = Array.from(document.querySelectorAll('.view-list button'))
const shots = Array.from(document.querySelectorAll('.shot'))
const box = find('#lightbox')
items.forEach((item,index) => {
  item.onclick = () => {
    items.forEach((other,i) => {
      other.setAttribute('aria-expanded', String(i === index))
      other.nextElementSibling.hidden = i !== index
    })
    shots.forEach((shot,i) => {shot.hidden = i !== index})
  }
})
find('.screen').onclick = () => {
  const shot = shots.find(s => !s.hidden)
  box.querySelector('div').replaceChildren(shot.cloneNode(true))
  box.showModal()
}
box.onclick = () => box.close()
const languages = find('.lang')
document.addEventListener('click', event => {
  if(!languages.contains(event.target)) languages.open = false
})
document.addEventListener('keydown', event => {
  if(event.key==='Escape' && languages.open) {
    languages.open=false
    languages.querySelector('summary').focus()
  }
})

// Print-like halftone behind the record. Draw just once per layout change.
const dots = find('#dots')
function printDots() {
  const w = dots.clientWidth, h = dots.clientHeight
  const scale = Math.min(2,window.devicePixelRatio || 1)
  dots.width = w * scale
  dots.height = h * scale
  const ctx = dots.getContext('2d')
  ctx.scale(scale,scale)
  const gap = w < 800 ? 6 : 8
  const start = w < 800 ? .37 : 0
  ctx.fillStyle = '#ff8cb4'
  for(let x=0;x<w;x+=gap) {
    const u = x/w
    const t = 0.8 - 0.52*u + .13*Math.sin(u*6.9-.35)
    for(let y=0;y<h;y+=gap) {
      const v = (y/h - start)/(1-start)
      const band = Math.exp(-Math.pow((t-v)*4.7,2))
      const weight = band * Math.min(1,u*2) * (w<800?1:Math.pow(u,2.1))
      const side = Math.exp(-((1-u)**2*24+v*v*6))
      const edge = Math.exp(-(u*u*50+(v-1)**2*20))
      const a = .84*weight + .35*side + .22*edge
      if(a<.03) continue
      ctx.globalAlpha = a*.57
      ctx.beginPath()
      ctx.arc(x,y,gap*(.08+a*.25),0,Math.PI*2)
      ctx.fill()
    }
  }
}
new ResizeObserver(printDots).observe(dots.parentElement)
