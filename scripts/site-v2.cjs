const changes = require('../preview/v2/changes.json')
const labels = {
  en:{
    title:'What’s new in v2.0', link:'See all changes and screenshots',
    intro:'Play a song with a friend, tune your own mix and take your library to more devices. Select any screenshot to enlarge it.',
    groups:['Listen together','Sound','Personalization','Library','Platforms'],
    ios:['Download IPA','Installation guide','Screenshots'],
    demo:'The room uses a sample guest. The mobile screenshots were captured on an Android emulator and an iPhone simulator.',
    upgrade:'Updating on Windows', steps:'Quit the old player from the tray. On the v2.0 release page, download osu-wave.exe. Replace your old EXE and start the new one. The original v1.03 build needs a manual download.'
  },
  ru:{
    title:'Что нового в v2.0', link:'Все изменения и скриншоты',
    intro:'Слушайте музыку вместе, настраивайте звук под себя и открывайте библиотеку на новых устройствах. Нажмите на скриншот, чтобы увеличить его.',
    groups:['Вместе','Звук','Оформление','Библиотека','Платформы'],
    ios:['Скачать IPA','Как установить','Скриншоты'],
    demo:'В комнате показан тестовый участник. Мобильные версии сняты в эмуляторе Android и симуляторе iPhone.',
    upgrade:'Обновление на Windows', steps:'Закройте старый плеер через трей. На странице релиза v2.0 скачайте osu-wave.exe. Замените старый EXE и запустите новый. Для первой версии v1.03 нужна ручная загрузка.'
  },
  ja:{
    title:'v2.0 の新機能', link:'変更点とスクリーンショットを見る',
    intro:'友達と同じ曲を聴きながら、自分の好みに音を調整できます。新しい対応機種も紹介します。画像をクリックすると拡大できます。',
    groups:['一緒に聴く','サウンド','カスタマイズ','ライブラリ','対応機種'],
    ios:['IPA をダウンロード','インストール手順','スクリーンショット'],
    demo:'ルームの参加者はデモ用です。モバイル版は Android エミュレーターと iPhone シミュレーターで撮影しました。',
    upgrade:'Windows での更新', steps:'トレイから古いプレイヤーを終了します。v2.0 のリリースページから osu-wave.exe をダウンロードし、古いファイルと置き換えて起動します。初期の v1.03 は手動で更新してください。'
  }
}

function screenshot(id,lang) {
  if (id==='queue') return 'release-v2.0-'+lang+'.png'
  if (id==='cursor' && lang==='en') return 'v2/screens/en-cursor.png'
  const file={linux:'linux.png',macos:'macos.png',ios:'ios.png',android:'android.jpg'}[id]
  return 'v2/screens/'+(file||lang+'-'+id+'.jpg')
}

function gallery({lang,root,repo,ios,zoom,icon,escape,versionLabel,published}) {
  const t=labels[lang]
  const topics=['room','mixer','cursor','transfer','linux']
  const link=published ? repo+'/releases/tag/v2.0' : repo+'/releases'
  return `<main id="top" class="updates changes">
    <div class="hero page-heading"><div class="wrap">
    <div class="stamp"><a href="../updates/">osu!wave</a><strong>${versionLabel}</strong></div>
    <h1>${t.title}<span>.</span></h1>
    <p>${t.intro}</p>
    </div></div>
    <div class="wrap">
    <div class="topics">${topics.map((id,i)=>`<a href="#${id}">${t.groups[i]}</a>`).join('')}</div>
    <div class="changes-grid">
      ${changes.map((row,i)=>{
        const [title,copy]=row[lang], image=root+screenshot(row.id,lang)
        const phone=['ios','android'].includes(row.id)
        return `<section id="${row.id}">
          <h2><span>${String(i+1).padStart(2,'0')}</span>${escape(title)}</h2>
          <p>${escape(copy)}</p>${row.id==='ios' && published ? `
          <div class="topics"><a href="${ios.file}">${t.ios[0]}</a><a href="${ios.guide}">${t.ios[1]}</a><a href="${ios.screens}">${t.ios[2]}</a></div>` : ''}
          <a class="release-image${phone?' phone':''}" href="${image}" aria-label="${zoom} · ${escape(title)}"><img class="shot" ${i>=2?'loading="lazy" ':''}src="${image}" alt="osu!wave · ${escape(title)}"></a>
        </section>`
      }).join('\n      ')}
    </div>
    <p class="demo-note">${t.demo}</p>
    <section class="upgrade"><h2>${t.upgrade}</h2><p>${t.steps}</p>
      <a class="source" href="${link}">GitHub Releases${icon('external')}</a>
    </section>
    </div>
  </main>`
}

function markdown(){
  const t=labels.en
  const parts=['# osu!wave v2.0 · Listen Together',
    'osu!wave is a free, independent music player for your osu!stable and osu!lazer beatmaps. You can listen offline without opening the game or signing in.',
    t.demo]
  for(const row of changes){
    const [title,copy]=row.en, image='../../docs/'+screenshot(row.id,'en')
    const width=['ios','android'].includes(row.id)?260:720
    parts.push('## '+title,copy,`[<img src="${image}" width="${width}" alt="osu!wave · ${title}">](${image})`)
  }
  parts.push('## '+t.upgrade,t.steps,'[GitHub releases](https://github.com/tohrumeow/osu-wave/releases) · [Telegram](https://t.me/osuwave)')
  return parts.join('\n\n')+'\n'
}

if(require.main===module){
  require('node:fs').writeFileSync(require('node:path').join(__dirname,'../preview/v2/PATCH-NOTES.md'),markdown())
}
module.exports={labels,screenshot,gallery,markdown}
