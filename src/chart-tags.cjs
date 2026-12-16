// Only use tags supplied with the beatmap. The script used for an artist
// name is not evidence of the song language.
const genres=new Map(Object.entries({
  rock:'Rock',metal:'Metal',pop:'Pop',jpop:'J-pop','j-pop':'J-pop',kpop:'K-pop','k-pop':'K-pop',
  'j-rock':'J-rock',jrock:'J-rock',jazz:'Jazz',classical:'Classical',electronic:'Electronic',
  hiphop:'Hip hop','hip-hop':'Hip hop',rap:'Rap',hardcore:'Hardcore',techno:'Techno',house:'House',
  trance:'Trance',breakcore:'Breakcore',dnb:'Drum & bass',dubstep:'Dubstep',edm:'EDM',eurobeat:'Eurobeat',
  drumstep:'Drumstep',folk:'Folk',funk:'Funk','j-core':'J-core',hardstyle:'Hardstyle',punk:'Punk',
  anime:'Anime',instrumental:'Instrumental',ambient:'Ambient',phonk:'Phonk'
}))
const languages=new Map(Object.entries({
  japanese:'日本語',english:'English',russian:'Русский',korean:'한국어',chinese:'中文',
  german:'Deutsch',spanish:'Español',french:'Français',italian:'Italiano',polish:'Polski',
  portuguese:'Português',ukrainian:'Українська',thai:'ไทย',indonesian:'Bahasa Indonesia',
  finnish:'Suomi',swedish:'Svenska',turkish:'Türkçe',vietnamese:'Tiếng Việt'
}))
function chartTags(value){
  if(!value)return {}
  const words=value.toLowerCase().replace(/\bhip hop\b/g,'hiphop').replace(/\bdrum (?:and|&) bass\b/g,'dnb').split(/[\s,;]+/)
  const genre=[...new Set(words.map(w=>genres.get(w)).filter(Boolean))]
  const lang=[...new Set(words.map(w=>languages.get(w)).filter(Boolean))]
  return {...(genre.length?{genre}:{}),...(lang.length?{lang}:{})}
}
module.exports=chartTags
