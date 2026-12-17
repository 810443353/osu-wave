// Capture the packaged renderer with an offline test library. No real songs,
// saved artwork, profile names or absolute paths are needed for release images.
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const assert=require('node:assert/strict')
const songs=[
  ['After the Last Train','Aster Lane','#2f1e75','#ff718b'],
  ['Signal Bloom','Paper Comet','#4061bd','#91ffde'],
  ['Velvet Skies','Ao Echo','#813664','#fabe71'],
  ['星の海','Mika Fields','#0b2969','#9bcaf9'],
  ['Downstream','Paper Comet','#392578','#a594ff'],
  ['Sunday Orbit','Haze Theory','#922a39','#ffe667'],
  ['Northern Lights','Aster Lane','#143455','#43d4a9'],
  ['Light Years Away','Violet Courier','#32283f','#da638e'],
  ['Saltwater','Ao Echo','#444ba6','#fdc0b9'],
  ['Off the Air','Haze Theory','#932b52','#fd7d69']
]
function artwork(i,night,light){
  const sun=350+(i*183)%380
  const windows=Array.from({length:42},(_,n)=>{
    const x=n*26,y=580+Math.floor(Math.sin(n*37+i)*54+Math.cos(n*.53+i)*44)
    return '<rect x="'+x+'" y="'+y+'" width="29" height="300"/><path stroke="'+light+'" stroke-width="3" d="M'+(x+6)+' '+(y+11)+'h5v2h-5m0 12h5"/>'
  }).join('')
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">
    <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#161735"/><stop offset=".37" stop-color="${night}"/><stop offset=".64" stop-color="${light}"/><stop offset="1" stop-color="#ffe4ac"/></linearGradient></defs>
    <rect width="1024" height="1024" fill="url(#sky)"/>
    <circle cx="${sun}" cy="440" r="${204-i*10}" fill="#ffefc4"/>
    <g fill="#f3f4ff">${Array.from({length:56},(_,j)=>'<circle cx="'+j*237%1024+'" cy="'+j*187%390+'" r="'+(1+j%3)+'"/>').join('')}</g>
    <path d="M0 386Q115 492 234 500L468 615 778 462 1024 396V720H0Z" fill="${night}" opacity=".72"/>
    <g fill="#231c42">${windows}</g><rect y="688" width="1024" height="336" fill="#17172d"/>
    <g fill="none" stroke="#15122e" stroke-width="7">
      <path d="M-40 98Q122 333 233 332T1100 0M-50 160Q80 349 233 355T1150 62"/>
      <path stroke-width="20" d="M233 262V830M164 308H302M178 340H288M0 758H1024"/>
    </g>
    <path fill="${light}" opacity=".67" d="M0 869L741 686H835L0 930ZM0 1000L886 687H905L92 1024H0Z"/>
    <path fill="#fff4e0" d="M0 847L733 686H780L0 870Z"/>
  </svg>`
}
function prepare(tracks,temp){
  tracks.length=songs.length
  const file=path.join(temp,'test.wav')
  const wave=fs.readFileSync(file)
  for(let n=0;n<wave.length-44;n++){
    const t=n/8000
    wave[44+n]=128+Math.round(75*Math.sin(t*1370)*(.55+.35*Math.sin(t*3)+.09*Math.sin(t*41))*Math.exp(-(t%.4)*3))
  }
  fs.writeFileSync(file,wave)
  songs.forEach(([title,artist,night,light],i)=>{
    const name=path.join(temp,'jacket'+i+'.svg')
    fs.writeFileSync(name,artwork(i,night,light))
    Object.assign(tracks[i],{title,artist,cover:pathToFileURL(name).href})
  })
}
async function capture({win,wc,js,until,delay}){
  const dir=path.resolve('dist','release-screens')
  fs.mkdirSync(dir,{recursive:true})
  if(process.argv.includes('--dialogs')){
    win.setSize(820,550)
    await until("innerWidth===820&&innerHeight===550")
    await js("$('lang').value='en';$('lang').onchange();$('appearance').click();$('lookTab').click()")
    await until("$('preferences').open")
    for(const level of [80,0]){
      await js("$('grain').value="+level+";$('grain').dispatchEvent(new Event('input'));$('preferences').scrollTop=9999")
      await until("$('preferences').scrollTop>60")
      await wc.capturePage()
      await delay(1100)
      const snap=await wc.capturePage()
      const [x,y,width,height]=await js("(()=>{const b=$('preferences').getBoundingClientRect();return [b.x,b.y,b.width,b.height]})()")
      const scale=snap.getSize().width/820
      // Sample the empty padding on both sides of the old seam, away from text.
      function colors(top){
        const bytes=snap.crop({x:Math.round((x+8)*scale),y:Math.round((y+top)*scale),width:8,height:26}).toBitmap()
        return new Set(bytes.filter((_,i)=>i%4===0)).size
      }
      const counts=[colors(30),colors(height-50)]
      console.log('Dialog grain',level,counts)
      if(level)fs.writeFileSync(path.join(dir,'settings-after.png'),snap.toPNG())
      assert.ok(width<820&&counts.every(n=>level?n>3:n===1))
    }
    const captureDialog=async name=>{
      await wc.capturePage()
      await delay(800)
      fs.writeFileSync(path.join(dir,name+'.png'),(await wc.capturePage()).toPNG())
    }
    await js("$('preferences').close();$('grain').value=38;$('grain').dispatchEvent(new Event('input'))")
    for(const id of ['preferences','folders','cursorEditor','playerHelp','room','recordEditor']){
      assert.ok(await js(`(()=>{
        const dialog=$('${id}')
        return getComputedStyle(dialog,'::before').content==='none'&&
          getComputedStyle(dialog).backgroundImage.includes('data:image/png')
      })()`),id)
    }
    await js("startList(all,all[0]);$('lang').value='ru';$('lang').onchange()")
    await until("!audio.paused&&$('image').naturalWidth>0")
    await js("audio.pause();$('recordToggle').dispatchEvent(new MouseEvent('mouseover'))")
    assert.ok(await js("$('recordEdit').hidden&&!$('recordEditor').open"))
    await js("$('recordToggle').click()")
    await delay(450)
    assert.ok(await js("!$('recordEdit').hidden&&!$('recordEditor').open&&$('recordEdit').getBoundingClientRect().left>$('sleeve').getBoundingClientRect().right"))
    await js("$('recordEdit').click();$('recordChoices').children[1].click()")
    await captureDialog('record-choices')
    await js("$('recordColor').value='#53b7f1';$('recordColor').dispatchEvent(new Event('input'));$('recordSave').click()")
    assert.ok(await js("JSON.parse(localStorage.waveRecordLabel).color==='#53b7f1'&&$('record').querySelector('.label').dataset.design==='ring'"))
    await delay(100)
    win.setSize(1160,760)
    await until("innerWidth===1160")
    await captureDialog('record-open')
    await js("$('recordEdit').click();$('recordReset').click();$('recordEditor').close()")
    assert.equal(await js("JSON.parse(localStorage.waveRecordLabel).design"),'ring')
    await delay(100)
    await js(`(async()=>{
      $('recordEdit').click()
      const upload=(file)=>{
        const dt=new DataTransfer()
        dt.items.add(file)
        $('recordFile').files=dt.files
        return $('recordFile').onchange()
      }
      await upload(new File(['bad'],'bad.png',{type:'image/png'}))
      if($('recordError').hidden)throw Error('Bad image accepted')
      const c=document.createElement('canvas')
      c.width=640;c.height=380
      c.getContext('2d').fillRect(0,0,640,380)
      const blob=await new Promise(r=>c.toBlob(r))
      await upload(new File([blob],'test.png',{type:'image/png'}))
      $('recordSave').click()
    })()`)
    assert.ok(await js("JSON.parse(localStorage.waveRecordLabel).photo.startsWith('data:image/png;base64,')&&!$('recordEditor').open"))
    await js("$('recordToggle').click();$('sleeve').click()")
    await until("$('coverView').open&&$('recordEdit').hidden")
    await js("$('coverView').close()")
    for(const lang of ['en','ru','ja']){
      for(const height of [550,760]){
        win.setSize(height===550?820:1160,height)
        await until('innerHeight==='+height)
        await js("$('lang').value='"+lang+"';$('lang').onchange()")
        for(const host of [false,true]){
          await js(`(()=>{
            const host=${host}
            $('roomEntry').hidden=true
            for(const id of ['roomMember','roomTrack','roomPath','roomQueue','roomActions'])$(id).hidden=false
            for(const id of ['roomMap','roomSound'])$(id).hidden=host
            $('roomQueueHint').hidden=!host
            $('roomPath').textContent=tr('Реле osu!wave')
            $('roomStatus').textContent=tr(host?'Вы ведущий · 2 из 2':'Нет этой записи. Ждём следующий трек.')
            $('roomMember').textContent=tr(host?'Гость комнаты':'Ведущий комнаты')+' · Aster (#12345)'
            $('roomTitle').textContent='After the Last Train'
            $('roomArtist').textContent='Aster Lane'
            $('roomHold').textContent=tr('Догнать')
            $('roomLeave').textContent=tr(host?'Закрыть комнату':'Выйти из комнаты')
            $('roomPosition').textContent='1:10 / 7:01'
            $('roomSpeed').textContent='1× · '+tr('Сдвиг тона')+' 0'
            $('roomProgress').value=.17
            $('roomRange').textContent='1–4 / 8'
            $('roomSongs').replaceChildren()
            for(let i=0;i<4;i++){
              const row=tag('li'),meta=tag('div')
              meta.append(tag('b',i===2?'A very long song title for a recording with multiple versions':all[i+1].title),tag('small',all[i+1].artist))
              row.append(tag('span',String(i+1)),meta)
              if(!host)row.append(i===1?tag('span',tr('На диске')):tag('button',tr('Скачать на osu!')))
              $('roomSongs').append(row)
            }
            if(!$('room').open)$('room').showModal()
          })()`)
          await delay(190)
          const issues=await js(`(()=>{
            const d=$('room'),box=d.getBoundingClientRect()
            const problems=[...d.querySelectorAll('button')].filter(b=>b.offsetWidth&&
              (b.scrollWidth>b.clientWidth+1||b.getBoundingClientRect().right>box.right-5)).map(b=>b.id||b.textContent)
            if(d.scrollWidth>d.clientWidth+1||d.scrollHeight>d.clientHeight+1)problems.push([d.scrollWidth,d.clientWidth,d.scrollHeight,d.clientHeight])
            if($('roomSongs').clientHeight%$('roomSongs').firstElementChild.offsetHeight)problems.push('cropped row')
            if(!$('roomMap').hidden&&$('roomMap').getBoundingClientRect().bottom>$('roomProgress').getBoundingClientRect().top-6)problems.push('map')
            return problems
          })()`)
          if(!host&&(lang==='en'||height===550))await captureDialog('room-'+lang+'-'+height)
          assert.deepEqual(issues,[],JSON.stringify({lang,height,host,issues}))
        }
        await js("$('room').close()")
      }
    }
    console.log('PASS · scrolled grain, vinyl, local artwork, room buttons for host and listener at both sizes in three languages')
    return
  }
  await js("startList(all,all[0]);$('like').click();$('queueToggle').click()")
  await until("!audio.paused&&audio.readyState>=2&&current.title==='After the Last Train'")
  await js("audio.pause();audio.currentTime=12")
  await until("!audio.seeking&&document.querySelectorAll('.queueItem').length>=6")
  for(const lang of ['en','ru','ja']){
    await js("$('lang').value='"+lang+"';$('lang').onchange();$('toast').hidden=true")
    await until("language()==='"+lang+"'&&!$('queuePane').hidden&&[...$('queuePane').querySelectorAll('img')].every(i=>i.complete&&i.naturalWidth>0)")
    // Prime the hidden window so the first language gets a fresh frame too.
    await wc.capturePage()
    await delay(800)
    assert.ok(await js("!document.querySelector('dialog[open]')&&document.querySelectorAll('.queueItem img').length>=6&&document.documentElement.scrollWidth<=innerWidth"))
    fs.writeFileSync(path.join(dir,'release-v2.0-'+lang+'.png'),(await wc.capturePage()).toPNG())
  }
  const issues=[]
  for(const [lang,label] of Object.entries({en:'Settings',ru:'Настройки',ja:'設定'})){
    await js("$('lang').value='"+lang+"';$('lang').onchange();$('toast').hidden=true")
    await until("language()==='"+lang+"'")
    assert.equal(await js("$('appearance').textContent.trim()"),label)
    assert.ok(await js("$('appearance').querySelector('[data-shape=gear]')!==null"))
    await js("$('profileName').textContent='LongProfileForTesting';$('roomBadge').hidden=false")
    for(const width of [1411,1291,1261,1160,1151,1101,1031,981,921,856,820]){
      win.setSize(width,760)
      await until("innerWidth==="+width)
      const problem=await js(`[true,false].map(inRoom=>{
        $('roomBadge').hidden=!inRoom
        const bounds=el=>el.getBoundingClientRect()
        const buttons=[...document.querySelectorAll('header button')].filter(el=>el.offsetWidth)
        const drag=Math.round(bounds(document.querySelector('header .spacer')).width)
        const clipped=buttons.filter((el,i)=>bounds(el).right>innerWidth||
          (i&&bounds(buttons[i-1]).right>bounds(el).left)||
          (el.id!=='home'&&el.scrollWidth>el.clientWidth+1)).map(el=>el.id||el.dataset.win)
        const badge=$('roomBadge')
        const overlap=inRoom&&(!badge.offsetWidth||bounds(badge).bottom>bounds($('sleeve')).top)
        return drag<24||clipped.length||overlap||parseFloat(getComputedStyle($('appearance')).fontSize)<12?{drag,clipped,overlap}:null
      }).filter(Boolean)`)
      if(problem.length)issues.push([lang,width,problem])
    }
    if(lang==='ru'){
      await js("$('roomBadge').hidden=false")
      await wc.capturePage()
      await delay(1500)
      fs.writeFileSync(path.join(dir,'compact-ru.png'),(await wc.capturePage()).toPNG())
    }
    await js("$('appearance').click()")
    await until("$('preferences').open")
    await js("$('preferences').close()")
  }
  assert.ok(!issues.length,JSON.stringify(issues))
  assert.ok(await js("!!$('smallAvatar').querySelector('svg')"))
  // Use local demo artwork for the signed-in test avatar. No HTTP request.
  await js(`(()=>{
    const art=$('image').src
    window.Image=class extends Image{
      constructor(...args){
        const img=super(...args)
        const src=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src')
        Object.defineProperty(img,'src',{get:src.get,set:url=>src.set.call(img,url==='https://a.ppy.sh/12'?art:url)})
      }
    }
    $('signIn').click()
  })()`)
  await until("$('profileName').textContent==='Aster'&&$('smallAvatar').querySelector('img')?.naturalWidth>0")
  await js("$('signOut').click()")
  await until("!!$('smallAvatar').querySelector('svg')&&!$('smallAvatar').querySelector('img')")
  console.log('PASS · Settings, room header and release images in English, Russian and Japanese')
}
module.exports={prepare,capture}
