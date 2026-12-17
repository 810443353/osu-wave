// OWC 2025 and 2026. Each hex digit is the amplitude of one bar of the public preview.
const tracks = [
  {"id":2665984,"title":"A Capriccio in Blue","artist":"BilliumMoto & Silentroom","seconds":10,"shape":"2688aba88898999aa999b99899aaa99abaaabab9aabedddeccfedfdccccccdccccdccccccecdecdedddbdcccccccddccdcccdcdcdcdddccddddcdddbba9987543211","year":2026},
  {"id":2665952,"title":"absolute","artist":"nuphory","seconds":10,"shape":"2aed99deecdfdccedebeeebeeecdfedcedecedcbeebaefbbcebcceccbdebadfbbdfcbceddbeeebefecdfddcfdebeeebefeddedddfbccedcbeebbdebbbc8777543321","year":2026},
  {"id":2654516,"title":"Killing Time","artist":"F A K E S","seconds":10,"shape":"24edbaafda99ccad99bbdbafcbabecb9cba98a78ebaaadcafba99ecbabc9889a7cdaa9ecadabaaea9baeaa98779e9aafc79d979dcaa9ebaa9967fc9aac8695432311","year":2026},
  {"id":2662195,"title":"The World Stands Frozen","artist":"UNDEAD CORPORATION","seconds":10,"shape":"49cecdcdcbebfdddddddcccddeccddccddcdccddcbbebcdbbddcefefdedeecbcbbeccdbccccbdddcdcdceadddbccbecacde9ccdccc8cecca89debb978ca976643211","year":2026},
  {"id":295647,"title":"Industrial Nation","artist":"Jerico","seconds":10,"shape":"28cac886cbbc8dda9babbdb798fac9adb89d9daba989c8a7dba7bbadba897ecbaadc88d9cbcb787dac7cec9ac8ead998addc9bea5ccacbb798ba89ac976756443111","year":2026},
  {"id":2419109,"title":"down","artist":"yax03","seconds":10,"shape":"4abcdbcaba9acbaabcabacbaaacaaaccabbcbbacb9ddbbbbbcacabbbabc9dfbb9abcababc9bbdacebbbbbdbaabcbabdabfbca9acbaabcabbccaedbba998665543211","year":2026},
  {"id":54618,"title":"Stark Raving Mad","artist":"NegaRen","seconds":10,"shape":"14ae88aacbdc9bcaabf88b9dbfb7bcbbbd87caebdb7bb9ccc87baecda8baabdd98acdcf97babcdb89bddce97cabbec88adcdf95cbabdb9a9cddea6c998b852111221","year":2026},
  {"id":2665930,"title":"Grief & Malice","artist":"Helblinde","seconds":10,"shape":"388becacdcacdcaecdaddddddc9ebcafcbaecbaecdaeccafbcaedacddedecadddaeccaeccaecd9ecc8ecb9fcd9fdfbfcebecabdcaddcbcccbdccbdbc9b8857542311","year":2026},
  {"id":2665975,"title":"FULL MOON","artist":"WangleLine","seconds":10,"shape":"5cefddedceeeedceeddeedfededdfddeedeedeedefddeedeedfedeedfeceedddddeddeededdeddeddeddeeddeddeddeedfeefeeeddeddddeddddeddebab977544211","year":2026},
  {"id":2665950,"title":"Shinzou Connect","artist":"suzumu","seconds":10,"shape":"5acdcbba976755543566444676354112442342321854324655425652625235995acedbcbc989aba9bafdbbacba9ccccadcccddcbdccdccaccbcda99d998766543111","year":2026},
  {"id":2362425,"title":"Odyssi-S","artist":"XenjeS","seconds":10,"shape":"27fddcbcdeaceddfb8abaeec8df9fceddcdcbdecadb9addceadcbddeeccecbbeacdcdbcdddbda9cb9bddaeda8dedeebeaaabecfcdbac9bcecaec9bedba8875544311","year":2026},
  {"id":2665941,"title":"soyosoyo ~suyasuya~","artist":"K4Y5","seconds":10,"shape":"16732134afa888eca8885caea776ba9b9a89aea989eb88886caea776cbbb9889ce989aeca9887bcda776bbac8a99bda89aea78888b64fa988cceb989bb7555642111","year":2026},
  {"id":2662149,"title":"nilit","artist":"callasoiled","seconds":10,"shape":"233356ae9bcbcdcbbb7bcaddbcac7adadcccac79cbdcbdcc88dbcbbdbc86dcbbbdba96ddcacdcaa6dbbbcccaa7efcbeefcb8dfccedecc8cfdcddfcc8ab9976643111","year":2026},
  {"id":1813873,"title":"silver temple","artist":"Eguchi Takahiro","seconds":10,"shape":"35ac999568888bb98889baa995a9989a99998aaa88568999b89a999c98876aa9abfca999ba98969aaaadcb999bc98a67aa99acda998cc999489989cb877576433111","year":2026},
  {"id":2658336,"title":"Punish","artist":"USAO","seconds":10,"shape":"5ab663756576544339e61bfcceddbfddcecdcedceddc9a6bebaddecedddeddccaad9aaaaaacbccdececccfbcdeccdccceccbebcd6d4ecaaebebfcedcaa9544422111","year":2026},
  {"id":2658300,"title":"Tabula Rasa","artist":"seatrus","seconds":10,"shape":"48a6646544555657788abcd8aed7abcccbdcaccdceefad9acaccb8ac9c9caa9b9cceb9cadcebdcfebdacbe9cabc9cc8bec7aacacbccbcdcbefebc89c9a9856532211","year":2026},
  {"id":1952542,"title":"Kyuukou","artist":"katagiri","seconds":10,"shape":"38dedbdecceebddebdebddebdecceecdeebeeccddcdedbdebdcebdedcdcddffbdedcefbcdebdecddebdecceecdffbefdcefcdddddecbbcddbcdaedddcba976453211","year":2026},
  {"id":2665970,"title":"resolution of soul","artist":"KOTOKO","seconds":10,"shape":"385987dbddccccdd9cbddd9cccedbccaecdd8bddbbbbccccabcddacccddbccccc8ddcefdccbfdadccdedcccceaccdecdcbcbcdcdcacdbbccddadcbeda97786443211","year":2026},
  {"id":2475209,"title":"Azure Destiny","artist":"Falcom Sound Team jdk","seconds":10,"shape":"4caabdbed9dfdbaa8dcbbddbebbbbf99cdacdadadbdbace99caceabadabcca9eeaccea9cbae99cdabdbb9abbdb8e9abae9accabe8c9ccca9bcabc9ad888965543211","year":2025},
  {"id":2475329,"title":"Out of Place","artist":"Cansol","seconds":10,"shape":"49d9d8c98dc99abda68dbba98abdcaeacbaaccaca97adb8bab8898f7eab88ccabdacccbec9cda899d86dc9a9bebeaa99dcabca9abaeadbb9aad99caa987875453211","year":2025},
  {"id":2475339,"title":"R.I.P.","artist":"youman","seconds":10,"shape":"45567edcbbd9dccddbdcabbdfbbbeedbde9bdccefeccdcdebbaadcb9fdeffaaccdabddeecbbebbcdb8dcbdcadcdeaa9cccdaabcaacdbdebeecccddba9ba776543211","year":2025},
  {"id":2475347,"title":"PANAGIA","artist":"BlackY","seconds":10,"shape":"38deaa7aabaeca7aaaadfba9bbbbfdadcadd77bcdebabecaaecbaddbacebabfc9bedbadd9acebbceba9dcaafdbadeaabebabecabecbaddbabecabeca8b8975433221","year":2025},
  {"id":2474841,"title":"DIVINE","artist":"Ave Mujica","seconds":10,"shape":"48cbbabedeedcccddddcdddddbbacbbbbddddeedbdbcccecdcbcbcbcdccdccdcaadcdcccadcdcaaabdccebecdfccbcdcccbdeedfddccdcdbcddeda888a9775543211","year":2025},
  {"id":2475349,"title":"EMBRYOGLYPH","artist":"METAROOM","seconds":10,"shape":"5cacdecaddcdecdedddcdddfbcdddaf9dddeddeeee9dedddebdededdeddf8edceedee9dcebaeec8baaad99baabcdcddabddcad9dededddeee8cdcddd7ba986543211","year":2025},
  {"id":2475358,"title":"Guilty","artist":"tuki.","seconds":10,"shape":"49ca9b9aa9cdb99dba8eb77dbbbddbbecaddba9abaaeecbacbb9ecb9d89ada99da8cbbacac99cea9afa9afda8e8acfcbbcbbada9aaaa9cfdbadc99c8868775632111","year":2025},
  {"id":361790,"title":"Wonder Stella","artist":"fhana","seconds":10,"shape":"1349998cb98eccac9cbaacbabbccccca88aecccbbcaedbbc9bbdbcccbccbbdca8ab9dbbbcb99edcac7b9ebd9b6fccaecdbebc99ac9b9ecb8cbaacddb978864543211","year":2025},
  {"id":2475323,"title":"Pacific girls","artist":"DJ SHARPNEL","seconds":10,"shape":"48edcbed9addabfca9dd9bfcb9cd9aecbadda9fca9ddbafc99ccc9fd89dcc9edfddca9ec99cc99fdb9cdc8fdd8bdb9ed99bd89ed99bdb8edc9bdd9ecb78866533311","year":2025},
  {"id":2475212,"title":"Night of Knights","artist":"beatMARIO","seconds":10,"shape":"38d9a6eba8acb98ea86fb87cd977e996dc99ad987ea97cc989d976eb98dd988d996fbeccd988e986db97bc987ea87fb86bd988ea87dc97bb877fba7ca76684424211","year":2025},
  {"id":2475377,"title":"Kick To The Sky","artist":"Kobaryo","seconds":10,"shape":"27eddededcfeeededcfdcbcedcfedededcebdcecdde9cededdfedededdfedeeccceedcefdcfe77767776678edcedeedfddfededfddcceedfedfededea9a976653221","year":2025},
  {"id":2471977,"title":"Zephyrs","artist":"Frums","seconds":10,"shape":"59db989dada87557ebdc99756cbcd99876ccbdaeb87cdadcba88adbdbb9988fbcaaa968fccbbeb86bcbda9777babcb98779eacb98677eaccbfa89db5444222111111","year":2025},
  {"id":2471992,"title":"vertigo","artist":"modlessflash","seconds":10,"shape":"3ada9baaaaaac88989bbece99b99c889b9cd9abb9baa9c78989b9eaf89b87ea9979cda9ca8988ac88988b9ebe97a89d779aadcbac98998ac88998d8e8b7844443211","year":2025},
  {"id":1946135,"title":"Arkadia","artist":"BABYMETAL","seconds":10,"shape":"5aaccbc9cbbedddfedaabeddbcccbeccadbb9ccaccbabbac9babcbbbddbbdbb9ddb8dbbacbb9ccbdbbaadcdddbbcedcdddacbcbcdcddbccdbcca8baca97865443211","year":2025},
  {"id":2472011,"title":"Gumbarlzo!","artist":"t+pazolite","seconds":10,"shape":"3ce439c32a62998d999c66aac86896c7e797f536b3331a779e6e963c55499a9defeeedc875cddeddcdddec8868898deffedee987acdeeedcddddb876655677653211","year":2025},
  {"id":2468665,"title":"Hexen Noir","artist":"ELFENSJoN","seconds":10,"shape":"6aafeecccaedddacdcdeeedcdddedcbcaaccdbcddbbddeeddedebadcbeecbcccddcedabbaeddcdbbeecbdcbbcbdbcccadcabcabeccbacbcecabfdc9db98865543211","year":2025},
  {"id":2462029,"title":"Eternity","artist":"Yooh","seconds":10,"shape":"34456757765786589768a77bc78cd88ededeeeddeeceeedeeeddeecedfdddb88bfcddeccdeccdecdeddeedded798d799eb8859fa883afa883bea873ba87865454211","year":2025},
  {"id":2465411,"title":"Nastrond","artist":"Helblinde","seconds":10,"shape":"35555567ee88cd86de97bd97bec8acb8aed88cc88efa9cda9cd99bdc8cec8acb8aed89dc89ee76cd87df96bda7bfc6acc7aed89cc77ee88cd88de97ac96786333211","year":2025}
]

const find = selector => document.querySelector(selector)
const player = find('.player')
const audio = find('#audio')
const play = find('#play')
const seek = find('#seek')
const waveform = find('#waveform')
const sleeve = find('#sleeve')
const caption = find('.song')
const mapLabel = sleeve.title
let art = find('#art')
const time = find('#time')
const error = find('#error')
let current
let position = 0
let attempt = 0
let frame
let fadeFrame
let timer
let idleDelay = 10000
let preload
const past = []
const future = []
const storageKey = 'osu-wave:demo:seen'
const seen = new Set()
try {
  const saved = JSON.parse(localStorage.getItem(storageKey))
  if (Array.isArray(saved)) {
    for (const id of saved) if (tracks.some(t => t.id === id)) seen.add(id)
  }
} catch {} // Private browsing may disable storage.

function randomTrack() {
  const remaining = tracks.filter(t => !seen.has(t.id))
  // At a cycle boundary, never deal the same record twice in a row.
  const last = current?.id ?? [...seen].at(-1)
  const pool = remaining.length ? remaining : tracks.filter(t => t.id !== last)
  return pool[Math.floor(Math.random() * pool.length)]
}
function remember(song) {
  if (seen.size === tracks.length) seen.clear()
  seen.delete(song.id)
  seen.add(song.id)
  try { localStorage.setItem(storageKey, JSON.stringify([...seen])) } catch {}
}
function cover(song) {
  const img = new Image(300,300)
  img.alt = ''
  img.onerror = () => { img.hidden = true }
  img.src = 'https://assets.ppy.sh/beatmaps/'+song.id+'/covers/list@2x.jpg'
  return img
}
function details(song, autoplay) {
  caption.setAttribute('aria-live', autoplay ? 'polite' : 'off')
  find('#track').textContent = song.title
  find('#artist').textContent = song.artist
  caption.title = song.artist+' — '+song.title
  sleeve.href = 'https://osu.ppy.sh/beatmapsets/'+song.id
  sleeve.title = mapLabel+' · '+caption.title+' · OWC '+song.year
  sleeve.setAttribute('aria-label', sleeve.title)
  waveform.replaceChildren(...Array.from(song.shape, value => {
    const bar = document.createElement('i')
    bar.style.height = (parseInt(value,16)*6.5)+'%'
    return bar
  }))
  progress(position)
}

function smooth(value) {
  const x = Math.max(0, Math.min(1, value))
  return x*x*(3-2*x)
}

async function showRecord(song, image, autoplay, first) {
  cancelAnimationFrame(fadeFrame)
  art = image
  if (first) details(song, autoplay)
  try {
    await image.decode()
  } catch {
    image.hidden = true
  }
  if (art !== image) return

  // A fast skip can interrupt a blend. Start with the layers exactly as shown.
  const outgoing = [...sleeve.querySelectorAll('img')].map(img => ({
    img, opacity:Number(img.style.opacity || 1)
  }))
  const from = Number(caption.style.opacity || 1)
  find('#art').removeAttribute('id')
  image.id = 'art'
  image.style.opacity = '0'
  sleeve.append(image)
  let switched = first
  let start
  function draw(now) {
    start ??= now
    const t = Math.min(1, (now-start)/(first ? 600 : 1200))
    image.style.opacity = smooth(t)
    for (const {img,opacity} of outgoing) {
      img.style.opacity = opacity * (1-smooth((t-.35)/.65))
    }
    if (!first) {
      // Switch the text, link and bars together while the caption is invisible.
      const alpha = t < .5 ? from*(1-smooth(t/.48)) : smooth((t-.52)/.48)
      caption.style.opacity = waveform.style.opacity = alpha
      if (!switched && t >= .5) {
        details(song, autoplay)
        switched = true
      }
    }
    if (t < 1) fadeFrame = requestAnimationFrame(draw)
    else {
      for (const {img} of outgoing) img.remove()
      caption.style.opacity = waveform.style.opacity = image.style.opacity = ''
    }
  }
  fadeFrame = requestAnimationFrame(draw)
}
function schedule(delay) {
  clearTimeout(timer)
  idleDelay = delay
  if (document.hidden || !audio.paused) return
  const upcoming = future.at(-1) || preload?.song || randomTrack()
  if (preload?.song !== upcoming) preload = {song:upcoming, image:cover(upcoming)}
  timer = setTimeout(() => {
    if (audio.paused && !document.hidden) move(1, false)
  }, delay)
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) clearTimeout(timer)
  else if (audio.paused) schedule(idleDelay)
})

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
function select(song, autoplay = false) {
  clearTimeout(timer)
  attempt++
  if (audio.hasAttribute('src')) {
    audio.pause()
    audio.removeAttribute('src')
    audio.load()
  }
  state(false)
  error.hidden = true
  const first = !current
  current = song
  remember(song)
  const image = preload?.song === song && !preload.image.hidden ? preload.image : cover(song)
  preload = null
  seek.max = song.seconds
  find('#end').textContent = clock(song.seconds)
  progress(0)
  showRecord(song, image, autoplay, first)
  if (autoplay) start()
  else schedule(10000)
}
function move(direction, autoplay) {
  if (direction < 0) {
    const previous = past.pop() || randomTrack()
    future.push(current)
    if (future.length > tracks.length) future.shift()
    select(previous, autoplay)
  } else {
    past.push(current)
    if (past.length > tracks.length) past.shift()
    select(future.pop() || preload?.song || randomTrack(), autoplay)
  }
}
async function start() {
  clearTimeout(timer)
  error.hidden = true
  const id = ++attempt
  if(!audio.hasAttribute('src') || audio.error) {
    audio.src = 'https://b.ppy.sh/preview/'+current.id+'.mp3'
    if(position > 0) audio.currentTime = position
  }
  try {
    await audio.play()
  } catch(e) {
    if(id===attempt && e.name!=='AbortError') {
      error.hidden = false
      state(false)
      schedule(5000)
    }
  }
}
audio.volume = 0.55
audio.onloadedmetadata = () => {
  if(!Number.isFinite(audio.duration)) return
  seek.max = audio.duration
  find('#end').textContent = clock(Math.round(audio.duration))
}
audio.onplaying = () => {
  clearTimeout(timer)
  state(true)
}
audio.onpause = () => {
  if (!audio.paused || !audio.hasAttribute('src')) return
  state(false)
  schedule(5000)
}
audio.onended = () => {
  state(false)
  progress(0)
  audio.currentTime = 0
  schedule(5000)
}
audio.onerror = () => {
  if(!audio.hasAttribute('src')) return
  error.hidden = false
  state(false)
  schedule(5000)
}
play.onclick = () => audio.paused ? start() : audio.pause()
find('#prev').onclick = () => move(-1, true)
find('#next').onclick = () => move(1, true)
seek.oninput = () => {
  const value = Number(seek.value)
  progress(value)
  if(audio.hasAttribute('src')) audio.currentTime=value
  if(audio.paused) schedule(idleDelay)
}
select(randomTrack())

const items = Array.from(document.querySelectorAll('.view-list button'))
const shots = Array.from(document.querySelectorAll('.screen .shot'))
items.forEach((item,index) => {
  item.onclick = () => {
    items.forEach((other,i) => {
      other.setAttribute('aria-expanded', String(i === index))
      other.nextElementSibling.hidden = i !== index
    })
    shots.forEach((shot,i) => {shot.hidden = i !== index})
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
