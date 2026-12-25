const fs=require('node:fs')
const {createHash}=require('node:crypto')
const endpoint='https://api.github.com/repos/tohrumeow/osu-wave/releases/latest'

function version(tag){
  const m=/^v?(\d{1,6})\.(\d{1,6})(?:\.(\d{1,6}))?$/i.exec(tag)
  return m&&[+m[1],+m[2],+(m[3]||0)]
}
// v1 used padded minor numbers. Starting with v2 use the public v2.1 format.
function releaseTag(input){
  const [major,minor,patch]=version(input)
  return 'v'+major+'.'+(major===1&&minor?String(minor).padStart(2,'0'):minor)+(patch?'.'+patch:'')
}

function buildLabel({version,preview}){
  return releaseTag(version)+(preview?' Preview '+preview:'')
}

// Only return a short, plain-text summary. Release links never become actions.
function notes(body){
  if(typeof body!=='string')return {}
  const sections={default:[],en:[],ru:[],ja:[],zh:[]}
  const shared=[]
  let key='default',localized=false
  for(const raw of body.slice(0,32000).replace(/<!--[\s\S]*?-->/g,'').split(/\r?\n/)){
    const line=raw.trim()
    if(!line)continue
    if(/^#{1,6}\s/.test(line)){
      const heading=line.replace(/^#+\s*/,'').toLowerCase()
      const lang=/^what['’]s new|^changes|^english$|^en$/.test(heading)?'en'
        :/^что нового|^изменения|^русский$|^ru$/.test(heading)?'ru'
        :/^简体中文|^中文|^zh$|^更新内容.*(?:中文|zh)/.test(heading)?'zh'
        :/^更新内容.*(?:日本語|ja)|^変更点|^日本語$|^ja$/.test(heading)?'ja'
        :/^更新内容/.test(heading)?'shared':''
      if(lang){key=lang;localized=true}
      else if(localized||/^download|^скачать|^ダウンロード|^下载/.test(heading))key=null
      continue
    }
    const lines=key==='shared'?shared:sections[key]
    if(!lines||lines.length>=4)continue
    const text=line.replace(/^([-*+•]|\d+[.)])\s+/,'').replace(/!\[.*?\]\(.*?\)/g,'')
      .replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/<[^>]*>|https?:\/\/\S+|\*\*|__|\x60/g,'')
      .replace(/[\u202a-\u202e\u2066-\u2069]/g,'').trim()
    if(text)lines.push(text.length>154?text.slice(0,151)+'…':text)
  }
  // 更新内容 is also the Japanese heading in the original EN/RU/JA release template.
  if(shared.length){
    const japanese=/[ぁ-んァ-ン]/.test(shared.join(''))||
      (sections.en.length&&sections.ru.length&&!sections.ja.length)
    const target=japanese?'ja':'zh'
    sections[target]=sections[target].concat(shared).slice(0,4)
  }
  return Object.fromEntries(Object.entries(sections).filter(([,lines])=>lines.length))
}

async function digest(file){
  const hash=createHash('sha256')
  for await(const chunk of fs.createReadStream(file))hash.update(chunk)
  return 'sha256:'+hash.digest('hex')
}

async function compareRelease(release,installed,localHash){
  const current=version(installed.version),latest=version(release?.tag_name)
  if(!current||!latest||release.draft||release.prerelease)return {status:'unavailable'}
  const diff=latest[0]-current[0]||latest[1]-current[1]||latest[2]-current[2]
  const same={status:'current'}
  if(diff<0)return same
  const filename=installed.platform==='linux'?'osu-wave-linux-'+installed.arch+'.AppImage'
    :installed.platform==='darwin'?'osu-wave-macos-'+installed.arch+'.dmg':'osu-wave.exe'
  const asset=release.assets?.find(a=>a.name===filename&&a.state==='uploaded')
  if(!asset)return {status:'unavailable'}
  if(!diff&&!installed.preview){
    // Hash only the portable launcher, never the extracted Electron binary.
    // The local timestamp also prevents offering a rollback to a new build.
    if(!installed.builtAt||!localHash)return same
    const uploaded=Date.parse(asset.created_at)
    if(!Number.isFinite(uploaded)||!/^sha256:[a-f0-9]{64}$/.test(asset.digest))return {status:'unavailable'}
    if(uploaded<=installed.builtAt||asset.digest===await localHash())return same
  }
  const tag=releaseTag(release.tag_name)
  return {status:'available',tag,sameVersion:!diff&&!installed.preview,revision:tag+'-'+(asset.digest||asset.id),notes:notes(release.body)}
}

function createChecker(installed,launcher,request=fetch,onRelease=()=>{}){
  let hash,pending
  const fingerprint=launcher&&installed.builtAt?async()=>hash??(hash=await digest(launcher)):null
  async function check(){
    const response=await request(endpoint,{
      headers:{Accept:'application/vnd.github+json','User-Agent':'osu-wave'},
      redirect:'error',credentials:'omit',signal:AbortSignal.timeout(10000)
    })
    if(!response.ok)throw Error('Release unavailable')
    const release=await response.json()
    const result=await compareRelease(release,installed,fingerprint)
    onRelease(result,release)
    return result
  }
  return ()=>pending??=check().catch(()=>({status:'unavailable'})).finally(()=>{pending=null})
}
// Only the checked GitHub release can produce a notification. Never use text,
// commands or external links supplied by the renderer or the release body.
function createUpdateAlerts({platform,tray,Notification,icon,tr,open}){
  let latest,announced,notice
  const click=()=>{if(latest?.revision===announced)Promise.resolve(open()).catch(()=>{})}
  if(platform==='win32')tray.on('balloon-click',click)
  function remember(result){
    if(result?.status==='available')latest=result
    if(result?.status==='current')latest=null
    return result
  }
  function notify(revision){
    if(!latest||!revision||revision!==latest.revision||announced===revision)return false
    const title='osu!wave · '+tr(latest.sameVersion?'Доступна новая сборка':'Доступно обновление')+' '+latest.tag
    const body=tr('Нажмите, чтобы посмотреть обновление.')
    try{
      if(platform==='win32'){
        // The portable EXE has no installer-created Start menu shortcut.
        tray.displayBalloon({title,content:body,icon,iconType:'custom',noSound:true,respectQuietTime:true})
      }else{
        if(!Notification.isSupported())return false
        notice?.close()
        const n=new Notification({title,body,icon,silent:true})
        notice=n
        n.on('click',()=>{if(notice===n)click()})
        const clear=()=>{if(notice===n)notice=null}
        n.on('close',clear)
        n.on('failed',clear)
        n.show()
      }
      announced=revision
      return true
    }catch{return false}
  }
  return {remember,notify}
}
module.exports={digest,createChecker,compareRelease,notes,releaseTag,buildLabel,createUpdateAlerts}
