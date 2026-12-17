// Browser authorization for both clients. No database or browser cookies.
// Only the device which started the flow knows the verifier for its code.
const {randomBytes,createHash,createHmac,timingSafeEqual}=require('node:crypto')
const callback='https://connect.osuwave.app/api/osu'
const origin='https://osu.ppy.sh'
const valid=s=>typeof s==='string'&&/^[A-Za-z0-9_-]{43}$/.test(s)
const hash=v=>createHash('sha256').update(v).digest('base64url')
function create({env=process.env,request=fetch,now=Date.now}={}){
  const id=env.OSUWAVE_OSU_CLIENT_ID,secret=env.OSUWAVE_OSU_CLIENT_SECRET
  const configured=!!(id&&/^[1-9]\d{0,9}$/.test(id)&&secret&&/^[!-~]{16,256}$/.test(secret))
  const mac=value=>createHmac('sha256',secret).update('osu-wave/login/v1/'+id+'/'+value).digest('base64url')
  function verify(value){
    if(typeof value!=='string'||value.length>200)return
    const [platform,until,nonce,challenge,sig,...extra]=value.split('.')
    if(!['pc','android'].includes(platform)||extra.length||!valid(sig)||!valid(challenge)||
       !/^\d{13}$/.test(until)||Number(until)<now()||!valid(nonce))return
    if(!timingSafeEqual(Buffer.from(sig),Buffer.from(mac(value.slice(0,-44)))))return
    return {platform,challenge}
  }
  async function identify(code,verifier){
    const options={redirect:'error',signal:AbortSignal.timeout(10000)}
    const res=await request(origin+'/oauth/token',{...options,method:'POST',headers:{Accept:'application/json'},
      body:new URLSearchParams({client_id:id,client_secret:secret,code,code_verifier:verifier,
        redirect_uri:callback,grant_type:'authorization_code'})})
    if(!res.ok)throw Error('expired')
    const {access_token:token}=await res.json()
    if(!token||typeof token!=='string')throw Error('denied')
    const headers={Accept:'application/json',Authorization:'Bearer '+token}
    try{
      const me=await request(origin+'/api/v2/me',{...options,headers})
      if(!me.ok)throw Error('denied')
      const user=await me.json()
      if(!Number.isSafeInteger(user.id)||user.id<1||typeof user.username!=='string'||!user.username.trim()||user.username.length>64)throw Error('profile')
      return {id:user.id,username:user.username}
    }finally{
      await request(origin+'/api/v2/oauth/tokens/current',{method:'DELETE',headers,redirect:'error',signal:AbortSignal.timeout(3000)}).catch(()=>{})
    }
  }
  return async(req,res)=>{
    res.setHeader('Cache-Control','no-store')
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
    const json=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body))}
    try{
      const url=new URL(req.url,callback)
      if(req.method==='GET'&&!url.search)return json(200,{configured})
      if(!configured)return json(503,{error:'unconfigured'})
      if(req.method==='GET'){
        const state=url.searchParams.get('state'),info=verify(state)
        if(!info)return json(400,{error:'expired'})
        // Fixed destinations only. A custom scheme cannot claim a login without the verifier.
        const dest=new URL(info.platform==='pc'?'http://127.0.0.1:42819/callback':'osuwave://oauth/callback')
        const code=url.searchParams.get('code')
        dest.searchParams.set('state',state)
        if(!code||code.length>8192||url.searchParams.has('error'))dest.searchParams.set('error','denied')
        else dest.searchParams.set('code',code)
        res.writeHead(302,{Location:dest.href})
        return res.end()
      }
      if(req.method!=='POST'||!/^application\/json\b/i.test(req.headers['content-type']||''))return json(400,{error:'request'})
      let data=req.body
      if(data===undefined){
        let s=''
        for await(const b of req){s+=b;if(s.length>12000)return json(413,{error:'limit'})}
        data=JSON.parse(s)
      }
      if(typeof data==='string')data=JSON.parse(data)
      const {action,challenge,platform,state,code,verifier}=data
      if(action==='begin'&&valid(challenge)&&['pc','android'].includes(platform)){
        const value=[platform,now()+300000,randomBytes(32).toString('base64url'),challenge].join('.')
        return json(200,{id,state:value+'.'+mac(value)})
      }
      if(action==='finish'&&valid(verifier)&&verify(state)?.challenge===hash(verifier)&&
         typeof code==='string'&&code.length>0&&code.length<=8192){
        return json(200,await identify(code,verifier))
      }
      return json(400,{error:'expired'})
    }catch{return json(400,{error:'failed'})}
  }
}
module.exports={callback,create}
