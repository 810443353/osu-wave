// Manual refresh only. No user library or profile is read. The app ships with
// a local name -> osu! artist ID index, and a dated sample of public play counts.
const fs=require('node:fs'),path=require('node:path')
const artists=require('../src/artists.js')
const {rows}=require('../src/owc.json')
const host='https://osu.ppy.sh'
const write=(name,body)=>fs.writeFileSync(path.join(__dirname,'..','src',name),body+'\n')
async function page(route){
  const res=await fetch(host+route,{redirect:'error',signal:AbortSignal.timeout(15000)})
  if(!res.ok)throw Error(route+' '+res.status)
  return res.text()
}
async function index(){
  const html=await page('/beatmaps/artists')
  const entries=[]
  for(const [,id,htmlName] of html.matchAll(/<a href="(?:https:\/\/osu\.ppy\.sh)?\/beatmaps\/artists\/(\d+)" class="artist__name">([^<]+)<\/a>/g)){
    const name=htmlName.trim().replace(/&(?:amp|quot|#039|lt|gt);/g,s=>({'&amp;':'&','&quot;':'"','&#039;':"'",'&lt;':'<','&gt;':'>'})[s])
    entries.push([Number(id),name])
  }
  if(entries.length<100||!entries.some(([i,s])=>i===727&&s==='xi'))throw Error('Unexpected public artist list: '+entries.length)
  entries.sort((a,b)=>a[0]-b[0])
  write('featured.json','[\n'+entries.map(row=>'  '+JSON.stringify(row)).join(',\n')+'\n]')
  console.log('Featured Artists:',entries.length)
}
async function rankings(albumsOnly=false){
  const date=new Date().toISOString().slice(0,10)
  const data=albumsOnly?require('../src/popular.json'):{date,artists:{}}
  if(albumsOnly)data.dates??={}
  for(const artist of artists.featured){
    const info=artists.identify({artist})
    if(albumsOnly&&data.artists[artist]&&!process.argv.slice(3).includes(artist))continue
    const ids=new Set(rows.filter(r=>artists.matches(info,r)).map(r=>r.setId))
    const titles=new Map()
    for(const album of info.albums)for(const [,title,...sets] of album.tracks){
      ids.add(sets[0])
      for(const id of sets)titles.set(id,title)
    }
    const songs=[]
    for(const id of ids){
      await new Promise(resolve=>setTimeout(resolve,1300))
      const html=await page('/beatmapsets/'+id)
      const block=[...html.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/gi)].find(m=>m[1].includes('"preview_url"'))
      if(!block)throw Error('No metadata for '+id)
      const t=JSON.parse(block[1])
      if(t.id!==id||!Number.isSafeInteger(t.play_count)||!t.title||!artists.matches(info,t)||
        titles.has(id)&&artists.norm(t.title)!==artists.norm(titles.get(id))){
        console.log('No verified credit or count for',id)
        continue
      }
      songs.push({artist:t.artist,title:t.title,setId:id,plays:t.play_count})
    }
    const seen=new Set()
    data.artists[artist]=songs.sort((a,b)=>b.plays-a.plays).filter(t=>{
      const key=t.title.toLowerCase()
      if(seen.has(key))return false
      seen.add(key)
      return true
    }).slice(0,10)
    if(!data.artists[artist].length)throw Error('No counts for '+artist)
    if(albumsOnly)data.dates[artist]=date
    console.log(artist,songs.length,'sets checked')
  }
  write('popular.json',JSON.stringify(data,null,2))
}
async function main(){
  if(process.argv.includes('--albums'))return rankings(true)
  await index()
  await rankings()
}
main().catch(e=>{console.error(e.message,e.cause?.code||'');process.exitCode=1})
