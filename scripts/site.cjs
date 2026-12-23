// Rebuild the static language pages after changing copy or the application version.
// Run node scripts/site.cjs locally. CI passes a public release feed and reuses committed artwork.
const fs = require('node:fs')
const path = require('node:path')
const {createHash} = require('node:crypto')
const {history, words, updates, title, escape} = require('./site-releases.cjs')
const v2 = require('./site-v2.cjs')
const releasesFile = process.env.RELEASES_FILE
const entries = history(JSON.parse(fs.readFileSync(releasesFile || path.join(__dirname,'releases.json'),'utf8')))
const version = entries[0].tag
const v2Published = entries.some(entry=>entry.tag==='v2.0' && !entry.preview)
const current222 = version==='v2.22'
const current221 = current222 || version==='v2.21'
const current21 = current221 || version==='v2.1'
const showV2 = current21 || version==='v2.0' || version.startsWith('v1.')
const docs = path.join(__dirname, '../docs')
function asset(name) {
  const source = fs.readFileSync(path.join(docs,'site',name),'utf8').replaceAll('\r\n','\n')
  return 'site/'+name+'?v='+createHash('sha256').update(source).digest('hex').slice(0,12)
}
const site = 'https://tohrumeow.github.io/osu-wave/'
const repo = 'https://github.com/tohrumeow/osu-wave'
const author = 'https://osu.ppy.sh/users/12764986'
const telegram = 'https://t.me/osuwave'
const langNames = { en:'English', ru:'Русский', ja:'日本語' }
const page = lang => lang === 'en' ? '' : lang + '/'
const contents = {
  en: {
    title: 'osu!wave – Free music player for osu! beatmaps',
    description: 'Play music from your osu!stable and osu!lazer beatmaps offline. Explore Listen Together, Last.fm and the seven-band equalizer in osu!wave v2.0.',
    v2:{
      preview:'v2.0 preview', published:'New in v2.0',
      alt:'The osu!wave queue with absolute by nuphory and both OWC 2026 tiebreakers',
      points:[
        'Invite a friend with a room code. When you replay the drop, you both hear it in sync. Each of you needs a local copy of the same recording.',
        'Set your own hitsound volume and seven-band EQ. Connect Last.fm to save your listening history.',
        'Bring your osu! skin cursor to the Windows desktop, complete with its trail.',
        'Choose Windows, Linux or macOS on your computer. Download the Android APK for phones and tablets. Sign the IPA on your computer before installing it on iPhone or iPad.'
      ]
    },
    language:'Language', nav:'Main navigation', features:'Features', faq:'FAQ', releases:'Releases',
    headline:['Your osu! music,','on repeat'],
    intro:'Play the beatmaps you already have in osu!stable and osu!lazer without opening the game.',
    download:'Download for Windows', source:'View on GitHub', note:'Free and open source',
    demo:'Beatmap preview',prev:'Previous track',next:'Next track',play:'Play preview',pause:'Pause',seek:'Seek',map:'Open beatmap on osu!',
    error:'Preview unavailable. Open the map on osu! or try the next track.',
    explore:'Inside osu!wave', zoom:'Enlarge screenshot', close:'Close', guide:'Read the guide',
    views:[
      ['Library','Browse your osu! collections, find a song by artist or mapper, and build your own playlists. New beatmaps appear as you import them.'],
      ['Mini player','Keep the cover on your desktop. Move your cursor away to hide the controls, or pick your own theme and caption position.'],
      ['Taskbar capsule','Skip a song, pause or adjust the volume beside the Windows system tray. The capsule hides when you go fullscreen.'],
      ['Storyboards','Switch from cover art to a synced storyboard on supported beatmaps. Explore osu! World Cup pools by year, round and mod.']
    ],
    faqTitle:'Common questions',
    questions:[
      ['How do I get started?', 'Download osu-wave.exe for Windows x64 and open it. The portable app unpacks on first launch and looks for your installed beatmaps. The current build is unsigned.'],
      ['What if my beatmaps are missing?', 'Click the folder icon in the top left. For osu!stable, select the Songs folder. For osu!lazer, select the folder containing client.realm and files. Open new .osz files in osu! and refresh your library.'],
      ['Can I listen offline?', 'Yes. Local songs play in full without signing in. The website plays short previews from osu! when you press play. The download contains the player only.'],
      ['Can I use DT, HT or Nightcore?', 'Yes. Pick DT for 1.5× playback, HT for 0.75×, or NC for 1.5× with a higher pitch and optional drums. You can also assign shortcuts in Settings.'],
      ['How do I show a song on Discord?', 'Open the Discord desktop app. In osu!wave, go to Settings → General → Connections (Appearance in v1) and enable “Show current track in Discord”. Your song, artist, speed mod and public cover appear while you listen. Pausing clears the activity.']
    ],
    footer:'An unofficial osu! music player by', privacy:'Privacy', credits:'Music and artwork belong to their creators.'
  },
  ru: {
    title:'osu!wave — бесплатный плеер для музыки из карт osu!',
    description:'Слушайте музыку из карт osu!stable и osu!lazer без запуска игры. В osu!wave v2.0 появились комнаты Listen Together, Last.fm и семиполосный эквалайзер.',
    v2:{
      preview:'Превью v2.0', published:'Что нового в v2.0',
      alt:'В очереди osu!wave трек absolute от nuphory и оба тайбрейкера OWC 2026',
      points:[
        'Пригласи друга в комнату по коду. Перемотай к дропу, и вы услышите его одновременно. У каждого должна быть своя копия одной и той же записи.',
        'У каждого свои настройки хитсаундов и семиполосного эквалайзера. Подключи Last.fm, чтобы сохранять историю прослушиваний.',
        'Поставь курсор из скина osu! на рабочий стол Windows и включи след.',
        'Для компьютеров есть сборки под Windows, Linux и macOS. На телефон или планшет с Android скачай APK. IPA для iPhone и iPad подпиши на компьютере перед установкой.'
      ]
    },
    language:'Язык',nav:'Навигация',features:'Возможности',faq:'Вопросы',releases:'Версии',
    headline:['Музыка из osu!', 'на повторе'],
    intro:'Слушай треки из скачанных карт osu!stable и osu!lazer без запуска игры.',
    download:'Скачать для Windows',source:'Код на GitHub',note:'Бесплатно, с открытым кодом',
    demo:'Превью карты',prev:'Предыдущий трек',next:'Следующий трек',play:'Слушать превью',pause:'Пауза',seek:'Перемотка',map:'Открыть карту на osu!',
    error:'Превью недоступно. Открой карту на osu! или выбери другой трек.',
    explore:'Как устроен osu!wave',zoom:'Увеличить скриншот',close:'Закрыть',guide:'Инструкция',
    views:[
      ['Библиотека','Открывай коллекции из игры, ищи треки по исполнителю или мапперу и собирай плейлисты. Новые карты добавляются автоматически.'],
      ['Мини-плеер','Оставь обложку на рабочем столе. Кнопки плавно исчезнут, когда уберёшь курсор. Тему и положение подписи выбираешь ты.'],
      ['Капсула','Переключай треки и меняй громкость прямо на панели задач Windows. В полноэкранном режиме капсула скрывается.'],
      ['Сториборды','Если у карты есть сториборд, переключись с обложки на анимацию в такт музыке. Плейлисты osu! World Cup можно выбирать по году, этапу и моду.']
    ],
    faqTitle:'Частые вопросы',
    questions:[
      ['Как начать слушать?', 'Скачай osu-wave.exe для Windows x64 и открой его. При первом запуске плеер распакуется и найдёт установленные карты. У этой сборки пока нет цифровой подписи.'],
      ['Что делать, если карты не появились?', 'Нажми на папку слева вверху. Для osu!stable выбери папку Songs, для osu!lazer — папку с client.realm и files. Открой новые файлы .osz в osu! и обнови библиотеку плеера.'],
      ['Можно слушать без интернета?', 'Да. Скачанные треки играют целиком без входа в аккаунт. На сайте по нажатию на Play звучат короткие фрагменты с серверов osu!. В установочном файле музыки нет.'],
      ['Есть ли DT, HT и Nightcore?', 'DT ускоряет трек до 1,5×, HT замедляет до 0,75×. NC увеличивает скорость до 1,5× и поднимает тон. Ударные в NC и горячие клавиши можно настроить отдельно.'],
      ['Как показать трек в Discord?', 'Открой настольный Discord. В osu!wave включи «Настройки → Общие → Подключения → Показывать трек в Discord». В v1 переключатель находится в разделе «Оформление». В активности появятся название, исполнитель, мод и доступная обложка с osu!. На паузе статус исчезает.']
    ],
    footer:'Неофициальный плеер для osu! от',privacy:'Конфиденциальность',credits:'Права на музыку и иллюстрации принадлежат их авторам.'
  },
  ja: {
    title:'osu!wave – osu! のビートマップを聴ける無料音楽プレイヤー',
    description:'osu!stable と osu!lazer のビートマップをオフラインで再生。osu!wave v2.0 の Listen Together、Last.fm、7バンドのイコライザーを紹介します。',
    v2:{
      preview:'v2.0 プレビュー', published:'v2.0 の新機能',
      alt:'osu!wave の再生キューに並ぶ nuphory の absolute と OWC 2026 のタイブレーカー2曲',
      points:[
        'ルームコードで友達を招待しましょう。好きなところに巻き戻すと、二人の再生位置がそろいます。お互いの端末に同じ音源が必要です。',
        'ヒットサウンドの音量と7バンドのイコライザーは各自で調整できます。Last.fm と連携すると再生履歴を残せます。',
        'osu! のスキンのカーソルを、軌跡付きで Windows のデスクトップでも使えます。',
        'デスクトップ版は Windows、Linux、macOS 向けです。Android のスマートフォンとタブレットには APK を用意しました。iPhone・iPad 版はパソコンでの個人署名が必要です。'
      ]
    },
    language:'言語',nav:'ナビゲーション',features:'機能',faq:'よくある質問',releases:'リリース',
    headline:['osu! の音楽を','何度でも'],
    intro:'ゲームを開かずに、osu!stable と osu!lazer に保存したビートマップの曲を楽しめます。',
    download:'Windows 版をダウンロード',source:'GitHub で見る',note:'無料・オープンソース',
    demo:'ビートマップの試聴',prev:'前の曲',next:'次の曲',play:'試聴する',pause:'一時停止',seek:'再生位置',map:'osu! でビートマップを開く',
    error:'試聴できません。osu! でマップを開くか、次の曲を選んでください。',
    explore:'osu!wave の機能',zoom:'画像を拡大',close:'閉じる',guide:'使い方（英語）',
    views:[
      ['ライブラリ','ゲーム内のコレクションを開いたり、アーティストやマッパーで曲を検索したりできます。追加したマップは自動で反映されます。'],
      ['ミニプレイヤー','デスクトップにカバーを表示。カーソルを外すとボタンが消えます。テーマや曲名の位置も変更できます。'],
      ['タスクバーカプセル','Windows の通知領域の隣で曲の切り替え、一時停止、音量調整ができます。全画面表示中はカプセルが隠れます。'],
      ['ストーリーボード','対応マップでは音楽に合わせてストーリーボードを再生できます。osu! World Cup の曲を年、ラウンド、MOD で絞り込むこともできます。']
    ],
    faqTitle:'よくある質問',
    questions:[
      ['どうやって使い始めますか？','Windows x64 用の osu-wave.exe をダウンロードして開きます。初回起動時に展開し、インストール済みのマップを検出します。現在のビルドは未署名です。'],
      ['マップが表示されない場合は？','左上のフォルダーアイコンから、osu!stable なら Songs、osu!lazer なら client.realm と files があるフォルダーを指定してください。新しい .osz ファイルは osu! で開き、ライブラリを更新してください。'],
      ['オフラインでも聴けますか？','はい。ローカルの楽曲はログインなしでフル再生できます。このサイトでは再生ボタンを押すと osu! の試聴音源が流れます。アプリに楽曲は含まれません。'],
      ['DT、HT、Nightcore に対応していますか？','DT は 1.5 倍速、HT は 0.75 倍速です。NC は 1.5 倍速で音程も上がります。ドラムやショートカットは設定で変更できます。'],
      ['再生中の曲を Discord に表示するには？','Discord デスクトップ版を開き、osu!wave の「設定 → 一般 → 連携 → Discord に再生中の曲を表示」を有効にします。v1 では「外観」にあります。曲名、アーティスト、MOD、公開カバーが表示され、一時停止で消えます。']
    ],
    footer:'非公式 osu! 音楽プレイヤー　制作',privacy:'プライバシー（英語）',credits:'楽曲とイラストの権利は各制作者に帰属します。'
  }
}

const icons = {
  star:'m12 2 3.08 6.35 7.01 1.01-5.06 4.93 1.19 6.96L12 18l-6.22 3.25 1.19-6.96-5.06-4.93 7.01-1.01Z',
  heart:'M12 21 3.8 13A5.6 5.6 0 0 1 12 5.4 5.6 5.6 0 0 1 20.2 13Z',
  telegram:'M3 11.1 20.6 4Q22 3.5 21.7 5L18.6 20Q18.4 21.3 17.2 20.5L9 14.4 3 12.5Q1.5 11.9 3 11.1ZM9 14.4 16.3 8.6M9 14.4 10 19.5 12.7 17.2',
  globe:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM2 12h20M12 2C6 8 6 16 12 22C18 16 18 8 12 2Z',
  down:'M6 9L12 15L18 9', external:'M6 18 18 6M7 6H18V17',plus:'M4 12H20M12 4V20',
  windows:'M1 1H11.2V11.2H1ZM12.8 1H23V11.2H12.8ZM1 12.8H11.2V23H1ZM12.8 12.8H23V23H12.8Z',
  play:'M6 4.2Q6 2.4 7.7 3.3L21 11Q22.7 12 21 13L7.7 20.7Q6 21.6 6 19.8Z',
  pause:'M5 4Q5 3 6 3H9Q10 3 10 4V20Q10 21 9 21H6Q5 21 5 20ZM14 4Q14 3 15 3H18Q19 3 19 4V20Q19 21 18 21H15Q14 21 14 20Z',
  next:'M4 5Q4 3.8 5 4.5L16 11.5V5Q16 4 17 4H19Q20 4 20 5V19Q20 20 19 20H17Q16 20 16 19V12.5L5 19.5Q4 20.2 4 19Z',
  library:'M4 4V20M9 4V20M14 4L20 20',mini:'M2 6Q2 4 4 4H20Q22 4 22 6V18Q22 20 20 20H4Q2 20 2 18ZM12 11H18V16H12Z',
  capsule:'M7 6.5H17A5.5 5.5 0 0 1 17 17.5H7A5.5 5.5 0 0 1 7 6.5ZM8.5 12A1.5 1.5 0 1 1 5.5 12A1.5 1.5 0 1 1 8.5 12M13 10.5V13.5M16.5 10.5V13.5',
  movie:'M3 4H21V20H3ZM7 4V20M17 4V20M3 9H7M3 15H7M17 9H21M17 15H21',
  expand:'M9 4H4V9M20 9V4H15M15 20H20V15M4 15V20H9',close:'M6 6L18 18M6 18L18 6'
}
const icon = name => `<svg class="icon ${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[name]}"/></svg>`
const locales = Object.keys(contents)
const url = lang => site+page(lang)
const review = entries[0].preview || version==='v1.02'
const report = lang => repo+'/blob/main/SECURITY-CHECK'+(lang==='ru'?'.ru':'')+'.md'
const views = [['library','library'],['mini','mini-hd'],['capsule','capsule-hd'],['movie','owc']]
// Keep the site icons in sync with the artwork used by the desktop player.
if (!releasesFile) {
  const {render}=require('./mark.cjs')
  for(const [file,width] of [['favicon.png',96],['apple-touch-icon.png',180]])
    fs.writeFileSync(path.join(docs,file),render(width).asPng())
}

const giving=require('./site-support.cjs')
const community=require('./site-extensions.cjs')
const items=community.catalog()
community.publishShots(items,path.join(docs,'site/screens'))
require('./site-widgets.cjs')(docs)
const sdk=path.join(docs,'site/sdk')
fs.mkdirSync(sdk,{recursive:true})
for(const file of ['player.cjs','widget.cjs','widget-preload.cjs','widget.html','README.md','WaveLocal.h','KOTSY.md','now-playing.cjs'])
  fs.copyFileSync(path.join(__dirname,'../sdk',file),path.join(sdk,file))
const routes=['','updates/','v2/','support/','developers/','extensions/']
for(const [lang,t] of Object.entries(contents)) for(const route of routes){
  const root = route ? (lang==='en'?'../':'../../') : (lang==='en'?'./':'../')
  const home = route ? '../' : ''
  const current = url(lang)+route
  const download=review ? report(lang) : repo+'/releases/latest/download/osu-wave.exe'
  const label=review ? {en:'Windows file checks',ru:'Проверка EXE',ja:'検査結果を見る'}[lang] : t.download
  const caption=entries[0].preview ? {en:'Pre-release',ru:'Предрелиз',ja:'プレビュー'}[lang] : t.note
  const gallery = route==='v2/'
  const supportPage=route==='support/'
  const support=giving.copy[lang].title
  const supportUrl=route?'../support/':'./support/'
  const updateLink=route==='updates/'?'./':(home||'./')+'updates/'
  const section=route.slice(0,-1)
  const communityPage=section==='developers'||section==='extensions'
  const v2Shot = current221?'site/v221/tablet-player.png':current21?'site/tablet-player.jpg':'release-v2.0-'+lang+'.png'
  const files = repo+'/releases/download/'+(current21?version:'v2.0')+'/'
  const appleFiles=current222?repo+'/releases/download/v2.21/':files
  const highlight=current21?entries[0].notes[lang].slice(0,current222?4:3):t.v2.points
  const stamp=current21?t.v2.published.replace('v2.0',version):v2Published?t.v2.published:t.v2.preview
  const ios = {
    file:current21&&!gallery?appleFiles+'osu-wave-ios-v2.1.93-93-unsigned.ipa':repo+'/releases/download/v2.0/osu-wave-ios-v2-42-unsigned.ipa',
    guide:repo+'/blob/main/mobile/ios/README.md#'+(lang==='en'?'english':lang),
    screens:repo+'/blob/main/mobile/ios/README.md#screenshots'
  }
  const localeLinks = [...locales,'x-default'].map(l=>`<link rel="alternate" hreflang="${l}" href="${url(l==='x-default'?'en':l)+route}">`).join('\n')
  const name=communityPage ? (section==='developers'?'Developers':'Extensions')+' · osu!wave' : supportPage ? support : gallery ? v2.labels[lang].title+' · osu!wave' : route ? words[lang].heading+' · osu!wave' : t.title
  const description=communityPage ? community.copy[lang][section] : supportPage ? giving.copy[lang].intro : gallery ? v2.labels[lang].intro : route ? words[lang].description : current21?'osu!wave '+version+' · '+highlight[0]:t.description
  const readme = lang==='ru'?repo+'/blob/main/README.ru.md':repo+'#readme'
  const privacy = lang==='ru'?readme+'#данные-и-подключения':repo+'#profile-and-privacy'
  const schema = route ? {
    '@context':'https://schema.org','@type':'CollectionPage',name,description,url:current,inLanguage:lang
  } : {
    '@context':'https://schema.org','@type':'SoftwareApplication',name:'osu!wave',
    operatingSystem:v2Published?['Windows x64','Linux','macOS','Android','iOS','iPadOS']:'Windows x64',applicationCategory:'MultimediaApplication',
    description,url:url(lang),inLanguage:lang,
    ...(review ? {} : {downloadUrl:download}),image:site+v2Shot,
    offers:{'@type':'Offer',price:'0',priceCurrency:'USD'},
    author:{'@type':'Person',name:'tohrumeow',url:author}
  }
  const supportLabel={ru:'Поддержать',en:'Support',ja:'応援する'}[lang]
  const html = `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${name}</title>
<meta name="description" content="${description}">
<link rel="canonical" href="${current}">
${localeLinks}
<meta name="theme-color" content="#f5f8ff">
<script src="${root}${asset('theme.js')}"></script>
<meta name="referrer" content="no-referrer">
<meta property="og:type" content="website">
<meta property="og:site_name" content="osu!wave">
<meta property="og:url" content="${current}">
<meta property="og:title" content="${name}">
<meta property="og:description" content="${description}">
<meta property="og:image" content="${site}${v2Shot}">
<meta property="og:image:alt" content="${t.v2.alt}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" type="image/png" sizes="96x96" href="${root}favicon.png?v=disc">
<link rel="apple-touch-icon" sizes="180x180" href="${root}apple-touch-icon.png?v=disc">
<link rel="preload" href="${root}site/manrope.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="${root}${asset('style.css')}">
${communityPage?`<link rel="stylesheet" href="${root}${asset('community.css')}">
<script defer src="${root}${asset('manifest.js')}"></script>
<script defer src="${root}${asset('community.js')}"></script>`:''}
${supportPage?`<link rel="stylesheet" href="${root}${asset('support.css')}">
<script defer src="${root}${asset('support.js')}"></script>`:''}
<link rel="stylesheet" href="${root}${asset('absolute.css')}">
<script type="application/ld+json">${JSON.stringify(schema)}</script>
<script defer src="${root}${asset('shared.js')}"></script>${route?'':`
<script defer src="${root}${asset('preview.js')}"></script>`}
</head>
<body class="absolute">
<header>
  <div class="wrap mast">
    <a class="brand" href="${home || '#top'}"><img src="${root}apple-touch-icon.png?v=disc" width="38" height="38" alt="">osu!wave</a>
    <nav aria-label="${t.nav}">
      <a href="${home}#features">${t.features}</a>
      <a class="updates-link" href="${updateLink}"${route==='updates/'?' aria-current="page"':''}>${words[lang].heading}</a>
      ${['Developers','Extensions'].map(label=>`<a class="community-link" href="${home||'./'}${label.toLowerCase()}/"${section===label.toLowerCase()?' aria-current="page"':''}>${label}</a>`).join('\n      ')}
      <a href="${home}#faq">${t.faq}</a>
    </nav>
    <a class="support-link" href="${supportUrl}" aria-label="${support}"${supportPage?' aria-current="page"':''}>${icon('heart')}<span>${supportLabel}</span></a>
    <a class="tg" href="${telegram}" aria-label="Telegram">${icon('telegram')}<span>Telegram</span></a>
    <button id="theme-switch" hidden>
      <svg class="icon moon" aria-hidden="true" viewBox="0 0 24 24"><path d="M20.8 14.1A9 9 0 0 1 9.9 3.2a9 9 0 1 0 10.9 10.9Z"/></svg>
      <svg class="icon sun" aria-hidden="true" viewBox="0 0 24 24"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.4 1.4m11.2 11.2L19 19M5 19l1.4-1.4M17.6 6.4 19 5"/></svg>
    </button>
    <details class="lang">
      <summary aria-label="${t.language}">${icon('globe')}${lang.toUpperCase()}${icon('down')}</summary>
      <div>${locales.map(l=>`<a lang="${l}" hreflang="${l}" href="${root}${page(l)}${route}"${lang===l?' aria-current="page"':''}>${langNames[l]}</a>`).join('')}</div>
    </details>
  </div>
</header>
${communityPage ? community.render({lang,route,root,icon,repo,items}) : supportPage ? giving.page(lang,icon,telegram,repo) : gallery ? v2.gallery({lang,root,repo,ios,zoom:t.zoom,icon,escape,published:v2Published,versionLabel:v2Published?'v2.0':t.v2.preview}) :
  route ? updates({entries,lang,repo,root,icon,zoom:t.zoom,previewLabel:showV2&&!v2Published&&t.v2.preview}) : `<main id="top">
  <section class="hero home-hero">
    <div class="wrap intro">
      <div class="copy">
        ${showV2?`<a class="v2-link" href="#v2">${stamp}${icon('down')}</a>`:''}
        <h1>${t.headline[0]}<br>${t.headline[1]}<span>${lang==='ja'?'。':'.'}</span></h1>
        <p>${t.intro}</p>
        <div class="actions">
          <a class="download" href="${download}">${icon('windows')}${label}</a>
          <a class="github" href="${repo}"><img width="21" height="21" src="${root}site/github.svg" alt="">${t.source}</a>
          <a class="giveAction" href="${supportUrl}">${icon('heart')}${supportLabel}</a>
        </div>
        <div class="meta"><a href="${updateLink}" data-version>${version}</a><i></i>Windows x64<i></i>${caption}</div>${current21||version==='v2.0'?`
        <details class="platform-files">
          <summary>Android · iOS · Linux · macOS${current221?" · ZIP":""}${icon('down')}</summary>
          <div>
            <a href="${current222?files+"osu-wave-android-v2.22-161.apk":current221?files+'osu-wave-android-v2.21.apk':files+(current21?'osu-wave-android-v2.1.0-94.apk':'osu-wave-android-v2-43.apk')}">Android <b>.apk</b></a>
            <a href="${ios.file}">iPhone &amp; iPad · 16+ <b>${current221?"v2.1 · ":""}.ipa</b></a>
            <a href="${files}osu-wave-linux-x64.AppImage">Linux x64 <b>${current221&&!current222?"v2.1 · ":""}.AppImage</b></a>
            <a href="${appleFiles}osu-wave-macos-arm64.dmg">macOS · Apple silicon <b>${current221?"v2.1 · ":""}.dmg</b></a>
            <a href="${appleFiles}osu-wave-macos-x64.dmg">macOS · Intel <b>${current221?"v2.1 · ":""}.dmg</b></a>
            ${current221?`<a href="${files}osu-wave-windows-x64.zip">Windows x64 <b>.zip</b></a>`:""}
          </div>
          ${current222?`<p>${escape(({ru:'Если у вас v2.22, откройте «Обновления» и нажмите «Проверить», затем «Обновить». Для более ранних версий установите v2.22 вручную один раз.',en:'On v2.22, select Check now and Update in Settings → Updates. On older versions, install v2.22 manually once.',ja:'v2.22 では設定から更新できます。旧バージョンの場合は一度だけ手動でインストールしてください。'})[lang])}</p>`:current221?`<p>${({en:"If Android doesn’t show the update, install the APK over your existing app.",ru:"Если Android не предлагает обновление, установите APK поверх приложения.",ja:"Android で更新が表示されない場合は、既存のアプリに APK を上書きインストールしてください。"})[lang]}</p>`:""}
          <a href="${current21?repo+'/releases/tag/'+version+'#sha256':report(lang)}">SHA-256</a> · <a href="${ios.guide}">${({en:'Sign the IPA before installing',ru:'Как подписать IPA перед установкой',ja:'IPA の署名とインストール'})[lang]}</a>
        </details>`:''}
      </div>
      <div class="player" aria-label="${t.demo}" role="group">
        <div class="jacket">
          <div class="vinyl" aria-hidden="true"><div class="label"></div></div>
          <a class="sleeve" id="sleeve" href="https://osu.ppy.sh/beatmapsets/2665952" aria-label="${t.map}" title="${t.map}" target="_blank" rel="noopener noreferrer">
            <img id="art" width="300" height="300" alt="" hidden>
            <noscript><img width="300" height="300" alt="" src="${root}site/absolute.jpg"></noscript>
          </a>
        </div>
        <div class="playback-panel">
        <div class="transport">
          <div class="song" aria-live="polite">
            <strong id="track">absolute</strong><span id="artist">nuphory</span>
          </div>
          <div class="buttons">
            <button id="prev" aria-label="${t.prev}">${icon('next')}</button>
            <button id="play" aria-label="${t.play}" data-play="${t.play}" data-pause="${t.pause}">${icon('play')}${icon('pause')}</button>
            <button id="next" aria-label="${t.next}">${icon('next')}</button>
          </div>
        </div>
        <div class="progress">
          <div id="waveform" aria-hidden="true"></div>
          <input id="seek" type="range" min="0" max="10" value="0" step="0.05" aria-label="${t.seek}">
        </div>
        <div class="times"><span id="time">0:00</span><span id="end">0:10</span></div>
        <p id="error" role="status" hidden>${t.error}</p>
        </div>
        <audio id="audio" preload="none"></audio>
      </div>
    </div>
  </section>
  ${showV2?`<section class="wrap release" id="v2">
    <div>
      <div class="stamp"><a href="#v2">${stamp}</a></div>
      <h2>${current222?title(entries[0],lang):current21?'Connect &amp; Listen Together':'Listen Together'}</h2>
      <ul>${highlight.map(line=>'<li>'+escape(line)+'</li>').join('')}</ul>
      <a class="source" href="${current21?'./updates/#'+version:'./v2/'}">${current21?words[lang].heading:v2.labels[lang].link}${icon('down')}</a>
    </div>
    ${current21?`<div class="device-pair">${(current221?['v221/tablet-player.png','v221/phone-library.png']:['tablet-player.jpg','phone-room.jpg']).map((file,i)=>`<a class="release-image" href="${root}site/${file}"><img class="shot" loading="lazy" src="${root}site/${file}" alt="osu!wave · ${current221?(i?"Android phone":"Android tablet"):i?'Listen Together':'Connect'}"></a>`).join('')}</div>`:`<a class="release-image" href="${root}${v2.screenshot('room',lang)}" aria-label="${t.zoom} · Listen Together"><img class="shot" loading="lazy" src="${root}${v2.screenshot('room',lang)}" width="1160" height="760" alt="Listen Together · nuphory / absolute"></a>`}
  </section>`:''}
  <section id="features" class="wrap explore">
    <div class="section-top"><h2>${t.explore}</h2><a href="${readme}">${t.guide}${icon('external')}</a></div>
    <div class="showcase">
      <div class="view-list">
        ${t.views.map(([title,text],i)=>`<div class="view">
          <button aria-controls="description-${i}" aria-expanded="${i===0}">${icon(views[i][0])}${title}</button>
          <p id="description-${i}"${i?' hidden':''}>${text}</p>
        </div>`).join('\n        ')}
      </div>
      <button class="screen" aria-label="${t.zoom}">
        ${views.map(([name,file],i)=>`<img class="shot ${name}" loading="lazy" src="${root}${file}.png" alt="${t.views[i][0]}"${i?' hidden':''}>`).join('\n        ')}
        ${icon('expand')}
      </button>
    </div>
  </section>
  <a class="recent wrap" href="${updateLink}">
    <span>${words[lang].heading}</span>
    <strong><b data-version>${version}</b><span data-latest>${escape(title(entries[0],lang))}</span></strong>
    ${icon('down')}
  </a>
  <section id="faq" class="wrap faq">
    <h2>${t.faqTitle}</h2>
    <div class="questions">
      ${t.questions.map(([q,a])=>`<details><summary>${q}${icon('plus')}</summary><p>${a}</p></details>`).join('\n      ')}
    </div>
  </section>
</main>`}
<footer>
  <div class="wrap bottom">
    <div>
      <p>${t.footer} <a href="${author}">tohrumeow</a></p>

      <p>${t.credits}</p>
    </div>
    <div class="links"><a class="support-link" href="${supportUrl}">${support}</a><a href="${privacy}">${t.privacy}</a><a href="${telegram}">Telegram</a><a href="${repo}">GitHub</a></div>
  </div>
</footer>
<dialog id="lightbox" aria-label="${t.zoom}"><button aria-label="${t.close}">${icon('close')}</button><div></div></dialog>
</body>
</html>
`
  const dir=path.join(docs,page(lang),route)
  fs.mkdirSync(dir,{recursive:true})
  fs.writeFileSync(path.join(dir,'index.html'),html)
}
fs.writeFileSync(path.join(docs,'sitemap.xml'),`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.flatMap(route=>locales.map(lang=>`  <url><loc>${url(lang)+route}</loc></url>`)).join('\n')}
</urlset>
`)
fs.writeFileSync(path.join(docs,'site/latest.json'),JSON.stringify({
  tag: version, title:title(entries[0],'en')
})+'\n')
