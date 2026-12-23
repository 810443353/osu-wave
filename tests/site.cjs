const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {history, updates, escape} = require('../scripts/site-releases.cjs')

test('v2 preview uses the same localized notes in the app, site and GitHub guide without publishing a version',()=>{
  const {page,markdown}=require('../scripts/preview-site.cjs')
  const folder=path.join(__dirname,'../preview/v2')
  const body=fs.readFileSync(path.join(folder,'notes.md'),'utf8')
  const data=require('../preview/v2/guide.json')
  const inPlayer=require('../src/updates.cjs').notes(body)
  const entries=history([{tag_name:'v2.0',published_at:'2026-12-17T00:00:00Z',body}])
  const readme=markdown()
  assert.equal(fs.readFileSync(path.join(folder,'README.md'),'utf8').replaceAll('\r\n','\n'),readme)
  for(const lang of ['en','ru','ja']){
    const html=page(lang),image='release-v2.0-'+lang+'.png'
    assert.ok(html.includes(escape(data[lang].about))&&readme.includes(data[lang].about))
    assert.deepEqual(entries[0].notes[lang],inPlayer[lang])
    assert.equal(inPlayer[lang].length,4)
    for(const text of inPlayer[lang])assert.ok(html.includes(text)&&readme.includes(text))
    assert.equal(data[lang].steps.length,9)
    assert.ok(html.includes('Listen Together')&&html.includes('LRC'))
    for(const [question,answer] of data[lang].steps){
      assert.ok(readme.includes(question)&&readme.includes(answer))
      assert.ok(html.includes(escape(question))&&html.includes(escape(answer)))
    }
    assert.equal(data[lang].systems.length,3)
    for(const label of ['client.realm','Songs','.wavebackup','Last.fm','Discord','Windows x64','Ubuntu','macOS',image]){
      assert.ok(html.includes(label)&&readme.includes(label),label)
    }
    assert.doesNotMatch(html,/releases\/download|releases\/latest|data-version|file:\/\/\//)
    const png=fs.readFileSync(path.join(__dirname,'../docs',image))
    assert.deepEqual([png.readUInt32BE(16),png.readUInt32BE(20)],[1160,760])
    const article=updates({entries,lang,repo:'https://github.com/tohrumeow/osu-wave',root:'../',icon:()=>'',zoom:'Zoom'})
    assert.ok(article.includes('../'+image))
  }
})

test('GitHub guides link to original screenshots with matching file name case',()=>{
  const root=path.resolve(__dirname,'..')
  const gallery=path.join(root,'preview/v2/screens')
  const used=new Set()
  for(const name of ['README.md','README.ru.md','reference/desktop.md','reference/desktop.ru.md','preview/v2/README.md','preview/v2/PATCH-NOTES.md','preview/v2/screens/README.md']){
    const file=path.join(root,name),body=fs.readFileSync(file,'utf8')
    for(const [,link] of body.matchAll(/(?:!\[[^\]]*\]\(|<img src=")([^")]+\.(?:png|jpg|svg))/gi)){
      const target=path.resolve(path.dirname(file),link)
      assert.ok(fs.readdirSync(path.dirname(target)).includes(path.basename(target)),link)
      assert.ok(fs.statSync(target).size>0,link)
      used.add(target)
    }
    if(name.startsWith('README')){
      for(const row of require('../src/owc.json').rows.filter(t=>t.year===2026&&
        (t.stage==='Grand Finals'&&t.mod==='HD'&&t.slot===3||['Finals','Grand Finals'].includes(t.stage)&&t.mod==='TB'))){
        assert.ok(body.includes('beatmapsets/'+row.setId+'#osu/'+row.mapId),row.title)
      }
    }
  }
  for(const file of fs.readdirSync(gallery).filter(f=>/\.(jpg|png)$/.test(f))){
    assert.ok(used.has(path.join(gallery,file)),file)
  }
})

test('English and Russian overviews keep the banner and desktop gallery above the mobile screenshots',()=>{
  for(const suffix of ['','.ru']){
    const body=fs.readFileSync(path.resolve(__dirname,'../README'+suffix+'.md'),'utf8')
    assert.match(body,/^!\[osu!wave[^\n]+\]\(docs\/banner\.svg\)/)
    const mobile=body.indexOf(suffix?'## На телефоне и планшете':'## Phones and tablets')
    const desktop=body.indexOf('docs/release-v2.0-'+(suffix?'ru':'en')+'.png')
    assert.ok(desktop>0&&desktop<mobile)
    assert.ok(body.includes('](INSTALL'+suffix+'.md#install)'))
    assert.ok(body.includes('](INSTALL'+suffix+'.md#screens)'))
    const section=body.slice(mobile).split(/\r?\n## /)[0]
    for(const shot of ['phone-room.jpg','iphone.png','tablet-player.jpg','ipad.png']){
      const file='guide/screens/'+shot
      assert.ok(section.includes(file)&&!body.slice(0,mobile).includes(file),file)
      assert.ok(fs.statSync(path.resolve(__dirname,'..',file)).size>50000)
    }
    assert.doesNotMatch(body,/\/releases\/download\/v2\.0\/|-93\.apk/)
  }
})

test('Each player language has a v2.1 installation guide and current screenshots',()=>{
  const root=path.resolve(__dirname,'..')
  const guides=['INSTALL.md','INSTALL.ru.md','README.ja.md','README.zh.md','README.de.md','README.fr.md','README.pt.md','README.es.md']
  const iosDetails=fs.readFileSync(path.join(root,'guide/iPhone.ru.md'),'utf8')
  assert.match(iosDetails,/^# osu!wave V2\.1 /)
  assert.doesNotMatch(iosDetails,/preview|превью|v2\.0/i)
  for(const [,ref] of iosDetails.matchAll(/(?:src="|href="|\]\()([^"\s)]+\.(?:png|jpg|md))[")]/g)){
    assert.ok(fs.existsSync(path.resolve(root,'guide',ref)),ref)
  }
  for(const name of guides){
    const body=fs.readFileSync(path.join(root,name),'utf8')
    for(const entry of guides)if(name!==entry){
      const target=name.startsWith('INSTALL')?entry:entry.replace(/^INSTALL/,'README')
      assert.ok(body.includes(']('+target+')'),name+' → '+target)
    }
    for(const word of ['Android 8+','APK','iOS / iPadOS 16+','IPA','SideStore','Sideloadly','wavecopy','Connect','AppImage','DMG','osu-wave.exe'])
      assert.ok(body.includes(word),name+' → '+word)
    for(const shot of ['desktop.png','iphone.png','ipad.png','android.jpg','android-tablet.jpg']){
      const file='guide/screens/'+shot
      assert.ok(body.includes(file)&&fs.statSync(path.join(root,file)).size>50000,name+' → '+file)
    }
    assert.match(body,/^# osu!wave V2\.1 /m)
    assert.doesNotMatch(body,/preview|превью|v2\.0|\/releases\/download\/v2\.1\//i)
    for(const platform of ['android','ios']){
      const route='mobile/'+platform+'/README.md'
      const guide=fs.readFileSync(path.join(root,route),'utf8').replaceAll('\r\n','\n')
      const anchor=name==='INSTALL.md'?'english':name.split('.')[1]
      assert.ok(body.includes(route+'#'+anchor)&&guide.includes('## '+(anchor==='english'?'English':anchor.toUpperCase())+'\n'))
      assert.match(guide,/^# osu!wave V2\.1 /)
      assert.doesNotMatch(guide,/preview|превью|v2\.0/i)
      for(const [,ref] of guide.matchAll(/(?:src="|href="|\]\()([^"\s)]+\.(?:png|jpg|md))(?:#\w+)?[")]/g)){
        assert.ok(fs.existsSync(path.resolve(root,'mobile',platform,ref)),ref)
      }
    }
    for(const [,ref] of body.matchAll(/(?:src="|href="|\]\()([^"\s)]+\.(?:png|jpg|md))(?:#\w+)?[")]/g)){
      assert.ok(fs.existsSync(path.resolve(root,ref)),ref)
    }
  }
})

test('Windows 1.02 and 1.03-r2 receive the localized 2.0 upgrade instructions only upon publication', async()=>{
  const {compareRelease}=require('../src/updates.cjs')
  const body=fs.readFileSync(path.join(__dirname,'../preview/v2/notes.md'),'utf8')
  const label='osu!wave V2.0.exe'
  const url='https://github.com/tohrumeow/osu-wave/releases/download/v2.0/'
  assert.ok(body.includes('['+label+']('+url+'osu-wave.exe)'))
  assert.doesNotMatch(body,/osu-wave-windows-x64\.zip|SHA256SUMS\.txt|patch-notes-en\.pdf|\bpreview\b|превью|プレビュー/i)
  assert.deepEqual([...body.matchAll(/releases\/download\/v2\.0\/([^)]+)/g)].map(m=>m[1]),[
    'osu-wave.exe','osu-wave-android-v2-43.apk','osu-wave-ios-v2-42-unsigned.ipa','osu-wave-linux-x64.AppImage','osu-wave-macos-arm64.dmg','osu-wave-macos-x64.dmg'
  ])
  const zip={name:'osu-wave-windows-x64.zip',state:'uploaded',id:124}
  const release={tag_name:'v2.0',body,assets:[{name:'osu-wave.exe',label:'Windows x64 · '+label,state:'uploaded',id:123}]}
  for(const version of ['1.2.0','1.3.0']){
    const installed={platform:'win32',version}
    for(const state of [{draft:true},{prerelease:true},{assets:[]},{assets:[zip]}]){
      assert.equal((await compareRelease({...release,...state},installed)).status,'unavailable')
    }
    const notice=await compareRelease(release,installed)
    assert.equal(notice.status,'available')
    assert.equal(notice.tag,'v2.0')
    for(const lang of ['en','ru','ja']){
      assert.match(notice.notes[lang][0],/v2\.0.*GitHub.*osu-wave\.exe/)
      assert.ok(notice.notes[lang][0].includes(label))
    }
  }
})

test('release order, pagination, language, image and safe text', () => {
  const release = {
    published_at:'2026-12-15T00:00:00Z', tag_name:'v1.04', name:'osu!wave v1.04 — A & B',
    body:"## What's new\n- English\n## Что нового\n- Текст & тест\n- <img src=x onerror=alert()>\n## Download\nIgnore"
  }
  const entries = history([[{...release,tag_name:'v1.0'}, {...release,draft:true}],
    [release,{...release,prerelease:true}, {...release,tag_name:'bad'}, {...release,tag_name:'v1.10'}]])
  assert.deepEqual(entries.map(row=>row.tag),['v1.10','v1.04','v1.0'])
  const page=updates({entries,lang:'ru',repo:'https://github.com/tohrumeow/osu-wave',root:'../',icon:()=>'',zoom:'Zoom'})
  assert.match(page,/Текст &amp; тест/)
  assert.match(page,/A &amp; B/)
  assert.doesNotMatch(page,/Ignore|onerror|English/)
  const img = 'https://github.com/user-attachments/assets/00000000-aaaa-bbbb-cccc-000000000000'
  assert.equal(history([{...release,body:'![screen]('+img+')'}])[0].attachment,img)
  assert.equal(history([{...release,body:'![other](https://other.invalid/file.png)'}])[0].attachment,undefined)
})

test('published v1.03 preview is labelled and private drafts remain excluded', () => {
  const item={tag_name:'v1.03',published_at:'2026-12-16T00:00:00Z',prerelease:true}
  const entries=history([item,{...item,draft:true},{...item,tag_name:'v2.0'}])
  assert.equal(entries.length,1)
  assert.ok(entries[0].preview)
  const page=updates({entries,lang:'en',repo:'https://github.com/tohrumeow/osu-wave',root:'../',icon:()=>'',zoom:'Zoom'})
  assert.match(page,/Pre-release/)
  assert.doesNotMatch(page,/<strong>Latest/)
  const second={...item,tag_name:'v1.03-r2',body:"## What's new\n- Restored the original name"}
  const revised=history([item,second])
  assert.equal(revised.length,1)
  assert.equal(revised[0].tag,'v1.03')
  assert.ok(revised[0].preview)
  assert.equal(revised[0].releaseTag,'v1.03-r2')
  assert.deepEqual(revised[0].notes.en,['Restored the original name'])
  assert.equal(history([item,{...second,draft:true}])[0].releaseTag,'v1.03')
})

test('the GitHub patch notes and the three website galleries use the same features and screenshots',()=>{
  const {markdown,screenshot}=require('../scripts/site-v2.cjs')
  const changes=require('../preview/v2/changes.json')
  const release=fs.readFileSync(path.join(__dirname,'../preview/v2/notes.md'),'utf8')
  const pictures=[...release.matchAll(/<img [^>]+src="([^"]+)"/g)].map(m=>m[1])
  assert.deepEqual(pictures,changes.map(row=>'https://raw.githubusercontent.com/tohrumeow/osu-wave/v2.0/docs/'+screenshot(row.id,'en')))
  assert.equal(fs.readFileSync(path.join(__dirname,'../preview/v2/PATCH-NOTES.md'),'utf8').replaceAll('\r\n','\n'),markdown())
  for(const lang of ['en','ru','ja']){
    const root=path.join(__dirname,'../docs',lang==='en'?'':lang)
    const html=fs.readFileSync(path.join(root,'v2/index.html'),'utf8')
    assert.equal(html.match(/class="release-image/g)?.length,changes.length)
    const images=new Set()
    for(const row of changes){
      const file=screenshot(row.id,lang)
      assert.ok(html.includes('id="'+row.id+'"') && html.includes(escape(row[lang][1])))
      assert.ok(html.includes('/'+file+'"'))
      assert.ok(!images.has(file))
      images.add(file)
    }
    const history=fs.readFileSync(path.join(root,'updates/index.html'),'utf8')
    assert.ok(history.includes('href="../v2/"'))
    if(history.includes('<article id="v2.0"')){
      assert.ok(history.includes('href="../v2/"') && html.includes('/releases/tag/v2.0'))
      const ios=html.match(/<section id="ios">([\s\S]*?)<\/section>/)[1]
      assert.ok(ios.includes('/releases/download/v2.0/osu-wave-ios-v2-42-unsigned.ipa'))
      assert.ok(ios.includes('/blob/main/mobile/ios/README.md#'+(lang==='en'?'english':lang)))
      assert.ok(ios.includes('/blob/main/mobile/ios/README.md#screenshots'))
      assert.doesNotMatch(ios,/\bpreview\b|превью|プレビュー|test IPA|тестовый IPA|テスト用 IPA/i)
    }else{
      assert.doesNotMatch(html,/releases\/(?:download|tag)\/v2\.0/)
    }
  }
})

test('localised pages, screenshots and paths agree with the site map', () => {
  const root=path.resolve(__dirname,'../docs')
  const sitemap=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8')
  const latest=JSON.parse(fs.readFileSync(path.join(root,'site/latest.json'),'utf8'))
  for (const prefix of ['', 'ru/', 'ja/']) {
    const url='https://tohrumeow.github.io/osu-wave/'+prefix
    for (const section of ['', 'updates/', 'v2/']) {
      const current=url+section
      const html=fs.readFileSync(path.join(root,prefix,section,'index.html'),'utf8')
      assert.ok(sitemap.includes('<loc>'+current+'</loc>'))
      assert.ok(html.includes('rel="canonical" href="'+current+'"'))
      if (section==='v2/') {
        assert.ok(html.includes('href="../updates/"'))
      } else if (section) {
        assert.ok(html.includes('<article id="'+latest.tag+'"'))
        for(const tag of ['v1.0','v1.01','v1.02']) {
          const article=html.split('<article id="'+tag+'"')[1]?.split('</article>')[0]
          assert.ok(article?.includes('class="release-image"') && article.includes('<li>'))
        }
      } else {
        assert.ok(html.includes('data-version>'+latest.tag+'</a>'))
        assert.ok(html.includes('href="./updates/"'))
        if(latest.tag==='v2.22'){
          for(const file of ['osu-wave-android-v2.22-161.apk','osu-wave-linux-x64.AppImage','osu-wave-windows-x64.zip'])
            assert.ok(html.includes('/download/v2.22/'+file),file)
          for(const file of ['osu-wave-ios-v2.1.93-93-unsigned.ipa','osu-wave-macos-arm64.dmg','osu-wave-macos-x64.dmg'])
            assert.ok(html.includes('/download/v2.21/'+file),file)
          assert.ok(html.includes('/latest/download/osu-wave.exe'))
          assert.match(html,/вручную один раз|manually once|手動で/)
          assert.ok(html.includes('./updates/#v2.22'))
        }
        if(latest.tag==='v2.21'){
          for(const link of ['/download/v2.21/osu-wave-android-v2.21.apk','/tag/v2.21#sha256','./updates/#v2.21','/download/v2.21/osu-wave-linux-x64.AppImage'])assert.ok(html.includes(link),link)
        }
        if(latest.tag==='v2.1'){
          assert.ok(html.includes('href="https://github.com/tohrumeow/osu-wave/releases/tag/v2.1#sha256"'))
          assert.doesNotMatch(html,/SHA256SUMS\.txt/)
          assert.doesNotMatch(html,/osu-wave-android-v2\.1\.0-93\.apk/)
          for(const asset of ['osu-wave-android-v2.1.0-94.apk','osu-wave-ios-v2.1.93-93-unsigned.ipa','osu-wave-linux-x64.AppImage','osu-wave-macos-arm64.dmg','osu-wave-macos-x64.dmg']){
            assert.ok(html.includes('/releases/download/v2.1/'+asset))
          }
          for(const text of ['tablet-player.jpg','phone-room.jpg','./updates/#v2.1','Listen Together'])assert.ok(html.includes(text),text)
          assert.doesNotMatch(html,/releases\/download\/v2\.0\//)
        }
        if (latest.tag.startsWith('v1.') || latest.tag==='v2.0') {
          const lang=prefix.slice(0,2)||'en'
          const highlight=html.split('id="v2">')[1]?.split('</section>')[0]
          assert.ok(html.includes('href="#v2"') && highlight?.includes('Listen Together'))
          for (const text of ['Last.fm','Linux','macOS','Android','iPhone',lang+'-room.jpg','href="./v2/"']) {
            assert.ok(highlight.includes(text),lang+' · '+text)
          }
          if (latest.tag==='v2.0') {
            assert.ok(html.includes('/releases/latest/download/osu-wave.exe'))
            for(const asset of ['osu-wave-linux-x64.AppImage','osu-wave-macos-arm64.dmg','osu-wave-macos-x64.dmg','osu-wave-android-v2-43.apk','osu-wave-ios-v2-42-unsigned.ipa']){
              assert.ok(html.includes('/releases/download/v2.0/'+asset),asset)
            }
            assert.ok(html.includes('/blob/main/mobile/ios/README.md#'+(lang==='en'?'english':lang)))
            assert.doesNotMatch(html,/osu-wave-windows-x64\.zip|SHA256SUMS\.txt|Preview 42/)
          } else {
            assert.doesNotMatch(html,/releases\/(?:download|tag)\/v2\.0|updates\/#v2\.0/)
          }
        }
      }
      for (const [,value] of html.matchAll(/(?:src|href)="([^"]+)"/g)) {
        const target = new URL(value,current)
        if (target.host !== 'tohrumeow.github.io') continue
        assert.ok(target.pathname.startsWith('/osu-wave/'))
        const file=path.join(root,target.pathname.slice('/osu-wave/'.length),target.pathname.endsWith('/')?'index.html':'')
        assert.ok(fs.existsSync(file),file)
      }
    }
  }
})

test('v2.21 uses the same captioned screenshots, update summaries and downloads everywhere',()=>{
  const base=path.resolve(__dirname,'..')
  const read=file=>fs.readFileSync(path.join(base,file),'utf8').replaceAll('\r\n','\n')
  const {sections,intro}=require('../preview/v2.21/changes.json')
  const assets=require('../preview/v2.21/downloads.json')
  const body=read('preview/v2.21/release.md')
  const files=sections.flatMap(row=>row.images||[])
  assert.equal(new Set(files.map(img=>img.file)).size,10)
  assert.equal(assets.length,7)
  assert.equal(body,require('../scripts/site-v221.cjs').markdown(assets))
  assert.equal(body,require('../scripts/releases.json').find(r=>r.tag_name==='v2.21').body)
  assert.doesNotMatch(body,/desktop\.png|release-v2\.21\.png|-160\.apk/)
  const summary=require('../src/updates.cjs').notes(body)
  for(const [i,lang] of ['en','ru','ja'].entries()){
    const root='docs/'+(i?lang+'/':'')
    const html=read(root+'updates/index.html').split('<article id="v2.21"')[1].split('</article>')[0]
    const home=read(root+'index.html')
    const guide=i===2?'':read(i?'README.ru.md':'README.md')
    assert.deepEqual(summary[lang],intro[i])
    assert.equal(html.match(/<figcaption>/g).length,10)
    assert.doesNotMatch(html,/release-gallery|release-v2\.21\.png/)
    for(const row of sections){
      const section=html.split('<h3>'+row.titles[i]+'</h3>')[1].split('</section>')[0]
      for(const img of row.images||[]){
        const file='docs/site/v221/'+img.file+'.png'
        assert.ok(section.includes('site/v221/'+img.file+'.png'))
        assert.ok(section.includes('<figcaption>'+img.caption[i]+'</figcaption>'))
        assert.ok(body.includes(file)&&body.includes(img.caption[i]))
        if(guide)assert.ok(guide.includes(file))
        const data=fs.readFileSync(path.join(base,file))
        assert.deepEqual([data.readUInt32BE(16),data.readUInt32BE(20)],img.file.startsWith('phone')?[1080,2340]:[1280,800])
      }
    }
    for(const {file,hash} of assets){
      const link='/download/v2.21/'+file
      assert.ok(body.includes(link)&&body.includes(hash))
      if(guide)assert.ok(guide.includes(link))
      if (home.includes('data-version>v2.21'))assert.ok(home.includes(file==='osu-wave.exe'?'/latest/download/'+file:link))
    }
  }
})

test('community routes, SDK files and review links are available in every language',()=>{
  const root=path.resolve(__dirname,'../docs')
  const sitemap=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8')
  for(const lang of ['','ru/','ja/'])for(const section of ['developers','extensions']){
    const url='https://tohrumeow.github.io/osu-wave/'+lang+section+'/'
    const html=fs.readFileSync(path.join(root,lang,section,'index.html'),'utf8')
    assert.ok(sitemap.includes('<loc>'+url+'</loc>'))
    assert.ok(html.includes('href="../'+section+'/" aria-current="page"'))
    assert.equal((html.match(/<a [^>]+aria-current="page"/g)||[]).length,2)
    if(section==='developers'){
      assert.ok(html.includes('id="submit"')&&html.includes('href="https://github.com/tohrumeow/osu-wave/fork"'))
      assert.ok(html.includes('method="dialog"'))
    }else assert.ok(html.includes('href="../developers/#submit"'))
    for(const [,value] of html.matchAll(/(?:src|href)="([^"]+)"/g)){
      const target=new URL(value,url)
      if(target.host!=='tohrumeow.github.io')continue
      const file=path.join(root,target.pathname.slice('/osu-wave/'.length),target.pathname.endsWith('/')?'index.html':'')
      assert.ok(fs.existsSync(file),file)
    }
  }
  for(const name of fs.readdirSync(path.join(root,'site/sdk')))
    assert.deepEqual(fs.readFileSync(path.join(root,'site/sdk',name)),fs.readFileSync(path.join(root,'../sdk',name)))
})

test('only reviewed JSON listings render, with pinned GitHub releases and escaped text',t=>{
  const {catalog,render,read}=require('../scripts/site-extensions.cjs')
  const validate=require('../docs/site/manifest.js')
  const folder=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'wave-listing-'))
  const file=path.join(folder,'alice+widget.json')
  t.after(()=>{fs.unlinkSync(file);fs.rmdirSync(folder)})
  const entry={name:'Music & "Light"',description:'Now playing',repository:'Alice/widget',tag:'v2.0+1',
    access:'read',platforms:['Linux','Windows']}
  const page=()=>render({lang:'ru',route:'extensions/',root:'../../',icon:()=>'',repo:'',items:catalog(folder)})
  assert.ok(!page().includes('Alice/widget'))
  fs.writeFileSync(file,JSON.stringify(entry))
  assert.ok(page().includes('https://github.com/Alice/widget/releases/tag/v2.0%2B1'))
  assert.ok(page().includes('Music &amp; &quot;Light&quot;'))
  assert.equal(validate(entry),path.basename(file))
  for(const bad of [{repository:'../bad'},{repository:'a/b?url=a'},{description:'<img onerror=alert(1)>'},
    {tag:'../latest'},{tag:'v1#tag'},{access:'admin'},{platforms:[]},{platforms:['Linux','Linux']},
    {platforms:['Windows','other']},{name:'a'.repeat(64)},{url:'file:///private'}]){
    assert.equal(validate({...entry,...bad}),null)
  }
  for(const screenshots of [[],['../cover.png'],['https://example.org/a.jpg'],['x.svg'],['a.jpg','A.jpg'],['1.png','2.png','3.png','4.png']])
    assert.equal(validate({...entry,screenshots}),null)
  fs.writeFileSync(file,JSON.stringify({...entry,screenshots:['cover.jpg']}))
  assert.throws(()=>catalog(folder))
  const project=path.join(folder,'screens','alice+widget')
  fs.mkdirSync(project,{recursive:true})
  const image=path.join(project,'cover.jpg')
  try{
    fs.writeFileSync(image,'invalid')
    assert.throws(()=>catalog(folder),/format/)
    fs.copyFileSync(path.join(__dirname,'../docs/site/absolute.jpg'),image)
    assert.ok(page().includes('site/screens/alice+widget/cover.jpg'))
    require('../scripts/site-extensions.cjs').publishShots(catalog(folder),path.join(folder,'screens','out'),folder)
    assert.deepEqual(fs.readFileSync(image),fs.readFileSync(path.join(folder,'screens','out','alice+widget','cover.jpg')))
  }finally{fs.rmSync(path.join(folder,'screens'),{recursive:true,force:true})}
  fs.writeFileSync(file,JSON.stringify({...entry,repository:'other/app'}))
  assert.throws(()=>read(file),/Invalid extension/)
  fs.writeFileSync(file,' '.repeat(4097))
  assert.throws(()=>catalog(folder),/4096/)
})
