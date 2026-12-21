// Account linking is for the channel owner only. Donors sign in with osu!.
const {randomBytes,createHmac,timingSafeEqual,createCipheriv,createDecipheriv}=require('node:crypto')
const {limiter,address}=require('./limits.cjs')
const site='https://www.donationalerts.com'
const redirect='https://connect.osuwave.app/api/donationalerts'
const channel='tohru1221',cookie='__Host-wave-da'
const scope='oauth-user-show oauth-donation-index'
const limit=()=>AbortSignal.timeout(4500)
function create({env=process.env,request=fetch,now=Date.now}={}){
  const id=env.WAVE_DA_CLIENT_ID||'24465'
  // Legacy deployment name. This is a client secret, never a bearer token.
  const secret=env.WAVE_DA_CLIENT_SECRET||env.WAVE_DA_TOKEN
  const allowed=limiter(16,now)
  const ready=!!secret&&/^[1-9]\d{0,10}$/.test(id)&&!!require('./library.cjs').create({env,now}).ownerFor(1)
  const key=purpose=>createHmac('sha256',env.WAVE_LIBRARY_SECRET).update('wave/da/v1/'+id+'/'+purpose).digest()
  function seal(token,owner){
    const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key('channel/'+owner),iv)
    const ciphertext=Buffer.concat([cipher.update(token,'utf8'),cipher.final()])
    return Buffer.concat([iv,cipher.getAuthTag(),ciphertext]).toString('base64url')
  }
  async function store(row){
    const path=row?'on_conflict=id':'select=id,sealed,expires_at&code=eq.'+channel+'&limit=1'
    const result=await request(env.WAVE_SUPABASE_URL+'/rest/v1/wave_da_channel?'+path,{
      method:row?'POST':'GET',headers:{apikey:env.WAVE_SUPABASE_SECRET,'Content-Type':'application/json',
        Prefer:row?'resolution=merge-duplicates,return=minimal':'return=representation'},
      body:row&&JSON.stringify(row),redirect:'error',signal:limit()})
    if(!result.ok)throw Error('channel storage')
    if(!row)return (await result.json())[0]
  }
  async function token(){
    if(!ready)return
    const row=await store()
    if(!row||!(Date.parse(row.expires_at)>now()+30000))return
    const bytes=Buffer.from(row.sealed,'base64url')
    const cipher=createDecipheriv('aes-256-gcm',key('channel/'+row.id),bytes.subarray(0,12))
    cipher.setAuthTag(bytes.subarray(12,28))
    return Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString('utf8')
  }
  async function api(path,access){
    const response=await request(site+'/api/v1/'+path,{headers:{Authorization:'Bearer '+access,
      Accept:'application/json'},redirect:'error',signal:limit()})
    if(!response.ok)throw Error('provider')
    return (await response.json()).data
  }
  async function donations(access){
    if(!access)throw Error('channel missing')
    const rows=await api('alerts/donations',access)
    if(!Array.isArray(rows))throw Error('scope')
    return rows
  }
  async function connect(code){
    const result=await request(site+'/oauth/token',{method:'POST',redirect:'error',signal:limit(),
      headers:{'Content-Type':'application/x-www-form-urlencoded',Accept:'application/json'},
      body:new URLSearchParams({grant_type:'authorization_code',client_id:id,client_secret:secret,redirect_uri:redirect,code}).toString()})
    if(!result.ok)throw Error('exchange')
    const {access_token:access,expires_in:ttl}=await result.json()
    if(typeof access!=='string'||!access||!Number.isSafeInteger(Number(ttl))||ttl<60)throw Error('token')
    const owner=await api('user/oauth',access)
    if(owner?.code?.toLowerCase()!==channel||!Number.isSafeInteger(owner.id)||owner.id<=0)return false
    await donations(access)
    // Unique channel code prevents a different numeric account replacing the owner.
    await store({id:owner.id,code:channel,sealed:seal(access,owner.id),
      expires_at:new Date(now()+ttl*1000).toISOString(),updated_at:new Date(now()).toISOString()})
    return true
  }
  const signature=value=>createHmac('sha256',key('state')).update(value).digest('base64url')
  async function handle(req,res){
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'")
    res.setHeader('Referrer-Policy','no-referrer')
    res.setHeader('X-Robots-Tag','noindex, nofollow')
    const page=(status,text,button=false)=>{
      res.writeHead(status,{'Content-Type':'text/html; charset=utf-8'})
      res.end('<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>osu!wave · DonationAlerts</title><style>body{margin:0 auto;padding:15vh 6vw;max-width:31rem;background:#17161b;color:#f6f5f8;font:17px/1.5 system-ui}h1{font-size:1.55rem}p{color:#c4c0ca}a{display:inline-block;background:#ff82ab;color:#1b161a;font-weight:650;border-radius:12px;padding:12px 20px;text-decoration:none}</style><h1>osu!wave · DonationAlerts</h1><p>'+text+'</p>'+(button?'<a href="?start">Подключить DonationAlerts</a>':'')+'</html>')
    }
    const go=url=>{res.writeHead(303,{Location:url});res.end()}
    if(req.method!=='GET')return page(405,'Используйте ссылку подключения.')
    if(!allowed(address(req,env),res))return
    if(!ready)return page(503,'Сервер ещё не настроен.')
    const args=new URL(req.url,redirect).searchParams
    const set=(value,ttl)=>res.setHeader('Set-Cookie',cookie+'='+value+'; Path=/; Max-Age='+ttl+'; Secure; HttpOnly; SameSite=Lax')
    if(args.has('start')){
      const state=randomBytes(32).toString('base64url')
      const until=now()+300000
      set(until+'.'+signature(until+'.'+state),300)
      return go(site+'/oauth/authorize?'+new URLSearchParams({client_id:id,redirect_uri:redirect,response_type:'code',scope,state}))
    }
    if(!args.has('code')&&!args.has('error'))return page(200,'Только для владельца канала tohru1221. Разрешите osu!wave читать профиль и историю донатов для проверки переводов. Платёж не требуется.',true)
    const state=args.get('state'),code=args.get('code')
    const value=(req.headers.cookie||'').split(/;\s*/).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)
    const [until,mac]=(value||'').split('.')
    set('',0)
    if(!/^\d{13}$/.test(until)||Number(until)<=now()||!/^[\w-]{43}$/.test(state||'')||
       !/^[\w-]{43}$/.test(mac||'')||!timingSafeEqual(Buffer.from(mac),Buffer.from(signature(until+'.'+state))))
      return page(400,'Ссылка устарела. Начните заново в этом браузере.',true)
    if(!code||code.length>8192||args.has('error'))return page(400,'Подключение отменено.',true)
    try{
      if(!await connect(code))return page(403,'Войдите под аккаунтом tohru1221 и повторите попытку.',true)
      return page(200,'Канал tohru1221 подключён. Доступ к истории донатов проверен. Теперь можно закрыть вкладку.')
    }catch{return page(503,'Не удалось подтвердить доступ. Проверьте адрес возврата и настройки OAuth в DonationAlerts.',true)}
  }
  return {handle,token,donations}
}
module.exports={create}
