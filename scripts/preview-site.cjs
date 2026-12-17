// Offline proof for a future release. Do not insert preview records into
// the published history, feed, sitemap or the updater.
const path=require('node:path')
const fs=require('node:fs')
const {sections,escape}=require('./site-releases.cjs')
const copy=require('../preview/v2/guide.json')
const root=path.resolve(__dirname,'..')
const source=path.join(root,'preview','v2')
const notes=sections(fs.readFileSync(path.join(source,'notes.md'),'utf8'))
const repo='https://github.com/tohrumeow/osu-wave'
const branch=repo+'/tree/codex/osu-wave-v2'
const preview=41
const platforms=[
  ['Windows x64',40,49950440591],
  ['Ubuntu 22.04 x64',40,49950440591],
  ['macOS',40,49950440591]
]
const languages=Object.keys(copy)
const shot=lang=>'release-v2.0-'+lang+'.png'
const proof=n=>repo+'/actions/runs/'+n
const icon=(name,d)=>`<svg class="icon ${name}" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`

function page(lang){
  const t=copy[lang]
  const image=shot(lang)
  return `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex,nofollow">
  <title>osu!wave · ${escape(t.title)} · Preview ${preview}</title>
  <link rel="icon" href="site/wave.svg">
  <link rel="stylesheet" href="site/style.css">
  <style>
    .lang{margin-left:auto}
    .release h1{font-size:clamp(34px,3.8vw,52px);line-height:1.13;text-wrap:balance;margin:14px 0 24px}
    .release{border-top:0;grid-template-columns:41% 54%}
    .release figure{margin:0;min-width:0}
    .release .about{font-size:15px;line-height:1.55;margin-bottom:20px}
    figcaption{color:var(--muted);font-size:13px;text-align:center;margin-top:12px}
    .faq{padding-block:clamp(36px,5vw,68px)}
    table{width:100%;border-collapse:collapse;text-align:start;font-size:15px}
    th,td{vertical-align:top;text-align:left;border-bottom:1px solid var(--line);padding-block:16px}
    th{padding-right:clamp(14px,2.5vw,32px)}
    th a{display:block;color:var(--pink);font-weight:600;white-space:nowrap;font-size:14px}
    td{color:var(--sub)}
    @media(max-width:800px){.release figure{order:-1}.release{gap:20px}.release h1{font-size:32px}.faq h2{font-size:28px}table{font-size:14px}}
  </style>
  <script defer src="site/shared.js"></script>
</head>
<body>
  <header><div class="wrap mast">
    <a class="brand" href="#top"><img src="site/wave.svg" width="38" height="38" alt="">osu!wave</a>
    <details class="lang"><summary>${t.name}${icon('down','m6 9 6 6 6-6')}</summary>
      <div>${languages.map(code=>`<a lang="${code}" hreflang="${code}" href="${code}.html"${code===lang?' aria-current="page"':''}>${copy[code].name}</a>`).join('')}</div>
    </details>
  </div></header>
  <main class="wrap" id="top">
    <article class="release">
      <div>
        <div class="stamp"><a href="${branch}">Preview ${preview}</a><span>Windows x64</span></div>
        <h1>${escape(t.title)}</h1>
        <p class="about">${escape(t.about)}</p>
        <ul>${notes[lang].map(note=>'<li>'+escape(note)+'</li>').join('')}</ul>
        <a class="source" href="#setup">${t.guide}${icon('down','M12 3v18m-7-7 7 7 7-7')}</a>
      </div>
      <figure><a class="release-image" href="${image}"><img class="shot" width="1160" height="760" src="${image}" alt="${t.image}"></a>
      <figcaption>${t.image}</figcaption></figure>
    </article>
    <section class="faq" id="setup"><h2>${t.guide}</h2>
      <div class="questions">${t.steps.map(([q,a],i)=>`<details${i===0?' open':''}><summary>${escape(q)}${icon('plus','M12 4v16M4 12h16')}</summary><p>${escape(a)}</p></details>`).join('\n')}</div>
    </section>
    <section class="faq"><h2>${t.checked}</h2>
      <table><thead><tr><th scope="col">${t.platform}</th><th scope="col">${t.scope}</th></tr></thead>
      <tbody>${platforms.map(([name,version,run],i)=>`<tr><th scope="row">${name}<a href="${proof(run)}">Preview ${version}</a></th><td>${escape(t.systems[i])}</td></tr>`).join('')}</tbody></table>
    </section>
  </main>
  <dialog id="lightbox" aria-label="${t.image}"><button aria-label="${t.close}">${icon('close','M6 6l12 12M6 18 18 6')}</button><div></div></dialog>
</body>
</html>
`
}

function markdown(){
  const links=languages.map(lang=>'['+copy[lang].name+'](#'+lang+')').join(' · ')
  const parts=['# osu!wave v2.0 · Preview '+preview,links]
  for(const lang of languages){
    const t=copy[lang]
    parts.push(`<a id="${lang}"></a>\n\n## ${t.title}`,t.about,
      notes[lang].map(s=>'- '+s).join('\n'),
      `![${t.image}](../../docs/${shot(lang)})`,
      ...t.steps.map(([q,a])=>'### '+q+'\n\n'+a),
      '### '+t.checked,
      ['| '+t.platform+' | '+t.scope+' |','|---|---|',...platforms.map(([name,version,run],i)=>
        `| [${name} · Preview ${version}](${proof(run)}) | ${t.systems[i]} |`)].join('\n'))
  }
  return parts.join('\n\n')+'\n'
}

if(require.main===module){
  const out=path.join(root,'dist','preview-v2')
  fs.mkdirSync(out,{recursive:true})
  fs.cpSync(path.join(root,'docs','site'),path.join(out,'site'),{recursive:true})
  for(const lang of languages){
    fs.copyFileSync(path.join(root,'docs',shot(lang)),path.join(out,shot(lang)))
    fs.writeFileSync(path.join(out,lang+'.html'),page(lang))
  }
  fs.writeFileSync(path.join(source,'README.md'),markdown())
  console.log(out)
}
module.exports={page,markdown}
