const {join}=require('node:path')
const {existsSync}=require('node:fs')
const {spawn}=require('node:child_process')
// Win32 RT_CURSOR = two hotspot words, BITMAPINFOHEADER, bottom-up BGRA and AND mask.
function resource(bitmap,n,x,y){
  if(!Buffer.isBuffer(bitmap)||!Number.isInteger(n)||n<16||n>128||bitmap.length!==n*n*4||
     ![x,y].every(v=>Number.isInteger(v)&&v>=0&&v<n))throw Error('Invalid cursor')
  const stride=4*Math.ceil(n/32)
  const data=Buffer.alloc(44+bitmap.length+stride*n)
  data.writeUInt16LE(x,0)
  data.writeUInt16LE(y,2)
  data.writeUInt32LE(40,4)
  data.writeInt32LE(n,8)
  data.writeInt32LE(2*n,12)
  data.writeUInt16LE(1,16)
  data.writeUInt16LE(32,18)
  let visible=0
  for(let i=0;i<n;i++){
    const start=4*n*(n-i-1)
    bitmap.copy(data,44+4*n*i,start,start+4*n)
    for(let j=0;j<n;j++){
      const alpha=bitmap[start+j*4+3]
      if(!alpha)data[44+bitmap.length+i*stride+(j>>3)]|=128>>(j%8)
      if(alpha>40)visible++
    }
  }
  if(visible<3)throw Error('Empty cursor')
  return data
}
function sessionInput(nativeImage,v){
  function pixels(url,size){
    if(typeof url!=='string'||url.length>130000||!/^data:image\/png;base64,[a-zA-Z0-9+/]+=*$/.test(url))throw Error('Invalid PNG')
    const bytes=Buffer.from(url.slice(22),'base64')
    if(bytes.length<33||bytes.readUInt32BE(16)!==size||bytes.readUInt32BE(20)!==size)throw Error('Invalid dimensions')
    const bitmap=nativeImage.createFromDataURL(url).toBitmap()
    if(bitmap.length!==size*size*4)throw Error('Invalid bitmap')
    return bitmap
  }
  if(!Number.isInteger(v?.size)||v.size<16||v.size>128||typeof v.trail!=='boolean')throw Error('Invalid cursor settings')
  const arrow=resource(pixels(v.image,v.size),v.size,v.x,v.y)
  const hand=v.hand==null?arrow:resource(pixels(v.hand,26),26,13,13)
  const tail=v.tail==null?'dot':pixels(v.tail,64).toString('base64')
  return [process.pid,arrow.toString('base64'),hand.toString('base64'),tail,v.trail?'trail':'plain',''].join('\n')
}
function create(nativeImage,checkOnly=false){
  let child,status='off',pending
  const path=join(__dirname,'..','cursor-session.exe')
  const exe=existsSync(path)?path:join(__dirname,'..','dist','cursor-session.exe')
  function state(next){
    status=next
    if(pending){
      const resolve=pending
      pending=null
      resolve(status)
    }
  }
  function stop(){
    if(child?.stdin.writable)child.stdin.end('restore\n')
  }
  async function handle(action,v){
    if(action==='status')return status
    if(action==='trail'){
      if(child?.stdin.writable&&typeof v==='boolean')child.stdin.write(v?'trail\n':'plain\n')
      return status
    }
    if(action==='restore'){
      if(!child)return status
      stop()
      if(pending)return status
      return new Promise(resolve=>{pending=resolve})
    }
    if(pending)return status
    if(action==='keep'&&child?.stdin.writable&&status==='trial'){
      child.stdin.write('keep\n')
      return new Promise(resolve=>{pending=resolve})
    }
    if(action!=='test'||child)return status
    try{
      const payload=sessionInput(nativeImage,v)
      const proc=spawn(exe,[checkOnly?'--check':'--session'],{windowsHide:true,stdio:['pipe','pipe','ignore']})
      child=proc
      proc.stdin.on('error',()=>{})
      let input=''
      proc.stdout.setEncoding('utf8')
      proc.stdout.on('data',chunk=>{
        input+=chunk
        const lines=input.split('\n')
        input=lines.pop()
        for(const line of lines)if(['trial','active'].includes(line.trim()))state(line.trim())
      })
      const close=code=>{
        if(child!==proc)return
        child=null
        state(code===0?'off':'error')
      }
      proc.on('error',()=>close(1))
      proc.on('close',close)
      proc.stdin.write(payload)
      return new Promise(resolve=>{pending=resolve})
    }catch{stop();return 'error'}
  }
  return {handle,stop}
}
module.exports={resource,create,sessionInput}
