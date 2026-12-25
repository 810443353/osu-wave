// Optional UI test. Run with Electron from the project root.
// Uses a temporary profile, muted audio and no Discord. --artist-online,
// --sleeves-online and --gallery-online opt into public osu! content with a synthetic library.
// --room-online uses PeerJS. Add --relay-only to test the hosted WSS route.
const {app,BrowserWindow,session,ipcMain}=require('electron')
// A test runner may disappear while Electron is still logging. Fail the
// headless check instead of opening a desktop exception dialog on EPIPE.
for(const stream of [process.stdout,process.stderr])stream.on('error',()=>app.exit(1))
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const temp=fs.mkdtempSync(path.join(app.getPath('temp'),'wave-ui-'))
app.setPath('userData',temp)
app.disableHardwareAcceleration()
if(process.argv.includes('--custom-turn'))app.commandLine.appendSwitch('allow-loopback-in-peer-connection')
const fresh=process.argv.includes('--first-library')
const recordingsOnly=process.argv.includes('--recordings')
const upgrade=process.argv.includes('--upgrade')
const modes=process.argv.includes('--modes')
const artistsOnly=process.argv.includes('--artists')
const skinTest=process.argv.includes('--skins')
const tempoTest=process.argv.includes('--tempos')
const benchCache=process.argv.includes('--bench-cache')
const benchScan=process.argv.includes('--bench-scan')
const benchmark=benchCache||benchScan||process.argv.includes('--bench-demo')
const local=benchScan||fresh||recordingsOnly||upgrade||modes||artistsOnly||skinTest||tempoTest||process.argv.includes('--local-library')
if(benchmark&&local&&!benchScan||benchScan&&benchCache)throw Error('Use one benchmark at a time')
const tour=process.argv.includes('--guide')
const screenshots=process.argv.includes('--release-screens')
const pitchTest=process.argv.includes('--pitch')
const lyricsTest=process.argv.some(arg=>['--preview47','--preview48','--preview52'].includes(arg))&&!local&&!tour&&!screenshots
if(pitchTest&&(local||tour||screenshots))throw Error('Pitch test requires an isolated fixture')
if(screenshots&&(local||tour||process.argv.some(arg=>arg.endsWith('-online'))))throw Error('Release captures require an offline demo profile')
const online=process.argv.includes('--artist-online')&&!local&&!tour
const coversOnline=process.argv.includes('--sleeves-online')&&!local&&!tour&&!screenshots
const roomTest=process.argv.some(arg=>['--room-online','--room-local'].includes(arg))&&!local&&!tour&&!screenshots
const galleryOnline=process.argv.includes('--gallery-online')&&!local&&!tour
const lastTest=process.argv.includes('--lastfm-test')&&!local&&!tour
const resources=process.platform==='darwin'?'osu!wave.app/Contents/Resources':'resources'
const source=path.resolve(process.argv.includes('--packed')?'dist/osu-wave/'+resources+'/app/src':'src')
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
function demo(){
  const rate=8000,bytes=rate*30
  const file=Buffer.alloc(44+bytes,128)
  file.write('RIFF',0);file.writeUInt32LE(bytes+36,4);file.write('WAVEfmt ',8)
  file.writeUInt32LE(16,16);file.writeUInt16LE(1,20);file.writeUInt16LE(1,22)
  file.writeUInt32LE(rate,24);file.writeUInt32LE(rate,28)
  file.writeUInt16LE(1,32);file.writeUInt16LE(8,34);file.write('data',36);file.writeUInt32LE(bytes,40)
  const url=path.join(temp,'test.wav')
  fs.writeFileSync(url,file)
  return Array.from({length:8500},(_,i)=>({source:'lazer',audio:pathToFileURL(url).href+'#'+i,
    title:'Song '+i,artist:'Test',mapId:i+1,setId:i+1,added:9000-i}))
}
async function run(){
  const started=performance.now()
  const backups=require(path.join(source,'backup.cjs'))
  const legacy=upgrade&&await backups.readBackup(path.join(app.getPath('appData'),'beatloop'))
  const cache=local&&!fresh&&JSON.parse(fs.readFileSync(path.join(app.getPath('appData'),'beatloop','library-v1.json'),'utf8'))
  let scanned,lazerSkins=[]
  if(local){
    const library=require(path.join(source,'library.cjs'))(()=>{},undefined,()=>()=>{})
    const folders=fresh?await require(path.join(source,'sources.cjs')).findGameFolders({
      appData:app.getPath('appData'),home:app.getPath('home')
    },[]):null
    scanned=await library.refresh(fresh?folders.map(s=>s.root):cache.roots,false)
    if(cache)lazerSkins=library.skins()
    if(tempoTest){
      const file=path.join(temp,'bpm-test.json')
      app.on('will-quit',()=>{for(const output of [file,file+'.tmp'])if(fs.existsSync(output))fs.unlinkSync(output)})
      ipcMain.handle('tempo-batch',(_,action)=>library.tempoBatch(action,file))
    }
    else library.close()
    assert.equal(scanned.errors.length,0)
  }
  if(benchCache){
    const saved=JSON.parse(fs.readFileSync(path.join(app.getPath('appData'),'beatloop','library-v1.json'),'utf8'))
    scanned={tracks:saved.tracks.flat(),collections:saved.collections?.flat()||[]}
  }
  const tracks=local||benchCache?scanned.tracks.map(require(path.join(source,'media-index.cjs')).visible):demo()
  const prepared=performance.now()
  if(screenshots||lyricsTest||coversOnline)require('./screens.cjs').prepare(tracks,temp)
  if(pitchTest){
    require('./screens.cjs').prepare(tracks,temp)
    const name=path.join(temp,'test.wav'),wave=fs.readFileSync(name)
    for(let n=0;n<wave.length-44;n++)wave[n+44]=128+Math.round(36*Math.sin(2*Math.PI*440*n/8000))
    fs.writeFileSync(name,wave)
  }
  if(pitchTest)require('./hit-ui.cjs').fixture(tracks,temp)
  if(lyricsTest)require('./hit-ui.cjs').fixture([tracks[0]],temp)
  if(local&&!benchmark&&!fresh&&!recordingsOnly&&!upgrade&&!modes&&!artistsOnly&&!skinTest&&!tempoTest){
    const read=require(path.join(source,'hitsounds.cjs')).load
    for(const source of ['stable','lazer']){
      const candidates=scanned.tracks.filter(t=>t.source===source&&(source!=='lazer'||t.sampleIndex||t.samples?.length))
      let found=0
      for(const row of candidates.slice(0,40)){
        const result=await read(row,0).catch(()=>null)
        const hits=result?.sounds.filter(s=>s.url).length||0
        if(hits){
          console.log('Local custom samples',source,hits,'events',result.events.length)
          if(++found>=2)break
        }
      }
    }
  }
  if(!local&&!benchmark&&!screenshots&&!pitchTest&&!lyricsTest){
    tracks[0].titleUnicode='星'
    tracks[0].artistUnicode='夢'
    tracks[0].charts=[{mode:0,name:'Easy',stars:1,bpm:120,genre:['Rock'],lang:['English']},
      {mode:3,name:'Extra',stars:6,bpm:160,genre:['Metal'],lang:['日本語']}]
  }
  if(local&&!benchmark&&!fresh&&!upgrade&&!modes&&!artistsOnly&&!skinTest&&!tempoTest){
    const titles=['absolute','down','The World Stands Frozen','A Capriccio in Blue','Industrial Nation','Humble Mumble','Stark Raving Mad','Odyssi-S']
    for(const t of tracks){
      const n=titles.findIndex(name=>t.title.startsWith(name))
      if(n>=0)t.added=1e14-n
    }
  }
  const scannedAt=Date.now()
  const sourceInfo=[{root:'osu!/Songs',type:'stable',tracks:50,maps:182,scanned:scannedAt},
    {root:'osu',type:'lazer',tracks:8450,maps:30000,scanned:scannedAt}]
  const candidate={root:'Games/osu!/Songs',type:'stable'}
  let attached=false
  ipcMain.handle('find-sources',()=>attached?[]:[candidate])
  let empty=tour,unavailable
  ipcMain.handle('first-run',()=>tour||fresh)
  ipcMain.handle('library',(event,action,previous)=>{
    const {transport}=require(path.join(source,'media-index.cjs'))
    const send=result=>transport?transport(result,previous):result
    if(fresh)return action==='cache'?undefined:send({...scanned,tracks})
    if(action==='add')empty=false
    if(action?.connect===candidate.root)attached=true
    if(action?.disconnect===candidate.root)attached=false
    const info=sourceInfo.slice()
    if(attached)info.unshift({...candidate,scanned:scannedAt,tracks:13,problem:'missing',details:['ENOENT']})
    const available=roomTest&&event.sender!==wc?tracks.filter(t=>t.setId!==2):unavailable?tracks.filter(t=>!t.audio.startsWith(unavailable)):tracks
    return send({tracks:empty?[]:available,offlineRoots:unavailable?[unavailable]:[],
      sourceInfo:empty?[]:info,roots:[],collections:scanned?.collections||[],errors:[]})
  })
  let registered={}
  const presence=[]
  ipcMain.on('discord',(_,track)=>presence.push(track))
  ipcMain.handle('mini-support',()=>({alpha:process.platform!=='linux',position:true,pass:true,fullscreen:process.platform==='win32'}))
  ipcMain.handle('mini-pass',()=>false)
  ipcMain.handle('setup',(_,lang,bindings)=>{
    registered=bindings
    return Object.keys(bindings).filter(id=>bindings[id]==='F22')
  })
  ipcMain.handle('backup-v2',(_event,data)=>{
    if(upgrade){
      if(Object.keys(data).length)assert.ok(require('node:util').isDeepStrictEqual(legacy.settings,data))
    }else backups.saveBackup(temp,data,['Songs'])
    return true
  })
  const textData={version:'original',delay:0,files:{original:'[00:00.00]Intro\n[00:05.00]Verse\n[00:10.00]Chorus\n[00:15.00]Bridge\n[00:20.00]Outro',
    russian:'Вступление\nКуплет\nПрипев\nПереход\nФинал'}}
  const lyricsFixture=lyricsTest&&require('./lyrics-ui.cjs').fixture(source,temp)
  ipcMain.handle('translate-title',(_,url,from,to)=>lyricsTest&&url.startsWith('file:')&&from==='日本語'&&to==='ru'?'Перевод для проверки':null)
  ipcMain.handle('lyrics',(_,url,action,prefs)=>{
    if(lyricsTest)return lyricsFixture.act(url,action,prefs)
    if(action==='prefs')Object.assign(textData,prefs)
    return textData
  })
  let loginPrefs={supported:true,enabled:false,view:'full'}
  ipcMain.handle('startup',(_,enabled,view)=>{
    if(typeof enabled==='boolean')loginPrefs={...loginPrefs,enabled,view}
    return loginPrefs
  })
  let exported,rollback
  ipcMain.handle('transfer',(_,action,payload)=>{
    if(action==='has')return !!rollback
    if(action==='hasLegacy')return !!legacy||fs.existsSync(path.join(temp,'before-v2.json'))
    if(action==='legacy')return legacy||backups.readBackup(temp)
    if(action==='export'){exported=payload;return {saved:true}}
    if(action==='backup'){rollback=payload;return {saved:true}}
    return {data:action==='restore'?rollback:exported}
  })
  let hitsRead=0,hitSkins=new Map()
  // This UI harness has no companion server and never opens a pairing session.
  ipcMain.handle('wave-connect',async()=>false)
  ipcMain.handle('hit-skins',async()=>{
    if(cache)hitSkins=await require(path.join(source,'hitsounds.cjs')).installed(cache.roots,lazerSkins)
    return [...hitSkins.keys()]
  })
  ipcMain.handle('hit-objects',async(_,url,index,skin,skinOnly)=>{
    hitsRead++
    if(!local&&!pitchTest&&!lyricsTest)return
    const record=(local?scanned.tracks:tracks).find(t=>t.audio===url)
    const result=await require(path.join(source,'hitsounds.cjs')).load(record,index,hitSkins.get(skin),skinOnly)
    console.log('Beatmap hits',record?.source,index,result?.events.length,result?.sounds.filter(s=>s.url).length)
    return result
  })
  let mockStory=false
  let mockRelease,checks=0,finishInstall
  const actions=[]
  const alerts=[]
  ipcMain.handle('updates',(_,action,revision)=>{
    if(!mockRelease)return null
    if(action==='check'){checks++;return mockRelease}
    if(action==='notify'){alerts.push(revision);return true}
    if(action==='install'){
      actions.push(revision)
      return new Promise(resolve=>{finishInstall=resolve})
    }
    if(action==='cancel'){actions.push(action);finishInstall('cancelled')}
  })
  ipcMain.handle('identity',(event,action)=>{
    if(roomTest&&action==='info'){
      const host=event.sender===wc
      return {account:{id:host?21:22,username:host?'HostTest':'GuestTest',favorites:[],played:[],updated:Date.now()}}
    }
    return (screenshots||tour)&&action==='site'?{account:{
      id:12,username:'Aster',avatar:screenshots?'https://a.ppy.sh/12':null,favorites:[],played:[],updated:Date.now()
    }}:null
  })
  const fm=require(path.join(source,'lastfm.cjs')).create({
    env:{},sharedAccess:lastTest,
    dir:temp,storage:{isEncryptionAvailable:()=>false},open:()=>{},
    request:async(url,options)=>{
      if(url==='https://connect.osuwave.app/api/wave'){
        const {method}=JSON.parse(options.body)
        return Response.json(method==='auth.getToken'?{client:'a'.repeat(32),token:'c'.repeat(32),grant:'y'.repeat(75)}:
          {session:{name:'demo',key:'test-session'}})
      }
      return Response.json(url.includes('auth.getToken')?{token:'temporary'}:{session:{name:'demo',key:'test-session'}})
    }
  })
  ipcMain.handle('lastfm',(_,action,value)=>fm?fm.handle(action,value):null)
  ipcMain.handle('story',(_,url,load)=>!mockStory?null:!load?true:{
    text:'[Events]\nSprite,Foreground,Centre,"art.png",320,240\n F,0,0,30000,0,1',
    urls:{'art.png':pathToFileURL(path.resolve('docs/favicon.png')).href}
  })
  const share=require(path.join(source,'share.cjs'))
  ipcMain.handle('catalogue',()=>require(path.join(source,'owc.json')).rows)
  ipcMain.handle('gallery',(_,action,g,i)=>{
    const gallery=require(path.join(source,'gallery.cjs'))
    return action==='list'?gallery.catalog:!!gallery.link(action,g,i)
  })
  ipcMain.handle('artist-data',(_,action,name)=>{
    if(action==='popular')return require(path.join(source,'popular.json'))
    if(action==='directory')return require(path.join(source,'featured.json'))
    if(action==='songs'){
      if(online&&['xi','Camellia'].includes(name))return require(path.join(source,'artist-links.cjs')).songs(name)
      if(name==='nuphory')return [1,2].map(n=>({title:'Album '+n,songs:[{artist:name,artistId:587,
        title:'Song '+n,featureId:300+n,audio:'https://assets.ppy.sh/artists/587/Songs/'+n+'.mp3'}]}))
      return []
    }
    if(action==='links')return require(path.join(source,'artist-links.cjs')).resources(name)
    return false
  })
  let copied,playlist
  ipcMain.handle('copy-map',(_,id)=>!!(copied=share.link(id)))
  ipcMain.handle('playlist-file',(_,action,data)=>{
    if(action==='import')return playlist&&share.decode(playlist)
    playlist=share.encode(data)
    return {saved:true}
  })
  const cursors=require(path.join(source,'skin-cursor.cjs'))
  const skins=cache?await cursors.installedCursors(cache.roots,lazerSkins):[]
  ipcMain.handle('list-cursors',()=>cursors.labels(skins))
  const cursorCheck=require(path.join(source,'system-cursor.cjs')).create(require('electron').nativeImage,true)
  ipcMain.handle('system-cursor',(_,action,value)=>cursorCheck.handle(action,value))
  ipcMain.handle('pick-cursor',(_,index)=>index===undefined?cursors.readCursor(path.resolve('docs/favicon.png')):
    cursors.readInstalled(skins[index]).catch(()=>({error:true})))
  const profile=upgrade?session.fromPartition('upgrade'):session.defaultSession
  profile.webRequest.onBeforeRequest({urls:['https://*/*','http://*/*']},(req,done)=>{
    if(coversOnline&&req.resourceType==='image'&&/^https:\/\/assets\.ppy\.sh\/beatmaps\/\d+\/covers\/cover\.jpg$/.test(req.url))return done({})
    if(galleryOnline&&req.resourceType==='image'&&['contests/297/','contests/5/entries/','media/yuzu/','media/mocha/']
      .some(prefix=>req.url.startsWith('https://assets.ppy.sh/'+prefix)))return done({})
    done({cancel:!(online&&req.method==='GET'&&[727,31].some(id=>req.url.startsWith('https://assets.ppy.sh/artists/'+id+'/')))})
  })
  const win=new BrowserWindow({width:1160,height:760,frame:false,show:false,
    webPreferences:{session:profile,sandbox:true,backgroundThrottling:false,preload:path.join(source,'preload.cjs')}})
  const wc=win.webContents
  wc.setAudioMuted(true)
  const errors=[]
  wc.on('console-message',entry=>{
    if(entry.level==='error'){errors.push(entry.message);console.error(entry.message)}
  })
  const js=code=>wc.executeJavaScript(code,true)
  const albums="$('artistChoices').querySelector('[data-section=albums]').click()"
  const openAlbum=i=>albums+";document.querySelector('[data-album=album"+i+"]').click()"
  const shelfNames="Array.from(document.querySelectorAll('.performerTile'),t=>t.title)"
  async function until(code){
    for(let i=0;i<(online||coversOnline||galleryOnline?360:80);i++){
      if(await js(code))return
      await delay(80)
    }
    throw Error('Timed out waiting for '+code+' · '+await js("$('toast').textContent"))
  }
  async function capture(name){
    const preview45=process.argv.includes('--preview45')&&name.startsWith('45-')&&!process.env.CI
    if(!preview45&&!local&&!online&&!coversOnline&&!galleryOnline&&!lastTest&&(!tour||process.env.CI)&&!(lyricsTest&&!process.env.CI))return
    if(process.argv.includes('--preview51')&&!name.startsWith('51-'))return
    if(process.argv.includes('--preview52')&&!name.startsWith('52-'))return
    // Hidden test windows may receive only one compositor tick per second.
    if(/^(51|52)-/.test(name))await js("document.getAnimations().forEach(a=>{if(Number.isFinite(a.effect.getTiming().iterations))a.finish()})")
    fs.mkdirSync(path.resolve('Архив'),{recursive:true})
    await wc.capturePage()
    await delay(name.startsWith('52-')?1800:800)
    fs.writeFileSync(path.resolve('Архив','osu-wave-v2-'+name+'.png'),(await wc.capturePage()).toPNG())
  }
  async function load(){
    await win.loadFile(path.join(source,'index.html'))
    await until("typeof current!=='undefined'&&!busy&&audio.readyState>=1&&rows.children.length>0")
  }
  if(process.argv.includes('--discover')){
    const {normalizeSet}=require(path.join(source,'online-search.cjs'))
    const items=[1,9001].map(id=>normalizeSet({id,title:'Demo',artist:'Test',creator:'Mapper',
      ranked:1,bpm:160,beatmaps:[{mode_int:0,difficulty_rating:5,total_length:120}]}))
    ipcMain.handle('online-search',()=>({items,amount:24,offset:0,hasMore:false}))
    ipcMain.handle('online-download',(_,setId)=>{
      tracks.push({...tracks[1],setId,mapId:setId,audio:tracks[1].audio.split('#')[0]+'#'+setId})
      setTimeout(()=>wc.send('action','sync'),100)
      return {ok:true,state:'added',setId}
    })
    ipcMain.handle('import-osz-direct',()=>({ok:true,results:[{setId:1}]}))
    win.setContentSize(820,640)
    await load()
    await js("document.querySelector('[data-page=discover]').click()")
    await until("document.querySelectorAll('.discoverCard').length===2")
    for(const lang of ['ru','ja','en','zh']){
      await js("$('lang').value='"+lang+"';$('lang').onchange()")
      assert.ok(await js("$('discoverPane').scrollWidth<=$('discoverPane').clientWidth&&$('landing').hidden&&$('list').hidden"))
    }
    assert.ok(await js("document.querySelector('.discoverCard').textContent.includes('已在曲库')"))
    await js("document.querySelector('.discoverCard:last-child .pink').click()")
    await until("current?.setId===9001&&!audio.paused")
    await js("document.querySelector('#discoverPane .discoverBar button:last-child').click()")
    await until("current?.setId===1&&!audio.paused")
    await js("document.querySelector('nav button').click()")
    assert.ok(await js("$('discoverPane').hidden&&!$('list').hidden"))
    assert.deepEqual(errors,[])
    console.log('PASS discover: narrow layout, languages, sync playback, existing import and navigation')
    return
  }
  if(benchmark){
    await require('./performance.cjs')({app,js,win,load,delay,started,prepared,
      source:benchScan?'scan':benchCache?'cache':'demo',count:tracks.length})
    assert.equal(errors.length,0)
    return
  }
  if(coversOnline){
    await load()
    await js("$('lang').value='ru';$('lang').onchange();shelf.navigate('playlists')")
    await until("document.querySelectorAll('.performerDisc').length===8")
    try{
      await until("Array.from(document.querySelectorAll('.performerDisc')).every(el=>el.querySelector('img')?.naturalWidth>0)")
    }finally{
      console.log('Beatmap artwork',await js("Array.from(document.querySelectorAll('.performerTile'),el=>[el.title,el.querySelector('img')?.naturalWidth])"))
    }
    await capture('51-shelf')
    assert.deepEqual(errors,[])
    return
  }
  if(lyricsTest){
    const links=[]
    ipcMain.on('window',(_,command)=>links.push(command))
    await load()
    if(process.argv.includes('--preview52')){
      await require('./lyrics-ui.cjs').timeline({js,until,capture,wc,win})
      assert.deepEqual(errors,[])
      return
    }
    if(process.argv.includes('--force-prefers-reduced-motion')){
      assert.ok(await js("matchMedia('(prefers-reduced-motion: reduce)').matches&&!$('animations').disabled&&!$('animations').checked"))
    }
    await require('./lyrics-ui.cjs').check({js,until,delay,capture,lyricsFixture,wc,win})
    await js("$('profileMenu').click();$('osuHome').click();document.querySelector('[data-win=osu]').click()")
    await delay(120)
    assert.deepEqual(links.filter(cmd=>cmd==='osu'),['osu','osu'])
    await load()
    assert.ok(await js("$('animations').checked&&!document.documentElement.classList.contains('still')"))
    const mapRequests=[]
    ipcMain.handle('map',(_,action,id)=>{mapRequests.push([action,id]);return true})
    await js("shelf.navigate('owc')")
    await js("document.querySelector('.edition').click()")
    await until("!!document.querySelector('.poolRow [data-shape=site]')")
    assert.ok(await js("!$('importMap')&&!document.querySelector('.poolRow [data-shape=import]')"))
    const id=await js("document.querySelector('.poolRow').track.pool.mapId")
    await js("document.querySelector('.poolRow [data-shape=site]').closest('button').click()")
    await delay(100)
    assert.deepEqual(mapRequests,[['site',id]])
    console.log('PASS · desktop OWC opens the game page without local map downloads')
    assert.deepEqual(errors,[])
    return
  }
  if(roomTest){
    const mapRequests=[]
    ipcMain.handle('map',(_,action,id)=>{mapRequests.push([action,id]);return true})
    const digests=require(path.join(source,'room-file.cjs')).create(()=>new Set([...tracks.map(t=>t.audio),...mirror.saved.keys()]))
    ipcMain.handle('room-hash',(_,url)=>digests(url))
    let attempts=0
    const fixture=path.join(temp,'map.osz')
    require('../mobile/export-audio.cjs').writeZip(fixture,[['track.wav',fs.readFileSync(path.join(temp,'test.wav'))],
      ['chart.osu',Buffer.from('AudioFilename: track.wav\nBeatmapSetID:9001\nBeatmapID:9001\nTitle:Guest song\nArtist:Test')]])
    const mirror=require(path.join(source,'room-mirror.cjs')).create(path.join(temp,'RoomAudio'),async()=>new Response(fs.readFileSync(fixture)))
    ipcMain.handle('room-fetch',(_,song,hash)=>song.setId===9001||song.setId===2&&++attempts>1?mirror.fetch(song,hash):undefined)
    ipcMain.on('room-cancel',()=>mirror.cancel())
    return require('./room-ui.cjs')({load,source,js,wc,delay,errors,presence,mapRequests})
  }
  if(pitchTest||modes){
    await load()
    if(pitchTest)await require('./pitch-ui.cjs')({wc,js,until,delay,load})
    await require('./hit-ui.cjs').check({js,until,delay,source,tracks:local?scanned.tracks:tracks,local})
    assert.deepEqual(errors,[])
    return
  }
  if(screenshots){
    await load()
    if(process.argv.includes('--dialogs')){
      mockRelease={status:'available',installable:true,revision:'r1',tag:'v2.1',notes:{en:['Offline notification test']}}
      const autoCheck=async()=>{
        const n=checks
        await js("if($('autoUpdates').checked)$('autoUpdates').click();$('autoUpdates').click()")
        for(let i=0;i<80&&checks===n;i++)await delay(50)
        assert.ok(checks>n)
        await until("!$('checkUpdate').disabled")
        await delay(80)
      }
      await js("$('checkUpdate').click()")
      await until("!$('updateNotice').hidden")
      await js("$('reviewUpdate').click()")
      await until("$('preferences').open&&!$('releaseDetails').hidden&&$('openRelease').textContent===tr('Обновить')")
      await js("$('openRelease').click()")
      await until("$('checkUpdate').disabled&&$('openRelease').textContent===tr('Отмена')")
      await js("$('openRelease').click()")
      await until("!$('checkUpdate').disabled&&$('openRelease').textContent===tr('Обновить')")
      assert.deepEqual(actions,['r1','cancel'])
      await js("$('preferences').close()")
      assert.deepEqual(alerts,[])
      await autoCheck()
      await until("localStorage.lastUpdateAlert==='r1'")
      await autoCheck()
      mockRelease.revision='r2'
      await js("$('updateAlerts').click()")
      await autoCheck()
      await js("$('dismissUpdate').click();$('updateAlerts').click()")
      await autoCheck()
      assert.ok(await js("$('updateNotice').hidden"))
      assert.deepEqual(alerts,['r1'])
      mockRelease.revision='r3'
      await autoCheck()
      await until("localStorage.lastUpdateAlert==='r3'")
      assert.deepEqual(alerts,['r1','r3'])
      await js("$('dismissUpdate').click();$('autoUpdates').click()")
      assert.ok(await js("$('updateAlerts').disabled"))
      console.log('PASS · desktop update notifications, manual check, deduplication, dismiss and opt-out')
    }
    await require('./screens.cjs').capture({win,wc,js,until,delay})
    assert.deepEqual(errors,[])
    return
  }
  if(upgrade){
    // Keep the entire opt-in check in memory. Report counts only, never
    // store the actual user's settings in the temp directory or screenshots.
    await load()
    await js("restoringData=true;localStorage.clear();Object.assign(localStorage,"+JSON.stringify(legacy.settings)+");void 0")
    await load()
    await until("localStorage.waveBackupV2==='1'&&audio.paused")
    for(const key of ['playlists','listening','designs','design','lang','volume','keys']){
      if(legacy.settings[key]!==undefined)assert.ok(await js('localStorage.'+key)===legacy.settings[key],'Changed on upgrade: '+key)
    }
    // A legacy heart could point at an entire set. Verify a one-to-one
    // migration with the same set IDs and an exact match for all other keys.
    const hearts=async()=>JSON.parse(await js("localStorage.favorites||'[]'"))
    // Files without a published difficulty ID are stored by path, not map ID.
    const sets=new Map(tracks.filter(t=>t.setId&&!t.mapId).map(t=>[t.audio,'set:'+t.setId]))
    const ids=list=>list.map(k=>sets.get(k)||String(k).replace(/^map:(\d+):\d+$/,'set:$1')).sort()
    const original=JSON.parse(legacy.settings.favorites||'[]'),converted=await hearts()
    assert.ok(JSON.stringify(ids(original))===JSON.stringify(ids(converted)),'Lost or added favorites during migration')
    const counts="(()=>{const lists=JSON.parse(localStorage.playlists||'[]');return [lists.length,lists.reduce((n,p)=>n+p.songs.length,0),JSON.parse(localStorage.favorites||'[]').length,Object.keys(JSON.parse(localStorage.listening||'{}').tracks||{}).length]})()"
    const before=await js(counts)
    await js("$('transferOpen').click()")
    await until("!$('dataLegacy').hidden")
    await js("$('dataLegacy').click()")
    await until("!$('dataReview').hidden&&!$('dataSource').hidden")
    assert.ok(await js("$('dataMode').value==='merge'"))
    const missing=await js("$('dataCounts').lastChild.lastChild.textContent")
    const applied=new Promise(resolve=>wc.once('did-finish-load',resolve))
    await js("$('dataApply').click()")
    await applied
    await until("!busy&&current&&audio.paused")
    assert.deepEqual(await js(counts),before)
    assert.ok(JSON.stringify(ids(await hearts()))===JSON.stringify(ids(converted)),'Changed favorite sets after merge')
    const saved=new Set(await hearts())
    assert.ok(converted.every(id=>!String(id).startsWith('map:')||saved.has(id)),'Switched recording on merge')
    assert.ok(rollback&&!/file:|discordPresence|waveOutput|osuProfile|userData/.test(rollback))
    assert.equal(errors.length,0)
    console.log('PASS · offline pre-v2 update and merge. Lists, entries, likes, statistics:',before,'missing:',missing)
    return
  }
  if(lastTest){
    await load()
    await until("!$('lastButton').hidden")
    await js("$('lang').value='ru';$('lang').onchange();$('preferences').showModal();$('lastButton').click()")
    await until("$('lastSetup').hidden&&!$('lastService').hidden&&!$('lastPersonal').checked")
    await capture('49-lastfm')
    await js("$('lastAction').click()")
    await until("!$('lastCancel').hidden")
    await js("window.dispatchEvent(new Event('focus'))")
    await until("!$('lastOptions').hidden&&$('lastState').textContent.includes('demo')")
    assert.ok(await js("!$('lastSave').checked&&!$('lastLive').checked&&$('lastMethod').hidden"))
    await js("$('lastAction').click()")
    await until("!$('lastMethod').hidden")
    await js("$('lastPersonal').click()")
    await until("!$('lastSetup').hidden")
    await capture('49-personal')
    await js("$('lastAction').click()")
    await until("$('lastState').textContent.includes('API Key')")
    await js("$('lastKey').value='a'.repeat(32);$('lastSecret').value='b'.repeat(32);$('lastAction').click()")
    await until("!$('lastCancel').hidden")
    assert.ok(await js("!$('lastKey').value&&!$('lastSecret').value&&$('lastSetup').hidden"))
    await js("window.dispatchEvent(new Event('focus'))")
    await until("!$('lastOptions').hidden")
    assert.ok(await js("!$('lastSave').checked&&!$('lastLive').checked&&!$('lastDialog').textContent.includes('test-session')"))
    await js("$('lastSave').click()")
    await until("$('lastSave').checked")
    await capture('49-lastfm-test')
    await js("$('lastAction').click()")
    await until("$('lastOptions').hidden")
    console.log('PASS · simulated Last.fm linking, opt-in and disconnect')
    assert.deepEqual(errors,[])
    return
  }
  if(galleryOnline){
    await load()
    await js("$('profileMenu').click();$('openGallery').click()")
    await until("Array.from(document.querySelectorAll('#artRows img')).slice(0,12).every(i=>i.complete&&i.naturalWidth>0)&&document.querySelectorAll('#artRows img').length>12")
    await capture('gallery')
    await js("document.querySelector('.artGrid button').click()")
    await until("$('artFrame').firstChild?.complete&&$('artFrame').firstChild.naturalWidth>0")
    await capture('gallery-art')
    console.log('PASS · full image, author, controls',await js("[$('artFrame').firstChild.naturalWidth,$('artByline').innerText]"))
    for(const query of ['d o _ o b','Yuzu New Look','osu!taiko Mascot Design']){
      await js("$('artNavigation').firstElementChild.click();$('artSearch').value="+JSON.stringify(query)+";$('artSearch').oninput()")
      assert.equal(await js("document.querySelectorAll('.artGrid button').length"),1,query)
      await until("document.querySelector('.artGrid img')?.naturalWidth>0")
      await js("document.querySelector('.artGrid button').click()")
      await until("$('artFrame').firstChild?.naturalWidth>0")
      console.log('PASS · gallery credit',await js("[$('artFrame').firstChild.naturalWidth,$('artByline').innerText]"))
    }
    assert.deepEqual(errors,[])
    return
  }
  if(online){
    await load()
    await js("shelf.navigate('Все','Camellia');$('artistResult').click()")
    await until("!!document.querySelector('#artistChoices [data-section=online]')")
    await js(albums+";$('landing').querySelector('.performerHeading button').click()")
    await until("document.querySelectorAll('.albumTile[data-online]').length>4")
    const sleeves=await js("Array.from(document.querySelectorAll('.albumTile'),b=>[b.title.split(' · ')[0],!!b.dataset.online])")
    assert.deepEqual(sleeves.filter(([name])=>/^PLANET(__|\/\/)SHAPER$/.test(name)),[['PLANET//SHAPER',true]])
    console.log('PASS · Camellia album tiles including singles',sleeves.length)
    await capture('45-camellia-online')
    await js("shelf.navigate('Все','xi')")
    await js("$('artistResult').click()")
    await until("!!document.querySelector('#artistChoices [data-section=online]')")
    await js(albums)
    assert.ok(await js("$('landing').querySelector('.performerHeading button').title===tr('Получить список альбомов и превью с osu!')"))
    await js("$('landing').querySelector('.performerHeading button').click()")
    await until("!!document.querySelector('[data-online=official0]')")
    const total=await js("document.querySelectorAll('.albumTile').length")
    assert.equal(await js("Array.from(document.querySelectorAll('.albumTile')).filter(b=>b.title.startsWith('World Fragments ·')).length"),1)
    await capture('official-albums')
    await js("document.querySelector('[data-online=official0]').click()")
    if(await js("!$('albumEdition').hidden")){
      await js("$('albumEdition').value='maps';$('albumEdition').onchange()")
      assert.ok(await js("visible.length&&visible.every(t=>t.albumNumber>0)"))
      await js("$('albumEdition').value='online';$('albumEdition').onchange()")
    }
    await js("rows.firstElementChild.click()")
    await until("current.featureId>0&&audio.currentTime>.25&&!audio.paused")
    console.log('PASS · albums',total,'muted official artist preview',await js("[current.artist,current.title,audio.duration]"))
    await capture('official-songs')
    await js("audio.pause();$('saveMix').click();$('nameList').querySelector('form').requestSubmit()")
    assert.ok(await js("shelf.personal()&&visible.length>1&&visible[0].featureId===current.featureId"))
    assert.deepEqual(errors,[])
    return
  }
  if(fresh){
    await load()
    await until("!$('guideStrip').hidden&&!!rows.querySelector('.guideTarget')")
    assert.equal(await js("$('guideProgress').textContent"),'1 / 2')
    assert.ok(await js("language()==='en'&&!document.querySelector('dialog[open]')&&audio.paused&&!localStorage.playlists"))
    assert.ok(await js("speed==='nm'&&audio.playbackRate===1&&!localStorage.outputDevice&&$('volume').value==='40'"))
    assert.ok(await js("!$('discord').checked&&!$('normalize').checked&&!$('enableAB').checked&&!$('eqEnabled').checked&&+$('fadeTime').value===0"))
    await capture('first-library')
    await js("rows.firstElementChild.click()")
    await until("!audio.paused&&audio.currentTime>0&&$('saveTrack').classList.contains('guideTarget')")
    await js("$('guideSkip').click()")
    assert.ok(await js("!audio.paused&&$('guideStrip').hidden&&!document.querySelector('dialog[open]')"))
    assert.equal(presence.length,0)
    console.log('PASS · automatic discovery to one-click playback, no configuration, no sign-in',scanned.sourceInfo.map(s=>[s.type,s.tracks,s.maps]),await js("all.length"))
    assert.deepEqual(errors,[])
    return
  }
  if(tour){
    const open=()=>win.loadFile(path.join(source,'index.html'))
    const replay="$('appearance').click();$('helpOpen').click();$('guideReplay').click()"
    await open()
    await until("!busy&&!$('guideStrip').hidden&&!!list.querySelector('.guideTarget')")
    assert.equal(await js("$('guideProgress').textContent"),'1 / 3')
    await capture('guide-empty')
    await js("$('guideSkip').click()")
    await open()
    await until("!busy&&!!list.querySelector('button.pink')")
    assert.ok(await js("$('guideStrip').hidden&&localStorage.waveGuide==='skipped'&&!localStorage.playlists"))
    await js("$('appearance').click();$('helpOpen').click()")
    for(const [lang,marker] of [['ru','независимый'],['ja','非公式'],['en','independent']]){
      await js("setLanguage('"+lang+"')")
      assert.ok(await js("$('projectIntro').innerText.includes('"+marker+"')&&$('projectRights').textContent.includes('MIT')&&$('projectRights').textContent.includes('.osuwave')"))
    }
    await js("setLanguage($('lang').value)")
    await capture('guide-help')
    await js("$('helpDiscord').click()")
    assert.ok(await js("!$('playerHelp').open&&document.activeElement===$('discord')"))
    await js("$('discordHelp').click()")
    assert.ok(await js("$('playerHelp').open&&$('discordInstructions').open&&!$('discord').checked"))
    await js("$('helpDiscord').click()")
    await js("$('helpOpen').click();$('helpUpdates').click()")
    assert.ok(await js("document.activeElement===$('autoUpdates')"))
    await js("$('helpOpen').click();$('helpPrivacy').click()")
    assert.ok(await js("$('privacy').open"))
    await js("$('privacy').close();$('helpLibrary').click()")
    assert.ok(await js("$('folders').open"))
    await js("$('folders').close();$('helpOpen').click();$('guideReplay').click();$('settings').click()")
    await until("$('folders').open&&$('add').classList.contains('guideTarget')")
    await js("$('add').click()")
    await until("!busy&&$('folders').querySelector('.exit.guideTarget')!==null")
    await capture('guide-sources')
    await js("$('folders').close()")
    await until("!!rows.querySelector('.guideTarget')")
    await capture('guide-track')
    await js("rows.firstChild.click()")
    await until("!audio.paused&&$('saveTrack').classList.contains('guideTarget')")
    await capture('guide-add')
    assert.equal(presence.length,0)
    await js("$('appearance').click();$('discord').click()")
    wc.send('action','discordState','offline')
    await until("$('discordStatus').dataset.state==='offline'")
    assert.ok(await js("$('discordStatus').textContent.includes('Open Discord')"))
    assert.equal(presence.at(-1)?.setId,1)
    assert.ok(!JSON.stringify(presence).includes('file:'))
    await capture('guide-connections')
    wc.send('action','discordState','connected')
    await until("$('discordStatus').dataset.state==='connected'")
    await js("audio.pause()")
    await until("$('discordStatus').dataset.state==='idle'")
    assert.equal(presence.at(-1),null)
    await js("$('discord').click();$('preferences').close()")
    assert.ok(await js("$('discordStatus').dataset.state==='off'"))
    await js("$('saveTrack').click()")
    await until("$('nameList').open&&$('listName').classList.contains('guideTarget')")
    await capture('guide-name')
    await js("$('nameList').close()")
    await until("$('saveTrack').classList.contains('guideTarget')")
    assert.ok(await js("!localStorage.playlists&&localStorage.waveGuide==='offered'"))
    await js("$('saveTrack').click();$('listName').value='First playlist';$('nameList').querySelector('form').requestSubmit()")
    assert.ok(await js("localStorage.waveGuide==='done'&&$('guideStrip').hidden&&JSON.parse(localStorage.playlists)[0].songs.length===1"))
    await load()
    assert.ok(await js("$('guideStrip').hidden&&!document.querySelector('.guideTarget')"))
    await js("$('profileMenu').click();$('openRoom').click();$('roomCreate').click()")
    assert.ok(await js("$('room').open&&$('roomEntry').hidden&&!$('roomLogin').hidden&&$('roomBadge').hidden&&!window.peerjs"))
    await js("$('roomSignIn').click()")
    await until("!$('roomEntry').hidden&&$('roomLogin').hidden")
    await js("$('roomInput').value='file:///invalid';$('roomJoin').requestSubmit()")
    assert.ok(await js("$('room').open&&$('roomStatus').textContent==='Check the room code'&&$('roomBadge').hidden&&!window.peerjs"))
    await js("$('roomClose').click()")
    await until("!$('room').open&&$('roomInput').value===''")
    console.log('PASS · room dialog stays offline until a valid invitation or explicit creation')
    await js(replay)
    assert.equal(await js("$('guideProgress').textContent"),'1 / 2')
    await js("rows.children[1].click()")
    await until("!audio.paused&&$('saveTrack').classList.contains('guideTarget')")
    await js("rows.children[1].querySelector('.playlistAction').click()")
    await until("$('chooseList').open&&!!$('myLists').querySelector('.guideTarget')")
    await js("$('myLists').querySelector('.guideTarget').click()")
    assert.ok(await js("localStorage.waveGuide==='done'&&$('guideStrip').hidden&&JSON.parse(localStorage.playlists)[0].songs.length===2"))
    win.setSize(820,550)
    await until("innerWidth<=820")
    await js("audio.pause();"+replay)
    assert.ok(await js("$('toast').hidden||$('toast').getBoundingClientRect().top>=$('guideStrip').getBoundingClientRect().bottom"))
    await js("$('toast').hidden=true")
    for(const lang of ['ru','ja','en']){
      await js("$('lang').value='"+lang+"';$('lang').onchange()")
      assert.ok(await js("$('guideTitle').textContent===tr('Выберите трек')&&!!rows.querySelector('.guideTarget')"))
      assert.ok(await js("$('guideStrip').scrollHeight<=$('guideStrip').clientHeight&&$('guideSkip').getBoundingClientRect().right<=innerWidth"))
      assert.ok(await js("document.querySelector('.tools').getBoundingClientRect().bottom<=innerHeight+1"))
      if(lang==='ru')await capture('guide-small')
    }
    await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))")
    assert.ok(await js("$('guideStrip').hidden&&!document.querySelector('.guideTarget')"))
    await js("shelf.navigate('playlists')")
    await js("document.querySelector('.playlistTile').click();$('playList').click()")
    await until("!audio.paused&&audio.readyState>=2&&lineup.remaining()===1")
    await js("audio.pause();audio.currentTime=12;$('repeat').click()")
    await until("!audio.seeking&&Math.abs(JSON.parse(localStorage.wavePosition).time-12)<.2")
    const [active,next,order]=await js("[current.audio,lineup.at(0).audio,localStorage.waveQueue]")
    unavailable=active
    await open()
    await until("!busy&&!current&&!$('resumeSource').hidden")
    assert.ok(await js("$('resumeTrack').textContent.startsWith('0:12 · Song')"))
    assert.ok(await js("audio.paused&&!audio.src&&!lineup.active()&&$('guideStrip').hidden"))
    assert.ok(await js("$('resumeSkip').getBoundingClientRect().right<=innerWidth&&$('list').clientHeight>60"))
    await js("$('resumeRetry').click()")
    await until("!busy&&!current&&!$('resumeSource').hidden")
    assert.equal(await js("localStorage.waveQueue"),order)
    win.setSize(1160,760)
    await until("innerWidth===1160")
    await capture('reconnect')
    unavailable=undefined
    await js("$('resumeRetry').click()")
    await until("!busy&&current&&audio.paused&&!audio.seeking&&Math.abs(audio.currentTime-12)<.2")
    assert.deepEqual(await js("[current.audio,lineup.at(0).audio]"),[active,next])
    await js("$('queueToggle').click()")
    assert.ok(await js("audio.loop&&$('resumeSource').hidden&&$('queueOrigin').textContent.includes('First playlist')"))
    await capture('restored-queue')
    unavailable=active
    await js("load('auto')")
    await until("!busy&&!current&&!$('resumeSource').hidden&&!$('browsePane').hidden")
    await js("$('resumeSkip').click()")
    await until("current&&audio.readyState>=1&&audio.paused&&audio.currentTime===0")
    assert.equal(await js("current.audio"),next)
    unavailable=next.split('#')[0]
    await open()
    await until("!busy&&!current&&!$('resumeSource').hidden&&!all.length")
    unavailable=undefined
    await js("load('auto')")
    await until("!busy&&current&&audio.paused&&$('resumeSource').hidden")
    assert.equal(await js("current.audio"),next)
    // Older versions could quit on a network preview. Resume only local files.
    await js(`{
      const saved=JSON.parse(localStorage.waveQueue)
      saved.rows.unshift([99999,0,'https://b.ppy.sh/preview/99999.mp3','превью',0,0])
      delete saved.activeAudio
      delete saved.origin
      localStorage.waveQueue=JSON.stringify(saved)
    }`)
    await load()
    assert.equal(await js("audio.paused&&audio.src"),next)
    await js("$('query').focus();$('query').value='Song 7341';$('query').dispatchEvent(new Event('input'));rows.firstChild.click()")
    await until("!audio.paused&&current.title==='Song 7341'&&audio.readyState>=2")
    const playing=await js("[current.audio,localStorage.waveQueue]")
    const centered=`(() => {
      const row=rows.querySelector('.row.selected')
      return row&&music.sameTrack(row.track,current)&&Math.abs(row.offsetTop+rowHeight/2-list.scrollTop-list.clientHeight/2)<=1
    })()`
    await js("$('query').focus();$('query').value='';$('query').dispatchEvent(new Event('input'))")
    assert.ok(await js(centered))
    assert.ok(await js("document.activeElement===$('query')&&list.scrollTop>400000&&rows.children.length<25"))
    await js("list.scrollTop=0;viewport();audio.currentTime=5")
    await until("!audio.seeking&&audio.currentTime>=5")
    assert.equal(await js("list.scrollTop"),0)
    await js("$('queueToggle').click();$('locateTrack').click()")
    assert.ok(await js(centered))
    assert.ok(await js("$('queuePane').hidden&&!audio.paused&&audio.currentTime>=5&&$('locateTrack').title==='Show in library'"))
    assert.deepEqual(await js("[current.audio,localStorage.waveQueue]"),playing)
    await js("audio.pause();$('filterMode').value='3';$('filtersPane').oninput();$('locateTrack').click()")
    assert.ok(await js(centered))
    assert.ok(await js("audio.paused&&$('filterReset').hidden"))
    await js("$('toast').querySelector('button').click()")
    assert.ok(await js("!$('filterReset').hidden&&$('filterMode').value==='3'&&visible.length===1"))
    console.log('PASS · clearing search and locating a song deep in the library, filters undo, queue and playback unchanged')
    const bytes=fs.readFileSync(path.join(temp,'test.wav'))
    let seed=5
    for(let i=44;i<bytes.length;i++)bytes[i]=(seed=Math.imul(seed,1664525)+1013904223|0)>>>24
    for(let n=1;n<=3;n++){
      const file=path.join(temp,'match'+n+'.wav')
      if(n===3)bytes.subarray(44+8000*12).reverse()
      fs.writeFileSync(file,bytes)
      tracks.push({source:'lazer',audio:pathToFileURL(file).href,audioBytes:bytes.length,
        title:'Matched copies',artist:'Test',setId:9000+n,mapId:9000+n,added:30000-n})
    }
    await js("$('filterReset').click();load('refresh')")
    await js("shelf.navigate('Все','matched copies')")
    await until("!busy&&visible.length===2&&visible[0].recordings?.length===2")
    const choices="rows.querySelector('.versionSwitch').click();"
    assert.ok(await js("rows.querySelectorAll('.versionSwitch').length===1&&rows.querySelector('.versionSwitch').textContent==='2 versions'"))
    const previousSong=await js("current.audio")
    await js(choices)
    assert.ok(await js("$('versionDialog').open&&audio.paused&&!$('songActions').matches(':popover-open')"))
    assert.equal(await js("current.audio"),previousSong)
    await js("$('versionDialog').close()")
    await js(choices+"$('versionList').children[2].click()")
    assert.ok(await js("visible.length===2&&visible[0].setId===9002&&visible[1].setId===9003"))
    await js(choices+"$('versionList').lastChild.click()")
    assert.ok(await js("visible.length===3&&visible[0].split&&visible[1].split"))
    await js(choices+"$('versionList').firstChild.click()")
    assert.ok(await js("visible.length===2&&visible[0].setId===9001"))
    console.log('PASS · real decoder, same intro but different songs, change preferred map, split and regroup')
    for(const [i,rate] of [1.38,.75,1,1.11].entries()){
      const file=path.join(temp,'rate'+i+'.wav')
      const length=Math.round(24*8000/rate),wav=Buffer.alloc(length+44)
      bytes.copy(wav,0,0,44)
      wav.writeUInt32LE(length+36,4)
      wav.writeUInt32LE(length,40)
      for(let j=0;j<length;j++){
        const x=j*rate/8000
        wav[j+44]=128+Math.round(52*Math.sin(x*(378+x*17))+39*Math.sin(x*1093))
      }
      fs.writeFileSync(file,wav)
      tracks.push({source:'lazer',audio:pathToFileURL(file).href,audioBytes:wav.length,
        title:'Tempo test'+(rate===1?'':' ('+rate+'x)'),artist:'Test',setId:9100+i,mapId:9100+i,added:31000-i})
    }
    await js("load('refresh')")
    await js("shelf.navigate('Все','tempo test')")
    await until("!busy&&visible.length===1&&visible[0].recordings?.length===4")
    assert.ok(await js("visible[0].setId===9102&&visible[0].original"))
    await js("rows.firstChild.click()")
    await until("audio.readyState>=2&&!audio.paused&&Math.abs(audio.duration-24)<.1")
    assert.ok(await js("audio.playbackRate===1&&lineup.remaining()===0"))
    await js("$('currentVersions').firstChild.click()")
    assert.ok(await js("$('versionDialog').open&&!audio.paused&&current.setId===9102"))
    await js("$('versionDialog').close();$('queueToggle').click();$('queueCurrent').querySelector('.versionSwitch').click()")
    assert.ok(await js("$('versionDialog').open&&!audio.paused&&lineup.remaining()===0"))
    await js("$('versionDialog').close();$('queueBack').click()")
    await js("audio.pause();"+choices+"$('versionList').lastChild.click()")
    assert.ok(await js("visible.length===4"))
    await js(choices+"$('versionList').firstChild.click()")
    assert.ok(await js("visible.length===1&&current.setId===9102"))
    console.log('PASS · default 1x over 0.75x, 1.11x and 1.38x alternatives in different sets')
    await js("rows.firstChild.querySelector('.songMenu').click();$('copyMap').click()")
    await until("!$('songActions').matches(':popover-open')")
    assert.equal(copied,'https://osu.ppy.sh/beatmapsets/9102')
    await js("$('online').click();$('url').value='"+copied+"';$('web').querySelector('form').requestSubmit()")
    await until("!$('web').open&&!audio.paused&&current.setId===9102")
    await js("audio.pause();lineup.enqueue(visible[0],true);$('queueToggle').click()")
    await js("document.querySelector('.queueItem .versionSwitch').click()")
    assert.ok(await js("$('versionDialog').open&&audio.paused"))
    await js("$('versionDialog').close();$('queueBack').click();shelf.navigate('playlists')")
    const before=await js("localStorage.playlists")
    playlist=share.encode({name:'Mix',songs:[{title:'Tempo test',artist:'Test',setId:9102},
      {artist:'Test',title:'Song 50'},{artist:'Test',title:'<b>Missing</b>'}]})
    await js("$('importPlaylist').click()")
    await until("$('playlistReview').open")
    assert.ok(await js("$('reviewTracks').children.length===3&&$('reviewTracks').querySelectorAll('.onDisk').length===2&&!$('reviewTracks').querySelector('b')"))
    await js("$('playlistReview').querySelector('.exit').click()")
    assert.equal(await js("localStorage.playlists"),before)
    await js("$('importPlaylist').click()")
    await until("$('playlistReview').open")
    await js("$('reviewConfirm').click()")
    assert.deepEqual(await js("visible.map(t=>t.setId)"),[9102,51])
    assert.ok(await js("!$('reviewMissing').hidden&&!!rows.querySelector('.versionSwitch')&&audio.paused"))
    await js("$('reviewMissing').click()")
    assert.equal(await js("$('reviewTracks').children.length"),1)
    await js("$('reviewConfirm').click();$('shareList').click();$('reviewConfirm').click()")
    await until("!$('playlistReview').open")
    assert.equal(share.decode(playlist).songs[2].title,'<b>Missing</b>')
    await js("$('back').click()")
    await until("!!$('importPlaylist')")
    await js("$('importPlaylist').click()")
    await until("$('playlistReview').open")
    assert.equal(await js("$('reviewName').value"),'Mix (2)')
    await js("$('reviewConfirm').click()")
    assert.deepEqual(await js("JSON.parse(localStorage.playlists).slice(-2).map(p=>p.name)"),['Mix','Mix (2)'])
    await js("$('reviewMissing').click();$('reviewTracks').querySelector('button').click()")
    await js("$('findSong').value='Song 75';$('findSong').oninput();$('matches').firstChild.click()")
    assert.ok(await js("$('reviewMissing').hidden&&!$('pickSongs').open&&visible.length===3&&visible[2].title==='Song 75'"))
    console.log('PASS · visible versions in lists, now playing and queue, offline link, review, cancel, import, export, missing tracks and naming conflicts')
    await js("$('artist').click()")
    await until("filter==='artist'&&visible.length>8000")
    assert.ok(await js("!$('artistPane').hidden&&$('artistChoices').querySelector('[data-section=all]')&&audio.paused"))
    await js("$('back').click()")
    assert.ok(await js("shelf.personal()&&$('libraryTitle').textContent==='Mix (2)'&&visible.length===3"))
    await js("shelf.navigate('Все','icdd')")
    await js("$('artistResult').click()")
    await until("!!document.querySelector('#artistChoices [data-section=owc]')")
    assert.deepEqual(await js("Array.from($('artistChoices').children).slice(0,2).map(b=>b.dataset.section)"),['all','albums'])
    await js(openAlbum(0))
    assert.deepEqual(await js("visible.map(t=>t.albumNumber)"),[1,2,3])
    await js("$('localOnly').click()")
    assert.equal(await js("visible.length"),0)
    await js("$('back').click()")
    assert.ok(await js("filter==='Все'&&$('query').value==='icdd'&&audio.paused"))
    await js("$('artistResult').click()")
    await until("!!document.querySelector('#artistChoices [data-section=owc]')")
    await js(openAlbum(0)+";$('saveMix').click();$('nameList').querySelector('form').requestSubmit()")
    assert.ok(await js("shelf.personal()&&visible.length===3&&$('artistPane').hidden&&!$('shareList').hidden&&audio.paused"))
    const installed=await js("music.ref(visible[1])")
    tracks.push({...installed,source:'lazer',mapId:9106,audio:tracks[1].audio.split('#')[0]+'#album',added:32000})
    await js("load('auto')")
    assert.deepEqual(await js("visible.map(t=>t.source)"),['превью','lazer','превью'])
    await js("rows.children[1].querySelector('.songMenu').click();$('openArtist').click()")
    await until("filter==='artist'&&!!document.querySelector('#artistChoices [data-section=owc]')")
    await js(openAlbum(0)+";$('localOnly').click()")
    assert.deepEqual(await js("visible.map(t=>t.albumNumber)"),[2])
    await js("$('back').click()")
    assert.ok(await js("shelf.personal()&&visible.length===3&&audio.paused"))
    console.log('PASS · artist from now playing, collection of album previews without login, local-only toggle, return to playlist or query')
    await js("shelf.navigate('Все','xi')")
    await js("$('artistResult').click()")
    await until("!!document.querySelector('#artistChoices [data-section=popular]')")
    assert.equal(await js("$('artistName').textContent"),'xi')
    await js("$('starArtist').click();$('artistChoices').querySelector('[data-section=popular]').click()")
    assert.ok(await js("JSON.parse(localStorage.waveArtists)[0].artist==='xi'&&visible[0].title==='Blue Zenith'&&visible[0].mapPlays>visible[1].mapPlays&&!$('artistNote').hidden"))
    await js("$('artistLinks').click()")
    await until("$('resourceRows').textContent.includes('SoundCloud')")
    assert.equal(await js("$('resourceRows').querySelector('button').title"),'https://osu.ppy.sh/beatmaps/artists/727')
    await js("$('resourceDialog').querySelector('.exit').click();"+albums)
    assert.ok(await js("!$('landing').hidden&&$('list').hidden&&document.querySelectorAll('.albumTile').length===2&&!visible.length"))
    await js("document.querySelector('[data-album=album1]').click()")
    assert.ok(await js("!$('resourceDialog').open&&visible.length===3&&$('artistNote').textContent.includes('2015')"))
    await js("$('artistBack').click()")
    assert.ok(await js("document.activeElement.dataset.album==='album1'&&$('list').hidden&&audio.paused"))
    await js("shelf.navigate('playlists')")
    const moreArtists=['DragonForce','THE ORAL CIGARETTES','Linkin Park','Ado']
    assert.deepEqual(await js(shelfNames),['xi','Camellia','DJ SHARPNEL','Imperial Circus Dead Decadence',...moreArtists])
    assert.equal(await js("document.querySelectorAll('.performerTile [data-shape=star]').length"),1)
    await js("document.querySelector('.performerTile').click()")
    await until("$('starArtist').getAttribute('aria-pressed')==='true'&&filter==='artist'")
    await js("$('starArtist').click();$('artistBack').click()")
    assert.ok(await js("filter==='playlists'&&localStorage.waveArtists==='[]'&&document.querySelectorAll('.performerTile').length===8&&audio.paused"))
    await js("document.querySelector('.performerTile[title=Camellia]').click()")
    await until("!!document.querySelector('#artistChoices [data-section=owc]')")
    await js("$('starArtist').click();document.querySelector('#artistChoices [data-section=owc]').click()")
    assert.ok(await js("!$('artistNote').hidden&&$('artistNote').textContent.includes('osu! World Cup')"))
    await js("$('artistBack').click()")
    assert.deepEqual(await js(shelfNames),['Camellia','xi','DJ SHARPNEL','Imperial Circus Dead Decadence',...moreArtists])
    await js("document.querySelector('.performerTile').click();$('starArtist').click();$('artistBack').click()")
    assert.equal(await js('localStorage.waveArtists'),'[]')
    console.log('PASS · favorite artists, xi ranked maps, album switch, artist links, pin, reopen and unpin')
    await js("document.querySelector('.browseArtists').click()")
    await until("$('artistDirectory').open&&$('directoryRows').childElementCount>=577")
    await js("$('findArtist').value='cynthoni';$('findArtist').oninput()")
    assert.equal(await js("$('directoryRows').firstChild.title"),'Sewerslvt / Cynthoni')
    await js("$('artistOffline').click()")
    assert.equal(await js("$('directoryRows').childElementCount"),0)
    await js("$('artistOffline').click();$('directoryRows').firstChild.click()")
    await until("filter==='artist'&&$('artistName').textContent==='Sewerslvt / Cynthoni'")
    await js("$('artistBack').click()")
    await until("$('artistDirectory').open&&$('directoryRows').childElementCount===1")
    await js("$('artistDirectory').dispatchEvent(new Event('close'))")
    assert.equal(await js("$('directoryRows').childElementCount"),1)
    assert.equal(await js("$('findArtist').value"),'cynthoni')
    await js("$('artistDirectory').close();shelf.navigate('Все','nuphory')")
    assert.ok(await js("!$('artistResult').hidden&&audio.paused"))
    console.log('PASS · browse all featured artists offline, aliases, disk filter, return and library search')
    await js("$('artistResult').click()")
    await until("!!document.querySelector('#artistChoices [data-section=online]')")
    await js(albums+";$('landing').querySelector('.performerHeading button').click()")
    await until("document.querySelectorAll('.albumTile').length===2")
    await js("document.querySelector('[data-album=official1]').click()")
    assert.ok(await js("visible.length===1&&visible[0].featureId===302&&$('libraryTitle').textContent==='Album 2'&&audio.paused"))
    await js("$('artistBack').click()")
    await js("document.querySelector('#artistChoices [data-section=online]').click()")
    await until("!$('officialAlbums').hidden&&visible.length===2")
    await js("$('officialAlbums').value='1';$('officialAlbums').onchange();favorite(visible[0]);$('saveMix').click()")
    assert.equal(await js("$('listName').value"),'nuphory · Album 2')
    await js("$('nameList').querySelector('form').requestSubmit()")
    assert.ok(await js("shelf.personal()&&visible.length===1&&visible[0].featureId===302&&$('officialAlbums').hidden"))
    await js("shelf.navigate('fav')")
    assert.ok(await js("visible.some(t=>t.featureId===302)&&audio.paused"))
    tracks.push({artist:'nuphory',title:'Song 2',source:'lazer',setId:98456,mapId:98457,audio:tracks[1].audio.split('#')[0]+'#nuphory',added:33000})
    await js("load('auto')")
    assert.ok(await js("visible.filter(t=>t.artist==='nuphory').length===1&&music.contains(fav,visible.find(t=>t.artist==='nuphory'))&&!fav.has('artist:302')"))
    console.log('PASS · artist album selection, save playlist and like official preview, no autoplay')
    const versions=[{setId:9150,mapId:9151,artist:'Test',title:'Twin original'},
      {setId:9150,mapId:9152,artist:'Test',title:'Twin remix'}]
    for(const v of versions)tracks.push({...v,source:'lazer',audio:tracks[1].audio.split('#')[0]+'#'+v.mapId,charts:[{mapId:v.mapId}]})
    playlist=share.encode({name:'Twin',songs:versions})
    await js("load('auto')")
    await js("shelf.navigate('playlists');$('importPlaylist').click()")
    await until("$('playlistReview').open")
    await js("$('reviewConfirm').click()")
    assert.deepEqual(await js('visible.map(t=>t.mapId)'),[9151,9152])
    await js("rows.firstChild.querySelector('.playlistAction').click()")
    assert.deepEqual(await js('visible.map(t=>t.mapId)'),[9152])
    await js("$('addSongs').click();$('findSong').value='Twin';$('findSong').oninput()")
    assert.equal(await js("$('matches').querySelectorAll('button:disabled').length"),1)
    await js("$('matches').querySelector('button:enabled').click();$('pickSongs').close()")
    assert.deepEqual(await js('visible.map(t=>t.mapId)'),[9152,9151])
    console.log('PASS · remove and re-add one recording without affecting a different one in the same set')
    assert.deepEqual(errors,[])
    console.log('PASS · first run, skip, replay, help shortcuts, add folder, playlists, disconnect, resume and skip')
    return
  }
  await load()
  if(tempoTest){
    await js("$('lang').value='ru';$('lang').onchange();$('filtersOpen').click()")
    await until("$('filtersPane').matches(':popover-open')&&!$('tempoTools').hidden&&!$('tempoRead').disabled")
    const stats=()=>js("(()=>{const charts=lastResult.tracks.filter(t=>t.source==='lazer').flatMap(t=>t.charts||[]);return [charts.length,charts.filter(c=>c.low).length,charts.filter(c=>c.high>c.low).length]})()")
    const before=await stats()
    const started=Date.now()
    await js("$('tempoRead').click();$('tempoRead').click()")
    await until("$('tempoStatus').textContent.includes('приостановлено')")
    const paused=await stats()
    assert.ok(paused[1]>0&&paused[1]<before[0])
    await js("$('tempoRead').click()")
    for(let i=0;i<300&&await js("$('tempoRead').textContent==='Пауза'");i++)await delay(220)
    const after=await stats()
    console.log('lazer BPM [total, checked, variable]',before,paused,after,Date.now()-started,'ms',await js("$('tempoStatus').textContent"))
    assert.ok(after[1]>paused[1]&&after[2]>0)
    const saved=JSON.parse(fs.readFileSync(path.join(temp,'bpm-test.json'),'utf8'))
    assert.equal(saved.tracks.flat().filter(t=>t.source==='lazer').flatMap(t=>t.charts).filter(c=>c.low).length,after[1])
    fs.unlinkSync(path.join(temp,'bpm-test.json'))
    await js("$('bpmFrom').value=155;$('bpmTo').value=180;$('filtersPane').oninput()")
    assert.ok(await js("visible.length>0&&visible.every(t=>chartMatch(t,{bpmFrom:155,bpmTo:180}))"))
    await capture('tempo-filters')
    assert.deepEqual(errors,[])
    return
  }
  if(skinTest){
    await js("$('lang').value='ru';$('lang').onchange();$('appearance').click();$('cursorOpen').click()")
    await until("!$('cursorSkins').hidden&&$('cursorEditor').open")
    assert.deepEqual(await js("Array.from($('cursorSkins').options,opt=>opt.textContent).slice(1)"),cursors.labels(skins))
    let rendered=0,lazer=0,last
    for(let i=0;i<skins.length;i++){
      await js("$('cursorSkins').value='"+i+"';$('cursorSkins').onchange()")
      await until("!$('cursorSkins').disabled")
      if(!await js("$('cursorError').hidden"))continue
      rendered++
      if(skins[i].files){lazer++;last=i}
    }
    console.log('Rendered cursors',rendered,'/',skins.length,'including lazer',lazer,'/',skins.filter(s=>s.files).length)
    assert.ok(lazer>0)
    await js("$('cursorSkins').value='"+last+"';$('cursorSkins').onchange()")
    await until("!$('cursorSkins').disabled")
    await capture('lazer-cursor')
    await js("$('cursorApply').click()")
    await until("!$('cursorEditor').open&&document.documentElement.classList.contains('skinCursor')")
    await load()
    await until("document.documentElement.classList.contains('skinCursor')")
    assert.equal(await js("JSON.parse(localStorage.waveCursor).name"),skins[last].name)
    await js("$('appearance').click();$('audioTab').click();$('hits').click()")
    await until("!$('hitChart').disabled&&$('hitSkin').options.length>1")
    const soundSkins=[...hitSkins.keys()].filter(n=>n.startsWith('lazer · '))
    const name=soundSkins.find(n=>hitSkins.get(n).size>=12)||soundSkins[0]
    assert.ok(name)
    const hits=require(path.join(source,'hitsounds.cjs'))
    let song
    for(const row of scanned.tracks.filter(t=>t.map&&t.charts?.length).slice(0,40)){
      const chart=await hits.load(row,0,hitSkins.get(name))
      if(chart?.events.length&&chart.sounds.some(s=>s.skin)&&chart.sounds.every(s=>!s.url||s.skin)){song=row;break}
    }
    assert.ok(song,'No chart using skin sounds alone')
    await js("(()=>{const t="+JSON.stringify(require(path.join(source,'media-index.cjs')).visible(song))+";select(lineup.start([t],t))})()")
    await until("audio.readyState>=2&&$('hitInfo').textContent.startsWith('Удары')")
    await js("$('hitSkin').value="+JSON.stringify(name)+";$('hitSkin').onchange()")
    await until("$('hitInfo').textContent.includes('используется скин')")
    await js(`(()=>{
      const ctx=outputs.effects(),decode=ctx.decodeAudioData.bind(ctx)
      window.decodedSkins=0
      ctx.decodeAudioData=async raw=>{const buffer=await decode(raw);if(buffer.duration<=4)window.decodedSkins++;return buffer}
      $('hitSkin').scrollIntoView({block:'center'})
      start()
    })()`)
    await until("!audio.paused&&window.decodedSkins>0")
    await js("audio.pause()")
    await capture('lazer-hits')
    console.log('Sound skins',hitSkins.size,'including lazer',soundSkins.length,'decoded',await js('window.decodedSkins'))
    await load()
    await until("$('hitSkin').value===localStorage.waveHitSkin&&$('hitSkin').value!==''")
    assert.equal(await js("$('hitSkin').value"),name)
    assert.deepEqual(errors,[])
    return
  }
  if(artistsOnly){
    await js("$('lang').value='ru';$('lang').onchange();shelf.navigate('Все','Flamewall')")
    await js("select(lineup.start(all,visible.find(t=>t.title.toLowerCase()==='flamewall')||current));shelf.navigate('playlists')")
    const before=await js(shelfNames)
    await js("document.querySelector('.performerTile[title=Camellia]').click();$('starArtist').click();$('artistBack').click()")
    assert.deepEqual(await js(shelfNames),['Camellia',...before.filter(name=>name!=='Camellia')])
    await capture('artist-pinned')
    await load()
    await js("shelf.navigate('playlists')")
    assert.deepEqual(await js(shelfNames),['Camellia',...before.filter(name=>name!=='Camellia')])
    await js("document.querySelector('.performerTile').click()")
    await until("!!document.querySelector('#artistChoices [data-section=owc]')")
    assert.ok(await js("$('artistChoices').firstChild.getAttribute('aria-pressed')==='true'&&visible.length>0&&audio.paused"))
    await js(albums)
    assert.equal(await js("document.querySelectorAll('.albumTile').length"),4)
    await capture('45-camellia')
    await js("document.querySelector('[data-album=album3]').click()")
    assert.equal(await js("$('libraryTitle').textContent"),'Tera I/O')
    assert.ok(await js("visible.some(t=>t.albumNumber===9&&t.title==='Flamewall'&&t.source!=='превью')"))
    await capture('45-flamewall')
    await js("$('artistBack').click()")
    await capture('artist-albums')
    await js("document.querySelector('[data-album=album0]').click()")
    assert.equal(await js("$('libraryTitle').textContent"),'crystallized')
    assert.deepEqual(await js("visible.map(t=>t.albumNumber)"),[1,2,4,6,7,8])
    await capture('artist-album')
    await js("$('artistBack').click();$('artistBack').click();document.querySelector('.performerTile[title=xi]').click();"+albums)
    await until("document.querySelectorAll('.albumTile').length===2")
    await capture('artist-albums-xi')
    await js("$('appearance').click();$('helpOpen').click();$('playerHelp').querySelector('details').open=false;$('projectRights').open=true")
    await capture('about-ru')
    await js("$('playerHelp').close();$('preferences').close()")
    win.setSize(820,550)
    await delay(250)
    assert.ok(await js("Array.from(document.querySelectorAll('.albumSleeve')).every(el=>el.clientWidth===el.clientHeight)&&$('landing').scrollWidth===$('landing').clientWidth"))
    await js("document.querySelector('[data-album=album1]').click()")
    assert.ok(await js("$('libraryTitle').textContent==='World Fragments'&&visible.length===3&&$('list').clientHeight>80&&audio.paused"))
    assert.deepEqual(errors,[])
    console.log('PASS · Camellia keeps other artists visible across reload, album grid, track numbers, back and narrow layout')
    return
  }
  if(recordingsOnly){
    if(tracks.filter(t=>t.setId===2282323).length===19){
      await js("shelf.navigate('Все','Nightcore Jump Practice')")
      await until("!busy&&visible.filter(t=>t.setId===2282323).length===19")
      await js("favorite(visible.filter(t=>t.setId===2282323)[3]);shelf.navigate('fav','')")
      await until("visible.length===1&&visible[0].setId===2282323")
      await js("favorite(visible[0]);shelf.navigate('Все','')")
      await until("!fav.size&&visible.length>19")
      console.log('PASS · exactly one favorite out of 19 recordings in Nightcore Jump Practice')
    }
    // Regression for #2. The six files in this set have different sizes,
    // so comparing byte-identical copies alone cannot group them.
    if(tracks.filter(t=>t.setId===914371).length===6){
      await js("$('lang').value='ru';$('lang').onchange();shelf.navigate('Все','Hightechnological')")
      await until("!busy&&visible.length===1&&visible[0].versions?.length===6")
      assert.deepEqual(await js("visible[0].versions.map(t=>t.rate.bpm)"),[160,180,190,200,210,220])
      await js("rows.firstChild.click()")
      await until("!audio.paused&&audio.readyState>=2&&current.setId===914371")
      await js("audio.pause();rows.querySelector('.versionSwitch').click()")
      await until("$('versionDialog').open&&$('versionList').children.length===8")
      await capture('hightechnological')
      await js("$('versionList').children[6].click()")
      await until("!busy&&visible.length===1&&current.rate.bpm===220&&audio.paused")
      await js("rows.querySelector('.versionSwitch').click();$('versionList').firstChild.click()")
      await until("!busy&&visible.length===1&&current.rate.bpm===200&&audio.paused")
      console.log('PASS · issue #2, Hightechnological, one row, six BPM options and return to 200 BPM')
    }
    await js("$('lang').value='ru';$('lang').onchange();shelf.navigate('Все','nail gun')")
    const exact="visible.filter(t=>t.title==='Nail Gun'||t.recordings?.some(v=>v.title==='Nail Gun'))"
    await until(`!busy&&${exact}.length===2&&${exact}.every(t=>t.recordings?.length>=2)`)
    const groups=await js(`${exact}.map(t=>t.recordings.map(v=>v.setId).sort()).sort()`)
    console.log('Nail Gun recordings',groups)
    assert.ok(await js("visible.some(t=>t.setId===1444784&&!t.recordings)"))
    await js("[...rows.children].find(r=>r.track.title==='Nail Gun'&&r.track.seconds>240).click()")
    await until("!audio.paused&&audio.readyState>=2")
    await capture('recordings')
    await js("rows.querySelector('.selected .songMenu').click();$('chooseVersion').click()")
    await capture('recording-choices')
    await js("$('versionList').lastChild.click()")
    await until(`!busy&&${exact}.length===3`)
    await js("rows.querySelector('.selected').querySelector('.songMenu').click();$('chooseVersion').click();$('versionList').firstChild.click()")
    await until(`!busy&&${exact}.length===2`)
    await js("audio.pause()")
    await js("shelf.navigate('Все','shinsekai')")
    const song="visible.filter(t=>[50603,31684].includes(t.setId))"
    await until(`!busy&&${song}.length===1&&${song}[0].recordings?.length===7`)
    await js("[...rows.children].find(r=>r.track.setId===31684).click()")
    await until("!audio.paused&&audio.readyState>=2&&audio.duration>94&&audio.currentTime>.25")
    assert.ok(await js("current.original&&current.charts[0].bpm===193&&audio.playbackRate===1"))
    await capture('one-original')
    const menu="rows.querySelector('.selected .versionSwitch').click()"
    assert.equal(await js("$('currentVersions').textContent"),'7 версий')
    await js("audio.pause();audio.currentTime=40")
    await until("!audio.seeking&&Math.abs(audio.currentTime-40)<.1")
    await js(menu)
    await capture('original-choices')
    await js("$('versionList').children[7].click()")
    await until("current.charts[0].bpm===331&&audio.paused&&audio.readyState>=2&&!audio.seeking&&Math.abs(audio.currentTime-40*193/331)<.1")
    console.log('Shinsekai',await js("[current.charts[0].bpm,audio.currentTime,current.recordings.length]"))
    await js(menu+";$('versionList').lastChild.click()")
    await until(`${song}.length===7`)
    await js(menu+";$('versionList').firstChild.click()")
    await until(`${song}.length===1&&current.setId===31684&&audio.readyState>=2&&!audio.seeking&&Math.abs(audio.currentTime-40)<.1`)
    await js("shelf.navigate('Все','shinsekai (speedup ver.)')")
    assert.ok(await js("visible.length===1&&visible[0].setId===31684"))
    console.log('PASS · seven speeds from two sets, 193 BPM default, 331 BPM override, split, return to 1x at 40s')
    assert.deepEqual(groups,[[1142294,2402845],[1154191,1334420,1423473,1828022,968636]])
    assert.deepEqual(errors,[])
    console.log('PASS · full recording and short edit, split and regroup without deleting audio')
    playlist=share.encode({name:'High BPM',songs:await js("[music.ref(current),...all.filter(t=>['Nail Gun','absolute','Industrial Nation'].includes(t.title)).slice(0,5).map(music.ref)]")})
    await js("shelf.navigate('playlists')")
    await js("$('importPlaylist').click()")
    await until("$('playlistReview').open")
    await capture('playlist-import')
    await js("$('reviewConfirm').click()")
    await capture('shared-playlist')
    await js("shelf.navigate('Все','camellia')")
    await js("$('artistResult').click()")
    await until("!!document.querySelector('#artistChoices [data-section=owc]')")
    await capture('artist')
    await js(albums)
    await capture('artist-albums')
    await js("document.querySelector('[data-album=album0]').click()")
    await capture('artist-album')
    assert.ok(await js("visible.some(t=>t.source==='превью')&&visible.some(t=>t.source!=='превью')&&visible.length===6"))
    await js("$('saveMix').click()")
    assert.equal(await js("$('listName').value"),'crystallized')
    await js("$('nameList').close();$('back').click()")
    assert.ok(await js("filter==='Все'&&$('query').value==='camellia'&&audio.paused"))
    console.log('PASS · local artist page, album order, offline availability and playlist title')
    for(const name of ['icdd','DJ SHARPNEL','camellia','xi']){
      await js("shelf.navigate('Все',"+JSON.stringify(name)+")")
      await js("$('artistResult').click()")
      await until("!!document.querySelector('#artistChoices [data-section=popular]')")
      await js("$('starArtist').click()")
    }
    await js("$('artistChoices').querySelector('[data-section=popular]').click()")
    await capture('xi')
    await js("$('artistLinks').click()")
    await until("$('resourceRows').textContent.includes('SoundCloud')")
    await capture('xi-links')
    await js("$('resourceDialog').close()")
    win.setSize(820,550)
    await capture('xi-small')
    assert.ok(await js("$('list').clientHeight>100&&$('artistPane').scrollWidth===$('artistPane').clientWidth"))
    win.setSize(1160,760)
    await js("shelf.navigate('playlists')")
    await capture('favorite-artists')
    await js("document.querySelector('.browseArtists').click()")
    await until("$('artistDirectory').open&&$('directoryRows').childElementCount>=577")
    await js("$('artistOffline').click()")
    assert.ok(await js("$('directoryRows').childElementCount>4&&$('directoryRows').childElementCount<577"))
    await capture('artist-directory')
    await js("$('directoryRows').scrollTop=1600")
    const scrollBefore=await js("$('directoryRows').scrollTop")
    await js("$('directoryRows').children[33].click()")
    await until("filter==='artist'&&visible.length>0")
    await js("$('artistBack').click()")
    await until("$('artistDirectory').open")
    assert.equal(await js("$('directoryRows').scrollTop"),scrollBefore)
    await js("$('artistDirectory').close()")
    console.log('PASS · artist links, compact size and favorite artist shelf')
    assert.deepEqual(errors,[])
    return
  }
  assert.equal(await js("language()"),'en')
  assert.ok(await js("!$('importMap')&&$('theaterOpen').getBoundingClientRect().left>=12"))
  assert.ok(await js("!surface.saving()&&!$('powerSave').checked"))
  assert.ok(await js("$('guideStrip').hidden&&!localStorage.waveGuide"))
  await js("$('appearance').click();$('cursorOpen').click()")
  await until("$('cursorEditor').open")
  if(skins.length){
    await until("!$('cursorSkins').hidden")
    let loaded=0
    for(let i=0;i<skins.length;i++){
      await js("$('cursorSkins').value='"+i+"';$('cursorSkins').onchange()")
      await until("!$('cursorSkins').disabled")
      if(await js("$('cursorError').hidden"))loaded++
    }
    console.log('Skin cursors rendered',loaded,'/',skins.length)
    if(loaded)await capture('skin')
  }
  await js("$('cursorImport').click()")
  await until("$('cursorName').textContent==='favicon.png'")
  await js("$('cursorSize').value='128';$('cursorSize').dispatchEvent(new Event('input'))")
  assert.ok(await js("$('cursorSize').value==='128'&&$('cursorValue').textContent.startsWith('2×')&&$('cursorTry').style.cursor.includes('64 64')"))
  await js("$('cursorSize').value='36';$('cursorSize').oninput({target:$('cursorSize')});$('cursorTrail').click()")
  const scale=await js('window.devicePixelRatio')
  const expected=process.argv.find(arg=>arg.startsWith('--force-device-scale-factor='))
  if(expected)assert.ok(Math.abs(scale-Number(expected.split('=')[1]))<.01,'Unexpected device scale '+scale)
  // Use CSS coordinates at every scale. The editor uses a fixed-size square
  // and a different raster resolution for the applied pointer.
  const point=await js(`(()=>{
    const el=$('cursorPoint'),box=el.getBoundingClientRect()
    // MouseEvent truncates fractional coordinates. Round the target first so
    // a fractional window origin cannot move this click to the next hotspot.
    el.dispatchEvent(new MouseEvent('click',{detail:1,clientX:Math.round(box.left+box.width*.25),clientY:Math.round(box.top+box.height*.75)}))
    const pointer=$('cursorTry').style.cursor
    $('cursorAnchor').value='center';$('cursorAnchor').onchange({target:$('cursorAnchor')})
    return pointer.slice(pointer.lastIndexOf(')')+1)
  })()`)
  assert.match(point,/^ 9 26, ?default$/)
  await capture('cursor')
  await js("$('cursorApply').click()")
  await until("!$('cursorEditor').open&&document.documentElement.classList.contains('skinCursor')")
  assert.ok(await js("getComputedStyle($('play')).cursor.includes('data:image/png')&&JSON.parse(localStorage.waveCursor).size===36"))
  assert.ok(await js("['query','settingQuery','customTitle','rateNumber','starsFrom','loopback'].every(id=>getComputedStyle($(id)).cursor==='text')"))
  assert.ok(await js("getComputedStyle($('cursorSize')).cursor.includes('data:image/png')"))
  const boundary=await js(`(()=>{
    const marks=()=>document.querySelectorAll('.waveTrail').length
    const move=(el,x,y,pointerType='mouse')=>el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:x,clientY:y,pointerType}))
    const layer=$('preferences'),field=$('settingQuery')
    // Also cover the first frame of a freshly opened dialog on slower systems.
    layer.close()
    layer.getBoundingClientRect()
    layer.showModal()
    layer.getBoundingClientRect()
    const corner=()=>{
      move(layer,innerWidth-1,innerHeight-1)
      const mark=layer.querySelector('.waveTrail')
      const box=mark?.getBoundingClientRect()
      return marks()===1&&Math.abs(box.left+box.width/2-innerWidth+1)<1&&Math.abs(box.top+box.height/2-innerHeight+1)<1&&
        getComputedStyle(mark).pointerEvents==='none'
    }
    const ok=[]
    for(const cancel of [
      ()=>document.documentElement.dispatchEvent(new PointerEvent('pointerleave')),
      ()=>document.dispatchEvent(new PointerEvent('pointercancel')),
      ()=>window.dispatchEvent(new Event('blur')),
      ()=>move(field,25,25),
      ()=>move(layer,-1,50),
      ()=>move(layer,48,innerHeight)
    ]){
      ok.push(corner());cancel();ok.push(!marks())
    }
    move(layer,50,40,'touch')
    ok.push(!marks())
    return ok
  })()`)
  assert.deepEqual(boundary,Array(13).fill(true))
  await js("if(!$('animations').checked)$('animations').click()")
  // Sample the frame at a known age, independent of hidden-window throttling.
  const trail=await js(`(()=>{
    const schedule=window.requestAnimationFrame
    let paint
    try{
      window.requestAnimationFrame=cb=>{paint=cb;return -1}
      for(const x of [60,220])$('preferences').dispatchEvent(new PointerEvent('pointermove',{clientX:x,clientY:100,bubbles:true}))
      const start=performance.now()
      paint(start+16)
      const canvas=document.querySelector('.waveTrail canvas')
      const box=canvas.getBoundingClientRect()
      const coverage=canvas.getContext('2d').getImageData(70-box.left,100-box.top,140,1).data
      paint(start+300)
      return [coverage.every((n,i)=>i%4!==3||n>0),!document.querySelector('.waveTrail')]
    }finally{window.requestAnimationFrame=schedule}
  })()`)
  assert.deepEqual(trail,[true,true])
  await js("$('preferences').dispatchEvent(new PointerEvent('pointerdown',{clientX:240,clientY:120,bubbles:true}))")
  assert.ok(await js("!!document.querySelector('.wavePress i')&&getComputedStyle($('preferences')).cursor==='none'"))
  await js("$('preferences').dispatchEvent(new PointerEvent('pointerup',{bubbles:true}))")
  await until("!document.querySelector('.wavePress,.wavePressed')&&getComputedStyle($('preferences')).cursor.includes('data:image/png')")
  console.log('PASS · continuous cursor stroke across 160 px, click expansion and release, 2x preview')
  console.log('PASS · cursor anchor, text fields, touch, window boundaries and blur at',scale+'x')
  if(process.argv.includes('--cursor')){
    await js("$('lang').dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:30,clientY:30}))")
    assert.ok(await js("!!document.querySelector('.waveTrail')"))
    await js("$('powerSave').click()")
    assert.ok(await js("!document.querySelector('.waveTrail')&&surface.saving()"))
    assert.deepEqual(errors,[])
    return
  }
  assert.equal(await js("$('taskbarRow').hidden"),process.platform!=='win32')
  if(process.platform==='win32'){
    await js("$('capsuleOpen').click()")
    await until("$('capsuleOptions').open")
    assert.ok(await js("$('pill').offsetWidth===162&&$('capsulePosition').value==='100'"))
    await js("$('capsuleSizes').firstElementChild.click();$('capsuleThemes').children[6].click();$('capsuleColor').value='#4298ab';$('capsuleColor').oninput()")
    assert.ok(await js("$('pill').offsetWidth===128&&!$('capsuleTint').hidden&&$('barMini').offsetWidth===0&&JSON.parse(localStorage.capsuleDisplay).color==='#4298ab'"))
    await js("$('capsuleSizes').lastElementChild.click();$('capsuleThemes').children[5].click()")
    assert.ok(await js("$('pill').dataset.system==='true'&&['light','graphite'].includes($('pill').dataset.theme)"))
    wc.send('action','capsuleAlign','center')
    await until("$('capsulePosition').value==='50'")
    await js("$('capsuleThemes').children[2].click()")
    wc.send('action','capsulePosition',40)
    await until("$('capsulePosition').value==='40'")
    assert.ok(await js("$('pill').offsetWidth===202&&$('capsuleTint').hidden&&$('barMini').offsetWidth>0&&$('pill').dataset.theme==='light'"))
    await capture('capsule-settings')
    await js("$('capsuleDone').click()")
    const pill=new BrowserWindow({width:162,height:32,frame:false,show:false,
      webPreferences:{sandbox:true,backgroundThrottling:false,preload:path.join(source,'pill-preload.cjs')}})
    await pill.loadFile(path.join(source,'pill.html'))
    pill.webContents.send('media',{customCursor:true,language:'en',volume:40,playing:true})
    await delay(350)
    assert.ok(await pill.webContents.executeJavaScript("getComputedStyle(document.getElementById('barPlay')).cursor.includes('data:image/png')"))
    const inspect=code=>pill.webContents.executeJavaScript(code,true)
    assert.ok(await inspect("document.body.classList.contains('playing')&&[...$('barMini').children].every(i=>getComputedStyle(i).animationName==='none')"))
    await inspect("$('barSound').click()")
    pill.webContents.send('pill-style',{size:'small',theme:'light',position:40})
    pill.webContents.send('pill-layout',{width:114,height:26,left:0,top:0,travel:130})
    await delay(120)
    assert.ok(await inspect("!level.hidden&&level.offsetWidth>32&&$('pill').dataset.theme==='light'&&$('pill').offsetWidth===114&&$('barMini').offsetWidth===0"))
    await inspect("$('barSound').click()")
    assert.ok(await inspect("level.hidden&&['barPrev','barPlay','barNext','barSound'].every(id=>$(id).offsetWidth>=16&&$(id).getBoundingClientRect().right<=114)"))
    pill.destroy()
  }
  await js("$('lang').dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:240,clientY:120}))")
  assert.equal(await js("document.querySelectorAll('.waveTrail').length"),1)
  await until("!document.querySelector('.waveTrail')")
  await js("$('powerSave').click();$('lang').dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:240,clientY:120}))")
  assert.ok(await js("surface.saving()&&!document.querySelector('.waveTrail')&&$('spin').disabled&&JSON.parse(localStorage.appearance).powerSave"))
  await capture('power-saver')
  await js("$('powerSave').click()")
  assert.ok(await js("!$('startupBlock').hidden&&!$('startup').checked&&$('startupLayout').hidden"))
  assert.equal(await js("!!$('startupView').querySelector('[value=bar]')"),process.platform==='win32')
  await js("$('startup').click()")
  await until("!$('startupLayout').hidden&&!$('startupView').disabled")
  await js("$('startupView').value='mini';$('startupView').onchange()")
  await until("!$('startupView').disabled&&$('startupView').value==='mini'")
  assert.equal(loginPrefs.view,'mini')
  await capture('startup')
  await js("$('startup').click()")
  await until("$('startupLayout').hidden&&!$('startup').checked")
  await js("$('cursorOpen').click()")
  await until("$('cursorEditor').open")
  await js("$('cursorReset').click()")
  await until("$('cursorName').textContent==='osu!wave'")
  await js("$('cursorEditor').close();$('preferences').close()")
  assert.ok(await js("JSON.parse(localStorage.waveCursor).size===36"))
  console.log('Library',await js('all.length'))
  if(local)assert.equal(await js("all.filter(t=>t.title==='down'&&t.artist==='yax03').length"),1)
  if(!local){
    wc.send('action','windowVisible',false)
    await until("surface.hidden()")
    await js(`window.waveReads=0;window.originalFetch=window.fetch
      window.fetch=(url,...args)=>{
        if(url===audio.src)window.waveReads++
        return window.originalFetch(url,...args)
      }
      select({...all[0],audio:all[0].audio+'-tray-test'},true)`)
    await until("!audio.paused&&audio.readyState>=2&&audio.currentTime>.25&&audio.src.endsWith('-tray-test')")
    assert.equal(await js("window.waveReads"),0)
    wc.send('action','windowVisible',true)
    await until("!surface.hidden()&&Number.isFinite(surface.level(audio.src))")
    assert.equal(await js("window.waveReads"),1)
    await js("window.fetch=window.originalFetch;delete window.originalFetch;delete window.waveReads")
    console.log('PASS · tray playback defers waveform decoding until the player is visible')
  }
  await js("rows.firstChild.click()")
  await until("!audio.paused&&audio.readyState>=2")
  if(!local){
    mockStory=true
    await js("visuals.track({...current,map:'test.osu'})")
    await js("$('artLive').click()")
    await until("!$('stageView').hidden")
    wc.send('action','windowVisible',false)
    await until("surface.hidden()")
    const hiddenAt=await js("[audio.currentTime,$('seek').value]")
    await until("audio.currentTime>"+(hiddenAt[0]+.45))
    assert.equal(await js("$('seek').value"),hiddenAt[1])
    wc.send('action','windowVisible',true)
    await until("!surface.hidden()&&$('seek').value!=="+JSON.stringify(hiddenAt[1]))
    assert.ok(await js("!audio.paused&&!$('stageView').hidden"))
    console.log('PASS · hidden player suspends drawing while audio continues, then resynchronizes')
    await js("$('stageView').click()")
    assert.ok(await js("$('sceneView').open&&$('theaterRoot').dataset.mode==='story'&&$('theaterMedia').contains($('scene'))"))
    assert.ok(await js("!$('theaterSeek').disabled&&$('theaterSeek').offsetWidth>0"))
    await js("$('theaterStatic').click()")
    assert.ok(await js("$('stageView').contains($('scene'))&&$('theaterRoot').dataset.mode==='cover'&&$('stageView').hidden"))
    await js("$('theaterStory').click()")
    await until("$('theaterRoot').dataset.mode==='story'")
    await js("$('theaterClose').click()")
    await until("$('stageView').contains($('scene'))&&!$('sceneView').open")
    const time=await js("audio.currentTime")
    const queue=await js("lineup.remaining()")
    await js("$('powerSave').click()")
    assert.ok(await js("$('artModes').hidden&&$('stageView').hidden&&document.documentElement.classList.contains('saving')"))
    await until("!audio.paused&&audio.currentTime>"+(time+.15))
    await js("$('powerSave').click()")
    assert.ok(await js("!$('stageView').hidden&&!$('artModes').hidden&&!$('spin').disabled&&!audio.paused"))
    assert.equal(await js("lineup.remaining()"),queue)
    await js("$('powerSave').click();visuals.track(null);$('powerSave').click()")
    assert.ok(await js("$('stageView').hidden&&$('artModes').hidden"))
    mockStory=false
    console.log('PASS · power saver pauses the active storyboard and restores only the same song while the queue plays')
  }
  await js("audio.pause();audio.currentTime=16;$('lang').value='ru';$('lang').onchange()")
  await until('!audio.seeking')
  await js("audio.pause();$('speedToggle').click()")
  await until("$('speedMenu').matches(':popover-open')")
  await js("$('dc').click()")
  assert.ok(await js("audio.playbackRate===.75&&!audio.preservesPitch&&speed==='dc'"))
  await js("$('nightRate').click()")
  assert.ok(await js("audio.playbackRate===1.5&&!audio.preservesPitch&&speed==='nc'"))
  await js("$('keepPitch').click();$('rateNumber').value='1,38';$('rateNumber').onchange()")
  assert.ok(await js("audio.playbackRate===1.38&&audio.preservesPitch&&$('miniSpeed').textContent==='1.38×'"))
  await capture('speed')
  await js("$('speedMenu').hidePopover();$('outputToggle').click()")
  await until("$('outputMenu').matches(':popover-open')&&$('outputs').children.length>=1")
  await capture('output')
  await js("$('outputMenu').hidePopover();$('repeat').click()")
  assert.ok(await js("audio.loop&&$('abControls').hidden&&!$('enableAB').checked"))
  await js("$('speedToggle').click();$('enableAB').click()")
  assert.ok(await js("!$('abControls').hidden&&!$('speedMenu').matches(':popover-open')&&!segment.active()"))
  await js("$('abToggle').click();audio.currentTime=22")
  await until('!audio.seeking')
  await js("$('abToggle').click();$('rateSlider').value=111;$('rateSlider').oninput({target:$('rateSlider')});start()")
  await until('segment.active()&&!audio.loop&&!audio.paused&&!audio.seeking&&audio.currentTime>=16&&audio.currentTime<22')
  assert.ok(await js("audio.playbackRate===1.11&&$('markA').valueAsNumber===16"))
  await capture('loop')
  await js("$('markB').value=20;$('markB').dispatchEvent(new Event('input'));audio.currentTime=19.88")
  await until('!audio.seeking&&audio.currentTime>=16&&audio.currentTime<18')
  await js("$('abClear').click()")
  assert.ok(await js("!segment.active()&&audio.loop&&$('abRegion').hidden&&$('abControls').hidden&&!$('enableAB').checked"))
  await js("$('repeat').click();$('nm').click()")
  assert.ok(await js('audio.playbackRate===1&&audio.preservesPitch&&!audio.loop'))
  await js("$('settings').click()")
  assert.equal(await js("$('roots').querySelectorAll('button').length"),2)
  assert.ok(await js("!$('lastButton').hidden"))
  assert.ok(await js("$('roots').innerText.includes('osu!stable')&&$('roots').innerText.includes('osu!lazer')&&!$('roots').innerText.includes('osu!wave')"))
  if(!local){
    await js("$('findSources').click()")
    await until("!$('foundSources').hidden")
    assert.ok(!attached)
    await js("$('foundSources').querySelector('button').click()")
    await until("!busy&&$('roots').textContent.includes(tr('Последние данные'))")
    assert.ok(attached&&await js("$('roots').textContent.includes('Подключите диск')&&$('roots').textContent.includes('ENOENT')"))
    await js("$('findSources').click()")
    await until("!$('folderNotice').hidden")
    await js("$('roots').querySelector('button').click();$('cancelDisconnect').click()")
    assert.ok(attached)
    await js("$('roots').querySelector('button').click();$('doDisconnect').click()")
    await until("!busy&&$('roots').children.length===2")
    assert.ok(!attached)
    assert.ok(await js("!$('roots').textContent.includes('osu!wave/OWC')"))
    assert.ok(await js("!audio.paused&&audio.currentTime>=16"))
  }
  await capture('sources')
  await js("$('titleMode').value='languages';$('titleMode').onchange();$('showOriginal').click()")
  await capture('name-rules')
  if(!local){
    assert.ok(await js("$('title').textContent==='星'&&$('originalLine').hidden"))
    await js("$('folders').close();editSongName(current);$('trackLanguage').value='日本語';$('nameDialog').querySelector('form').requestSubmit()")
    assert.ok(await js("$('title').textContent==='Song 0'&&$('originalLine').textContent==='星'&&!$('originalLine').hidden"))
    await js("$('translationTarget').value='ru';$('translationTarget').onchange()")
    assert.ok(await js("$('title').textContent==='Звезда'&&music.matches(current,'звезда')&&music.matches(current,'星')"))
    await js("editSongName(current);$('translationRu').value='Моя звезда';void 0")
    await capture('45-dictionary')
    await js("$('nameDialog').querySelector('form').requestSubmit()")
    assert.ok(await js("$('title').textContent==='Моя звезда'&&current.title==='Song 0'"))
    await js("editSongName(current);$('customTitle').value='My star';$('nameDialog').querySelector('form').requestSubmit()")
    assert.ok(await js("$('title').textContent==='My star'&&music.matches(current,'my star')&&music.matches(current,'星')&&current.title==='Song 0'"))
    await js("editSongName(current);$('clearName').click();$('nameDialog').querySelector('form').requestSubmit();$('settings').click()")
  }
  await js("$('showOriginal').click();$('titleMode').value='original';$('titleMode').onchange()")
  if(!local){
    assert.ok(await js("$('title').textContent==='星'&&$('artist').textContent==='Test'&&!audio.paused&&audio.currentTime>=16"))
    await js("$('originalArtists').click()")
    assert.equal(await js("$('artist').textContent"),'夢')
  }
  await js("$('folders').close()")
  await js("$('queueToggle').click()")
  assert.ok(await js("!$('queuePane').hidden&&$('browsePane').hidden&&lineup.remaining()===all.length-1&&all.length>7000&&$('queueList').querySelectorAll('.queueItem').length<20"))
  await capture('queue')
  await js("$('queueBack').click(); $('query').value="+JSON.stringify(local?'a':'song')+";$('query').oninput();list.scrollTop=604;viewport()")
  await delay(90)
  const saved=await js("[$('query').value,list.scrollTop,filter]")
  const first=await js("rows.children[4].track.audio")
  await js("rows.children[4].querySelector('.songMenu').click()")
  await capture('menu')
  await js("$('queueFirst').click();$('queueToggle').click()")
  assert.equal(await js("lineup.at(0).audio"),first)
  await js("load('auto')")
  await until('!busy')
  assert.equal(await js("lineup.at(0).audio"),first)
  await js("document.querySelector('.queueGrip').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'}))")
  assert.equal(await js('lineup.at(1).audio'),first)
  await js("document.querySelector('.queueItem button:last-child').click()")
  assert.equal(await js('lineup.at(0).audio'),first)
  await js("$('queueBack').click()")
  assert.deepEqual(await js("[$('query').value,list.scrollTop,filter]"),saved)
  await js("audio.pause();audio.currentTime=16")
  await js("$('preferences').showModal();$('miniTab').click()")
  const search=async term=>js("$('settingQuery').focus();$('settingQuery').value="+JSON.stringify(term)+";$('settingQuery').oninput();Array.from($('settingMatches').children,b=>b.dataset.setting)")
  assert.equal((await search('crossfade'))[0],'fadeTime')
  const fadeBefore=await js("$('fadeTime').value")
  assert.deepEqual(await js(`(()=>{
    $('settingMatches').firstElementChild.click()
    return [!$('audioPane').hidden,$('settingMatches').hidden,$('fadeTime').labels[0].classList.contains('settingFound')]
  })()`),[true,true,true])
  assert.equal(await js("$('fadeTime').value"),fadeBefore)
  assert.ok((await search('Fn')).includes('mediaKeys'))
  assert.equal((await search('прозрачность')).includes('miniAlpha'),process.platform!=='linux')
  assert.equal((await search('fullscreen')).includes('miniFullscreen'),process.platform==='win32')
  assert.equal((await search('мини'))[0],'miniWidth')
  await capture('search-settings')
  await js("$('settingQuery').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}))")
  assert.ok(await js("$('preferences').open&&$('settingMatches').hidden&&$('settingQuery').value===''"))
  await js("$('miniTab').click()")
  assert.ok(await js("!$('miniFullscreen').checked"))
  if(process.platform==='win32')await js("$('miniFullscreen').click()")
  await until("!$('miniPass').disabled&&!$('miniClickDetails').hidden")
  assert.ok(await js("$('miniRecovery').textContent.includes('Ctrl + Alt + L')"))
  assert.equal(await js("$('miniAlpha').closest('label').hidden"),process.platform==='linux')
  await js("$('miniWidth').value='512';$('miniWidth').oninput();$('miniAlpha').value='73';$('miniAlpha').oninput()")
  assert.ok(await js("$('widthValue').textContent==='512 px'&&$('alphaValue').textContent==='73%'&&$('opacityValue').textContent==='80%'"))
  await capture('mini-settings')
  await js("$('miniClickDetails').open=true")
  await until("$('miniPass').getBoundingClientRect().bottom<=$('preferences').getBoundingClientRect().bottom+1")
  await capture('mini-recovery')
  await js("$('global').click()")
  await until("$('miniPass').disabled&&!$('miniKeys').hidden")
  await js("$('global').click()")
  await until("!$('miniPass').disabled&&$('miniKeys').hidden")
  await js("$('miniPass').click()")
  await until("$('miniPass').disabled&&!$('miniKeys').hidden&&$('preferences').open")
  await js("$('preferences').close()")
  assert.equal(await js("$('miniPinned').checked"),false)
  await js("$('miniPin').click()")
  assert.equal(await js("$('miniPinned').checked"),true)
  await until("!audio.seeking&&Math.abs(JSON.parse(localStorage.wavePosition).time-16)<.2")
  await js("setSpeed('custom')")
  const before=await js('[current.audio,lineup.remaining(),lineup.at(0).audio]')
  await load()
  await until('!audio.seeking&&Math.abs(audio.currentTime-16)<.2')
  assert.ok(await js("audio.paused&&language()==='ru'"))
  if(process.platform==='win32'){
    await js("$('capsuleOpen').click()")
    assert.ok(await js("$('capsulePosition').value==='40'&&$('pill').dataset.theme==='light'&&$('pill').offsetWidth===202"))
    await capture('capsule-ru')
    await js("$('capsuleReset').click();$('capsuleDone').click()")
    assert.deepEqual(await js('JSON.parse(localStorage.capsuleDisplay)'),{size:'normal',theme:'cover',color:'#584873',position:100,align:'right'})
  }
  assert.ok(await js("speed==='custom'&&audio.playbackRate===1.11&&audio.preservesPitch&&$('abControls').hidden"))
  assert.equal(await js("$('miniPin').getAttribute('aria-pressed')"),'true')
  assert.equal(await js("$('miniFullscreen').checked"),process.platform==='win32')
  assert.ok(await js("$('miniWidth').value==='512'&&$('miniAlpha').value==='73'"))
  await js("$('miniDefaults').click()")
  assert.ok(await js("$('miniWidth').value==='420'&&$('miniAlpha').value==='100'&&!$('miniPinned').checked"))
  assert.ok(await js("!$('miniFullscreen').checked"))
  // At high DPI a frameless window can have one CSS pixel less usable
  // width than its native bounds. Check clipping against the actual viewport.
  async function resizePlayer(width,height){
    const tolerance=scale===1?0:1
    win.setSize(width,height)
    await until(`Math.abs(innerWidth-${width})<=${tolerance}&&Math.abs(innerHeight-${height})<=${tolerance}`)
    return js('innerWidth')
  }
  // Separate the two breakpoint probes so the previous size can't satisfy
  // the next check while an asynchronous resize is still in flight.
  for(const target of [360,397,588,398]){
    const width=await resizePlayer(target,Math.round(target/2.8))
    const buttons=await js(`['shuffle','miniSpeed','miniSound','prev','play','next','miniLike','barFromMini','expand']
      .filter(id=>!$(id).hidden).map(id=>{
        const {left,right,top,bottom}=$(id).getBoundingClientRect()
        return {id,left,right,top,bottom}
      })`)
    for(let i=0;i<buttons.length;i++){
      const b=buttons[i]
      assert.ok(b.left>=0&&b.right<=width&&b.right-b.left>=29,b.id+' clipped at '+width)
      if(i)assert.ok(buttons[i-1].right<=b.left+.25,b.id+' overlap at '+width+': '+JSON.stringify(buttons))
    }
    assert.ok(await js("Array.from(document.querySelectorAll('.miniGrip')).every(g=>{const r=g.getBoundingClientRect();return document.elementFromPoint(r.left+4,r.top+10)===g})"))
    if(target===360)await capture('mini-compact')
  }
  await resizePlayer(420,150)
  await until("getComputedStyle($('expand')).cursor.includes('data:image/png')")
  assert.ok(await js("document.elementFromPoint(16,16)?.closest('button')?.id==='miniPin'"))
  assert.ok(await js("document.elementFromPoint(49,16)?.closest('button')?.id==='miniSettings'"))
  assert.ok(await js("$('miniSpeed').textContent==='1.11×'&&!$('abControls').offsetWidth"))
  await capture('mini')
  await resizePlayer(1160,760)
  assert.deepEqual(await js('[current.audio,lineup.remaining(),lineup.at(0).audio]'),before)
  await js("$('nm').click();$('speedToggle').click();$('enableAB').click();$('abToggle').click();audio.currentTime=20")
  await until('!audio.seeking')
  await js("$('abToggle').click()")
  assert.ok(await js("segment.active()"))
  await js("$('queueToggle').click();$('next').click()")
  assert.ok(await js("!segment.active()&&$('abRegion').hidden&&$('abControls').hidden&&!$('enableAB').checked"))
  assert.equal(await js('current.audio'),first)
  await js("$('queueClear').click()")
  assert.ok(await js("!$('queueEmpty').hidden&&!lineup.remaining()"))
  await js("$('queueBrowse').click();rows.children[2].querySelector('.songMenu').click();$('queueLast').click()")
  assert.equal(await js("lineup.remaining()"),1)
  // Test events are confined to this renderer. They never reach the host keyboard.
  await js("startList(all,all[0]);window.demoKeys=localStorage.keys;window.testPress=(code,key=code)=>document.body.dispatchEvent(new KeyboardEvent('keydown',{code,key,bubbles:true,cancelable:true}));void 0")
  await js("testPress('PageUp');testPress('PageDown')")
  assert.ok(await js('current===all[0]'))
  await js("testPress('PageUp','MediaTrackNext');handleMedia('MediaNextTrack','session','nexttrack')")
  assert.ok(await js('current===all[1]'))
  await js("testPress('MediaTrackPrevious')")
  assert.ok(await js('current===all[0]&&demoKeys===localStorage.keys'))
  await js("handleMedia('MediaPlayPause','session','pause')")
  assert.ok(await js('audio.paused'))
  await js("handleMedia('MediaPlayPause','session','play')")
  await until('!audio.paused&&audio.readyState>=2')
  await js("audio.currentTime=12;handleMedia('MediaStop','session','stop')")
  await until('audio.paused&&audio.currentTime<.1')
  for(const command of ['pause','stop']){
    await js("outputs.refresh();window.requestedPlay=start();handleMedia('"+(command==='stop'?'MediaStop':'MediaPlayPause')+"','session','"+command+"');void 0")
    await js("window.requestedPlay")
    assert.ok(await js("audio.paused&&audio.currentTime<.1"))
  }
  await js("$('preferences').showModal();$('keyTab').click();$('mediaHelp').open=true")
  await delay(120)
  assert.deepEqual(registered,{})
  const beforeTest=await js('current.audio')
  await js("testPress('PageUp')")
  assert.equal(await js("$('mediaTest').textContent"),'Page Up')
  await js("testPress('KeyL','MediaTrackNext');handleMedia('MediaPreviousTrack','session','previoustrack');testPress('KeyL','MediaTrackNext')")
  assert.ok(await js("$('mediaTest').textContent.startsWith('Next Track')"))
  assert.equal(await js('current.audio'),beforeTest)
  assert.ok(await js("audio.paused&&demoKeys===localStorage.keys"))
  await js("$('toast').hidden=true")
  await capture('fn')
  await js("$('mediaHelp').open=false")
  await delay(120)
  assert.equal(registered.next,'Ctrl+Alt+Right')
  await js("document.querySelector('[data-key=dt]').click()")
  await delay(100)
  await js("testPress('MediaTrackNext')")
  assert.ok(await js("demoKeys===localStorage.keys&&$('keyHint').textContent.includes('системой')"))
  await js("$('preferences').close()")
  await resizePlayer(820,550)
  await js("$('lang').value='ja';$('lang').onchange();$('queueToggle').click();$('toast').hidden=true;setSpeed('custom')")
  assert.ok(await js("document.querySelector('.tools').scrollWidth<=document.querySelector('.tools').clientWidth+1"))
  await capture('small')
  if(local){
    for(const target of [820,940,981,1040,1101,1160]){
      const width=await resizePlayer(target,620)
      await js("$('rateNumber').value='1.38';$('rateNumber').onchange()")
      const overflow=await js("document.querySelector('.tools').scrollWidth-document.querySelector('.tools').clientWidth")
      assert.ok(overflow<=1,'Toolbar overflow at '+width+'px by '+overflow+'px')
    }
  }
  await js("$('nm').click()")
  await until("document.documentElement.scrollWidth<=innerWidth&&$('queueList').clientHeight>100")
  // Simulate an existing profile with one navigation key and a conflicting media key.
  await js("localStorage.removeItem('waveBackupV2');localStorage.keys=JSON.stringify({...shortcuts.defaults,prev:'PageDown',dt:'MediaNextTrack'});localStorage.favorites='[123]';localStorage.playlists='[]'")
  await load()
  await until("localStorage.waveBackupV2==='1'")
  const backup=JSON.parse(fs.readFileSync(path.join(temp,'before-v2.json'),'utf8'))
  assert.equal(backup.settings.favorites,'[123]')
  assert.equal(JSON.parse(backup.settings.keys).dt,'MediaNextTrack')
  await js("$('transferOpen').click()")
  await until("!$('dataLegacy').hidden")
  await js("$('dataLegacy').click()")
  await until("!$('dataReview').hidden&&!$('dataSource').hidden")
  assert.ok(await js("$('dataMode').value==='merge'&&$('dataRestore').hidden"))
  await js("$('transferView').close()")
  assert.ok(await js("!$('reservedWarning').hidden&&JSON.parse(localStorage.keys).dt==='MediaNextTrack'"))
  assert.equal(registered.dt,undefined)
  assert.equal(registered.prev,'PageDown')
  await js("startList(all,all[0]);handleMedia('MediaNextTrack','session','nexttrack')")
  assert.ok(await js("current===all[1]&&speed==='nm'"))
  await js("$('mediaKeys').click()")
  await delay(120)
  assert.equal(registered.dt,'MediaNextTrack')
  assert.equal(registered.prev,'PageDown')
  assert.equal(await js("localStorage.favorites"),'[123]')
  await js("$('preferences').showModal();$('keyTab').click();document.querySelector('[data-key=prev]').click()")
  await delay(120)
  await js("document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'F22',key:'F22',bubbles:true,cancelable:true}))")
  await until("document.querySelector('[data-key=prev]').textContent==='Page Down'&&JSON.parse(localStorage.keys).prev==='PageDown'")
  assert.equal(registered.prev,'PageDown')
  if(local)await resizePlayer(1160,760)
  await js("$('lang').value='ru';$('lang').onchange();startList(all.slice(0,3),all[0]);$('audioTab').click()")
  await until('!audio.paused&&audio.readyState>=2')
  assert.ok(await js("!audio.processed&&!$('normalize').checked&&!$('eqEnabled').checked&&$('fadeTime').value==='0'"))
  await js("$('preferences').close();$('theaterOpen').click()")
  assert.ok(await js("$('sceneView').open&&!audio.processed&&$('theaterTitle').textContent===music.title(current)"))
  await js("$('theaterMeter').click()")
  await until("audio.processed&&$('theaterRoot').dataset.mode==='meter'&&!audio.paused")
  await until("$('spectrum').getContext('2d').getImageData(0,0,1440,152).data.some(v=>v>0)")
  await capture('theater')
  await js("$('lyricToggle').click()")
  await until("$('lyricEditor').hidden&&$('lyricLines').children.length===5")
  await js("audio.currentTime=11")
  await until("!audio.seeking&&document.querySelector('#lyricLines .now')?.textContent==='Chorus'")
  await capture('lyrics')
  await js("$('theaterRoot').classList.add('idle')")
  await until("['lyricControls','lyricNudge','lyricQuickMark'].every(id=>getComputedStyle($(id)).pointerEvents==='none')&&getComputedStyle($('lyricLines')).opacity==='1'")
  await js("$('lyricPanel').dispatchEvent(new Event('pointermove',{bubbles:true}))")
  // Hidden Windows test windows can stop producing compositor frames after
  // a screenshot. Request frames for the fade before the idle timer restarts.
  await wc.capturePage()
  await delay(360)
  await wc.capturePage()
  await until("getComputedStyle($('lyricControls')).opacity==='1'&&!$('theaterRoot').classList.contains('idle')")
  await js("$('lyricEdit').click();$('lyricDelay').value='5';$('lyricDelay').onchange()")
  await until("$('lyricLines').children.length===5&&$('lyricDelay').value==='5'")
  await js("$('lyricDone').click()")
  await until("document.querySelector('#lyricLines .now')?.textContent==='Verse'")
  await js("$('lyricEdit').click();$('lyricVersion').value='russian';$('lyricBoth').checked=true;$('lyricVersion').onchange()")
  await until("!!$('lyricLines').querySelector('small')")
  await js("$('lyricDone').click();$('lyricLines').children[2].querySelector('small').click()")
  await until("!audio.seeking&&audio.currentTime>=15&&audio.currentTime<17&&document.querySelector('#lyricLines .now')?.textContent==='ПрипевChorus'")
  assert.ok(await js("!audio.paused"))
  await capture('45-lyrics')
  await js("$('lyricClose').click()")
  assert.ok(await js("$('lyricPanel').hidden&&!audio.paused&&$('theaterRoot').dataset.mode==='meter'"))
  await js("$('theaterPlay').click()")
  await until("audio.paused")
  await js("$('theaterPlay').click()")
  await until("!audio.paused")
  await js("$('powerSave').click()")
  assert.ok(await js("$('theaterMeter').disabled&&$('theaterRoot').dataset.mode==='cover'&&!audio.paused"))
  await js("$('powerSave').click();$('theaterClose').click();$('preferences').showModal();$('audioTab').click()")
  assert.ok(await js("!$('sceneView').open&&current===all[0]&&lineup.remaining()===2"))
  await js("$('fadeTime').value='4.5';$('fadeTime').oninput();$('normalize').click();$('eqEnabled').click();$('eqPreset').value='punch';$('eqPreset').onchange()")
  assert.ok(await js("audio.processed&&audio.prefs.fade===4.5&&audio.prefs.normalize&&$('band0').value==='3'&&$('audioPane').offsetWidth>0"))
  await capture('audio')
  assert.equal(hitsRead,0)
  if(local){
    await js("$('hits').click()")
    await until("$('hitInfo').textContent.startsWith('Удары')&&!$('hitChart').disabled")
    if(hitSkins.size){
      assert.equal(await js("$('hitSkin').options.length"),hitSkins.size+1)
      await js("$('hitSkin').selectedIndex=1;$('hitSkin').onchange()")
      await until("$('hitInfo').textContent.startsWith('Удары')&&$('hitSkin').value===localStorage.waveHitSkin")
      console.log('Local hitsound skins',hitSkins.size)
    }
    await capture('hitsounds')
    if(await js("$('hitChart').options.length>1")){
      await js("$('hitChart').selectedIndex=1;$('hitChart').onchange()")
      await until("$('hitInfo').textContent.startsWith('Удары')&&$('hitChart').selectedIndex===1")
    }
    await js("$('hitVolume').value=17;$('hitVolume').oninput();$('dt').click();audio.currentTime=20")
    await until("!audio.paused&&!audio.seeking&&audio.playbackRate===1.5")
    await js("$('hits').click();$('nm').click()")
    assert.ok(await js("$('hitOptions').hidden&&localStorage.waveHitVolume==='17'"))
  }
  await js("$('band2').value=2;$('band2').oninput();$('eqEnabled').click();$('eqEnabled').click()")
  assert.ok(await js("audio.prefs.preset==='custom'&&$('band2').value==='2'&&JSON.parse(localStorage.waveSound).custom[2]===2"))
  await js("$('preferences').close();audio.currentTime=audio.duration-3.2")
  await until('audio.mixing')
  assert.ok(await js('audio.prepared===all[1].audio'))
  await js("audio.pause();$('mute').click();$('mute').click()")
  assert.ok(await js("audio.paused&&audio.mixing&&!audio.muted"))
  await js("start()")
  await until('current.audio===all[1].audio&&!audio.paused&&!audio.mixing')
  assert.ok(await js('audio.currentTime>1&&audio.currentTime<5&&lineup.remaining()===1'))
  await js("audio.currentTime=audio.duration-3")
  await until("audio.mixing&&audio.prepared===all[2].audio")
  await js("lineup.clear();saveOrder()")
  assert.ok(await js("!audio.prepared&&!audio.mixing&&current===all[1]"))
  await js("audio.pause();$('eqReset').click()")
  assert.ok(await js("audio.prefs.preset==='flat'&&audio.prefs.custom.every(v=>v===0)"))
  await until("Number.isFinite(surface.level(audio.src))&&JSON.parse(localStorage.waveLevels)[audio.src]!=null")
  await js("startList(all.slice(0,3),all[0]);$('repeat').click()")
  await until("audio.readyState>=2&&!audio.paused&&audio.loop")
  await js("audio.currentTime=audio.duration-5")
  await until('!audio.seeking')
  await delay(400)
  assert.ok(await js("!audio.prepared&&!audio.mixing"))
  await js("$('repeat').click()")
  await until("audio.prepared===all[1].audio")
  await js("$('speedToggle').click();$('enableAB').click()")
  assert.ok(await js("!audio.prepared&&!audio.mixing"))
  await js("$('abClear').click();$('next').click()")
  await until("current===all[1]&&!audio.paused&&audio.readyState>=2")
  assert.ok(await js("audio.currentTime<1&&!audio.prepared"))
  await js("audio.pause();lineup.clear();lineup.enqueue({source:'превью',audio:'https://b.ppy.sh/preview/1.mp3'},true);audio.currentTime=audio.duration-5;start()")
  await until("!audio.paused&&!audio.seeking")
  await delay(400)
  assert.ok(await js("!audio.prepared&&!audio.mixing"))
  await js("audio.pause();lineup.clear();saveOrder()")
  await load()
  assert.ok(await js("audio.paused&&audio.prefs.fade===4.5&&audio.prefs.normalize&&audio.prefs.eq&&$('eqEnabled').checked"))
  await js("$('customCursor').click()")
  assert.ok(await js("!getComputedStyle($('play')).cursor.includes('data:image/png')"))
  await js("$('defaults').click()")
  assert.ok(await js("!localStorage.waveCursor&&getComputedStyle($('play')).cursor.includes('target.svg')"))
  // Test in a temporary profile only. Seeking and resuming must not add entries.
  await js("journal.clear();lineup.shuffle(false);startList(all.slice(0,3),all[0])")
  await until("!audio.paused&&audio.readyState>=2")
  await js("audio.currentTime=10")
  await until("!audio.seeking")
  assert.equal(await js("journal.history().length"),0)
  await until("journal.history().length===1")
  await js("audio.pause();start()")
  await until("!audio.paused")
  await js("audio.currentTime=audio.duration-3")
  await until("audio.mixing&&audio.prepared===all[1].audio")
  await js("rows.children[1].querySelector('.songMenu').click();$('hideTrack').click()")
  assert.ok(await js("current===all[0]&&!audio.mixing&&audio.prepared!==all[1].audio&&lineup.at(0)===all[2]"))
  await js("$('toast').querySelector('button').click();startList(all.slice(0,3),all[0])")
  await until("!audio.paused&&audio.readyState>=2")
  await js("audio.pause();$('like').click();rows.firstChild.querySelector('.songMenu').click();$('hideTrack').click()")
  assert.ok(await js("current===all[1]&&audio.paused&&!visible.includes(all[0])&&fav.has(music.favoriteKey(all[0]))&&journal.history().length===1"))
  await js("$('toast').querySelector('button').click()")
  assert.ok(await js("visible.includes(all[0])&&current===all[1]&&audio.paused"))
  await js("startList(all.slice(0,3),all[0]);$('queueToggle').click()")
  await until("!audio.paused&&audio.readyState>=2")
  await js("$('queueCurrent').querySelector('.songMenu').click();$('hideTrack').click()")
  await until("!audio.paused&&current===all[1]&&audio.readyState>=2")
  await js("audio.pause();$('queueBack').click();document.querySelector('[data-filter=hidden]').click()")
  assert.ok(await js("visible.length===1&&document.querySelector('.restoreTrack')&&visible[0].audio===all[0].audio"))
  await js("$('query').value='missing example xyz';$('query').oninput()")
  assert.equal(await js("visible.length"),0)
  await js("$('query').value='';$('query').oninput()")
  await js(`(()=>{
    const data=JSON.parse(localStorage.listening)
    for(let i=0;i<6;i++)music.record(data,all[i],120,true,'nm')
    localStorage.listening=JSON.stringify(data)
    journal.clear()
    for(let i=6;i>=0;i--)journal.record(all[i],Date.now()-i*245000-(i>=4?16*86400000:0))
  })()`)
  await load()
  await js("$('lang').value='ru';$('lang').onchange()")
  assert.ok(await js("!visible.includes(all[0])&&current.audio===all[1].audio&&journal.history().length===6"))
  for(const lang of ['en','ja','ru']){
    await js("$('lang').value='"+lang+"';$('lang').onchange()")
    assert.ok(await js("$('sources').scrollWidth<=$('sources').clientWidth+1"))
    await js("$('appearance').click()")
    assert.equal((await search('обучение'))[0],'helpOpen')
    assert.equal((await search('подключения'))[0],'discord')
    assert.ok((await search('оформление')).includes('cursorOpen'))
    assert.equal((await search('イコライザー'))[0],'eqEnabled')
    assert.ok(await js("$('settingMatches').firstElementChild.querySelector('span').textContent===tr('Эквалайзер')"))
    await js("$('preferences').close()")
    // The dialog close event resets search on a later frame. Don't let
    // the previous language's reset clear the next language's results.
    await wc.capturePage()
    await until("!$('preferences').open&&$('settingMatches').hidden&&!$('settingQuery').value")
  }
  await js("document.querySelector('[data-filter=hidden]').click();$('toast').hidden=true")
  await capture('hidden')
  await js("document.querySelector('.restoreTrack').click();$('toast').hidden=true;$('profileMenu').click();$('goHome').click()")
  assert.ok(await js("document.querySelectorAll('.historyTrack').length===3&&$('showHistory')"))
  await capture('recent')
  await js("$('wrappedButton').click()")
  assert.ok(await js("$('wrappedView').open&&$('wrappedPeriod').options.length>=3&&$('wrappedArt').getAttribute('aria-label').includes(tr('Чаще всего слушаю'))"))
  await js("$('wrappedPeriod').selectedIndex=2;$('wrappedPeriod').onchange()")
  assert.ok(await js("$('wrappedView').scrollHeight<=$('wrappedView').clientHeight+1"))
  assert.ok(await js("$('wrappedArt').getAttribute('aria-label').includes($('wrappedPeriod').selectedOptions[0].text.replace(/\\s+/g,' '))"))
  await capture('wrapped')
  await js("$('wrappedView').close()")
  await js("$('showHistory').click()")
  assert.ok(await js("document.querySelectorAll('.historyTrack').length===6&&document.querySelectorAll('.historyDay').length>=2"))
  await capture('history')
  await js("$('clearLog').click();$('cancelClear').click()")
  assert.equal(await js("journal.history().length"),6)
  await js("document.querySelectorAll('.historyTrack')[1].click()")
  await until("!audio.paused&&current.audio===all[2].audio")
  await js("audio.pause();document.querySelector('[data-page=playlists]').click()")
  assert.ok(await js("document.querySelectorAll('.mixTile:enabled').length===4"))
  await capture('mixes')
  await js("document.querySelector('[data-mix=added]').click()")
  assert.ok(await js("visible.length===50&&!$('saveMix').hidden&&$('editList').hidden&&$('addSongs').hidden"))
  await js("$('saveMix').click();$('nameList').querySelector('form').requestSubmit()")
  assert.ok(await js("visible.length===50&&shelf.personal()&&JSON.parse(localStorage.playlists)[0].songs.length===50"))
  await js("$('editList').click()")
  await js(`(async()=>{
    const paint=document.createElement('canvas')
    paint.width=400;paint.height=240
    const context=paint.getContext('2d')
    const testImage=new Image()
    testImage.src=all[0].cover||'assets/cursor.svg'
    await testImage.decode()
    context.drawImage(testImage,0,0,400,240)
    const data=new DataTransfer()
    data.items.add(new File([await new Promise(resolve=>paint.toBlob(resolve))],'art.png',{type:'image/png'}))
    $('coverInput').files=data.files
    await $('coverInput').onchange()
  })()`)
  assert.ok(await js("!$('coverCrop').hidden&&!$('cropOptions').hidden&&$('artError').textContent===''"))
  await js("$('coverZoom').value='1.3';$('coverZoom').oninput();$('coverCrop').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowRight'}))")
  await capture('playlist-art')
  await js("$('nameList').querySelector('form').requestSubmit();$('back').click()")
  await until("!!document.querySelector('.playlistTile .personalArt')?.naturalWidth")
  assert.ok(await js("JSON.parse(localStorage.playlists)[0].cover.startsWith('data:image/webp;base64,')"))
  await capture('playlists')
  await js("document.querySelector('.playlistTile').click();$('editList').click();$('autoArt').click();$('nameList').close()")
  assert.ok(await js("!!JSON.parse(localStorage.playlists)[0].cover"))
  await js("$('editList').click();$('autoArt').click();$('nameList').querySelector('form').requestSubmit()")
  assert.ok(await js("!JSON.parse(localStorage.playlists)[0].cover"))
  await js("rows.firstChild.querySelector('.songMenu').click();$('hideTrack').click()")
  assert.ok(await js("visible.length===49&&JSON.parse(localStorage.playlists)[0].songs.length===50"))
  await js("$('toast').querySelector('button').click()")
  assert.equal(await js("visible.length"),50)
  await js("$('profileMenu').click()")
  await capture('history-menu')
  await js("$('openGallery').click()")
  await until("$('artGallery').open&&$('artRows').childElementCount>=50")
  await js("$('artYear').value='2016';$('artSearch').value='Keizami';$('artSearch').oninput()")
  assert.equal(await js("document.querySelectorAll('.artGrid button').length"),1)
  await js("document.querySelector('.artGrid button').click()")
  assert.ok(await js("$('artByline').innerText.includes('d o _ o b')&&$('artByline').innerText.includes('@keizami')"))
  await js("$('artNavigation').firstChild.click()")
  await js("$('artYear').value='2025';$('artSeason').value='4';$('artSearch').value='kaito thighs';$('artSearch').oninput()")
  assert.equal(await js("document.querySelectorAll('.artGrid button').length"),1)
  await js("document.querySelector('.artGrid button').click()")
  assert.ok(await js("$('artByline').innerText.includes('Dreamxiety')&&$('artByline').innerText.includes('KAITO thighs.png')&&$('artNavigation').lastChild.disabled"))
  await js("$('artNavigation').firstChild.click();$('artSearch').value='';$('artSearch').oninput();document.querySelector('.artGrid button').click();$('artNavigation').lastChild.click()")
  assert.ok(await js("$('artByline').innerText.includes('h3p0')"))
  await js("$('artGallery').close();$('profileMenu').click()")
  console.log('PASS · gallery search, verified alias, source and navigation offline')
  await js("$('goHistory').click();$('clearLog').click();$('confirmClear').click()")
  assert.ok(await js("!journal.history().length&&account.mixes().frequent.length>=5&&!account.mixes().rediscover.length"))
  await js("startList([all[1]],all[1]);hideTrack(all[1])")
  assert.ok(await js("!current&&audio.paused&&!audio.prepared&&!lineup.active()&&!localStorage.waveQueue"))
  await js("$('toast').hidden=true;shelf.navigate('Все');$('filtersOpen').click()")
  await until("$('filtersPane').matches(':popover-open')&&$('filtersPane').offsetWidth>0")
  await js("$('filterMode').value='0';$('bpmFrom').value=155;$('bpmTo').value=180;$('starsFrom').value=5;$('filtersPane').oninput()")
  if(!local){
    assert.equal(await js("visible.length"),0)
    await js("$('filterMode').value='3';$('filterLang').value='日本語';$('filtersPane').oninput()")
    assert.ok(await js("visible.length===1&&visible[0]===all[0]"))
  }else{
    assert.ok(await js("visible.length>0&&visible.every(t=>t.charts.some(c=>c.mode===0&&c.stars>=5&&c.bpm>=155&&c.bpm<=180)||t.stableCopy?.charts.some(c=>c.mode===0&&c.stars>=5&&c.bpm>=155&&c.bpm<=180))"))
  }
  await js("$('filtersDone').click();$('filterReset').click()")
  assert.ok(await js("$('filterReset').hidden&&visible.length===all.length-1"))
  if(local){
    // Keep this test deterministic even when the daily Unplayed rotation changes.
    // Real scanned files, limited to a temporary 50-song library for the mix.
    await js(`(()=>{
      $('lang').value='en';$('lang').onchange()
      journal.clear()
      // Clearing history deliberately preserves cumulative play counts.
      const played=new Set(Object.values(JSON.parse(localStorage.listening||'{}').tracks||{})
        .filter(row=>row.plays>0).map(row=>journal.resolve(row)))
      const sample=all.filter(t=>t.setId!==1067069&&t.source!=='превью'&&!journal.hidden(t)&&!played.has(t)).slice(0,49)
      const when=sample[3].added
      const versions=all.filter(t=>t.setId===1067069).map(t=>({...t,added:when}))
      journal.sync([...sample.slice(0,3),...versions,...sample.slice(3)])
      shelf.navigate('playlists')
      document.querySelector('[data-mix=unplayed]').click()
    })()`)
    assert.ok(await js("visible.length===50&&visible.filter(t=>t.setId===1067069).length===1"))
    await js("Array.from(rows.children).find(row=>row.track.setId===1067069).click()")
    await until("!audio.paused&&audio.readyState>=2&&audio.currentTime>.2")
    assert.ok(await js("current.rate.bpm===160&&lineup.snapshot().rows.filter(row=>row[0]===1067069).length===1"))
    await capture('unplayed')
    await js("journal.sync(all);$('lang').value='ru';$('lang').onchange();shelf.navigate('Все','wonderful wonder (speed up ver.)')")
    assert.ok(await js("visible.length===1&&visible[0].versions.length===8&&visible[0].mapId===2234059"))
    await js("audio.pause();rows.firstChild.click()")
    await until("!audio.paused&&audio.readyState>=2&&audio.currentTime>.2")
    console.log('Wonderful Wonder',await js("[current.rate.bpm,current.mapId,audio.duration,audio.playbackRate]"))
    assert.ok(await js("audio.playbackRate===1&&audio.duration>190&&audio.duration<210&&current.rate.bpm===160"))
    await capture('one-speed')
    await js("$('query').value='';$('query').oninput();$('toast').hidden=true")
    assert.ok(await js("rows.querySelector('.selected').track.mapId===2234059&&!audio.paused&&$('locateTrack').title==='Показать в библиотеке'"))
    await capture('locate')
    await js("shelf.navigate('Все','wonderful wonder (speed up ver.)')")
    await js("$('filtersOpen').click();$('filterMode').value='0';$('bpmFrom').value=155;$('bpmTo').value=180;$('starsFrom').value=5;$('filtersPane').oninput()")
    await capture('filters')
    await js("$('resetCharts').click();$('filtersDone').click()")
    await js("rows.firstChild.querySelector('.songMenu').click();$('chooseVersion').click()")
    await capture('versions')
    await js("$('versionList').children[2].click()")
    await until("current.rate.bpm===180&&audio.readyState>=2&&audio.duration<190&&visible.length===1")
    await js("rows.firstChild.querySelector('.songMenu').click();$('chooseVersion').click();$('versionList').lastChild.click()")
    await until("visible.length===8")
    await js("rows.firstChild.querySelector('.songMenu').click();$('chooseVersion').click();$('versionList').firstChild.click()")
    await until("visible.length===1&&current.rate.bpm===160&&audio.readyState>=2&&audio.duration>190")
    await js("audio.pause()")
  }
  await js("audio.pause();$('transferOpen').click();$('dataExport').click()")
  await until("!$('dataExport').disabled")
  assert.ok(exported&&exported.includes('osu-wave-data'))
  assert.doesNotMatch(exported,/file:|discordPresence|waveOutput|osuProfile|userData/)
  await js("$('dataImport').click()")
  await until("!$('dataReview').hidden")
  await capture('transfer')
  if(local)await js("$('transferView').close()")
  if(!local){
    const reloaded=new Promise(resolve=>wc.once('did-finish-load',resolve))
    await js("$('dataApply').click()")
    await reloaded
    await until("!busy&&all.length===8500&&current&&audio.paused")
    assert.ok(rollback&&JSON.parse(rollback).format==='osu-wave-data')
    console.log('PASS · portable backup review, local pre-import snapshot and paused reload')
    // Exercise hide last. showInactive is deliberately simulated, so the
    // renderer will stay hidden and cannot be used for later resize checks.
    await js("startList([all[0]],all[0]);void 0")
    await until("!audio.paused&&!audio.seeking&&audio.readyState>=2")

    const {monitor}=require(path.join(source,'mini-fullscreen.cjs'))
    let report,visible=true
    const host={getBounds:()=>win.getBounds(),isDestroyed:()=>false,isVisible:()=>visible,isMinimized:()=>false,
      hide(){visible=false;win.hide()},showInactive(){visible=true}}
    const display={bounds:{x:0,y:0,width:1920,height:1080}}
    const watcher=monitor(host,{getDisplayMatching:()=>display,dipToScreenRect:(_,b)=>b},fn=>{report=fn;return ()=>{}})
    watcher.watch()
    report('0 0 1920 1080')
    assert.ok(!visible)
    const time=await js('audio.currentTime')
    await until('!audio.paused&&audio.currentTime>'+Number(time+.2))
    report('clear')
    await delay(250)
    assert.ok(visible&&await js('!audio.paused'))
    watcher.stop()
    console.log('PASS · muted playback continues across simulated fullscreen hide and return')
  }
  // Measure samples from the actual processing chain offline. Nothing plays on the user's speakers.
  const amplitudes=await js(`(async()=>{
    const run=async(eq,db,volume,music=1,hits=false)=>{
      const ctx=new OfflineAudioContext(1,24000,48000)
      const graph=sound.createGraph(ctx)
      const signal=ctx.createOscillator(),quiet=ctx.createGain()
      signal.frequency.value=1000
      quiet.gain.value=.1
      const path=graph.attach(signal.connect(quiet))
      path.volume(db)
      path.musicLevel(music,true)
      if(hits)quiet.connect(path.fader)
      graph.master.gain.value=volume
      graph.adjust({eq,preset:'custom',custom:[0,0,0,-6,0,0,0],fade:0,normalize:false})
      signal.start()
      const samples=(await ctx.startRendering()).getChannelData(0)
      return Math.max(...samples.slice(-2400))
    }
    return [await run(false,0,1),await run(true,0,1),await run(false,-6,1),await run(true,0,0),
      await run(false,0,1,0),await run(false,0,1,0,true),await run(false,0,0,0,true)]
  })()`)
  console.log('Offline samples (flat, EQ cut, volume trim, mute, no music, hits only, muted hits)',amplitudes)
  const [flat,cut,trim,mute,silent,hitsOnly,mutedHits]=amplitudes
  assert.ok(silent===0&&Math.abs(flat-hitsOnly)<.001&&mutedHits===0)
  assert.ok(flat>.09&&flat<.11&&cut/flat>.45&&cut/flat<.55&&trim/flat>.45&&trim/flat<.55&&mute===0)
  assert.deepEqual(errors,[])
  console.log('PASS · history, mixes, hiding, cursor, muted playback, EQ, crossfade, normalization, speed, A–B loop, outputs, queue, search, restore, languages, small window, Fn and media controls')
}
setTimeout(()=>app.exit(2),benchmark?900000:local?130000:75000)
app.whenReady().then(run).then(()=>app.exit(0),err=>{console.error(err);app.exit(1)})
