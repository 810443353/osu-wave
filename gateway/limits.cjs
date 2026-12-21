// Fast, bounded, per-process shedding before parsing an upload or calling an
// upstream. The shared per-account limits are enforced in Postgres.
function limiter(max,now=Date.now){
  const entries=new Map()
  let minute=-1
  return (key,res)=>{
    const time=now(),slot=Math.floor(time/60000)
    if(slot!==minute){minute=slot;entries.clear()}
    const count=entries.get(key)||0
    if(count>=max||(!count&&entries.size>=8192)){
      res.setHeader('Retry-After',String(60-Math.floor(time/1000)%60))
      res.writeHead(429);res.end()
      return false
    }
    entries.set(key,count+1)
    return true
  }
}
function address(req,env){
  const forwarded=env.VERCEL==='1'&&req.headers['x-vercel-forwarded-for']
  return (forwarded||req.socket?.remoteAddress||'unknown').split(',')[0].trim().slice(0,64)
}
module.exports={limiter,address}
