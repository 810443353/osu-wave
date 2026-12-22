const fs = require('node:fs')
const path = require('node:path')
const v2 = require('./site-v2.cjs')

const words = {
  en: {
    heading:'Updates', latest:'Latest', link:'Release on GitHub', history:'All releases on GitHub',
    description:'New features, screenshots and release notes for the osu!wave music player.',
    titles:{'v2.0':'Listen Together, Last.fm and the new mixer','v1.03':'osu!wave · Windows preview','v1.02':'Discord Rich Presence','v1.01':'Your osu! collections','v1.0':'The first release'},
    first:['Play music from osu!stable and osu!lazer without opening the game or signing in.',
      'Build playlists, switch to a mini player or the taskbar capsule, and watch supported storyboards.']
  },
  ru: {
    heading:'Обновления', latest:'Новая версия', link:'Релиз на GitHub', history:'Все релизы на GitHub',
    description:'Что изменилось в каждой версии плеера osu!wave. Скриншоты и ссылки на релизы.',
    titles:{'v2.0':'Listen Together, Last.fm и новый микшер','v1.03':'osu!wave · Предрелиз для Windows','v1.02':'Музыка в Discord','v1.01':'Коллекции из osu!','v1.0':'Первый релиз'},
    first:['Слушай музыку из osu!stable и osu!lazer без запуска игры и входа в аккаунт.',
      'Создавай плейлисты, включай мини-плеер или капсулу на панели задач. У карт со сторибордом можно смотреть анимацию.']
  },
  ja: {
    heading:'アップデート', latest:'最新版', link:'GitHub で見る', history:'すべてのリリース',
    description:'osu!wave の新機能、スクリーンショットとバージョンごとの変更点。',
    titles:{'v2.0':'Listen Together、Last.fm、新しいミキサー','v1.03':'osu!wave · Windows プレビュー','v1.02':'Discord に再生中の曲を表示','v1.01':'osu! のコレクション','v1.0':'初回リリース'},
    first:['ゲームを起動したりログインしたりせずに、osu!stable と osu!lazer の音楽を再生できます。',
      'プレイリストの作成、ミニプレイヤー、タスクバーのカプセル、対応マップのストーリーボードを楽しめます。']
  }
}

const escape = text => String(text).replaceAll('&','&amp;').replaceAll('<','&lt;')
  .replaceAll('>','&gt;').replaceAll('"','&quot;')

// Keep all changes on the website, including items beyond the app's short notification.
function sections(body) {
  const result = {en:[],ru:[],ja:[],other:[]}
  let section = 'other'
  for (const raw of body.replace(/<!--[\s\S]*?-->/g,'').split(/\r?\n/)) {
    const line = raw.trim()
    if (/^#{1,6}\s/.test(line)) {
      const label = line.replace(/^#+\s*/,'').toLowerCase()
      if (/^(what['’]s new|changes|english|en$)/.test(label)) section='en'
      else if (/^(что нового|изменения|русский|ru$)/.test(label)) section='ru'
      else if (/^(更新内容|変更点|日本語|ja$)/.test(label)) section='ja'
      else if (/^(download|скачать|ダウンロード|screenshots|скриншоты|スクリーンショット)/.test(label)) section=null
      continue
    }
    if (!section) continue
    const text = line.replace(/^(?:[-*+•]|\d+[.)])\s+/,'').replace(/!\[.*?\]\(.*?\)/g,'')
      .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/<[^>]*>|https?:\/\/\S+|\*\*|__|`/g,'').trim()
    if (text) result[section].push(text)
  }
  return result
}

function history(rows) {
  const publicRows = rows.flat().filter(r=>!r.draft)
  const revision = publicRows.find(r=>r.tag_name==='v1.03-r2'&&r.published_at)
  const entries = publicRows.filter(r=>!revision||r.tag_name!=='v1.03')
    .map(r=>r===revision?{...r,tag_name:'v1.03'}:r)
    .filter(r => !r.draft && (!r.prerelease || r.tag_name==='v1.03') && r.published_at &&
    /^v\d{1,6}\.\d{1,6}(?:\.\d{1,6})?$/.test(r.tag_name))
    .map(r => ({
      preview:!!r.prerelease, tag:r.tag_name, releaseTag:revision&&r.tag_name==='v1.03'?'v1.03-r2':r.tag_name, name:(r.name || '').replace(/^o[sz]u!wave\s*/i,'').replace(r.tag_name,'').replace(/^[\s:–—-]+/,''),
      date:new Date(r.published_at).toISOString().slice(0,10), notes:sections(r.body || ''),
      attachment:(r.body || '').match(/!\[[^\]]*\]\((https:\/\/github\.com\/user-attachments\/assets\/[a-f0-9-]{36})\)/i)?.[1]
    }))
  if (!entries.length) throw Error('No published osu!wave releases found')
  return entries.sort((a,b)=>b.tag.localeCompare(a.tag,'en',{numeric:true}))
}

function title(entry,lang) {
  if(entry.tag==='v2.21')return {en:'Shared mods and the capsule designer',ru:'Общие моды и конструктор капсулы',ja:'ルームの速度設定とカプセルのカスタマイズ'}[lang]
  if(entry.tag==='v2.1')return {en:'Connect and shared queues',ru:'Connect и общая очередь',ja:'Connect と共有キュー'}[lang]
  return words[lang].titles[entry.tag] || entry.name || 'osu!wave '+entry.tag
}

function screenshot(entry,lang,root) {
  if(entry.tag==='v2.1')return root+'site/tablet-player.jpg'
  if (entry.tag==='v1.03') return root+'library.png'
  const base='release-'+entry.tag
  for (const file of [base+'-'+lang+'.png',base+'.png',base+'-en.png']) {
    if (fs.existsSync(path.join(__dirname,'../docs',file))) return root+file
  }
  return entry.attachment || (entry.tag==='v1.0' ? root+'library.png' : '')
}

function updates({entries,lang,repo,root,icon,zoom,previewLabel}) {
  const t=words[lang]
  return `<main id="top" class="updates wrap">
    <div class="section-top"><h1>${t.heading}<span>.</span></h1>
      <a href="${repo}/releases">${t.history}${icon('external')}</a></div>${previewLabel?`
    <a class="v2-link" href="../v2/">${previewLabel} · ${v2.labels[lang].link}${icon('down')}</a>`:''}
    ${entries.map((entry,i)=>{
      const {notes,tag,date}=entry
      const rows=tag==='v1.0' ? t.first : [notes[lang],notes.en,notes.other,notes.ru,notes.ja].find(list=>list.length) || []
      const heading=escape(title(entry,lang))
      const badge=entry.preview ? {en:'Pre-release',ru:'Предрелиз',ja:'プレビュー'}[lang] : t.latest
      const image=screenshot(entry,lang,root)
      const formatted=new Date(date).toLocaleDateString(lang,{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})
      return `<article id="${tag}" class="release">
      <div>
        <div class="stamp"><a href="#${tag}">${tag}</a><time datetime="${date}">${formatted}</time>${entry.preview||i===0?'<strong>'+badge+'</strong>':''}</div>
        <h2>${heading}</h2>
        ${rows.length?'<ul>'+rows.map(line=>'<li>'+escape(line)+'</li>').join('')+'</ul>':''}${tag==='v2.0'?`
        <a class="source" href="../v2/">${v2.labels[lang].link}${icon('down')}</a>`:''}
        <a class="source" href="${repo}/releases/tag/${entry.releaseTag}">${t.link}${icon('external')}</a>
      </div>
      ${tag==='v2.21'?`<div class="release-gallery">
        <a class="release-image" href="${image}"><img class="shot" src="${image}" alt="osu!wave v2.21 · Listen Together"></a>
        ${['tablet','capsules','maps','settings'].map((file,index)=>{
          const label={en:['Tablet player','Capsule styles','Beatmap import','Tablet settings'],ru:['Плеер на планшете','Стили капсулы','Импорт карт','Настройки планшета'],ja:['タブレットプレイヤー','カプセルのスタイル','マップのインポート','タブレットの設定']}[lang][index]
          const url=root+'site/v221/'+file+'.png'
          return '<figure><a class="release-image" href="'+url+'"><img class="shot" loading="lazy" src="'+url+'" alt="'+label+'"></a><figcaption>'+label+'</figcaption></figure>'
        }).join('')}
      </div>`:image?`<a class="release-image" href="${image}" aria-label="${zoom} · ${tag}"><img class="shot" ${i?'loading="lazy" ':''}src="${image}" alt="osu!wave ${tag} · ${heading}"></a>`:''}
    </article>`
    }).join('\n    ')}
  </main>`
}

module.exports = {history, words, updates, title, escape, sections}
