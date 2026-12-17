const fs=require('node:fs/promises')
const crypto=require('node:crypto')
const path=require('node:path')
const {parse,mark}=require('./lyrics.js')
const variants=['original','latin','english','russian']
const limit=128*1024

async function load(file,max){
  const info=await fs.lstat(file)
  if(!info.isFile()||info.size>max)throw Error('Invalid size')
  return fs.readFile(file,'utf8')
}
function settings(input){
  return {
    version:variants.includes(input?.version)?input.version:'original',
    both:input?.both===true,
    delay:Number.isInteger(input?.delay)?Math.max(-30000,Math.min(30000,input.delay)):0
  }
}
function create(dir,pick){
  const folder=path.join(dir,'lyrics')
  let pending=Promise.resolve()
  async function act(audio,action,options){
    // Accept only library URLs, already checked by the main process. Do not retain source file paths.
    const digest=crypto.createHash('sha256').update(audio).digest('hex')
    const file=path.join(folder,digest+'.json')
    const data={...settings(),files:{},marks:{}}
    try{
      // JSON can encode one control character as six ASCII bytes.
      const cached=JSON.parse(await load(file,limit*variants.length*6+512*1024))
      Object.assign(data,settings(cached))
      for(const key of variants){
        const text=cached.files?.[key]
        if(typeof text!=='string'||Buffer.byteLength(text)>limit)continue
        const parsed=parse(text)
        data.files[key]=text
        const taps=cached.marks?.[key]
        if(!parsed.synced&&Array.isArray(taps)&&taps.length<=parsed.lines.length&&
          taps.every((p,i)=>Array.isArray(p)&&p.length===2&&Number.isInteger(p[0])&&p[0]>=0&&p[0]<parsed.lines.length&&
            Number.isInteger(p[1])&&p[1]>=0&&p[1]<=86400000&&(!i||p[0]>taps[i-1][0]&&p[1]>taps[i-1][1])))data.marks[key]=taps
      }
    }catch(err){if(err.code!=='ENOENT')throw err}
    if(action==='get')return data
    if(!variants.includes(options?.version))throw Error('Invalid option')
    const version=options.version
    if(action==='import'||action==='paste'){
      let raw=options.text
      if(action==='import'){
        const input=await pick()
        if(!input)return
        if(!/\.(txt|lrc)$/i.test(input))throw Error('Unsupported file')
        raw=await load(input,limit)
      }
      if(typeof raw!=='string'||Buffer.byteLength(raw)>limit)throw Error('Invalid size')
      if(/[\0\uFFFD]/.test(raw)||!parse(raw).lines.some(l=>l.text))throw Error('Empty lyrics')
      data.files[version]=raw
      delete data.marks[version]
    }else if(action==='mark'){
      const parsed=parse(data.files[version])
      if(parsed.synced||options.line>=parsed.lines.length||!Number.isInteger(options.line)||options.line<0||
        options.at!==null&&!Number.isSafeInteger(options.at))throw Error('Invalid timing')
      const next=mark(data.marks[version]||[],options.line,options.at)
      if(!next)return {error:true,timing:true}
      data.marks[version]=next
    }else if(action==='clearMarks'){
      delete data.marks[version]
    }else if(action==='remove'){
      delete data.files[version]
      delete data.marks[version]
    }else if(action!=='prefs')throw Error('Unknown command')
    Object.assign(data,settings(options))
    if(action==='remove')data.version=Object.keys(data.files)[0]||'original'
    if(!Object.keys(data.files).length&&(action!=='prefs'||!data.delay)){
      if(action==='remove'||action==='prefs')await fs.unlink(file).catch(err=>{if(err.code!=='ENOENT')throw err})
      return data
    }
    await fs.mkdir(folder,{recursive:true})
    const tmp=file+'.'+crypto.randomUUID()+'.tmp'
    try{
      await fs.writeFile(tmp,JSON.stringify(data),{flag:'wx'})
      await fs.rename(tmp,file)
    }finally{await fs.unlink(tmp).catch(()=>{})}
    return data
  }
  return (audio,action,options)=>{
    pending=pending.then(()=>act(audio,action,options)).catch(()=>({error:true}))
    return pending
  }
}
module.exports={create}
