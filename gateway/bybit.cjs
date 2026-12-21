// Public addresses. Only the server may request deposit records.
const {createHmac,randomInt}=require('node:crypto')
const ethereum='0x073bcc9c660f4f7fd528f3113c0dd9700726ca45'
const coins={
  USDT:['TRX','TRON · TRC20','TNtEEFZUNbw4nehW9m9FRqChJkAcieSyds',6],
  BTC:['BTC','Bitcoin','12G7ympk82hYbKMTrQ3JTGEe5Uif2BvYcr',8],
  ETH:['ETH','Ethereum · ERC20',ethereum,8],
  USDC:['ETH','Ethereum · ERC20',ethereum,6]
}
const supported=c=>typeof c==='string'&&Object.hasOwn(coins,c)
function sameAddress(coin,a){
  const [chain,,expected]=coins[coin]
  return chain==='ETH'?a?.toLowerCase()===expected:a===expected
}
function units(value){
  const parts=/^(\d{1,20})(?:\.(\d{1,8})0*)?$/.exec(String(value))
  if(!parts)throw Error('precision')
  return BigInt(parts[1]+(parts[2]||'').padEnd(8,'0'))
}
function decimal(n){
  const s=n.toString().padStart(9,'0')
  return (s.slice(0,-8)+'.'+s.slice(-8)).replace(/0+$/,'').replace(/\.$/,'')
}
function match(row,records,now){
  const coin=row.currency,start=Date.parse(row.created_at)
  if(!supported(coin)||!(start<=now&&now-start<86400000))return
  const hits=records.filter(r=>{
    try{
      return r.coin===coin&&r.chain===coins[coin][0]&&sameAddress(coin,r.toAddress)&&!r.tag&&
        [3,70012].includes(r.status)&&r.txID&&/^[a-zA-Z0-9_-]{1,100}$/.test(r.id||'')&&
        +r.successAt>=start&&+r.successAt<=now&&units(r.amount)===units(row.crypto_amount)
    }catch{return false}
  })
  if(hits.length===1)return 'bybit-'+hits[0].id
}
function create({env,request,now}){
  // Trim only surrounding line endings. Never join multiple pasted credentials.
  const clean=value=>value?.trim().replace(/^(?:\\[rn])+|(?:\\[rn])+$/g,'').trim()
  const key=clean(env.WAVE_BYBIT_KEY),secret=clean(env.WAVE_BYBIT_SECRET)
  const enabled=!!(key&&secret&&key!==secret&&!/[\r\n]/.test(key+secret))
  let verifiedUntil=0,cache
  async function get(route,args={},signed=true){
    if(!enabled)throw Error('unconfigured')
    const query=new URLSearchParams(args).toString(),time=String(now()),window='5000'
    const headers=signed?{'X-BAPI-API-KEY':key,'X-BAPI-TIMESTAMP':time,'X-BAPI-RECV-WINDOW':window,
      'X-BAPI-SIGN':createHmac('sha256',secret).update(time+key+window+query).digest('hex')}:{}
    const res=await request('https://api.bybit.com/v5/'+route+(query?'?'+query:''),{
      headers,redirect:'error',signal:AbortSignal.timeout(6000),cache:'no-store'})
    if(!res.ok)throw Error('provider')
    const data=await res.json()
    if(data.retCode!==0||!data.result)throw Error('provider')
    return data.result
  }
  async function verify(){
    if(verifiedUntil>now())return
    if((await get('user/query-api')).readOnly!==1)throw Error('read-only key required')
    verifiedUntil=now()+60000
  }
  async function records(){
    await verify()
    if(cache&&cache.until>now())return cache.value
    const load=async()=>{
      const rows=[],endTime=now(),startTime=endTime-86400000
      let cursor=''
      for(let i=0;i<10;i++){
        const page=await get('asset/deposit/query-record',{startTime,endTime,limit:50,...(cursor?{cursor}:{})})
        rows.push(...page.rows)
        cursor=page.nextPageCursor
        if(!cursor)return rows
      }
      throw Error('incomplete history')
    }
    cache={until:now()+12000,value:load()}
    return cache.value
  }
  async function quote(coin,cents){
    if(!supported(coin)||!Number.isSafeInteger(cents)||cents<150)throw Error('invalid amount')
    await verify()
    const [chain,,,precision]=coins[coin]
    const [info,deposit,ticker]=await Promise.all([
      get('asset/coin/query-info',{coin}),get('asset/deposit/query-address',{coin,chainType:chain}),
      coin==='USDT'?null:get('market/tickers',{category:'spot',symbol:coin+'USDT'},false),
      records() // refuse to issue payment instructions if history isn't readable
    ])
    const meta=info.rows.find(r=>r.coin===coin)?.chains.find(c=>c.chain===chain)
    const target=deposit.chains.find(c=>c.chain===chain)
    if(meta?.chainDeposit!=='1'||deposit.coin!==coin||!sameAddress(coin,target?.addressDeposit)||target.tagDeposit)
      throw Error('deposit unavailable')
    const digits=Math.min(precision,Number(meta.minAccuracy))
    if(!Number.isInteger(digits)||digits<4)throw Error('precision')
    const price=coin==='USDT'?100000000n:units(ticker.list.find(r=>r.symbol===coin+'USDT')?.lastPrice)
    if(price<=0n)throw Error('price')
    const quantum=10n**BigInt(8-digits)
    const base=(BigInt(cents)*100000000000000n+price-1n)/price
    if(base<units(meta.depositMin))throw Error('below deposit minimum')
    // Round up and reserve a unique non-round amount. Never add more than ~5 US cents.
    const max=Math.min(9999,Number(500000000000000n/(price*quantum)))
    if(max<2)throw Error('precision')
    const total=((base+quantum-1n)/quantum+BigInt(randomInt(1,max+1)))*quantum
    if(total%1000000n===0n)return decimal(total-quantum>=base?total-quantum:total+quantum)
    return decimal(total)
  }
  return {enabled,quote,records}
}
module.exports={coins,supported,create,match}
