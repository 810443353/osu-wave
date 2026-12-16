const fs=require('node:fs')
const {join}=require('node:path')
if(process.platform!=='win32'||process.arch!=='x64')throw Error('Use Windows x64')
require('./build-bar.cjs')
const folder='dist/osu-wave'
const app=join(folder,'resources/app')
const copy=(from,to,filter)=>fs.cpSync(from,to,{recursive:true,filter})
fs.accessSync('node_modules/realm/prebuilds/node/realm.node')
copy('node_modules/electron/dist',folder,p=>!p.endsWith('default_app.asar'))
fs.renameSync(join(folder,'electron.exe'),join(folder,'osu-wave.exe'))
require('node:child_process').execFileSync(
  require.resolve('rcedit/bin/rcedit-x64.exe'),
  [join(folder,'osu-wave.exe'),'--set-icon','dist/osu-wave.ico'],
  {windowsHide:true,stdio:'inherit'}
)
fs.mkdirSync(app,{recursive:true})
copy('dist/wave.png',join(app,'wave.png'))
copy('dist/bar-metrics.exe',join(app,'bar-metrics.exe'))
// The packed timestamp distinguishes older uploads when a release tag is reused.
fs.writeFileSync(join(app,'package.json'),JSON.stringify({...require('../package.json'),builtAt:Date.now()}))
for(const file of ['LICENSE','README.md'])
  copy(file,join(app,file))
copy('src/assets/owc',join(app,'src/assets/owc'))
const files=[
  'cover.cjs','identity.cjs','site-login.cjs','oauth.cjs','story-files.cjs','storyboard.js','visuals.js','profile.css',
  'profile.cjs','music.js','shelf.js','shelf.css','account.js',
  'i18n.js','shortcuts.js','settings.js','tournaments.js','owc.json','packs.cjs',
  'main.cjs','preload.cjs','updates.cjs','discord.cjs','scan.cjs','collections.cjs','library.cjs','watch.cjs','taskbar.cjs',
  'index.html','ui.js','style.css','themes.js','surface.js','nightcore.js','icons.js',
  'pill.html','pill.js','pill-preload.cjs',
  'assets/wave.svg','assets/cursor.svg','assets/target.svg','assets/scrub.svg'
]
for(const file of files)copy(join('src',file),join(app,'src',file))
for(const [dir,info] of Object.entries(require('../package-lock.json').packages)){
  if(!dir||info.dev||!fs.existsSync(dir))continue
  copy(dir,join(app,dir),p=>!/[\\/]prebuilds[\\/](apple|android)$/.test(p))
}
