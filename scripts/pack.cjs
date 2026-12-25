const fs=require('node:fs')
const {join}=require('node:path')
const run=require('node:child_process').execFileSync
const windows=process.platform==='win32',mac=process.platform==='darwin'
if(!(windows||mac||process.platform==='linux')||!(process.arch==='x64'||mac&&process.arch==='arm64')){
  throw Error('Unsupported desktop target: '+process.platform+' '+process.arch)
}
require('./build-bar.cjs')
const connectPreview=process.argv.includes('--connect-preview')
// A numbered output can be built alongside a running Windows player.
const suffix=process.argv.find(arg=>/^--build-\d{1,8}$/.test(arg))?.slice(7)||''
const folder=(connectPreview?'dist/osu-wave-connect-preview19':'dist/osu-wave')+suffix
if(process.argv.includes('--fresh')&&fs.existsSync(folder))
  throw Error('A previous build exists. Keep it separately and use an empty dist/osu-wave path for a clean candidate.')
const bundle=join(folder,'osu!wave.app')
const app=mac?join(bundle,'Contents/Resources/app'):join(folder,'resources/app')
const copy=(from,to,filter)=>fs.cpSync(from,to,{recursive:true,filter,verbatimSymlinks:true})
fs.accessSync('node_modules/realm/prebuilds/node/realm.node')
// Electron installs its platform runtime lazily on a clean npm ci.
fs.accessSync(require('electron'))
const runtime=join('node_modules','electron','dist')
copy(mac?join(runtime,'Electron.app'):runtime,mac?bundle:folder,p=>!p.endsWith('default_app.asar'))
if(windows){
  fs.renameSync(join(folder,'electron.exe'),join(folder,'osu-wave.exe'))
  // Windows groups all Chromium subprocesses under this binary's version resource.
  // Keep the package name unchanged so Electron uses the existing beatloop profile.
  const {version:stableVersion,author,preview}=require('../package.json')
  const version=connectPreview?'2.727.0':stableVersion
  const meta={FileDescription:'osu!wave',ProductName:'osu!wave',CompanyName:author,
    InternalName:'osu-wave',OriginalFilename:'osu-wave.exe'}
  run(require.resolve('rcedit/bin/rcedit-x64.exe'),
    [join(folder,'osu-wave.exe'),'--set-icon','dist/osu-wave.ico',
      '--set-file-version',version+'.'+(connectPreview?19:preview||0),'--set-product-version',version,
      ...Object.entries(meta).flatMap(([name,value])=>['--set-version-string',name,value])],
    {windowsHide:true,stdio:'inherit'})
}else if(mac){
  const plist=join(bundle,'Contents/Info.plist')
  for(const [key,value] of Object.entries({CFBundleName:'osu!wave',CFBundleDisplayName:'osu!wave',
    CFBundleIdentifier:connectPreview?'io.github.tohrumeow.osuwave.preview':'io.github.tohrumeow.osuwave',CFBundleShortVersionString:connectPreview?'2.727.0':require('../package.json').version})){
    run('plutil',['-replace',key,'-string',value,plist])
  }
  run('iconutil',['-c','icns','dist/wave.iconset','-o',join(bundle,'Contents/Resources/electron.icns')])
  run('plutil',['-replace','CFBundleIconFile','-string','electron.icns',plist])
}else{
  fs.renameSync(join(folder,'electron'),join(folder,'osu-wave'))
}
fs.mkdirSync(app,{recursive:true})
require('./stretch.cjs')(app)
// Load the browser bundle only on explicit room creation or join. Include
// the redistribution notices for its bundled dependencies as well.
for(const name of ['peerjs/dist/peerjs.min.js','peerjs/LICENSE','webrtc-adapter/LICENSE.md',
  'sdp/LICENSE','peerjs-js-binarypack/LICENSE','eventemitter3/LICENSE','@msgpack/msgpack/LICENSE']){
  copy(join('node_modules',name),join(app,'node_modules',name))
}
copy('dist/wave.png',join(app,'dist','wave.png'))
if(windows)copy('dist/bar-metrics.exe',join(app,'bar-metrics.exe'))
if(windows)copy('dist/cursor-session.exe',join(app,'cursor-session.exe'))
// The packed timestamp distinguishes older uploads when a release tag is reused.
const metadata={...require('../package.json'),builtAt:Date.now()}
if(connectPreview)Object.assign(metadata,{name:'osu-wave-connect-preview',version:'2.727.0',preview:19,connectPreview:true})
for(const name of ['connect.cjs','export-library.cjs','export-audio.cjs'])
  copy(join('mobile',name),join(app,'mobile',name))
for(const name of ['connect.cjs','connect-worker.cjs','cloud-library.cjs','connect.css'])
  copy(join('src',name),join(app,'src',name))
for(const name of ['record_base','jacket0','jacket_gloss','classic_hero','vinyl_hero','vinyl_paper','pc_mobile','sky_stars']){
  const file=join('mobile','android','res','drawable-nodpi',name+'.png')
  copy(file,join(app,file))
}
fs.writeFileSync(join(app,'package.json'),JSON.stringify(metadata))
for(const file of ['LICENSE','README.md','README.ru.md'])
  copy(file,join(app,file))
copy('src/assets/owc',join(app,'src/assets/owc'))
const files=[
  'phone-export.cjs','pc-export.cjs','phone-export.js','phone-export.css','connect-view.js','connect-peer.js','play-order.js','queue.js','queue.css','backup.cjs','audio-output.js','playback.js','playback.css',
  'chart-tags.cjs','media-index.cjs','filters.js','filters.css','mode-scenes.js','library-modes.js','library-modes.css','assets/catch-girl.png','sources.cjs','sources.js',
  'sound.js','pitch.js','decks.js','skin-index.cjs','skin-cursor.cjs','system-cursor.cjs','cursor.js','cursor.css','tempo-index.cjs',
  'lyrics-file.cjs','lyrics-online.cjs','lyrics.js','lyrics-view.js','title-lookup.cjs','startup.cjs','hitsounds.cjs','hit-skins.cjs','hit-player.js','transfer.js','transfer-view.js',
  'cover.cjs','share.cjs','identity.cjs','oauth.cjs','story-files.cjs','storyboard.js','visuals.js','profile.css','theater.js','theater.css',
  'profile.cjs','music.js','recordings.js','listening.js','playlist-art.js','artists.js','shelf.js','shelf.css','wrapped.js','account.js',
  'artist-links.cjs','artist-view.js','artist-view.css','featured.json','popular.json',
  'gallery.cjs','gallery.js','gallery.css','gallery.json',
  'room.css','room.js','room-file.cjs','room-mirror.cjs','room-link.js','room-relay.js','room-view.js',
  'lastfm.cjs','scrobble.js',
  'i18n.js','shortcuts.js','settings.js','tournaments.js','owc.json','packs.cjs','zip-entries.cjs',
  'main.cjs','local-api.cjs','mini-window.cjs','mini-fullscreen.cjs','preload.cjs','updates.cjs','update-install.cjs','update-worker.cjs','update-signature.cjs','update-key.pem','discord.cjs','scan.cjs','rates.cjs','collections.cjs','library.cjs','watch.cjs','taskbar.cjs',
  'launch.html','launch.js','index.html','ui.js','style.css','vinyl.js','vinyl.css','guide.js','guide.css','themes.js','surface.js','nightcore.js','icons.js',
  'online-search.cjs','online-search.js','online-search.css',
  'map-store.cjs','map-import.cjs','plasma.cjs','plasma.qml','pill.html','pill.js','pill-preload.cjs','capsule.js',
  'assets/cursor.svg','assets/target.svg','assets/scrub.svg'
]
for(const file of files)copy(join('src',file),join(app,'src',file))
for(const [dir,info] of Object.entries(require('../package-lock.json').packages)){
  if(dir==='node_modules/signalsmith-stretch')continue
  if(!dir||info.dev||!fs.existsSync(dir))continue
  copy(dir,join(app,dir),p=>!/[\\/]prebuilds[\\/](apple|android)$/.test(p))
}
// Development build only. A release needs a Developer ID signature and notarization.
if(mac)run('codesign',['--force','--deep','--sign','-',bundle],{stdio:'inherit'})
