const {app,BrowserWindow,session}=require('electron')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {once}=require('node:events')
const temp=fs.mkdtempSync(path.join(app.getPath('temp'),'wave-community-'))
app.setPath('userData',temp)
app.disableHardwareAcceleration()
async function run(){
  const server=require('../scripts/preview-community.cjs')()
  await once(server,'listening')
  const base='http://127.0.0.1:'+server.address().port+'/'
  const win=new BrowserWindow({show:false,frame:false,webPreferences:{sandbox:true,backgroundThrottling:false}})
  const wc=win.webContents,js=code=>wc.executeJavaScript(code,true)
  async function toggleTheme(){
    const old=await js("document.documentElement.dataset.mode")
    await js("document.querySelector('#theme-switch').click()")
    for(let i=0;i<60&&await js("document.documentElement.dataset.mode")===old;i++)
      await new Promise(ok=>setTimeout(ok,25))
    assert.notEqual(await js('document.documentElement.dataset.mode'),old)
  }
  const errors=[]
  session.defaultSession.webRequest.onBeforeRequest((req,done)=>{
    if(req.url.startsWith('https://assets.ppy.sh/beatmaps/'))return done({redirectURL:base+'site/absolute.jpg'})
    const cancel=!req.url.startsWith(base)&&!req.url.startsWith('blob:')&&!req.url.startsWith('data:')
    if(cancel)errors.push('unexpected request')
    done({cancel})
  })
  wc.on('console-message',d=>{if(d.level==='error')errors.push(d.message)})
  if(process.argv.includes('--site')){
    for(const lang of ['ru/','','ja/'])for(const route of ['','updates/','v2/','support/','extensions/','developers/']){
      const page=route.slice(0,-1)||'home'
      await win.loadURL(base+lang+route)
      if(!route)assert.equal(await js("document.querySelector('#art').decode().then(()=>getComputedStyle(document.querySelector('#art')).opacity)"),'1')
      if(!route&&lang==='ru/')assert.ok(await js("document.querySelector('#art').src.endsWith('/site/absolute.jpg')"))
      await js('document.fonts.ready.then(()=>true)')
      assert.ok(await js("document.body.classList.contains('absolute')&&getComputedStyle(document.querySelector('.hero'),'::before').backgroundImage.includes('crystal-wave.png')"))
      for(const width of [1440,1024,810,390,320]){
        win.setContentSize(width,900)
        for(let retry=0;retry<100&&await js('innerWidth')!==width;retry++){
          if(retry===40)win.setContentSize(width,900)
          await new Promise(ok=>setTimeout(ok,50))
        }
        for(const mode of ['light','dark']){
          await js("document.documentElement.dataset.mode='"+mode+"'")
          const metrics=await js('[innerWidth,document.documentElement.scrollWidth-document.documentElement.clientWidth,getComputedStyle(document.body).colorScheme]')
          assert.deepEqual(metrics,[width,0,mode],lang+page+' '+width+' '+metrics)
          if(process.argv.includes('--shots')&&lang==='ru/'&&[1440,390].includes(width)){
            await js('new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok(true))))')
            await wc.capturePage()
            await new Promise(ok=>setTimeout(ok,300))
            fs.writeFileSync(path.resolve('dist','absolute-'+page+'-'+mode+'-'+width+'.png'),(await wc.capturePage()).toPNG())
          }
        }
      }
      if(!route){
        assert.ok(await js("document.querySelector('#waveform').children.length>0&&document.querySelector('.platform-files a').href.includes('v2.21')"))
        await js("document.querySelector('.platform-files').open=true;document.querySelectorAll('.view-list button')[1].click()")
        assert.ok(await js("!document.querySelector('.shot.mini').hidden"))
      }
      if(route==='support/'){
        await js("document.getElementById('anon').click()")
        assert.ok(await js("!document.getElementById('anonymous').hidden"))
      }
      if(route==='v2/'||route==='updates/'){
        await js("document.querySelector('.release-image').click()")
        assert.ok(await js("document.querySelector('#lightbox').open"))
      }
    }
    assert.deepEqual(errors,[])
    win.destroy()
    server.close()
    console.log('PASS six site sections, three locales, five widths, light and dark, offline controls')
    return
  }
  for(const lang of ['ru/','','ja/'])for(const page of ['extensions','developers']){
    await win.loadURL(base+lang+page+'/')
    await js('document.fonts.ready.then(()=>true)')
    const mode='light'
    assert.equal(await js("document.documentElement.dataset.mode"),mode)
    assert.ok(await js("document.querySelector('.brand img').naturalWidth===180&&!!document.querySelector('#theme-switch').title"))
    for(const width of [1440,1192,1141,1024,921,768,390,320]){
      win.setContentSize(width,860)
      for(let retry=0;retry<120&&await js('innerWidth')!==width;retry++)await new Promise(ok=>setTimeout(ok,35))
      await new Promise(ok=>setTimeout(ok,75))
      const metrics=await js('[innerWidth,document.documentElement.scrollWidth-document.documentElement.clientWidth,...Array.from(document.querySelectorAll(".community-link"),a=>a.offsetWidth)]')
      assert.ok(metrics[0]===width&&metrics[1]===0&&metrics.slice(2).every(Boolean),lang+page+' '+width+' '+metrics)
      assert.ok(await js("Array.from(document.querySelectorAll('.community .actions a')).every(a=>a.scrollWidth<=a.clientWidth+1&&a.scrollHeight<=a.clientHeight+1)"))
      if(process.argv.includes('--shots')&&lang==='ru/'&&[1440,390].includes(width))
        fs.writeFileSync(path.resolve('dist',page+'-'+width+'.png'),(await wc.capturePage()).toPNG())
      await toggleTheme()
      assert.notEqual(await js('document.documentElement.dataset.mode'),mode)
      assert.ok(await js("getComputedStyle(document.body).colorScheme===document.documentElement.dataset.mode"))
      if(process.argv.includes('--shots')&&lang==='ru/'&&[1440,390].includes(width)){
        await new Promise(ok=>setTimeout(ok,420))
        fs.writeFileSync(path.resolve('dist',page+'-'+(mode==='light'?'dark':'light')+'-'+width+'.png'),(await wc.capturePage()).toPNG())
      }
      await toggleTheme()
      await js("localStorage.removeItem('osuwave.site.theme')")
    }
    await js("document.querySelector('#demo-next').click();document.querySelector('#demo-play').click()")
    assert.equal(await js("document.querySelector('#song-name').textContent"),'A Capriccio in Blue')
    assert.ok(await js(`(()=>{
      const press=id=>document.getElementById(id).click()
      press('demo-prev');press('demo-like');press('demo-volume')
      const slider=document.getElementById('demo-level')
      slider.value=73
      slider.dispatchEvent(new Event('input'))
      return document.getElementById('song-name').textContent==='absolute'&&
        document.getElementById('demo-like').getAttribute('aria-pressed')==='true'&&
        !slider.hidden
    })()`))
    if(page==='extensions'){
      await js("document.querySelector('#demo-volume').click()")
      for(const layout of ['mini','wave','vinyl']){
        await js("document.querySelector('[data-layout="+layout+"]').click()")
        assert.equal(await js("document.querySelector('.widget-stage').dataset.view"),layout)
        const link=await js("Array.from(document.querySelectorAll('.widget-downloads a[download]')).filter(a=>a.offsetWidth).map(a=>a.href)")
        assert.deepEqual(link,[base+'site/widgets/osuwave-'+layout+'.zip'])
        if(layout==='mini')await js("(()=>{const seek=document.querySelector('#demo-seek');seek.value=7;seek.dispatchEvent(new Event('input'))})()")
        if(layout==='wave')assert.ok(await js("document.querySelectorAll('.demo-bars .heard').length>=7"))
        if(process.argv.includes('--shots')&&lang==='ru/'){
          win.setContentSize(1280,820)
          await new Promise(ok=>setTimeout(ok,420))
          fs.writeFileSync(path.resolve('dist','demo-'+layout+'.png'),(await wc.capturePage()).toPNG())
        }
      }
      assert.equal(await js("document.querySelector('.actions a').href"),base+lang+'developers/#submit')
      continue
    }
    const state=await js("JSON.parse(document.querySelector('#sample-event').textContent)")
    assert.deepEqual(state,{title:'absolute',artist:'nuphory',playing:true,liked:true,volume:73})
    await js(`(()=>{
      const f=document.querySelector('form')
      for(const [k,v] of Object.entries({name:'Demo',repository:'owner/widget',tag:'v1.0',description:'Playback display'}))
        f.elements[k].value=v
      f.requestSubmit()
    })()`)
    assert.ok(await js("!document.querySelector('#invalid').hidden"))
    const download=new Promise((resolve,reject)=>session.defaultSession.once('will-download',(_,item)=>{
      const name=item.getFilename()
      item.setSavePath(path.join(temp,name))
      item.once('done',(_,state)=>state==='completed'?resolve(name):reject(Error(state)))
    }))
    await js("document.querySelector('input[type=checkbox]').click()")
    if(lang==='ru/'){
      const folder=path.join(temp,'screens','owner+widget')
      fs.mkdirSync(folder,{recursive:true})
      fs.copyFileSync(path.resolve('docs/site/absolute.jpg'),path.join(folder,'cover.jpg'))
      assert.ok(await js(`(async()=>{
        const input=document.getElementById('screenshots'),transfer=new DataTransfer()
        const blob=await (await fetch('../../site/absolute.jpg')).blob()
        transfer.items.add(new File([blob],'cover.jpg',{type:blob.type}))
        input.files=transfer.files
        input.dispatchEvent(new Event('input',{bubbles:true}))
        await document.querySelector('#shot-preview img').decode()
        return document.querySelector('#shot-path code').textContent==='extensions/screens/owner+widget/'
      })()`))
    }
    await js("document.querySelector('form').requestSubmit()")
    const file=await download
    const item=require('../scripts/site-extensions.cjs').read(path.join(temp,file))
    if(lang==='ru/')assert.deepEqual(item.screenshots,['cover.jpg'])
    assert.equal(item.access,'read')
    assert.deepEqual(item.platforms,['Windows'])
    assert.ok(await js("!document.querySelector('#ready').hidden&&!document.querySelector('#card-preview').hidden"))
  }
  await toggleTheme()
  await win.loadURL(base+'ru/developers/')
  assert.equal(await js("document.documentElement.dataset.mode"),'dark')
  await win.loadURL(base+'ru/extensions/')
  assert.equal(await js("document.documentElement.dataset.mode"),'dark')
  await toggleTheme()
  await win.loadURL(base+'ja/extensions/')
  assert.equal(await js("document.documentElement.dataset.mode"),'light')
  await win.loadURL(base+'ru/updates/')
  assert.equal(await js("document.querySelector('article').id"),'v2.21')
  assert.equal(await js("document.querySelectorAll('article:first-of-type .feature-shots figure').length"),10)
  await toggleTheme()
  await new Promise(ok=>setTimeout(ok,450))
  assert.equal(await js("document.documentElement.dataset.mode"),'dark')
  assert.deepEqual(errors,[])
  win.destroy()
  server.close()
  console.log('PASS community pages, 3 locales, 8 widths, both themes, persisted choice, demo, validation and JSON download')
}
setTimeout(()=>app.exit(2),150000)
app.whenReady().then(run).then(()=>app.exit(0),e=>{console.error(e);app.exit(1)})
