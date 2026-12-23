function validScreenshots(shots){
  return Array.isArray(shots)&&shots.length>=1&&shots.length<=3&&
    shots.every(name=>typeof name==='string'&&/^[a-z0-9][a-z0-9_-]{0,62}\.(png|jpe?g|webp)$/i.test(name))&&
    new Set(shots.map(name=>name.toLowerCase())).size===shots.length
}
// Shared by the static form and the site generator. Never accept arbitrary URLs.
function extensionFile(item){
  const validText=(s,max)=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=max&&
    !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>]|[a-f0-9]{64}|:\/\//i.test(s)
  if(!item)return null
  const shots=item.screenshots
  if('screenshots' in item&&!validScreenshots(shots))return null
  if(Object.keys(item).filter(k=>k!=='screenshots').sort().join()!=='access,description,name,platforms,repository,tag'||
     !validText(item.name,60)||!validText(item.description,240)||
     !validText(item.repository,140)||!(/^[a-z0-9][a-z0-9-]{0,38}\/[a-z0-9_][a-z0-9_.-]{0,99}$/i.test(item.repository))||
     !validText(item.tag,64)||!/^[a-z0-9][a-z0-9_.+-]*$/i.test(item.tag)||item.tag.includes('..')||
     !['read','control'].includes(item.access)||!Array.isArray(item.platforms)||
     !item.platforms.length||item.platforms.length!==new Set(item.platforms).size||
     !item.platforms.every(p=>['Windows','Linux'].includes(p)))return null
  return item.repository.toLowerCase().replace('/','+')+'.json'
}
if(typeof module!=='undefined')module.exports=extensionFile
