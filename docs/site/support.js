// Only a short-lived, support-only session is kept in this tab.
;(()=>{
  const compact=matchMedia('(max-width: 860px)')
  const story=document.querySelector('.story')
  const layout=()=>{story.open=!compact.matches}
  layout()
  compact.addEventListener('change',layout)
  const el=id=>document.getElementById(id)
  const t=JSON.parse(el('supportStrings').textContent)
  const modes={named:'account',anon:'anonymous',crypto:'deposit'}
  for(const id of Object.keys(modes))el(id).onclick=()=>{
    for(const [key,panel] of Object.entries(modes)){
      el(key).setAttribute('aria-pressed',String(key===id))
      el(panel).hidden=key!==id
    }
  }
  const coins=document.querySelectorAll('.coins button')
  const optionFor=c=>Array.from(coins).find(b=>b.textContent===c)
  function anonymous(on){
    el('coinForm').hidden=on
    el('coinPay').hidden=!on
  }
  el('noBadge').onclick=()=>anonymous(true)
  el('withBadge').onclick=()=>anonymous(false)
  for(const coin of coins)coin.onclick=()=>{
    el('quoteStatus').textContent=''
    for(const option of coins)option.setAttribute('aria-pressed',String(option===coin))
    el('chain').textContent=coin.dataset.network
    el('addressLabel').textContent=t.address+' · '+coin.textContent
    el('address').textContent=coin.dataset.address
    el('copyAddress').textContent=t.copyAddress
  }
  el('copyAddress').onclick=async()=>{
    const address=el('address').textContent
    try{
      await navigator.clipboard.writeText(address)
      if(address===el('address').textContent)el('copyAddress').textContent=t.copied
    }catch{if(address===el('address').textContent)getSelection().selectAllChildren(el('address'))}
  }
  const api='https://connect.osuwave.app/api/'
  const lang=document.documentElement.lang
  const key='wave-support'
  const read=k=>JSON.parse(sessionStorage.getItem(k)||'null')
  const save=(k,v)=>sessionStorage.setItem(k,JSON.stringify(v))
  const b64=bytes=>btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replaceAll('=','')
  const amount=()=>el('sum').value.trim().replace(',','.')
  const money=(n,c)=>new Intl.NumberFormat(lang,{style:'currency',currency:c,minimumFractionDigits:c==='RUB'?0:2}).format(n/100)
  const usdMinimum=Number(el('sum').defaultValue.replace(',','.'))
  let session=read(key),currency='USD',minimum=usdMinimum,pending,polls=0,checking=false
  const notice=text=>el('notice').textContent=text
  function user(){
    el('member').hidden=!session
    el('who').textContent=session?session.username+' · #'+session.id:''
    el('loginHint').hidden=!!session
    el('go').textContent=session?t.create:t.login
    el('quote').textContent=session?t.quote+' · '+session.username:t.login
    if(!session){el('thank').hidden=true;order(null)}
  }
  async function request(route,data){
    const headers={}
    if(data)headers['Content-Type']='application/json'
    if(session&&route.startsWith('support'))headers.Authorization='Bearer '+session.session
    const response=await fetch(api+route,{method:data?'POST':'GET',headers,credentials:'omit',
      redirect:'error',cache:'no-store',body:data?JSON.stringify(data):undefined,signal:AbortSignal.timeout(15000)})
    if(response.status===401){session=null;sessionStorage.removeItem(key);user();throw Error('login')}
    if(!response.ok)throw Error('server')
    return response.json()
  }
  async function login(coin){
    const verifier=b64(crypto.getRandomValues(new Uint8Array(32)))
    const challenge=b64(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier))))
    const start=await request('osu',{action:'begin',platform:'support',challenge})
    save(key+'-oauth',{verifier,state:start.state,lang,currency,amount:amount(),coin,dollars:el('dollars').value})
    const params=new URLSearchParams({client_id:start.id,redirect_uri:api+'osu',state:start.state,scope:'identify',
      response_type:'code',code_challenge_method:'S256',code_challenge:challenge})
    location.assign('https://osu.ppy.sh/oauth/authorize?'+params)
  }
  function select(c,value){
    currency=c
    const rub=c==='RUB'
    notice('')
    for(const unit of ['USD','EUR','RUB'])el(unit.toLowerCase()).setAttribute('aria-pressed',String(c===unit))
    el('provider').textContent=rub?'Т‑Банк':'DonationAlerts'
    el('details').textContent=rub?t.rub:t.usd
    minimum=rub?Number(el('rub').dataset.minimum):usdMinimum
    el('threshold').textContent=t.min+' '+money(minimum*100,c)
    el('sum').value=value||(rub?minimum:el('sum').defaultValue)
  }
  el('quote').onclick=async()=>{
    const coin=document.querySelector('.coins [aria-pressed=true]').textContent
    const value=el('dollars').value.trim().replace(',','.')
    if(!/^[1-9]\d{0,12}(\.\d{1,2})?$/.test(value)||Number(value)<usdMinimum){
      el('quoteStatus').textContent=t.cryptoMin;return
    }
    el('quote').disabled=true
    const current=session
    try{
      if(!session)return await login(coin)
      const result=await request('support',{amount:value,currency:coin})
      if(session===current){el('named').click();order(result.pending);polls=0}
    }catch(e){el('quoteStatus').textContent=e.message==='login'?t.againLogin:t.problem}
    finally{el('quote').disabled=false}
  }
  let deadline
  function order(item){
    clearTimeout(deadline)
    pending=item
    el('gift').hidden=!!item
    el('receipt').hidden=!item
    if(!item)return
    const coin=optionFor(item.currency)
    el('pay').hidden=!!coin
    el('copy').hidden=false
    if(coin){
      const end=Date.parse(item.created_at)+86400000
      const expires=()=>{
        el('copy').hidden=true
        el('instruction').textContent=t.expired
        el('total').textContent=''
        notice('')
      }
      if(!(end>Date.now()))return expires()
      deadline=setTimeout(expires,end-Date.now())
      el('total').textContent=item.crypto_amount+' '+item.currency+' · '+coin.dataset.network
      el('instruction').textContent=t.exact+' '+t.until+' '+new Date(end).toLocaleString(lang)
      el('copy').querySelector('code').textContent=coin.dataset.address
      el('copy').querySelector('span').textContent=t.copyAddress
      notice(t.wait)
      return
    }
    const rub=item.currency==='RUB'
    const target=rub?'https://t.tb.ru/pm_short/9gHJZhibO5':'https://www.donationalerts.com/r/tohru1221'
    if(item.url!==target)throw Error('provider')
    el('pay').href=target
    el('total').textContent=money(item.cents,item.currency)+' · '+(rub?'Т‑Банк':'DonationAlerts')
    el('instruction').textContent=(rub?t.manual:t.use)+' '+t.min+' '+money(item.minimum_cents,item.currency)+'.'
    el('copy').querySelector('code').textContent=item.code
    el('copy').querySelector('span').textContent=t.copy
    notice(t.wait)
  }
  async function check(restore=false){
    if(!session||checking||el('account').hidden)return
    checking=true
    const current=session
    try{
      const data=await request('support')
      if(current!==session)return
      el('thank').hidden=!data.supporter
      if(restore&&data.pending)order(data.pending)
      if(data.supporter&&!data.pending){order(null);notice('')}
      else if(data.unavailable)notice(t.error)
      else if(pending)notice(t.wait)
    }catch(e){notice(e.message==='login'?t.againLogin:t.error)}
    finally{checking=false}
  }
  el('gift').onsubmit=async e=>{
    e.preventDefault()
    const value=amount()
    if(!/^[1-9]\d{0,12}(\.\d{1,2})?$/.test(value)||Number(value)<minimum){
      notice(t.min+' '+money(minimum*100,currency));el('sum').focus();return
    }
    el('go').disabled=true
    try{
      if(!session)return await login()
      const current=session
      const result=await request('support',{amount:value,currency})
      if(session===current){order(result.pending);polls=0}
    }catch(e){notice(e.message==='login'?t.againLogin:t.error)}
    finally{el('go').disabled=el('sum').disabled}
  }
  el('usd').onclick=()=>select('USD')
  el('eur').onclick=()=>select('EUR')
  el('rub').onclick=()=>select('RUB')
  el('again').onclick=()=>{order(null);notice('')}
  el('copy').onclick=async()=>{
    try{await navigator.clipboard.writeText(el('copy').querySelector('code').textContent);el('copy').querySelector('span').textContent=optionFor(pending?.currency)?t.copied:t.sent}
    catch{getSelection().selectAllChildren(el('copy').querySelector('code'))}
  }
  el('logout').onclick=()=>{session=null;sessionStorage.removeItem(key);notice('');user()}
  el('check').onclick=()=>check()
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&pending)check()})
  setInterval(()=>{if(!document.hidden&&pending&&pending.currency!=='RUB'&&polls++<20)check()},15000)
  async function start(){
    const params=new URLSearchParams(location.hash.slice(1))
    if(params.has('state')){
      history.replaceState(null,'',location.pathname)
      const flow=read(key+'-oauth')
      sessionStorage.removeItem(key+'-oauth')
      if(!flow||params.get('state')!==flow.state||!params.get('code'))throw Error('login')
      session=await request('osu',{action:'finish',state:flow.state,verifier:flow.verifier,code:params.get('code')})
      if(!session.session)throw Error('login')
      save(key,session)
      save(key+'-draft',{currency:['RUB','EUR'].includes(flow.currency)?flow.currency:'USD',amount:flow.amount,coin:flow.coin,dollars:flow.dollars})
      if(['ru','ja'].includes(flow.lang)&&lang!==flow.lang){location.replace('../'+flow.lang+'/support/');return}
    }
    user()
    const draft=read(key+'-draft')
    sessionStorage.removeItem(key+'-draft')
    select(draft?.currency||'USD',draft?.amount)
    await check(true)
    if(!pending&&optionFor(draft?.coin)){
      el('crypto').click();optionFor(draft.coin).click();el('dollars').value=draft.dollars
    }
  }
  start().catch(()=>notice(t.againLogin))
})()
