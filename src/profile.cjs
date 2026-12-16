// Read the public information shown on an osu! user's page. No browser
// session, OAuth secrets, local filenames or playback history are needed.
const origin='https://osu.ppy.sh'
function userKey(value){
  const key=String(value).trim().replace(/^https:\/\/osu\.ppy\.sh\/(?:users|u)\//i,'').split(/[/?#]/)[0]
  const decoded=decodeURIComponent(key)
  if(!/^[a-zA-Z0-9_ \[\]-]{1,32}$/.test(decoded))throw Error('name')
  return encodeURIComponent(decoded)
}
function decode(s){
  const entities={quot:'"',amp:'&',lt:'<',gt:'>',apos:"'",'#039':"'"}
  return s.replace(/&(quot|amp|lt|gt|apos|#039);/g,(_,name)=>entities[name])
}
function info(html){
  for(const [,body] of html.matchAll(/data-initial-data="([^"]+)"/g)){
    let user
    try{user=JSON.parse(decode(body)).user}catch{continue}
    if(!Number.isSafeInteger(user?.id)||user.id<=0||!user.username)continue
    const {id,username,avatar_url,cover_url}=user
    return {id,username,avatar:avatar_url?.startsWith('https://a.ppy.sh/')?avatar_url:'https://a.ppy.sh/'+id,
      banner:cover_url?.startsWith('https://assets.ppy.sh/')?cover_url:null}
  }
  throw Error('profile')
}
function simplify(items,ranked){
  const songs=new Map()
  for(const record of items){
    const t=ranked?record?.beatmapset:record
    if(!t?.title||!Number.isSafeInteger(t.id)||t.id<=0)continue
    if(!songs.has(t.id))songs.set(t.id,{setId:t.id,artist:t.artist||'',title:t.title,mapper:t.creator||'',
      ...(t.title_unicode?{titleUnicode:t.title_unicode}:{}),...(t.artist_unicode?{artistUnicode:t.artist_unicode}:{})})
    const row=songs.get(t.id)
    if(ranked){
      row.mapId??=record.beatmap_id
      row.count=(row.count||0)+Number(record.count||0)
    }
  }
  const rows=[...songs.values()]
  return ranked?rows.sort((a,b)=>b.count-a.count):rows
}
async function request(path){
  let url=new URL(origin+'/users/'+path)
  for(let n=0;n<3;n++){
    if(url.origin!==origin||!url.pathname.startsWith('/users/'))break
    const res=await fetch(url,{headers:{'User-Agent':'ozu!wave/1.0 (https://github.com/tohrumeow/ozu-wave)'},
      signal:AbortSignal.timeout(15000),redirect:'manual'})
    if(res.ok)return res
    await res.body?.cancel()
    if(![301,302,307,308].includes(res.status)||!res.headers.has('location'))break
    url=new URL(res.headers.get('location'),url)
  }
  throw Error('offline')
}
async function connect(input){
  const user=info(await (await request(userKey(input))).text())
  async function get(type,offset){
    const data=await (await request(user.id+'/beatmapsets/'+type+'?limit=100&offset='+offset)).json()
    if(!Array.isArray(data))throw Error('data')
    return data
  }
  const [favorites,played]=await Promise.all([get('favourite',0),get('most_played',0)])
  for(let offset=100;favorites.length===offset&&offset<1000;offset+=100){
    const page=await get('favourite',offset)
    if(page.length&&page[0]?.id===favorites[0]?.id)break
    favorites.push(...page)
  }
  return {...user,favorites:simplify(favorites,false),played:simplify(played,true),updated:Date.now()}
}
module.exports={connect,userKey,info,simplify}
