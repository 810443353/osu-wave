const {getCache}=require('@vercel/functions')
module.exports=require('../relay.cjs').relay(()=>getCache())
