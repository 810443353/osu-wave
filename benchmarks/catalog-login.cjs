// Run the real sign-in flow without contacting an identity provider.
// The provider exists only inside this worker; no actual tokens or user data.
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
const {create,callback}=require('../gateway/osu.cjs')

module.exports=function login(env){
  const auth=create({
    env:{...env,OSUWAVE_OSU_CLIENT_ID:'1111',OSUWAVE_OSU_CLIENT_SECRET:'fixture-oauth-only'},
    request:async(url,options)=>{
      if(url==='https://osu.ppy.sh/oauth/token'){
        assert.equal(options.body.get('redirect_uri'),callback)
        return Response.json({access_token:options.body.get('code')})
      }
      if(url==='https://osu.ppy.sh/api/v2/me'){
        const id=Number(options.headers.Authorization.slice('Bearer test-'.length))
        return Response.json({id,username:'Test'+id})
      }
      assert.equal(url,'https://osu.ppy.sh/api/v2/oauth/tokens/current')
      assert.equal(options.method,'DELETE')
      return new Response(null,{status:204})
    }
  })
  return async id=>{
    const verifier=createHash('sha256').update('synthetic-'+id).digest('base64url')
    const challenge=createHash('sha256').update(verifier).digest('base64url')
    const code='test-'+id
    const call=async(body,url=callback)=>{
      const req={method:body?'POST':'GET',body,url,headers:{'content-type':'application/json'},socket:{remoteAddress:'sim-'+id}}
      const res={setHeader(){},writeHead(s,h){this.status=s;this.to=h?.Location},end(data){this.data=data}}
      await auth(req,res)
      assert.equal(res.status,body?200:302)
      return body?JSON.parse(res.data):new URL(res.to)
    }
    const {state}=await call({action:'begin',platform:'android',challenge})
    const link=await call(null,callback+'?'+new URLSearchParams({state,code}))
    assert.equal(link.protocol,'osuwave:')
    const profile=await call({action:'finish',verifier,library:'preview19',...Object.fromEntries(link.searchParams)})
    assert.equal(profile.id,id)
    assert.ok(profile.library?.startsWith('android.'))
    return profile.library
  }
}
