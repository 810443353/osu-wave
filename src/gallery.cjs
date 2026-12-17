// Only allow links reconstructed from the shipped contest index, never a renderer URL.
// Works are [banner, original, credit, profile ID, optional confirmed alias].
// 0 = printed credit, -1 = filename only.
const catalog=require('./gallery.json')
function link(action,group,index){
  if(!Number.isInteger(group)||!catalog[group])return
  const {news,drive,works}=catalog[group]
  if(action==='results'&&/^[a-z0-9!-]+$/.test(news))return 'https://osu.ppy.sh/home/news/'+news
  if(action==='archive'&&drive&&/^[a-zA-Z0-9_-]+$/.test(drive))return 'https://drive.google.com/drive/folders/'+drive
  const entry=Number.isInteger(index)&&works[index]
  if(!entry)return
  if(action==='report'){
    const source=link('results',group)
    if(!source)return
    const params=new URLSearchParams({title:'Gallery · '+entry[2]+' · '+catalog[group].year,
      body:[source,entry[1]||entry[0],'',''].join('\n')})
    return 'https://github.com/tohrumeow/osu-wave/issues/new?'+params
  }
  if(action==='artist'&&Number.isSafeInteger(entry[3])&&entry[3]>0)return 'https://osu.ppy.sh/users/'+entry[3]
  if(action==='original'&&/^https:\/\/(?:assets\.ppy\.sh\/(?:contests|media|user-contest-entries)|osu\.ppy\.sh\/wiki\/images\/shared\/news)\//.test(entry[1]))return entry[1]
}
module.exports={catalog,link}
