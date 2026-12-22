// The site, GitHub release and repository use the same screenshots and captions.
const {intro,sections}=require('../preview/v2.21/changes.json')
const languages=['en','ru','ja']
const repo='https://github.com/tohrumeow/osu-wave'
const raw='https://raw.githubusercontent.com/tohrumeow/osu-wave/main/docs/site/v221/'
const files=repo+'/releases/download/v2.21/'
const website='https://tohrumeow.github.io/osu-wave/'
const apk='osu-wave-android-v2.21.apk'

function pictures(images,i,base=raw){
  if(!images)return ''
  const widths={1:['100%'],2:['73%','21%'],3:['31%','31%','31%']}[images.length]
  const shots=images.map(({file,caption},j)=>
    `<img src="${base}${file}.png" width="${widths[j]}" alt="${caption[i]}">`)
  return '<p align="center">\n'+shots.join('\n')+'\n<br><em>'+
    images.map(pic=>pic.caption[i]).join('　·　')+'</em>\n</p>'
}

function feature({titles,p,images},i,base){
  return ['### '+titles[i],...p[i],pictures(images,i,base)].filter(Boolean).join('\n\n')
}

function markdown(assets){
  const blocks=[
    '**[Windows x64]('+files+'osu-wave.exe) · [Android phones and tablets]('+files+apk+') · [All platforms](#download)**',
    '[English]('+website+'updates/#v2.21) · [Русский]('+website+'ru/updates/#v2.21) · [日本語]('+website+'ja/updates/#v2.21)',
    '## What\'s new',intro[0].map(line=>'- '+line).join('\n'),
    ...sections.map(row=>feature(row,0))
  ]
  for(const i of [1,2]){
    blocks.push('<details><summary><strong>'+['','Русский','日本語'][i]+'</strong></summary>',
      i===1?'## Что нового':'## 更新内容',intro[i].map(line=>'- '+line).join('\n'),
      ...sections.map(row=>feature(row,i)),'</details>')
  }
  blocks.push('## Download',
    '**Windows and Android** have new builds in v2.21. The Linux, macOS and iPhone/iPad files below are the same builds distributed with v2.1.',
    ['| Platform | Version | Download |','| --- | --- | --- |',
      ...assets.map(({platform,version,file})=>'| '+platform+' | '+version+' | ['+file+']('+files+file+') |')].join('\n'),
    '**Android** · If the update doesn’t appear in the app, download the APK above and install it over your existing copy. Keep the existing app installed to preserve your library. The signing key must match.',
    '**iPhone and iPad** · [Sign the IPA before installing]('+repo+'/blob/main/mobile/ios/README.md#english).',
    '**Windows** · The ZIP contains the same portable EXE. The EXE is unsigned. The macOS images are unnotarized and the Android APK uses a test certificate.',
    '## SHA256',
    '<details><summary>Verify a downloaded file</summary>',
    ['| File | SHA-256 |','| --- | --- |',...assets.map(({file,hash})=>'| '+file+' | `'+hash+'` |')].join('\n'),
    '</details>')
  return blocks.join('\n\n')+'\n'
}

function article(lang,root,escape,zoom){
  const i=languages.indexOf(lang)
  const text=line=>escape(line).replace(/\*\*([^*]+)\*\*/g,'<strong>$1</strong>')
  return sections.map(({titles,p,images})=>{
    const prose=p[i].map(line=>'<p>'+text(line)+'</p>').join('\n')
    const figures=(images||[]).map(({file,caption})=>{
      const url=root+'site/v221/'+file+'.png'
      const label=escape(caption[i])
      const size=file.startsWith('phone-')?'width="1080" height="2340"':'width="1280" height="800"'
      return `<figure><a class="release-image" href="${url}" aria-label="${escape(zoom)} · ${label}"><img class="shot" loading="lazy" decoding="async" ${size} src="${url}" alt="${label}"></a><figcaption>${label}</figcaption></figure>`
    }).join('\n')
    return `<section class="feature-note"><h3>${escape(titles[i])}</h3>
${prose}${images?`\n<div class="feature-shots shots-${images.length}">${figures}</div>`:''}</section>`
  }).join('\n')
}

module.exports={article,markdown,feature}
