// Public desktop builds have no shared secret. The user supplies their own
// OAuth client once, and the system browser handles all osu! credentials.
const http=require('node:http')
const {randomBytes,createHash}=require('node:crypto')
const origin='https://osu.ppy.sh'
const redirect='http://127.0.0.1:42819/callback'
const random=()=>randomBytes(32).toString('base64url')
function authorize(id,open,signal,shared){
  const {state,verifier}=shared||{state:random(),verifier:random()}
  const url=new URL(origin+'/oauth/authorize')
  url.search=new URLSearchParams({client_id:id,redirect_uri:shared?gateway:redirect,response_type:'code',scope:'identify',state,
    code_challenge_method:'S256',code_challenge:createHash('sha256').update(verifier).digest('base64url')})
  return new Promise((resolve,reject)=>{
    const callback=new URL(redirect)
    let accepted=false
    const server=http.createServer({maxHeaderSize:16384,requestTimeout:5000},(req,res)=>{
      res.setHeader('Connection','close')
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'")
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('Content-Type','text/plain; charset=utf-8')
      let target
      try{target=new URL(req.url,redirect)}catch{}
      if(accepted||req.method!=='GET'||req.headers.host!==callback.host||target?.origin!==callback.origin||
        target.pathname!==callback.pathname||target.searchParams.get('state')!==state){
        res.writeHead(400).end('Invalid callback.')
        return
      }
      accepted=true
      const code=target.searchParams.get('code')
      res.end('osu!wave — You can close this tab and return to the player.')
      cleanup()
      if(!code||target.searchParams.has('error'))reject(Error('denied'))
      else resolve({code,verifier})
    })
    function cleanup(){
      signal.removeEventListener('abort',cancel)
      server.close()
      server.closeIdleConnections()
    }
    function cancel(){
      cleanup()
      server.closeAllConnections()
      reject(Error('cancelled'))
    }
    if(signal.aborted)return cancel()
    signal.addEventListener('abort',cancel,{once:true})
    server.once('error',()=>{cleanup();reject(Error('port'))})
    server.listen({host:callback.hostname,port:Number(callback.port),exclusive:true},()=>{
      if(!signal.aborted)Promise.resolve().then(()=>open(url.href)).catch(()=>{cleanup();reject(Error('browser'))})
    })
  })
}
async function identify(client,open,signal,request=fetch){
  const {id,secret}=client
  if(typeof id!=='string'||!/^[1-9]\d{0,9}$/.test(id)||typeof secret!=='string'||!/^[\x21-\x7e]{16,256}$/.test(secret))throw Error('client')
  const {code,verifier}=await authorize(id,open,signal)
  const timed=()=>AbortSignal.any([signal,AbortSignal.timeout(15000)])
  const result=await request(origin+'/oauth/token',{
    method:'POST',redirect:'error',signal:timed(),headers:{Accept:'application/json'},
    body:new URLSearchParams({client_id:id,client_secret:secret,code,redirect_uri:redirect,
      grant_type:'authorization_code',code_verifier:verifier})
  })
  if(!result.ok)throw Error('client')
  const {access_token:token}=await result.json()
  if(!token||typeof token!=='string')throw Error('client')
  const headers={Authorization:'Bearer '+token,Accept:'application/json'}
  try{
    const response=await request(origin+'/api/v2/me',{headers,redirect:'error',signal:timed()})
    if(!response.ok)throw Error('identity')
    const user=await response.json()
    if(!Number.isSafeInteger(user.id)||user.id<=0||typeof user.username!=='string')throw Error('identity')
    return {id:user.id,username:user.username}
  }finally{
    // Only the ID is needed. Never persist an access or refresh token.
    await request(origin+'/api/v2/oauth/tokens/current',{headers,method:'DELETE',redirect:'error',
      signal:AbortSignal.timeout(5000)}).catch(()=>{})
  }
}
const gateway='https://connect.osuwave.app/api/osu'
async function sharedLogin(open,signal,ready,request=fetch,preview=false){
  async function post(data){
    const r=await request(gateway,{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
      signal:AbortSignal.any([signal,AbortSignal.timeout(16000)]),body:JSON.stringify(data)})
    if(!r.ok)throw Error('network')
    return r.json()
  }
  const verifier=random(),challenge=createHash('sha256').update(verifier).digest('base64url')
  const {id,state}=await post({action:'begin',platform:'pc',challenge})
  if(!/^[1-9]\d{0,9}$/.test(id)||typeof state!=='string'||!state.startsWith('pc.')||state.length>200||
    state.split('.')[3]!==challenge)throw Error('failed')
  const {code}=await authorize(id,url=>{
    ready?.(()=>open(url).catch(()=>{}))
    return open(url)
  },signal,{state,verifier})
  return post({action:'finish',code,state,verifier,...(preview?{library:'preview19'}:{})})
}
module.exports={identify,redirect,sharedLogin}
