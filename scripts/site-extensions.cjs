const fs=require('node:fs')
const path=require('node:path')
const extensionFile=require('../docs/site/manifest.js')
const {escape}=require('./site-releases.cjs')

function read(file){
  const stat=fs.lstatSync(file)
  if(!stat.isFile()||stat.size>4096)throw Error('Expected a regular JSON file up to 4096 bytes')
  const item=JSON.parse(fs.readFileSync(file,'utf8'))
  if(extensionFile(item)!==path.basename(file))throw Error('Invalid extension or filename: '+path.basename(file))
  if(item.screenshots)for(const name of item.screenshots)readShot(path.dirname(file),item,name)
  return item
}
function readShot(dir,item,name){
  let folder=dir
  for(const segment of ['screens',extensionFile(item).slice(0,-5)]){
    folder=path.join(folder,segment)
    if(!fs.lstatSync(folder).isDirectory())throw Error('Invalid screenshot directory')
  }
  const file=path.join(folder,name)
  const stat=fs.lstatSync(file)
  if(!stat.isFile()||stat.size>2*1024*1024)throw Error('Expected a screenshot up to 2 MiB')
  const bytes=fs.readFileSync(file)
  const type=path.extname(name).slice(1).toLowerCase().replace('jpeg','jpg')
  if(require('../src/cover.cjs').format(bytes)!==type)throw Error('Invalid screenshot format')
  return bytes
}
function publishShots(items,out,dir=path.join(__dirname,'../extensions')){
  for(const item of items)for(const name of item.screenshots||[]){
    const dest=path.join(out,extensionFile(item).slice(0,-5))
    const bytes=readShot(dir,item,name)
    fs.mkdirSync(dest,{recursive:true})
    fs.writeFileSync(path.join(dest,name),bytes)
  }
}
function catalog(dir=path.join(__dirname,'../extensions')){
  return fs.readdirSync(dir).filter(name=>name!=='README.md'&&name!=='screens').sort().map(name=>read(path.join(dir,name)))
}
if(require.main===module){
  const items=process.argv[2]?[read(process.argv[2])]:catalog()
  for(const item of items)console.log(item.repository,item.tag,item.platforms.join(', '),item.access)
  console.log('Valid listings:',items.length)
}

const copy={
  ru:{
    developers:'Подключите свой виджет к osu!wave Desktop. Получайте трек и обложку, управляйте музыкой через локальный API.',
    extensions:'Виджеты и интеграции для osu!wave Desktop на Windows и Linux. Выберите приложение и подключите его к плееру.',
    add:'Добавить виджет',sdk:'Скачать SDK для Node.js',demo:'Демо без подключения к плееру',next:'Следующий трек',toggle:'Пуск или пауза',
    guide:'Как подключить виджет',start:'Первое подключение',empty:'Здесь появится первый виджет после проверки.',
    list:'Виджеты сообщества',example:'Пример мини-плеера',exampleText:'Посмотрите, как устроены обложка, кнопки и перемотка в отдельном приложении на Electron.',
    steps:['Откройте релиз автора на GitHub, проверьте источник и установите приложение для своей системы.',
      'В osu!wave откройте Настройки → Основные → Подключения → Локальный API. Создайте отдельный ключ для виджета.',
      'Вставьте ключ в доверенное приложение. Для показа трека достаточно чтения. Отозвать доступ можно в том же разделе плеера.'],
    first:'Нужна сборка с пунктом «Локальный API». Сохраните player.cjs рядом со своим кодом и выполните npm install ws в проекте на Node.js 22+. Введите ключ в приложении, не передавайте его сайту.',
    submit:'Заявка на публикацию',about:'Разместите программу в GitHub Releases своего проекта. Здесь укажите данные для карточки. Форма работает в браузере и ничего не отправляет.',
    name:'Название виджета',repo:'Репозиторий GitHub',version:'Тег релиза',description:'Что делает виджет',platforms:'Системы',access:'Доступ',read:'Только чтение',control:'Чтение и управление',
    save:'Скачать заявку .json',upload:'Перейти на GitHub',invalid:'Проверьте поля и выберите систему. Укажите репозиторий в формате автор/проект и тег без пробелов. Не вставляйте ссылки, HTML или ключи.',
    ready:'Файл подготовлен. Заявка ещё не отправлена.',preview:'Ваша карточка',release:'Релиз автора',
    review:'На GitHub нажмите Create fork, затем в папке extensions выберите Add file → Upload files. Загрузите JSON, сохраните изменения и нажмите Contribute → Open pull request в main. Владелец проверит заявку и сможет принять её, попросить изменения или отклонить. Для новой версии обновите тег отдельной заявкой.',
    safety:'Сторонние приложения работают отдельно и получают системные права обычных программ. Проверяйте автора и файлы перед установкой.',
    api:'Справочник API',state:'Данные трека и позиция в миллисекундах',art:'Обложка текущего трека',events:'Снимок при подключении и обновления',command:'Команды с правом управления',help:'Инструкция для автора'
  },
  en:{
    developers:'Connect your widget to osu!wave Desktop. Get the track and artwork or control playback through the local API.',
    extensions:'Widgets and integrations for osu!wave Desktop on Windows and Linux. Choose an app and connect it to your player.',
    add:'Submit a widget',sdk:'Download Node.js SDK',demo:'Interactive demo · no player connection',next:'Next track',toggle:'Play or pause',
    guide:'Connect a widget',start:'First connection',empty:'The first community widget will appear here after review.',
    list:'Community widgets',example:'Sample mini-player',exampleText:'Explore artwork, playback controls and seeking in a separate Electron app.',
    steps:['Open the GitHub release, check the source and install the app for your system.',
      'In osu!wave, go to Settings → General → Connections → Local API. Create a separate key for this widget.',
      'Paste the key into the trusted app. Read access is enough to display a song. Revoke access in the same player settings.'],
    first:'Use a build with Local API. Save player.cjs next to your code and run npm install ws in your Node.js 22+ project. Enter the key in your app. Never send it to a website.',
    submit:'Submit a widget',about:'Publish your app in your own GitHub Releases. Enter the listing details here. The form runs in your browser and sends nothing.',
    name:'Widget name',repo:'GitHub repository',version:'Release tag',description:'What your widget does',platforms:'Platforms',access:'Access',read:'Read only',control:'Read and control',
    save:'Download .json listing',upload:'Continue to GitHub',invalid:'Check the fields and choose a platform. Use owner/project and a tag without spaces. No URLs, HTML or keys.',
    ready:'File prepared. Your submission has not been sent yet.',preview:'Your listing',release:'View release',
    review:'On GitHub choose Create fork, then extensions → Add file → Upload files. Commit the JSON and choose Contribute → Open pull request against main. The owner can accept it, request changes or decline. Submit a new tag for each update.',
    safety:'Third-party apps run separately with normal desktop app permissions. Check the author and files before installing.',
    api:'API reference',state:'Current track and position in milliseconds',art:'Artwork for the current track',events:'Initial snapshot and changes',command:'Commands with control permission',help:'Submission guide'
  },
  ja:{
    developers:'ローカル API でウィジェットを osu!wave Desktop に接続し、曲名やジャケットを取得したり、再生を操作したりできます。',
    extensions:'Windows と Linux の osu!wave Desktop 用ウィジェットと連携アプリ。アプリを選んでプレイヤーに接続しましょう。',
    add:'ウィジェットを登録',sdk:'Node.js SDK を入手',demo:'操作デモ · プレイヤー未接続',next:'次の曲',toggle:'再生または一時停止',
    guide:'接続方法',start:'初めての接続',empty:'審査が完了すると、最初のウィジェットがここに表示されます。',
    list:'コミュニティのウィジェット',example:'ミニプレイヤーの例',exampleText:'独立した Electron アプリでジャケット、再生操作、シークの実装を確認できます。',
    steps:['作者の GitHub リリースで配布元を確認し、対応するアプリをインストールします。','osu!wave の設定 → 一般 → 接続 → ローカル API でウィジェット専用のキーを作成します。','信頼できるアプリにキーを貼り付けます。曲の表示には読み取りのみで十分です。同じ設定でアクセスを取り消せます。'],
    first:'ローカル API 対応版を使います。player.cjs をコードと同じ場所に保存し、Node.js 22 以降のプロジェクトで npm install ws を実行します。キーはアプリに入力し、サイトには送信しないでください。',
    submit:'掲載の申請',about:'自分の GitHub Releases にアプリを公開し、ここで掲載情報を入力します。フォームはブラウザー内で動作し、情報を送信しません。',
    name:'名前',repo:'GitHub リポジトリ',version:'リリースタグ',description:'機能の説明',platforms:'対応 OS',access:'権限',read:'読み取りのみ',control:'読み取りと操作',
    save:'申請用 JSON を保存',upload:'GitHub へ',invalid:'入力内容と対応 OS を確認してください。所有者/プロジェクトと空白のないタグを指定します。URL、HTML、キーは使用できません。',
    ready:'ファイルを作成しました。申請はまだ送信されていません。',preview:'掲載プレビュー',release:'リリースを見る',
    review:'osu-wave をフォークし extensions フォルダーにファイルを追加して main にプルリクエストを送ります。管理者が審査し、承認、変更依頼、却下のいずれかを選びます。更新時は新しいタグを申請してください。',
    safety:'外部アプリは通常のデスクトップアプリの権限で動作します。インストール前に作者とファイルを確認してください。',
    api:'API リファレンス',state:'曲情報と再生位置（ミリ秒）',art:'現在の曲のジャケット',events:'接続時の状態と変更通知',command:'操作権限が必要なコマンド',help:'申請ガイド'
  }
}
function render({lang,route,root,icon,repo,items}){
  const t=copy[lang],dev=route==='developers/'
  const [prev,like,sound,level,vinyl,wave,mini,seek,hint]={
    ru:['Предыдущий трек','В избранное','Громкость','Уровень громкости','Винил','Волна','Мини-плеер','Позиция трека','Нажимайте кнопки и следите за изменениями в данных.'],
    en:['Previous track','Favorite','Volume','Volume level','Vinyl','Wave','Mini player','Track position','Use the controls to see which fields change.'],
    ja:['前の曲','お気に入り','音量','音量調整','レコード','波形','ミニプレイヤー','再生位置','ボタンを押してデータの変化を確認できます。']
  }[lang]
  const submit=dev?'#submit':'../developers/#submit'
  const sdk=root+'site/sdk/'
  const requiresApi={ru:'Нужна сборка v2.22 с Local API для Windows или Linux. Если пункта «Локальный API» нет в настройках, проверьте обновления в плеере.',en:'Use v2.22 with Local API on Windows or Linux. If Local API is missing in Settings, check for updates in the player.',ja:'Windows または Linux で Local API 対応版 v2.22 が必要です。設定に Local API がない場合は更新を確認してください。'}[lang]
  const examples=['vinyl','wave','mini']
  const names=[vinyl,wave,mini]
  const [download,heading,install,connect,privacy,thirdParty]={
    ru:['Скачать','Виджеты osu!wave','Скачайте ZIP и распакуйте в отдельную папку. Нужен Node.js 22.12+ с npm. Первый запуск скачает Electron и ws.','Для кнопок воспроизведения разрешите управление при создании ключа. В окне виджета нажмите «Взять ключ из буфера», затем очистите буфер и историю.','Ключ действует до отзыва или выхода из плеера. Не вводите его на сайте.','Сторонние расширения'],
    en:['Download','osu!wave widgets','Extract each ZIP into its own folder. Install Node.js 22.12+ with npm. First launch downloads Electron and ws.','Enable playback control when creating the key. Click the clipboard button in its window and clear your clipboard history.','Keys expire on revocation or player exit. Never submit a key to the website.','Third-party extensions'],
    ja:['ダウンロード','osu!wave ウィジェット','ZIP を個別のフォルダーに展開してください。npm 付きの Node.js 22.12 以上が必要です。初回起動時に Electron と ws をダウンロードします。','キー作成時に再生操作を許可してください。ウィジェット内のクリップボードボタンを押し、クリップボードと履歴を消去してください。','キーは取り消すかプレイヤーを終了すると無効になります。サイトには入力しないでください。','外部の拡張機能']
  }[lang]
  const zip=(view,i)=>`<a href="${root}site/widgets/osuwave-${view}.zip" data-zip="${view}" download>${download} · ${names[i]} ↓ ZIP</a>`
  const [screens,help,upload]={
    ru:['Скриншоты','До 3 файлов PNG, JPG или WebP по 2 МБ. Используйте латинские буквы, цифры, дефис или подчёркивание.','Приложите исходные изображения к тому же Pull Request в папку'],
    en:['Screenshots','Up to 3 PNG, JPG or WebP files, 2 MB each. Use letters A–Z, digits, hyphens or underscores.','Add the original images in the same pull request under'],
    ja:['スクリーンショット','PNG、JPG、WebP を各 2 MB まで、最大3枚。ファイル名は英数字、ハイフン、アンダースコアのみ。','同じプルリクエストで元の画像を次のフォルダーに追加してください']
  }[lang]
  const listing=item=>`<article class="listing">
    ${item.screenshots?`<div class="widget-gallery">${item.screenshots.map((name,i)=>{
      const url=root+'site/screens/'+extensionFile(item).slice(0,-5)+'/'+name
      return `<a class="release-image" href="${url}"><img class="shot" loading="lazy" src="${url}" alt="${escape(item.name)} · ${screens} ${i+1}"></a>`
    }).join('')}</div>`:''}
    <div><h3>${escape(item.name)}</h3><span>${item.repository} · ${item.tag}</span>
    <p>${escape(item.description)}</p><small>${item.platforms.join(' · ')} · ${t[item.access]}</small></div>
    <a href="https://github.com/${item.repository}/releases/tag/${encodeURIComponent(item.tag)}">${t.release} ${icon('external')}</a>
  </article>`
  return `<main class="community">
  <section class="hero"><div class="wrap community-intro">
    <div>${dev?'<div class="api-version">osu!wave <span>/</span> Local API v1</div>':''}<h1>${dev?'Developers':'Extensions'}</h1>
      <p>${dev?t.developers:t.extensions}</p>
      <div class="actions community-actions">
        ${dev?`<a class="download" href="${sdk}player.cjs" download><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/></svg>${t.sdk}</a>`:''}
        <a class="${dev?'github':'download'}" href="${submit}">${t.add} ${icon('down')}</a>
        ${dev?'':`<a class="github" href="#guide">${t.guide}</a>`}
      </div>
    </div>
    <div class="widget-stage" data-view="${dev?'api':'vinyl'}">
      ${dev?`<div class="api-inspector">
        <div class="api-source"><code>WS /v1/events</code><span>${t.demo}</span></div>
        <code id="sample-event"></code>
      </div>`:''}
      <div class="demo-strip" role="group" aria-label="${t.demo}">
        <div class="record-disc" aria-hidden="true"></div>
        <img id="demo-glow" src="${root}site/absolute.jpg" alt="">
        <div class="demo-bars" aria-hidden="true">${[15,35,57,38,77,98,61,44,66,34,21,50,87,68,31,42,18,33,12].map(h=>`<i style="height:${h}%"></i>`).join('')}</div>
        <div class="demo-label" aria-live="polite"><strong id="song-name">absolute</strong><span id="song-artist">nuphory</span></div>
        <div class="demo-controls">
          <img id="demo-cover" src="${root}site/absolute.jpg" alt="">
          <div class="demo-media">
            <button id="demo-prev" aria-label="${prev}">${icon('next')}</button>
            <button id="demo-play" aria-label="${t.toggle}" aria-pressed="false">${icon('play')}${icon('pause')}</button>
            <button id="demo-next" aria-label="${t.next}">${icon('next')}</button>
            <button id="demo-like" aria-label="${like}" aria-pressed="false">${icon('heart')}</button>
          </div>
          <input type="range" id="demo-level" aria-label="${level}" value="50" hidden>
          <button id="demo-volume" aria-expanded="false" aria-controls="demo-level" aria-label="${sound}"><svg class="icon" viewBox="0 0 24 24" aria-hidden="true"><path d="M3 9H7L12 5V19L7 15H3ZM16 9Q19 12 16 15M19 6Q25 12 19 18"/></svg></button>
        </div>
        ${dev?'':`<input type="range" id="demo-seek" aria-label="${seek}" min="0" max="19" value="11">`}
      </div>
      ${dev?`<span class="demo-note">${hint}</span>`:`<div class="demo-layouts">${names.map((label,i)=>`<button data-layout="${examples[i]}" aria-pressed="${i===0}">${label}</button>`).join('')}</div>
      <div class="widget-downloads">${examples.map(zip).join('')}</div>
      <span class="demo-note">${requiresApi}<br><span class="default-tip">${t.demo}</span><span class="wave-tip">${({ru:'Наведите курсор или коснитесь волны для управления.',en:'Hover over or tap the wave to show controls.',ja:'波形にカーソルを合わせるかタップして操作できます。'})[lang]}</span></span>`}
    </div>
  </div></section>
  <div class="wrap">
  ${dev?`<section class="community-row">
    <div><h2>${t.start}</h2><p>${t.first}</p><a href="${repo}/tree/main/sdk">SDK · GitHub ${icon('external')}</a></div>
    <div><pre><code><b>const</b> connect = require('./player.cjs')

<b>function</b> <em>bindWidget</em>(key, render) {
  <b>const</b> player = connect(key)
  <b>return</b> player.<em>subscribe</em>(state =&gt; {
    render(state.artist, state.title)
  })
}</code></pre>
    </div>
  </section>
  <section class="community-row">
    <div><h2>${t.api}</h2><p>Local API v1 · 127.0.0.1</p><a href="${sdk}README.md" download>README.md ↓</a> · <a href="${sdk}WaveLocal.h" download>Qt / C++ ↓</a></div>
    <dl>${[['GET','state'],['GET','artwork'],['WS','events'],['POST','command']].map(([method,key])=>`<div><dt><code>${method} /v1/${key}</code></dt><dd>${t[key==='artwork'?'art':key]}</dd></div>`).join('')}</dl>
  </section>
  <section id="submit" class="community-row">
    <div><h2>${t.submit}</h2><p>${t.about}</p><p>${t.review}</p>
      <a href="${repo}/tree/main/extensions">${t.help} ${icon('external')}</a>
    </div>
    <form id="listing-form" method="dialog" autocomplete="off">
      <label>${t.name}<input name="name" required maxlength="60" placeholder="Desk Wave"></label>
      <label>${t.repo}<input name="repository" required maxlength="140" placeholder="author/desk-wave"></label>
      <label>${t.version}<input name="tag" required maxlength="64" placeholder="v1.0.0"></label>
      <label>${t.description}<textarea name="description" rows="3" maxlength="240" required></textarea></label>
      <label>${screens}<input id="screenshots" type="file" multiple accept=".png,.jpg,.jpeg,.webp"><small>${help}</small></label>
      <div id="shot-preview"></div><small id="shot-path" hidden>${upload} <code></code></small>
      <fieldset><legend>${t.platforms}</legend>${['Windows','Linux'].map(os=>`<label><input type="checkbox" name="platforms" value="${os}"> ${os}</label>`).join('')}</fieldset>
      <label>${t.access}<select name="access"><option value="read">${t.read}</option><option value="control">${t.control}</option></select></label>
      <article class="listing" id="card-preview" hidden><div><small>${t.preview}</small><h3></h3><span></span><p></p><small id="preview-meta"></small></div></article>
      <button class="download" disabled>${t.save}</button>
      <div role="status"><p id="invalid" hidden>${t.invalid}</p>
      <div id="ready" hidden><p>${t.ready}</p><a href="${repo}/fork">${t.upload} ${icon('external')}</a></div></div>
    </form>
  </section>`:`<section class="community-row" id="guide">
    <div><h2>${heading}</h2><p>Windows · Linux · Local API v1</p><p>${requiresApi}</p><p>${install}</p>
      <div class="all-widgets">${examples.map(zip).join('')}</div></div>
    <div><h3>${t.guide}</h3><ol><li>Windows · <code>start.cmd</code><br>Linux · <code>sh start.sh</code></li><li>${t.steps[1]}</li><li>${connect}</li></ol><p>${privacy}</p></div>
  </section>
  <section class="community-row community-catalog" id="community">
    <div class="catalog-heading"><h2>${t.list}</h2><p>${t.safety}</p></div>
    <div class="catalog-grid">${items.length?items.map(listing).join(''):`<p class="catalog-empty">${t.empty}</p>`}
    </div>
    <div><article class="listing"><div><h3>${t.example}</h3><span>osu!wave · SDK</span><p>${t.exampleText}</p>
      <a href="${sdk}widget.cjs" download>widget.cjs ↓</a> · <a href="${sdk}widget-preload.cjs" download>preload ↓</a> · <a href="${sdk}widget.html" download>HTML ↓</a> · <a href="${sdk}player.cjs" download>player.cjs ↓</a>
      </div></article>
    </div>
  </section>
  <section class="community-row"><div><h2>${thirdParty}</h2><p><a href="../developers/">Developers ${icon('external')}</a></p></div>
    <ol>${t.steps.map(s=>'<li>'+s+'</li>').join('')}</ol>
  </section>`}
  </div></main>`.replace(/^ +$/gm,'')
}
module.exports={render,catalog,read,copy,publishShots}
