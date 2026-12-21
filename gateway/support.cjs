// Support payments never grant access to music or modify a user's library.
const {randomBytes,createHmac,timingSafeEqual}=require('node:crypto')
const {limiter,address}=require('./limits.cjs')
const bybit=require('./bybit.cjs')
const alerts='https://www.donationalerts.com/r/tohru1221'
const destinations={USD:alerts,EUR:alerts,RUB:'https://t.tb.ru/pm_short/9gHJZhibO5'}
const day=86400000,minimumUSD=150,minimumEUR=150,minimumRUB=15000
const minimum={USD:minimumUSD,EUR:minimumEUR,RUB:minimumRUB}
function sign(env,value){
  if(!(env.WAVE_LIBRARY_SECRET?.length>=32))throw Error('configuration')
  return createHmac('sha256',env.WAVE_LIBRARY_SECRET).update('osu-wave/support/1/'+value).digest('base64url')
}
function issue(env,id,now){
  const value=id+'.'+(now+3600000)+'.'+randomBytes(16).toString('hex')
  return value+'.'+sign(env,value)
}
function account(env,auth,now){
  const match=/^Bearer (([1-9]\d{0,14})\.(\d{13})\.[0-9a-f]{32})\.([\w-]{43})$/.exec(auth||'')
  if(match&&Number(match[3])>now&&timingSafeEqual(Buffer.from(match[4]),Buffer.from(sign(env,match[1]))))return Number(match[2])
}
function amount(value){
  const parts=/^([1-9]\d{0,12})(?:\.(\d{1,2}))?$/.exec(String(value))
  return parts?Number(parts[1])*100+Number((parts[2]||'').padEnd(2,'0')):0
}
function receipt(event){
  if(event?.name!=='donation'||!['USD','EUR'].includes(event.currency)||event.message_type!=='text'||
     !Number.isSafeInteger(event.id)||event.id<=0||amount(event.amount)<minimum[event.currency])return
  const code=/^WAVE-[A-F0-9]{20}$/.exec(String(event.message).trim())?.[0]
  if(code)return {code,currency:event.currency,cents:amount(event.amount),reference:'da-'+event.id}
}
function create({env=process.env,request=fetch,now=Date.now}={}){
  const library=require('./library.cjs').create({env,now})
  const provider=require('./donationalerts.cjs').create({env,request,now})
  const crypto=bybit.create({env,request,now})
  const ip=limiter(80,now),orders=limiter(5,now),views=limiter(12,now)
  let checking,next=0
  async function db(query,method='GET',body){
    const base=env.WAVE_SUPABASE_URL,key=env.WAVE_SUPABASE_SECRET
    if(!library.ownerFor(1))throw Error('unconfigured')
    const r=await request(base+'/rest/v1/wave_support?'+query,{method,headers:{apikey:key,
      'Content-Type':'application/json',Prefer:'return=representation'},redirect:'error',
      signal:AbortSignal.timeout(5000),body:body&&JSON.stringify(body)})
    if(!r.ok)throw Object.assign(Error('database'),{conflict:r.status===409})
    return r.json()
  }
  async function reconcile(){
    if(checking)return checking
    if(next>now())return
    next=now()+12000
    checking=(async()=>{
      const events=(await provider.donations(await provider.token())).map(receipt).filter(Boolean)
      if(!events.length)return
      const pending=await db('select=code,cents,currency&currency=in.(USD,EUR)&confirmed_at=is.null&code=in.('+events.map(e=>e.code).join(',')+')')
      for(const row of pending){
        const hit=events.find(event=>event.code===row.code&&event.currency===row.currency)
        if(hit)await db('code=eq.'+row.code+'&confirmed_at=is.null&currency=eq.'+hit.currency+'&minimum_cents=lte.'+hit.cents,
          'PATCH',{cents:hit.cents,reference:hit.reference,confirmed_at:new Date(now()).toISOString()})
      }
    })()
    try{await checking}finally{checking=null}
  }
  return async(req,res)=>{
    res.setHeader('Cache-Control','private, no-store')
    res.setHeader('Vary','Origin')
    if(req.headers.origin==='https://tohrumeow.github.io'){
      res.setHeader('Access-Control-Allow-Origin',req.headers.origin)
      res.setHeader('Access-Control-Allow-Headers','Content-Type, Authorization')
      res.setHeader('Access-Control-Allow-Methods','GET, POST, OPTIONS')
    }
    const send=(status,value)=>{res.writeHead(status,{'Content-Type':'application/json'});res.end(value&&JSON.stringify(value))}
    if(req.method==='OPTIONS')return send(204)
    if(!ip(address(req,env),res))return
    try{
      const auth=req.headers.authorization
      const id=account(env,auth,now()),owner=id?library.ownerFor(id):library.ownerOf(auth)
      if(!owner)return send(401,{})
      if(req.method==='GET'){
        if(!views(owner,res))return
        const base='owner=eq.'+owner+'&select=code,currency,cents,minimum_cents,confirmed_at'+(crypto.enabled?',created_at,crypto_amount':'')+'&limit=1'
        const latest=async()=>{
          const [row]=await db(base+'&order=created_at.desc&created_at=gt.'+new Date(now()-day).toISOString())
          return row
        }
        let current=await latest(),unavailable=false
        if(crypto.enabled&&current){
          try{
            const open=await db('owner=eq.'+owner+'&select=code,currency,created_at,crypto_amount&currency=in.(BTC,ETH,USDT,USDC)&confirmed_at=is.null&created_at=gt.'+new Date(now()-day).toISOString())
            if(open.length){
              const records=await crypto.records()
              for(const row of open){
                const reference=bybit.match(row,records,now())
                if(!reference)continue
                await db('code=eq.'+row.code+'&owner=eq.'+owner+'&confirmed_at=is.null','PATCH',
                  {reference,confirmed_at:new Date(now()).toISOString()})
                current=await latest()
              }
            }
          }catch{unavailable=true}
        }
        if(current&&!current.confirmed_at){
          // A newer RUB order must not block confirmation of an earlier DonationAlerts payment.
          const needsCheck=['USD','EUR'].includes(current.currency)||(await db(base+'&currency=in.(USD,EUR)&confirmed_at=is.null&created_at=gt.'+new Date(now()-day).toISOString())).length
          if(needsCheck){
            try{await reconcile()}catch{unavailable=true}
            current=await latest()
          }
        }
        const supporter=!!current?.confirmed_at||(await db(base+'&confirmed_at=not.is.null')).length>0
        if(id&&current&&!current.confirmed_at){
          if(bybit.supported(current.currency)&&!crypto.enabled)return send(200,{supporter,unavailable:true})
          const pending={...current,url:destinations[current.currency]}
          return send(200,{supporter,unavailable,pending})
        }
        return send(200,{supporter,unavailable})
      }
      if(req.method!=='POST'||!id)return send(403,{})
      if(!orders(owner,res))return
      if(!/^application\/json\b/i.test(req.headers['content-type']||''))return send(400,{})
      let data=req.body
      if(data===undefined){
        let s=''
        for await(const b of req){s+=b;if(s.length>256)return send(413,{})}
        data=JSON.parse(s)
      }
      if(typeof data==='string')data=JSON.parse(data)
      const currency=data.currency,cents=amount(data.amount)
      if(bybit.supported(currency)){
        if(cents<minimumUSD)return send(400,{})
        if(!crypto.enabled)return send(503,{error:'provider'})
        for(let i=0;i<5;i++){
          const crypto_amount=await crypto.quote(currency,cents)
          const code='WAVE-'+randomBytes(10).toString('hex').toUpperCase()
          try{
            const [row]=await db('select=code,currency,cents,minimum_cents,crypto_amount,created_at','POST',
              {owner,osu_id:id,code,cents,currency,crypto_amount,minimum_cents:minimumUSD})
            if(!row?.created_at)throw Error('database')
            return send(201,{pending:row})
          }catch(e){if(!e.conflict)throw e}
        }
        return send(503,{error:'busy'})
      }
      if(typeof currency!=='string'||!Object.hasOwn(minimum,currency)||!cents)return send(400,{})
      const min=minimum[currency]
      if(cents<min)return send(400,{})
      if(currency!=='RUB'&&!await provider.token())return send(503,{error:'provider'})
      const code='WAVE-'+randomBytes(10).toString('hex').toUpperCase()
      await db('select=code','POST',{owner,osu_id:id,code,cents,currency,minimum_cents:min})
      return send(201,{pending:{code,cents,currency,minimum_cents:min,url:destinations[currency]}})
    }catch{return send(503,{error:'unavailable'})}
  }
}
module.exports={issue,create,receipt,amount,minimumUSD,minimumEUR,minimumRUB}
