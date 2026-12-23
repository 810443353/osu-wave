// Read-only local preview of the public docs directory, without a GitHub login.
const http=require('node:http')
const fs=require('node:fs')
const path=require('node:path')
const root=path.resolve(__dirname,'../docs')
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript',
  '.webp':'image/webp','.jpeg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.jpg':'image/jpeg','.woff2':'font/woff2',
  '.zip':'application/zip','.json':'application/json','.md':'text/plain; charset=utf-8'}
function preview(port=0){
  const server=http.createServer((req,res)=>{
    const reject=()=>{res.writeHead(404);res.end()}
    if(req.method!=='GET'||req.headers.host!=='127.0.0.1:'+server.address().port)return reject()
    const name=req.url.split('?')[0]
    if(!/^\/[a-zA-Z0-9._+/-]*$/.test(name)||name.includes('..'))return reject()
    const file=path.join(root,name,name.endsWith('/')?'index.html':'')
    fs.realpath(file,(error,safe)=>{
      if(error||!safe.startsWith(root+path.sep))return reject()
      fs.readFile(safe,(error,data)=>{
        if(error)return reject()
        res.writeHead(200,{'Content-Type':types[path.extname(file).toLowerCase()]||'application/octet-stream',
          'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
        res.end(data)
      })
    })
  })
  return server.listen(port,'127.0.0.1')
}
if(require.main===module)preview(4197).on('listening',()=>console.log('http://127.0.0.1:4197/ru/extensions/'))
module.exports=preview
