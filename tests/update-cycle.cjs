// Run only in a disposable Actions checkout. Builds use a disposable publisher.
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const {spawn,execFileSync}=require('node:child_process')
const crypto=require('node:crypto')
const assert=require('node:assert/strict')
const {setTimeout:wait}=require('node:timers/promises')
const {digest}=require('../src/updates.cjs')
const lazer=process.env.CYCLE_LIBRARY==='lazer'
const win=process.platform==='win32'
const name=win?'osu-wave.exe':'osu-wave-linux-x64.AppImage'
const asset=i=>path.resolve('dist/candidate-'+i,name)

// Keep the song files separate from the executable. The only copy of the expected profile lives
// in the supervising test process, never in the updater or its backup folder.
function library(root){
  const files=[]
  for(let i=1;i<=6;i++){
    const folder=path.join(root,'Songs','Карта '+i)
    fs.mkdirSync(folder,{recursive:true})
    const wave=Buffer.alloc(16044)
    wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8)
    wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22)
    wave.writeUInt32LE(8000,24);wave.writeUInt32LE(16000,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34)
    wave.write('data',36);wave.writeUInt32LE(16000,40)
    for(let n=0;n<8000;n++)wave.writeInt16LE(Math.round(600*Math.sin(n*i*.11)),44+2*n)
    const audio=path.join(folder,'audio.wav'),map=path.join(folder,'map.osu')
    fs.writeFileSync(audio,wave)
    fs.writeFileSync(map,['osu file format v14','[General]','AudioFilename: audio.wav','Mode: 0',
      '[Metadata]','Title:Track '+i,'Artist:Artist '+i,'Creator:Cycle','Version:Test',
      'BeatmapID:'+(8100+i),'BeatmapSetID:'+(7100+i),'[TimingPoints]','0,500,4,2,0,100,1,0',''].join('\n'))
    files.push(audio,map)
  }
  if(lazer){
    // Realm's native event loop outlives db.close(). Isolate it from the test runner.
    execFileSync(process.execPath,[require.resolve('./update-lazer.cjs'),root],
      {input:JSON.stringify(files),stdio:['pipe','inherit','inherit'],timeout:30000,windowsHide:true})
    return JSON.parse(fs.readFileSync(path.join(root,'fixture-files.json'),'utf8'))
  }
  const config=path.join(root,'folders.json')
  fs.writeFileSync(config,JSON.stringify([path.join(root,'Songs')]))
  return [...files,config]
}

// Runs in the actual player renderer. Seed only on the first old-version launch.
async function profile(seed){
  const until=Date.now()+15000
  while(busy||all.length!==6){
    if(Date.now()>until)throw Error('Library count '+all.length+' busy '+busy)
    await new Promise(resolve=>setTimeout(resolve,100))
  }
  const rows=[...all].sort((a,b)=>a.setId-b.setId)
  const ids=list=>list.map(t=>t.setId)
  if(seed){
    favorite(rows[1]);favorite(rows[4])
    $('volume').value=27
    $('volume').oninput()
    setSpeed('dt')
    localStorage.order='title'
    localStorage.lang='ru'
    localStorage.autoUpdates='false'
    localStorage.playlists=JSON.stringify([
      {name:'Вечер ✦',songs:[5,0,3].map(i=>music.ref(rows[i]))},
      {name:'Daily',songs:[3,1,4,0].map(i=>music.ref(rows[i]))}
    ])
    window.dispatchEvent(new Event('wave-playlists-saved'))
    return
  }
  const tracks=rows.map(t=>[t.setId,t.mapId,t.title,t.artist,t.audio])
  const lists=JSON.parse(localStorage.playlists||'[]')
  const opened=[]
  for(const p of lists){
    await shelf.navigate('playlists')
    const tile=[...document.querySelectorAll('.playlistTile')].find(el=>el.querySelector('.meta div')?.textContent===p.name)
    if(!tile)throw Error('Missing playlist '+p.name)
    tile.click()
    opened.push([p.name,ids(shelf.tracks())])
  }
  await shelf.navigate('fav')
  const hearts=ids(shelf.tracks()).sort()
  const settings=[Number($('volume').value),speed,order,$('lang').value,$('autoUpdates').checked]
  const sources=rows.map(t=>t.source)
  const collections=(lastResult.collections||[]).map(c=>[c.source,c.name,c.missing,c.songs])
  const legacy=localStorage.getItem('waveMusicVolume')
  return {tracks,lists,opened,hearts,settings,sources,collections,legacy,favorites:JSON.parse(localStorage.favorites||'[]').sort()}
}

// Inject a transport fixture into test packages only. Drive the real renderer IPC.
function probe(profile){
  const {app}=require('electron')
  const fs=require('node:fs'),path=require('node:path')
  const root=process.env.CYCLE_DIR
  const mark=x=>fs.appendFileSync(path.join(root,'events'),x+'\n')
  const version=require('../package.json').version
  const old=version==='3.0.0'
  const first=old&&!fs.existsSync(path.join(root,'events'))
  const release=JSON.parse(fs.readFileSync(path.join(root,'release.json')))
  app.setPath('userData',root)
  mark('start '+version)
  require('electron').ipcMain.on('cycle-storage',(event,state)=>{
    mark('storage '+JSON.stringify(state))
    event.returnValue=true
  })
  app.once('quit',()=>mark('closed '+version))
  const fetchOriginal=globalThis.fetch
  globalThis.fetch=async(url,opts)=>{
    const address=String(url)
    if(address==='https://api.github.com/repos/tohrumeow/osu-wave/releases/latest')return Response.json(release)
    const file=release.assets.find(a=>a.browser_download_url===address)
    if(!file)return fetchOriginal(url,opts)
    mark('request '+file.name)
    if(file.name.endsWith('.sig')&&!fs.existsSync(path.join(root,'valid')))return new Response(Buffer.alloc(64))
    return new Response(require('node:stream').Readable.toWeb(fs.createReadStream(path.join(root,file.name))))
  }
  app.once('browser-window-created',(_,window)=>{
    const invoke=js=>window.webContents.executeJavaScript(js)
    let seed=first
    window.webContents.on('did-finish-load',async()=>{
      try{
        const data=await invoke('('+profile.toString()+')('+seed+')')
        if(seed){
          seed=false
          window.webContents.reload()
          return
        }
        mark('profile '+JSON.stringify(data))
        if(!old&&process.env.CYCLE_FAIL==='1'){
          // Crash after the migrated preferences have reached Chromium storage.
          window.webContents.session.flushStorageData()
          setTimeout(()=>process.exit(42),1200)
          return
        }
        mark('ui '+version)
        if(!first){
          setTimeout(()=>app.quit(),15000)
          return
        }
        const offer=await invoke("player.updates('check')")
        if(!offer.installable)throw Error(JSON.stringify(offer))
        const install="player.updates('install',"+JSON.stringify(offer.revision)+")"
        if(await invoke(install)!=='failed')throw Error('bad signature accepted')
        mark('rejected')
        fs.writeFileSync(path.join(root,'valid'),'ok')
        if(process.env.CYCLE_LIBRARY==='lazer'){
          // Last save by the old build: path hearts, two volume controls and no v2 backup.
          await invoke(`(()=>{
            const tracks=[...all].sort((a,b)=>a.setId-b.setId)
            localStorage.favorites=JSON.stringify([tracks[1].audio,tracks[4].audio])
            localStorage.volume='54'
            localStorage.waveMusicVolume='50'
            localStorage.removeItem('waveBackupV2')
            window.dispatchEvent(new Event('wave-playlists-saved'))
          })()`)
          window.webContents.session.flushStorageData()
        }
        const result=await invoke(install)
        if(result!=='restart')throw Error('install '+result)
      }catch(e){mark('error '+e);app.exit(1)}
    })
  })
}
async function run(){
  assert.equal(process.env.GITHUB_ACTIONS,'true')
  assert.equal(process.env.GITHUB_WORKFLOW,'Desktop update cycle')
  const pair=crypto.generateKeyPairSync('ed25519')
  fs.writeFileSync('src/update-key.pem',pair.publicKey.export({format:'pem',type:'spki'}))
  const main='src/main.cjs'
  fs.writeFileSync(main,'('+probe.toString()+')('+profile.toString()+');\n'+fs.readFileSync(main,'utf8'))
  // Observe storage after the normal preload, before the renderer runs its migrations.
  fs.appendFileSync('src/preload.cjs',`
if(process.isMainFrame&&location.protocol==='file:'&&location.pathname.endsWith('/index.html'))
  ipc.sendSync('cycle-storage',[localStorage.volume,localStorage.getItem('waveMusicVolume'),JSON.parse(localStorage.favorites||'[]')])
`)
  const meta=require('../package.json')
  delete meta.preview
  for(const i of [1,2]){
    meta.version=i===1?'3.0.0':'3.1.0'
    fs.writeFileSync('package.json',JSON.stringify(meta))
    for(const script of ['pack','candidate'])
      execFileSync(process.execPath,['scripts/'+script+'.cjs','--build-'+i],{stdio:'inherit',windowsHide:true})
  }
  await require('../scripts/update-signing.cjs').signFile(asset(2),meta,pair.privateKey)
  const previous=await digest(asset(1)),next=await digest(asset(2))
  assert.notEqual(previous,next)
  const release={tag_name:'v3.1',assets:[]}
  for(const suffix of ['','.sig']){
    const file=asset(2)+suffix
    release.assets.push({name:name+suffix,state:'uploaded',size:fs.statSync(file).size,digest:await digest(file),
      browser_download_url:'https://github.com/tohrumeow/osu-wave/releases/download/v3.1/'+name+suffix})
  }
  for(const fail of [false,true]){
    const root=fs.mkdtempSync(path.join(process.env.RUNNER_TEMP,'cycle-'))
    const files=library(root)
    const hashes=await Promise.all(files.map(digest))
    const file=path.join(root,win?'player.exe':'player.AppImage')
    fs.copyFileSync(asset(1),file)
    for(const suffix of ['','.sig'])fs.copyFileSync(asset(2)+suffix,path.join(root,name+suffix))
    fs.writeFileSync(path.join(root,'release.json'),JSON.stringify(release))
    const launch=()=>spawn(file,[],{env:{...process.env,CYCLE_DIR:root,CYCLE_FAIL:fail?'1':'0',APPIMAGE_EXTRACT_AND_RUN:'1'},windowsHide:true,stdio:'inherit'})
    const child=launch()
    child.on('exit',code=>console.log('First launcher exited',code))
    let events='',swapped=false
    const end=Date.now()+240000
    while(Date.now()<end){
      await wait(500)
      if(!fs.existsSync(path.join(root,'events')))continue
      const log=fs.readFileSync(path.join(root,'events'),'utf8')
      if(log!==events){console.log(log.slice(events.length));events=log}
      assert(!log.includes('error '),log)
      if(!log.includes('start 3.1.0'))continue
      if(!swapped){assert.equal(await digest(file),next);swapped=true}
      if(fs.readdirSync(root).some(n=>n.startsWith('.osuwave-update-')))continue
      if(fail&&log.split('ui 3.0.0').length!==3)continue
      break
    }
    assert(swapped&&events.includes('rejected')&&events.includes('ui 3.0.0'))
    assert.equal(events.split('request '+name+'\n').length,2)
    assert.equal(events.split('request '+name+'.sig\n').length,3)
    assert.equal(fs.readdirSync(root).some(n=>n.startsWith('.osuwave-update-')),false)
    if(fail)assert.equal(events.split('ui 3.0.0').length,3)
    else assert(events.includes('ui 3.1.0'))
    assert.equal(await digest(file),fail?previous:next)
    if(lazer){
      const read=()=>fs.readFileSync(path.join(root,'events'),'utf8')
      const deadline=Date.now()+60000
      while(!read().trim().endsWith('closed '+(fail?'3.0.0':'3.1.0'))){
        if(Date.now()>deadline)throw Error('Missing clean shutdown')
        await wait(250)
      }
      const backup=path.join(root,'before-v2.json')
      const backupDigest=await digest(backup)
      const saved=JSON.parse(fs.readFileSync(backup,'utf8'))
      assert.equal(saved.format,1)
      assert.equal(saved.settings.volume,'54')
      assert.deepEqual(JSON.parse(saved.settings.favorites),[files[2],files[8]].map(f=>pathToFileURL(f).href))
      await wait(1000)
      launch()
      while(read().split('\nprofile ').length<(fail?5:4)){
        if(Date.now()>deadline)throw Error('Missing profile on second launch: '+read().slice(-300))
        await wait(250)
      }
      events=read()
      assert.equal(await digest(backup),backupDigest)
      const states=events.split('\n').filter(line=>line.startsWith('storage ')).map(line=>JSON.parse(line.slice(8)))
      console.log('Storage at startup',states)
      assert.equal(states.length,fail?5:4)
      assert.deepEqual(states[2],['54','50',JSON.parse(saved.settings.favorites)])
      for(const state of states.slice(3))assert.deepEqual(state,['27',null,['map:7102:8102','map:7105:8105']])
      console.log('PASS migration, backup and repeat launch',fail?'rollback':'install')
    }
    const snapshots=events.split('\n').filter(line=>line.startsWith('profile ')).map(line=>JSON.parse(line.slice(8)))
    assert.equal(snapshots.length,(fail?3:2)+Number(lazer))
    const [before,...after]=snapshots
    assert.deepEqual(before.tracks,Array.from({length:6},(_,i)=>[7101+i,8101+i,'Track '+(i+1),'Artist '+(i+1),pathToFileURL(files[2*i]).href]))
    assert.deepEqual(before.opened,[['Вечер ✦',[7106,7101,7104]],['Daily',[7104,7102,7105,7101]]])
    assert.deepEqual(before.hearts,[7102,7105])
    assert.deepEqual(before.favorites,['map:7102:8102','map:7105:8105'])
    assert.deepEqual(before.settings,[27,'dt','title','ru',false])
    assert.deepEqual(before.sources,Array(6).fill(lazer?'lazer':'stable'))
    assert.equal(before.legacy,null)
    if(lazer)assert.deepEqual(before.collections,[['lazer','lazer ✦',0,[8,0,4].map(i=>pathToFileURL(files[i]).href)]])
    for(const snapshot of after)assert.deepEqual(snapshot,before)
    assert.deepEqual(await Promise.all(files.map(digest)),hashes)
    console.log('PASS profile',fail?'rollback':'install',process.env.CYCLE_LIBRARY,'6 tracks, 2 playlists, 2 favorites, 5 settings, file digests:',files.length)
    console.log(fail?'PASS rollback and original UI':'PASS install and startup receipt',await digest(file))
  }
}
run().catch(e=>{console.error(e);process.exit(1)})
