// Artist references are looked up in the main process. The renderer never
// supplies a destination, protocol or a URL to be opened.
const artists=require('./artists.js')
const featured=new Map()
const key=s=>s.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ')
for(const [id,name] of require('./featured.json')){
  const k=key(name)
  if(Number.isSafeInteger(id)&&id>0)featured.set(k,featured.has(k)?null:id)
}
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
function readProfiles(html){
  const found=new Map()
  for(const [,url] of html.matchAll(/<a\b[^>]*\bclass=["'][^"']*\bartist-link-button\b[^"']*["'][^>]*\bhref=["'](https:\/\/[^"'<> ]+)["']/gi)){
    for(const [label,pattern] of [
      ['SoundCloud',/^https:\/\/soundcloud\.com\/[\w-]+\/?$/i],
      ['Spotify',/^https:\/\/open\.spotify\.com\/artist\/[a-z0-9]+\/?$/i],
      ['YouTube',/^https:\/\/(?:www\.)?youtube\.com\/(?:(?:channel|user|c)\/|@)[\w.-]+\/?$/i],
      ['Bandcamp',/^https:\/\/[\w-]+\.bandcamp\.com\/(?:music\/?)?$/i],
      ['X',/^https:\/\/(?:twitter|x)\.com\/\w+\/?$/i]
    ])if(pattern.test(url)&&!found.has(label))found.set(label,url)
  }
  return [...found]
}
async function resources(name,load=false,request=fetch){
  if(typeof name!=='string'||!name.trim()||name.length>256||/[\x00-\x1f\\]|:\/|^\s*\//.test(name))return
  const {artist,albums}=artists.identify({artist:name})
  const id=featured.get(key(artist))
  const url=id&&'https://osu.ppy.sh/beatmaps/artists/'+id
  if(url&&load&&!profiles.has(artist)&&!more.has(id)){
    const res=await request(url,{redirect:'error',signal:AbortSignal.timeout(6000)})
    if(!res.ok)throw Error('Artist lookup failed')
    more.set(id,readProfiles(await res.text()))
  }
  const links=[]
  const add=(label,url,group='profile')=>links.push({label,url,group})
  if(url)add('osu! Featured Artist',url)
  for(const [title,href] of profiles.get(artist)||more.get(id)||[])add(title,href)
  for(const album of albums)add(album.album,album.source,'album')
  const query=encodeURIComponent(artist)
  if(!url)add('osu!','https://osu.ppy.sh/beatmapsets?q='+query,'search')
  if(!links.some(t=>t.label==='Spotify'))add('Spotify','https://open.spotify.com/search/'+query,'search')
  if(!links.some(t=>t.label==='YouTube'))add('YouTube','https://www.youtube.com/results?search_query='+query,'search')
  return {links,canLoad:!!url&&!profiles.has(artist)&&!more.has(id)}
}
module.exports={resources,readProfiles}
