// The mobile artwork includes a square backdrop. Desktop surfaces show only
// the record, with its original grooves and label inside a circular viewport.
const fs=require('node:fs')
const {Resvg}=require('@resvg/resvg-js')
const mobile=fs.readFileSync('mobile/ios/Assets.xcassets/AppIcon.appiconset/AppIcon.png')
const source=`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink"
  width="852" height="852" viewBox="82 66 852 852">
  <defs><clipPath id="disc"><circle cx="508" cy="492" r="426"/></clipPath></defs>
  <image width="1024" height="1024" clip-path="url(#disc)" xlink:href="data:image/png;base64,${mobile.toString('base64')}"/>
</svg>`
function render(width){
  return new Resvg(source,{fitTo:{mode:'width',value:width},font:{loadSystemFonts:false}}).render()
}
function bitmap(size){
  // Average subpixels before writing tiny taskbar frames. Sample in
  // premultiplied alpha so the grooves stay smooth around the cutout.
  const scale=4,stride=size*scale,source=render(stride).pixels
  const pixels=Buffer.alloc(size*size*4)
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let r=0,g=0,b=0,a=0
    for(let v=0;v<scale;v++)for(let u=0;u<scale;u++){
      const i=((y*scale+v)*stride+x*scale+u)*4
      const alpha=source[i+3]
      r+=source[i]*alpha;g+=source[i+1]*alpha;b+=source[i+2]*alpha;a+=alpha
    }
    if(!a)continue
    // Windows DIB icons store BGRA instead of RGBA.
    const j=(y*size+x)*4
    pixels[j]=Math.round(b/a)
    pixels[j+1]=Math.round(g/a)
    pixels[j+2]=Math.round(r/a)
    pixels[j+3]=Math.round(a/(scale*scale))
  }
  return pixels
}

module.exports=bitmap
module.exports.render=render
if(require.main===module){
  fs.mkdirSync('dist',{recursive:true})
  fs.writeFileSync('dist/wave.png',render(512).asPng())
  if(process.platform==='darwin'){
    fs.mkdirSync('dist/wave.iconset',{recursive:true})
    for(const n of [16,32,128,256,512])for(const scale of [1,2]){
      const name='icon_'+n+'x'+n+(scale===2?'@2x':'')+'.png'
      fs.writeFileSync('dist/wave.iconset/'+name,render(n*scale).asPng())
    }
  }
  const sizes=[16,20,24,32,40,48,64,128,256]
  const header=Buffer.alloc(6+16*sizes.length)
  header.writeUInt16LE(1,2)
  header.writeUInt16LE(sizes.length,4)
  let offset=header.length
  const frames=sizes.map((n,i)=>{
    const data=bitmap(n)
    const stride=n*4
    const frame=Buffer.alloc(40+n*stride+n*Math.ceil(n/32)*4)
    frame.writeUInt32LE(40,0)
    frame.writeUInt32LE(n,4)
    frame.writeUInt32LE(n*2,8)
    frame.writeUInt16LE(1,12)
    frame.writeUInt16LE(32,14)
    frame.writeUInt32LE(n*stride,20)
    for(let y=0;y<n;y++)data.copy(frame,40+(n-1-y)*stride,y*stride,(y+1)*stride)
    const entry=6+i*16
    header[entry]=header[entry+1]=n%256
    header.writeUInt16LE(1,entry+4)
    header.writeUInt16LE(32,entry+6)
    header.writeUInt32LE(frame.length,entry+8)
    header.writeUInt32LE(offset,entry+12)
    offset+=frame.length
    return frame
  })
  fs.writeFileSync('dist/osu-wave.ico',Buffer.concat([header,...frames]))
}
