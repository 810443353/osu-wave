// Standalone service, never included in the desktop package.
// No database. Each client stores its own sealed Last.fm grant or session.
const {randomBytes,createHash,createHmac,createCipheriv,createDecipheriv}=require('node:crypto')
const hex=s=>typeof s==='string'&&/^[0-9a-f]{32}$/i.test(s)
const text=s=>typeof s==='string'&&s.trim()===s&&s.length>0&&s.length<=256&&!/[\\\x00-\x1f]|:\/\//.test(s)&&!s.startsWith('/')
const denied=()=>({error:6})
const exact=(obj,fields)=>fields.length===Object.keys(obj).length&&fields.every(f=>Object.hasOwn(obj,f))
async function json(response){
  const chunks=[]
  let total=0
  for await(const part of response.body){
    if((total+=part.byteLength)>65536)throw Error('response')
    chunks.push(part)
  }
  return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
function create({env=process.env,request=fetch,now=()=>Math.floor(Date.now()/1000)}={}){
  const key=env.OSUWAVE_LASTFM_KEY,secret=env.OSUWAVE_LASTFM_SECRET
  const master=hex(key)&&hex(secret)&&createHmac('sha256',secret).update('osu-wave/session/v1/'+key).digest()
  function seal(kind,value){
    const nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',master,nonce)
    cipher.setAAD(Buffer.from(kind))
    const data=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()])
    return Buffer.concat([nonce,cipher.getAuthTag(),data]).toString('base64url')
  }
  function unseal(kind,token){
    if(typeof token!=='string'||!/^[a-zA-Z0-9_-]{40,1024}$/.test(token))return
    try{
      const data=Buffer.from(token,'base64url')
      const d=createDecipheriv('aes-256-gcm',master,data.subarray(0,12))
      d.setAAD(Buffer.from(kind))
      d.setAuthTag(data.subarray(12,28))
      return JSON.parse(Buffer.concat([d.update(data.subarray(28)),d.final()]).toString('utf8'))
    }catch{return}
  }
  async function last(method,args){
    if(!master)return {error:10}
    const data={method,api_key:key}
    if(method==='auth.getToken'){
      if(!exact(args,[]))return denied()
    }else if(method==='auth.getSession'){
      if(!exact(args,['grant']))return denied()
      const grant=unseal('grant',args.grant)
      if(!grant||grant.until<=now())return {error:15}
      data.token=grant.token
    }else if(method==='track.updateNowPlaying'||method==='track.scrobble'){
      const save=method==='track.scrobble'
      if(!exact(args,['artist','track','duration','sk',...(save?['timestamp']:[])])||
        !text(args.artist)||!text(args.track)||!Number.isInteger(args.duration)||args.duration<1||args.duration>86400)return denied()
      if(save&&(!Number.isInteger(args.timestamp)||args.timestamp>now()+5||args.timestamp<now()-14*86400||args.duration<=30))return denied()
      const sk=unseal('session',args.sk)
      if(!sk)return {error:9}
      Object.assign(data,{artist:args.artist,track:args.track,duration:args.duration,sk})
      if(save)data.timestamp=args.timestamp
    }else return denied()
    const signature=Object.keys(data).sort().map(k=>k+data[k]).join('')
    const api_sig=createHash('md5').update(signature+secret).digest('hex')
    const body=new URLSearchParams({...data,api_sig,format:'json'})
    const get=method.startsWith('auth.')
    const res=await request('https://ws.audioscrobbler.com/2.0/'+(get?'?'+body:''),{
      method:get?'GET':'POST',body:get?undefined:body,redirect:'error',signal:AbortSignal.timeout(8500),
      headers:{'User-Agent':'osu!wave/2.0 (https://github.com/tohrumeow/osu-wave)'}
    })
    const result=await json(res)
    if(!res.ok||result.error)return {error:Number(result.error)||11}
    if(method==='auth.getToken'){
      // Desktop auth tokens can contain letters outside the hex alphabet.
      if(typeof result.token!=='string'||!/^[a-z0-9_-]{8,128}$/i.test(result.token))return {error:11}
      return {client:key,token:result.token,grant:seal('grant',{token:result.token,until:now()+3600})}
    }
    if(method==='auth.getSession'){
      const {name,key:sk}=result.session||{}
      if(!text(name)||typeof sk!=='string'||!/^[a-zA-Z0-9_-]{16,128}$/.test(sk))return {error:11}
      return {session:{name,key:seal('session',sk)}}
    }
    if(method==='track.scrobble'){
      const {accepted,ignored}=result.scrobbles?.['@attr']||{}
      if(![0,1].includes(+accepted)||+accepted + +ignored!==1)return {error:11}
      return {scrobbles:{'@attr':{accepted:+accepted,ignored:+ignored}}}
    }
    return {ok:true}
  }
  const limits=new Map()
  function limited(address,method){
    const action=method.startsWith('auth.')?'auth':'track'
    const k=address+'/'+action
    let row=limits.get(k)
    if(!row||row.until<=now()){
      if(limits.size>4096)for(const [ip,r] of limits)if(r.until<=now())limits.delete(ip)
      if(limits.size>4096)return true
      limits.set(k,row={until:now()+60,count:0})
    }
    return ++row.count>({auth:24,track:120})[action]
  }
  return async function serve(req,res){
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Content-Type','application/json; charset=utf-8')
    res.setHeader('X-Content-Type-Options','nosniff')
    const send=(status,value)=>{res.statusCode=status;res.end(JSON.stringify(value))}
    if(req.method==='GET'&&req.url==='/api/wave')return send(200,{app:'osu-wave',version:1,lastfm:!!master})
    if(req.method!=='POST'||req.url!=='/api/wave'||req.headers.origin||
      !/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return send(400,denied())
    let input
    try{
      if(+req.headers['content-length']>4096)return send(413,denied())
      let body=req.body
      if(body===undefined){
        const chunks=[]
        let n=0
        for await(const chunk of req){
          if((n+=chunk.length)>4096)return send(413,denied())
          chunks.push(chunk)
        }
        body=Buffer.concat(chunks).toString('utf8')
      }
      input=typeof body==='string'?JSON.parse(body):body
      if(!input||Buffer.byteLength(JSON.stringify(input))>4096||!exact(input,['method','args'])||
        typeof input.method!=='string'||!input.args||typeof input.args!=='object'||Array.isArray(input.args))return send(400,denied())
    }catch{return send(400,denied())}
    const {method,args}=input
    const ip=(env.VERCEL&&req.headers['x-real-ip'])||req.socket?.remoteAddress||'unknown'
    if(limited(ip,method))return send(429,{error:29})
    try{return send(200,await last(method,args))}
    catch{return send(502,{error:11})}
  }
}
module.exports={create}
