// Artist references are looked up in the main process. The renderer never
// supplies a destination, protocol or a URL to be opened.
const artists=require('./artists.js')
const music=require('./music.js')
artists.install(require('./featured.json'))
const profiles=new Map([
  ['xi',[
    ['SoundCloud','https://soundcloud.com/xi_com_giko_31'],
    ['X','https://x.com/com_giko_31']
  ]],
  ['Camellia',[
    ['cametek.jp','https://cametek.jp/'],
    ['Spotify','https://open.spotify.com/artist/4bwIf0yXJf0F9AmOl2J78M'],
    ['SoundCloud','https://soundcloud.com/cametek'],
    ['Bandcamp','https://cametek.bandcamp.com/'],
    ['X','https://x.com/cametek']
  ]],
  ['DJ SHARPNEL',[
    ['SHARPNELSOUND','https://www.sharpnel.com/artists/dj-sharpnel'],
    ['YouTube','https://www.youtube.com/channel/UC6Y5MwAYMkH33bdrTHOlJKg'],
    ['X','https://x.com/sharpnelsound']
  ]],
  ['Imperial Circus Dead Decadence',[
    ['Bandcamp','https://imperialcircusdeaddecadence.bandcamp.com/'],
    ['YouTube','https://www.youtube.com/channel/UCVMPToqu3B8JvoceelWxTyQ'],
    ['X','https://x.com/icddecadence']
  ]]
])
const more=new Map()
const catalogue=new Map(),pending=new Map()
function readAlbums(html,artistId,artist){
  const albums=[],seen=new Set()
  let title=''
  const elements=/<span class="artist-album__title">([^<]+)<\/span>|<script id="(album|singles)-json-(\d+)" type="application\/json">([\s\S]*?)<\/script>/gi
  for(const [,heading,kind,number,body] of html.matchAll(elements)){
    if(heading){
      title=heading.trim().replace(/&(?:amp|quot|#039|lt|gt);/g,s=>({'&amp;':'&','&quot;':'"','&#039;':"'",'&lt;':'<','&gt;':'>'})[s])
      // The public catalogue spells the slashes in Camellia's release
      // as underscores. Keep a single album tile and both track lists.
      if(artistId===31&&title==='PLANET__SHAPER')title='PLANET//SHAPER'
      continue
    }
    let rows
    try{rows=JSON.parse(body)}catch{continue}
    if(!Array.isArray(rows))continue
    const songs=[]
    for(const row of rows){
      if(row?.artist_id!==artistId||seen.has(row.id)||typeof row.title!=='string')continue
      if(kind==='album'?row.album_id!==Number(number):row.album_id!=null||Number(number)!==artistId)continue
      const version=typeof row.version==='string'?row.version.trim():''
      const track=music.featuredTrack({artistId,artist,featureId:row.id,audio:row.preview,cover:row.cover_url,
        title:row.title.trim()+(version?' '+version:'')})
      if(track){songs.push(track);seen.add(row.id)}
    }
    if(songs.length)albums.push({title:kind==='album'?title:'',songs})
    title=''
  }
  return albums
}
async function loadPage(artist,id,request){
  if(pending.has(id))return pending.get(id)
  const task=(async()=>{
    const res=await request('https://osu.ppy.sh/beatmaps/artists/'+id,{redirect:'error',signal:AbortSignal.timeout(12000)})
    if(!res.ok)throw Error('Artist lookup failed')
    const html=await res.text()
    const albums=readAlbums(html,id,artist)
    if(albums.length)catalogue.set(id,albums)
    more.set(id,readProfiles(html))
    return albums
  })()
  pending.set(id,task)
  try{return await task}finally{pending.delete(id)}
}
async function songs(name,request=fetch){
  if(typeof name!=='string'||name.length>256)return
  const artist=artists.canonical(name),id=artists.featuredId(artist)
  if(!id)return
  return catalogue.get(id)||loadPage(artist,id,request)
}
function readProfiles(html){
  const found=new Map()
  for(const [,url] of html.matchAll(/<a\b[^>]*\bclass=["'][^"']*\bartist-link-button\b[^"']*["'][^>]*\bhref=["'](https:\/\/[^"'<> ]+)["']/gi)){
    for(const [label,pattern] of [
      ['SoundCloud',/^https:\/\/soundcloud\.com\/[\w-]+\/?$/i],
      ['Spotify',/^https:\/\/open\.spotify\.com\/artist\/[a-z0-9]+\/?$/i],
      ['YouTube',/^https:\/\/(?:www\.)?youtube\.com\/(?:(?:channel|user|c)\/|@)?[\w-][\w.-]*\/?$/i],
      ['Bandcamp',/^https:\/\/[\w-]+\.bandcamp\.com\/(?:music\/?)?$/i],
      ['X',/^https:\/\/(?:twitter|x)\.com\/\w+\/?$/i]
    ])if(pattern.test(url)&&!found.has(label))found.set(label,url)
  }
  return [...found]
}
async function resources(name,load=false,request=fetch){
  if(typeof name!=='string'||!name.trim()||name.length>256||/[\x00-\x1f\\]|:\/|^\s*\//.test(name))return
  const {artist,albums}=artists.identify({artist:name})
  const id=artists.featuredId(artist)
  const url=id&&'https://osu.ppy.sh/beatmaps/artists/'+id
  if(url&&load&&!profiles.has(artist)&&!more.has(id)){
    await loadPage(artist,id,request)
  }
  const links=[]
  const add=(label,url,group='profile')=>links.push({label,url,group})
  if(url)add('osu! Featured Artist',url)
  if(url)add('osu! Beatmaps','https://osu.ppy.sh/beatmapsets?q=featured_artist%3D'+id)
  for(const [title,href] of profiles.get(artist)||more.get(id)||[])add(title,href)
  for(const album of albums)add(album.album,album.source,'album')
  const query=encodeURIComponent(artist)
  if(!url)add('osu!','https://osu.ppy.sh/beatmapsets?q='+query,'search')
  if(!links.some(t=>t.label==='Spotify'))add('Spotify','https://open.spotify.com/search/'+query,'search')
  if(!links.some(t=>t.label==='YouTube'))add('YouTube','https://www.youtube.com/results?search_query='+query,'search')
  return {links,canLoad:!!url&&!profiles.has(artist)&&!more.has(id)}
}
module.exports={resources,readProfiles,readAlbums,songs}
