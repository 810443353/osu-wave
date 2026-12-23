const {createPublicKey,verify}=require('node:crypto')
const {readFileSync}=require('node:fs')
const {join}=require('node:path')
const publisher=createPublicKey(readFileSync(join(__dirname,'update-key.pem')))
if(publisher.asymmetricKeyType!=='ed25519')throw Error('Invalid update key')

function message({tag,name,size,digest}){
  if(!['osu-wave.exe','osu-wave-linux-x64.AppImage'].includes(name)||
    !/^v\d{1,6}\.\d{1,6}(\.\d{1,6})?$/.test(tag)||!Number.isSafeInteger(size)||
    size<1024||size>1024**3||!/^sha256:[a-f0-9]{64}$/.test(digest))throw Error('signature metadata')
  return Buffer.from(JSON.stringify(['osu!wave/desktop-update/v1',tag,name,size,digest]))
}
function verifySignature(asset,signature){
  if(signature.length!==64||!verify(null,message(asset),publisher,signature))throw Error('signature')
}
module.exports={message,verifySignature}
