// Export the same two 24-unit desktop paths as native, tintable 4x assets.
const fs=require('node:fs'),path=require('node:path')
const {Resvg}=require('@resvg/resvg-js')
const shapes=fs.readFileSync(path.join(__dirname,'../src/icons.js'),'utf8')
for(const name of ['telegram','tiktok']){
  const d=shapes.match(new RegExp("^  "+name+":'([^']+)'","m"))?.[1]
  if(!d)throw Error('Missing icon: '+name)
  const paint=name==='telegram'?'fill="none" stroke="white" stroke-width="1.75" stroke-linejoin="round" stroke-linecap="round"':'fill="white"'
  const svg='<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 24 24"><path '+paint+' d="'+d+'"/></svg>'
  const out=path.join(__dirname,'android/res/drawable-nodpi/glyph_'+name+'.png')
  fs.writeFileSync(out,new Resvg(svg,{font:{loadSystemFonts:false}}).render().asPng())
}
