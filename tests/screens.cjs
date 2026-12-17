// Capture the packaged renderer with an offline test library. No real songs,
// saved artwork, profile names or absolute paths are needed for release images.
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
const songs=[
  ['After the Last Train','Aster Lane','#2f1e75','#ff718b'],
  ['Signal Bloom','Paper Comet','#4061bd','#91ffde'],
  ['Velvet Skies','Ao Echo','#813664','#fabe71'],
  ['星の海','Mika Fields','#0b2969','#9bcaf9'],
  ['Downstream','Paper Comet','#392578','#a594ff'],
  ['Sunday Orbit','Haze Theory','#922a39','#ffe667'],
  ['Northern Lights','Aster Lane','#143455','#43d4a9'],
  ['Light Years Away','Violet Courier','#32283f','#da638e'],
  ['Saltwater','Ao Echo','#444ba6','#fdc0b9'],
  ['Off the Air','Haze Theory','#932b52','#fd7d69']
]
function artwork(i,night,light){
  const sun=350+(i*183)%380
  const windows=Array.from({length:42},(_,n)=>{
    const x=n*26,y=580+Math.floor(Math.sin(n*37+i)*54+Math.cos(n*.53+i)*44)
    return '<rect x="'+x+'" y="'+y+'" width="29" height="300"/><path stroke="'+light+'" stroke-width="3" d="M'+(x+6)+' '+(y+11)+'h5v2h-5m0 12h5"/>'
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#161735"/><stop offset=".37" stop-color="${night}"/><stop offset=".64" stop-color="${light}"/><stop offset="1" stop-color="#ffe4ac"/></linearGradient></defs>
    <rect width="1024" height="1024" fill="url(#sky)"/>
    <circle cx="${sun}" cy="440" r="${204-i*10}" fill="#ffefc4"/>
    <g fill="#f3f4ff">${Array.from({length:56},(_,j)=>'<circle cx="'+j*237%1024+'" cy="'+j*187%390+'" r="'+(1+j%3)+'"/>').join('')}</g>
    <path d="M0 386Q115 492 234 500L468 615 778 462 1024 396V720H0Z" fill="${night}" opacity=".72"/>
    <g fill="#231c42">${windows}</g><rect y="688" width="1024" height="336" fill="#17172d"/>
    <g fill="none" stroke="#15122e" stroke-width="7">
      <path d="M-40 98Q122 333 233 332T1100 0M-50 160Q80 349 233 355T1150 62"/>
      <path stroke-width="20" d="M233 262V830M164 308H302M178 340H288M0 758H1024"/>
    </g>
    <path fill="${light}" opacity=".67" d="M0 869L741 686H835L0 930ZM0 1000L886 687H905L92 1024H0Z"/>
    <path fill="#fff4e0" d="M0 847L733 686H780L0 870Z"/>
  </svg>`
}
function prepare(tracks,temp){
  tracks.length=songs.length
  const file=path.join(temp,'test.wav')
  const wave=fs.readFileSync(file)
  for(let n=0;n<wave.length-44;n++){
    const t=n/8000
    wave[44+n]=128+Math.round(75*Math.sin(t*1370)*(.55+.35*Math.sin(t*3)+.09*Math.sin(t*41))*Math.exp(-(t%.4)*3))
  }
  fs.writeFileSync(file,wave)
  songs.forEach(([title,artist,night,light],i)=>{
    const name=path.join(temp,'jacket'+i+'.svg')
    fs.writeFileSync(name,artwork(i,night,light))
    Object.assign(tracks[i],{title,artist,cover:pathToFileURL(name).href})
  })
}
async function capture({wc,js,until,delay}){
  const dir=path.resolve('dist','release-screens')
  fs.mkdirSync(dir,{recursive:true})
  await js("startList(all,all[0]);$('like').click();$('queueToggle').click()")
  await until("!audio.paused&&audio.readyState>=2&&current.title==='After the Last Train'")
  await js("audio.pause();audio.currentTime=12")
  await until("!audio.seeking&&document.querySelectorAll('.queueItem').length>=6")
  for(const lang of ['en','ru','ja']){
    await js("$('lang').value='"+lang+"';$('lang').onchange();$('toast').hidden=true")
    await until("language()==='"+lang+"'&&!$('queuePane').hidden&&[...$('queuePane').querySelectorAll('img')].every(i=>i.complete&&i.naturalWidth>0)")
    // Prime the hidden window so the first language gets a fresh frame too.
    await wc.capturePage()
    await delay(800)
    assert.ok(await js("!document.querySelector('dialog[open]')&&document.querySelectorAll('.queueItem img').length>=6&&document.documentElement.scrollWidth<=innerWidth"))
    fs.writeFileSync(path.join(dir,'release-v2.0-'+lang+'.png'),(await wc.capturePage()).toPNG())
  }
  console.log('PASS · English, Russian and Japanese queue screenshots in dist/release-screens')
}
module.exports={prepare,capture}
