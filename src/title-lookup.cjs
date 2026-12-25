// Optional lookup of one map title. Paths, artist, user edits and audio stay local.
const {safe,getJSON}=require('./lyrics-online.cjs')
const codes=new Map([['日本語','ja'],['Русский','ru'],['한국어','ko'],['中文','zh'],['English','en'],
  ['Deutsch','de'],['Español','es'],['Français','fr'],['Italiano','it'],['Polski','pl'],['Português','pt'],
  ['Українська','uk'],['ไทย','th'],['Bahasa Indonesia','id'],['Suomi','fi'],['Svenska','sv'],['Türkçe','tr'],['Tiếng Việt','vi']])
function create(request=fetch){
  const cache=new Map()
  let next=0
  return async function lookup(track,language,target){
    const from=codes.get(language),q=safe(track?.titleUnicode||track?.title)
    if(!from||!['ru','en','ja','zh'].includes(target)||from===target||!q||Buffer.byteLength(q)>500)return
    const params=new URLSearchParams({q,langpair:from+'|'+target}).toString()
    if(cache.has(params))return cache.get(params)
    if(Date.now()<next)return
    next=Date.now()+2500
    try{
      const data=await getJSON(request,'https://api.mymemory.translated.net/get?'+params,128*1024)
      if(data?.quotaFinished||Number(data?.responseStatus)===429){next=Date.now()+3600000;return}
      if(Number(data?.responseStatus)!==200)return
      const value=safe(data?.responseData?.translatedText)
      if(!value||value===q||/MYMEMORY WARNING|INVALID LANGUAGE PAIR|QUERY LENGTH LIMIT/i.test(value))return
      if(cache.size>=100)cache.delete(cache.keys().next().value)
      cache.set(params,value)
      return value
    }catch(error){if(error.status===429)next=Date.now()+60000}
  }
}
module.exports={create}
