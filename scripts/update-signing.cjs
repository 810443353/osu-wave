const fs=require('node:fs')
const path=require('node:path')
const crypto=require('node:crypto')
const {spawnSync}=require('node:child_process')
const {digest,releaseTag}=require('../src/updates.cjs')
const pin=path.resolve(__dirname,'../src/update-key.pem')
const vault=process.platform==='win32'&&path.join(process.env.LOCALAPPDATA,'osu-wave','update-signing','desktop.dpapi')

function dpapi(action,bytes){
  if(!vault)throw Error('Use the Windows release account')
  const shell=path.join(process.env.SystemRoot,'System32','WindowsPowerShell','v1.0','powershell.exe')
  const result=spawnSync(shell,['-NoProfile','-NonInteractive','-Command',[
    "$ErrorActionPreference='Stop'",
    'Add-Type -AssemblyName System.Security',
    '$inputBytes=[Convert]::FromBase64String([Console]::In.ReadToEnd())',
    '$outputBytes=[Security.Cryptography.ProtectedData]::'+action+'($inputBytes,$null,[Security.Cryptography.DataProtectionScope]::CurrentUser)',
    '[Console]::Write([Convert]::ToBase64String($outputBytes))'
  ].join(';')],{input:bytes.toString('base64'),windowsHide:true})
  if(result.status!==0||!result.stdout.length)throw Error('Windows key protection failed')
  return Buffer.from(result.stdout.toString(),'base64')
}
function initialize(){
  if(!vault||fs.existsSync(pin)||fs.existsSync(vault))throw Error('Requires Windows and an unused key location. Never replace a released pin.')
  const {privateKey,publicKey}=crypto.generateKeyPairSync('ed25519')
  const bytes=privateKey.export({format:'der',type:'pkcs8'})
  const locked=dpapi('Protect',bytes)
  if(!dpapi('Unprotect',locked).equals(bytes))throw Error('Key storage failed')
  bytes.fill(0)
  fs.mkdirSync(path.dirname(vault),{recursive:true})
  fs.writeFileSync(vault,locked,{flag:'wx'})
  fs.writeFileSync(pin,publicKey.export({format:'pem',type:'spki'}),{flag:'wx'})
}
function releaseKey(){
  if(!vault||!fs.existsSync(vault))throw Error('Use the original Windows release account')
  const bytes=dpapi('Unprotect',fs.readFileSync(vault))
  try{
    const key=crypto.createPrivateKey({key:bytes,type:'pkcs8',format:'der'})
    if(!crypto.createPublicKey(key).equals(crypto.createPublicKey(fs.readFileSync(pin))))throw Error('Wrong release key')
    return key
  }finally{bytes.fill(0)}
}
async function signFile(file,meta,key=releaseKey()){
  const {message,verifySignature}=require('../src/update-signature.cjs')
  const stat=fs.lstatSync(file)
  if(!stat.isFile()||meta.preview)throw Error('Expected stable release file')
  const asset={name:path.basename(file),tag:releaseTag(meta.version),size:stat.size,digest:await digest(file)}
  const sig=crypto.sign(null,message(asset),key)
  verifySignature(asset,sig)
  fs.writeFileSync(file+'.sig',sig,{flag:'wx'})
  console.log('Signed',asset.tag,asset.name)
}
if(require.main===module&&process.argv[2]==='init')initialize()
module.exports={signFile,releaseKey,configured:!!vault&&fs.existsSync(vault)}
