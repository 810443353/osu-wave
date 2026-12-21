const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {once}=require('node:events')
const fs=require('node:fs')
const {createHash}=require('node:crypto')
const support=require('../gateway/support.cjs')
const env={WAVE_LIBRARY_SECRET:'s'.repeat(44),WAVE_SUPABASE_URL:'https://abcde12345.supabase.co',WAVE_SUPABASE_SECRET:'sb_secret_fixture',
  OSUWAVE_OSU_CLIENT_ID:'101',OSUWAVE_OSU_CLIENT_SECRET:'q'.repeat(40),WAVE_DA_TOKEN:'test-only'}
const now=()=>Date.UTC(2026,11,20)
test('Bybit signs the exact GET bytes and refuses identical credentials',async()=>{
  const {create}=require('../gateway/bybit.cjs')
  const {subtle}=require('node:crypto').webcrypto
  const bytes=s=>new TextEncoder().encode(s)
  const key=await subtle.importKey('raw',bytes('fixture'),{name:'HMAC',hash:'SHA-256'},false,['verify'])
  const signed=[]
  const request=async(url,{headers})=>{
    const u=new URL(url)
    assert.equal(headers['X-BAPI-API-KEY'],'test')
    assert.equal(headers['X-BAPI-TIMESTAMP'],String(now()))
    assert.equal(headers['X-BAPI-RECV-WINDOW'],'5000')
    assert.ok(await subtle.verify('HMAC',key,Buffer.from(headers['X-BAPI-SIGN'],'hex'),
      bytes(String(now())+'test5000'+u.search.slice(1))))
    signed.push(u.pathname)
    return Response.json({retCode:0,result:{readOnly:1,rows:[]}})
  }
  const opts={env:{WAVE_BYBIT_KEY:' test ',WAVE_BYBIT_SECRET:'fixture\n'},request,now}
  await create(opts).records()
  opts.env.WAVE_BYBIT_SECRET='fixture\\r\\n'
  await create(opts).records()
  opts.env.WAVE_BYBIT_SECRET='two\nlines'
  await assert.rejects(create(opts).records())
  opts.env.WAVE_BYBIT_SECRET='test'
  await assert.rejects(create(opts).records())
  assert.deepEqual(signed,Array(2).fill(['/v5/user/query-api','/v5/asset/deposit/query-record']).flat())
})
test('Bybit checks read-only history, matching deposit, identity and one-time confirmation',async()=>{
  const {coins,match}=require('../gateway/bybit.cjs')
  const settings={...env,WAVE_BYBIT_KEY:'test',WAVE_BYBIT_SECRET:'fixture'}
  let time=now(),readOnly=0,rows=[],events=[],confirmed=0
  const request=async(url,opt)=>{
    const u=new URL(url)
    if(u.host==='api.bybit.com'){
      const coin=u.searchParams.get('coin'),chain=coins[coin]?.[0]
      assert.equal(opt.method,undefined)
      const result={
        '/v5/user/query-api':{readOnly},
        '/v5/asset/deposit/query-record':{rows:events},
        '/v5/asset/coin/query-info':{rows:[{coin,chains:[{chain,chainDeposit:'1',depositMin:'0.000001',minAccuracy:'8'}]}]},
        '/v5/asset/deposit/query-address':{coin,chains:[{chain,addressDeposit:coins[coin]?.[2]}]},
        '/v5/market/tickers':{list:[{symbol:u.searchParams.get('symbol'),lastPrice:'1000'}]}
      }[u.pathname]
      assert.ok(result)
      if(u.pathname.includes('/market/'))assert.equal(opt.headers['X-BAPI-API-KEY'],undefined)
      else assert.match(opt.headers['X-BAPI-SIGN'],/^[0-9a-f]{64}$/)
      return Response.json({retCode:0,result})
    }
    if(opt.method==='POST'){
      const row={...JSON.parse(opt.body),created_at:new Date(time).toISOString()}
      rows.push(row)
      return Response.json([row])
    }
    const hits=rows.filter(row=>[...u.searchParams].every(([k,v])=>v.startsWith('eq.')?String(row[k])===v.slice(3):
      v==='is.null'?!row[k]:v==='not.is.null'?!!row[k]:v.startsWith('in.')?v.includes(row[k]):true))
    if(opt.method==='PATCH')for(const row of hits){confirmed++;Object.assign(row,JSON.parse(opt.body))}
    return Response.json(hits)
  }
  const opts={env:settings,request,now:()=>time}
  const handler=support.create(opts),token=support.issue(settings,42,time)
  const call=async(body,auth=token)=>{
    const res={setHeader(){},writeHead(s){this.status=s},end(s){this.data=JSON.parse(s)}}
    await handler({method:body?'POST':'GET',body,headers:{authorization:'Bearer '+auth,'content-type':'application/json'},socket:{}},res)
    return res
  }
  const payment={currency:'USDT',amount:'1.50',osu_id:99}
  assert.equal((await call(payment)).status,503)
  readOnly=1
  assert.equal((await call({...payment,amount:'1.49'})).status,400)
  const row=(await call(payment)).data.pending
  assert.equal(rows[0].osu_id,42)
  assert.ok(+row.crypto_amount>=1.5&&+row.crypto_amount<=1.55)
  const hit={coin:'USDT',chain:'TRX',status:3,successAt:String(time+1000),amount:row.crypto_amount,toAddress:coins.USDT[2],id:'123',txID:'test'}
  time+=15000
  for(const change of [{coin:'USDC'},{status:1},{chain:'ETH'},{successAt:String(now()-1000)},{amount:'1.5'},{toAddress:'wrong'}])
    assert.equal(match(row,[{...hit,...change}],time),undefined)
  assert.equal(match(row,[hit,hit],time),undefined)
  events=[hit]
  assert.equal((await call(null,support.issue(settings,99,time))).data.supporter,false)
  assert.equal((await call()).data.supporter,true)
  assert.equal((await call()).data.supporter,true)
  assert.equal(confirmed,1)
  assert.equal(rows[0].reference,'bybit-123')
  const bybit=require('../gateway/bybit.cjs').create(opts)
  for(const coin of ['ETH','USDC','BTC'])assert.ok(+await bybit.quote(coin,150)>=0.0015)
})
test('Supporter thresholds and payment receipt validation',()=>{
  for(const amount of ['-3','3,00','Infinity','1e3','3.111','0.99'])assert.equal(support.amount(amount),0)
  const event={id:7,name:'donation',message_type:'text',message:'WAVE-'+'A'.repeat(20),currency:'USD',amount:'1.50'}
  for(const bad of [{currency:'GBP'},{amount:1.49},{name:'test'},{id:null},{message:'hello'},{message_type:'audio'}])
    assert.equal(support.receipt({...event,...bad}),undefined)
  assert.equal(support.receipt(event).cents,150)
  assert.equal(support.receipt({...event,currency:'EUR',amount:1.49}),undefined)
  assert.equal(support.receipt({...event,currency:'EUR',amount:1.50}).currency,'EUR')
  assert.equal(support.receipt({...event,amount:1.51}).cents,151)
  assert.equal(support.receipt({...event,amount:3}).cents,300)
})
test('Website sign-in binds a payment to the verified osu! identity and grants after a real provider record only',async t=>{
  const rows=[],alerts=[]
  let channel,recipient='another-channel'
  const request=async(url,opt)=>{
    if(url.includes('/wave_da_channel?')){
      if(opt.method==='POST'){
        channel=JSON.parse(opt.body)
        return new Response(null,{status:204})
      }
      return Response.json(channel?[channel]:[])
    }
    if(url==='https://www.donationalerts.com/oauth/token'){
      const params=new URLSearchParams(opt.body)
      assert.equal(params.get('client_secret'),env.WAVE_DA_TOKEN)
      assert.equal(params.get('client_id'),'24465')
      assert.equal(params.get('code'),'valid')
      assert.equal(params.get('redirect_uri'),'https://connect.osuwave.app/api/donationalerts')
      return Response.json({access_token:'channel-access',expires_in:3600})
    }
    if(url.endsWith('/user/oauth')){
      assert.equal(opt.headers.Authorization,'Bearer channel-access')
      return Response.json({data:{code:recipient,id:123}})
    }
    if(url.endsWith('/oauth/token'))return Response.json({access_token:'test'})
    if(url.endsWith('/me'))return Response.json({id:42,username:'Test'})
    if(url.endsWith('/current'))return new Response(null,{status:204})
    if(url.endsWith('/donations')){
      assert.equal(opt.headers.Authorization,'Bearer channel-access')
      return Response.json({data:alerts})
    }
    assert.ok(url.startsWith(env.WAVE_SUPABASE_URL+'/rest/v1/wave_support?'))
    const q=new URL(url).searchParams
    if(opt.method==='POST'){rows.push(JSON.parse(opt.body));return Response.json([])}
    const list=rows.filter(row=>[...q].every(([k,v])=>v.startsWith('eq.')?String(row[k])===v.slice(3):
      v==='is.null'?!row[k]:v==='not.is.null'?!!row[k]:v.startsWith('in.')?v.includes(row[k]):true))
    if(q.get('order')==='created_at.desc')list.reverse()
    if(opt.method==='PATCH')list.forEach(row=>Object.assign(row,JSON.parse(opt.body)))
    return Response.json(list)
  }
  let clock=now()
  const opts={env,request,now:()=>clock}
  const login=require('../gateway/osu.cjs').create(opts),handler=support.create(opts)
  const link=require('../gateway/donationalerts.cjs').create(opts)
  const server=http.createServer((req,res)=>req.url.startsWith('/link')?link.handle(req,res):
    req.url.startsWith('/login')?login(req,res):handler(req,res))
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>server.close())
  const call=(path,body,token)=>fetch('http://127.0.0.1:'+server.address().port+path,{method:body?'POST':'GET',redirect:'manual',
    body:body&&JSON.stringify(body),headers:{Origin:'https://tohrumeow.github.io','Content-Type':'application/json',Authorization:'Bearer '+(token||'')}})
  const verifier='a'.repeat(43),challenge=createHash('sha256').update(verifier).digest('base64url')
  const {state}=await (await call('/login',{action:'begin',platform:'support',challenge})).json()
  const back=await call('/login?state='+state+'&code=test')
  assert.ok(back.headers.get('location').startsWith('https://tohrumeow.github.io/osu-wave/support/#'))
  const {session}=await (await call('/login',{action:'finish',state,code:'test',verifier})).json()
  assert.ok(session)
  assert.equal((await call('/support',{currency:'USD',amount:3},session+'x')).status,401)
  const library=require('../gateway/library.cjs').create(opts)
  const phone=library.issue(42,'android'),other=library.issue(43,'pc')
  assert.equal((await call('/support',{currency:'USD',amount:3},phone)).status,403)
  for(const [currency,amount] of [['USD','1.49'],['RUB','149.99']])
    assert.equal((await call('/support',{currency,amount},session)).status,400)
  const rub=await (await call('/support',{currency:'RUB',amount:'150',osu_id:6},session)).json()
  assert.equal(rub.pending.minimum_cents,15000)
  assert.equal(rub.pending.url,'https://t.tb.ru/pm_short/9gHJZhibO5')
  assert.equal(rows[0].osu_id,42)
  assert.equal((await (await call('/support',null,phone)).json()).supporter,false)
  assert.equal((await call('/support',{currency:'USD',amount:3},session)).status,503)
  const connect=async(kind)=>{
    const start=await call('/link?start')
    assert.equal(start.status,303)
    const target=new URL(start.headers.get('Location'))
    assert.equal(target.origin,'https://www.donationalerts.com')
    assert.equal(target.searchParams.get('scope'),'oauth-user-show oauth-donation-index')
    assert.ok(!target.href.includes(env.WAVE_DA_TOKEN))
    const cookie=start.headers.get('Set-Cookie')
    assert.match(cookie,/Secure; HttpOnly; SameSite=Lax/)
    if(kind==='expired')clock+=301000
    return fetch('http://127.0.0.1:'+server.address().port+'/link?code=valid&state='+target.searchParams.get('state'),
      {headers:kind==='missing'?{}:{Cookie:cookie.split(';')[0]}})
  }
  assert.equal((await connect('missing')).status,400)
  assert.equal((await connect('expired')).status,400)
  assert.equal((await connect()).status,403)
  assert.equal(channel,undefined)
  recipient='tohru1221'
  const linked=await connect()
  assert.equal(linked.status,200)
  assert.doesNotMatch(await linked.text(),/channel-access|test-only/)
  assert.equal(channel.id,123)
  assert.doesNotMatch(JSON.stringify(channel),/channel-access|test-only/)
  const usd=await (await call('/support',{currency:'USD',amount:'1.50'},session)).json()
  assert.equal(usd.pending.minimum_cents,150)
  assert.equal(usd.pending.url,'https://www.donationalerts.com/r/tohru1221')
  assert.equal(rows[1].confirmed_at,undefined)
  alerts.push({id:7,name:'donation',amount:1.49,currency:'USD',message_type:'text',message:usd.pending.code})
  assert.equal((await (await call('/support',null,phone)).json()).supporter,false)
  clock+=15000
  alerts.unshift({id:8,name:'donation',amount:1.50,currency:'USD',message_type:'text',message:usd.pending.code})
  assert.equal((await (await call('/support',null,phone)).json()).supporter,true)
  assert.equal(rows[1].reference,'da-8')
  const after=await (await call('/support',null,session)).json()
  assert.equal(after.supporter,true)
  assert.equal(after.pending,undefined)
  assert.equal(rows[0].confirmed_at,undefined)
  assert.equal((await (await call('/support',null,other)).json()).supporter,false)
  clock+=61000
  assert.equal((await call('/support',{currency:'EUR',amount:'1.49'},session)).status,400)
  const eur=await (await call('/support',{currency:'EUR',amount:'1.50'},session)).json()
  assert.equal(eur.pending.minimum_cents,150)
  assert.equal(eur.pending.url,usd.pending.url)
  assert.equal(eur.pending.currency,'EUR')
  const event={id:9,name:'donation',amount:1.50,currency:'USD',message_type:'text',message:eur.pending.code}
  alerts.unshift(event)
  await call('/support',null,phone)
  assert.equal(rows[2].confirmed_at,undefined)
  clock+=15000
  alerts.unshift({...event,id:10,currency:'EUR'})
  await call('/support',null,phone)
  assert.equal(rows[2].reference,'da-10')
  const saved=channel.sealed
  channel.sealed='broken'
  await assert.rejects(link.token())
  channel.sealed=saved
  clock+=3600001
  assert.equal(await link.token(),undefined)
})
test('Support is linked from all three languages and all apps',()=>{
  for(const lang of ['','ru/','ja/']){
    const dir='docs/'+lang
    for(const section of ['','v2/','updates/']){
      const html=fs.readFileSync(dir+section+'index.html','utf8')
      assert.match(html,/class="support-link" href="\.\.?\/support\/"/)
      assert.doesNotMatch(html,/<dialog id="support"/)
    }
    const support=fs.readFileSync(dir+'support/index.html','utf8')
    assert.match(support,/id="threshold"/)
    assert.ok(support.includes('id="rub" data-minimum="150"'))
    assert.ok(support.includes('id="eur"'))
    const anonymous=support.split('<div id="anonymous" hidden>')[1].split('</div>')[0]
    assert.ok(anonymous.includes('https://www.donationalerts.com/r/tohru1221'))
    assert.ok(anonymous.includes('https://t.tb.ru/pm_short/9gHJZhibO5'))
    assert.doesNotMatch(anonymous,/oauth|<form|id="go"/)
    const coins=Array.from(support.matchAll(/data-network="([^"]+)" data-address="([^"]+)" aria-pressed="\w+">(\w+)</g))
    assert.deepEqual(coins.map(m=>[m[3],m[1]]),[['USDT','TRON · TRC20'],['BTC','Bitcoin'],['ETH','Ethereum · ERC20'],['USDC','Ethereum · ERC20']])
    assert.match(coins[0][2],/^T[1-9A-HJ-NP-Za-km-z]{33}$/)
    assert.match(coins[1][2],/^1[1-9A-HJ-NP-Za-km-z]{33}$/)
    assert.match(coins[2][2],/^0x[0-9a-f]{40}$/)
    assert.equal(coins[2][2],coins[3][2])
    assert.equal(require('../gateway/support.cjs').minimumEUR,150)
    assert.equal(require('../gateway/support.cjs').minimumRUB,15000)
    const input=support.match(/id="sum"[^>]+value="([^"]+)"/)[1]
    assert.equal(Number(input.replace(',','.'))*100,require('../gateway/support.cjs').minimumUSD)
    assert.ok(support.includes('class="feedback starLink" href="https://github.com/tohrumeow/osu-wave"'))
  }
  for(const file of ['src/main.cjs','mobile/android/src/MobileDesign.java','mobile/ios/Sources/Wave.swift'])
    assert.match(fs.readFileSync(file,'utf8'),/tohrumeow\.github\.io\/osu-wave\/.*support\//)
})
