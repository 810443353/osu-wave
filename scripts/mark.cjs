// Use the very same SVG for the header, notification area and Windows EXE.
const fs=require('node:fs')
const {Resvg}=require('@resvg/resvg-js')
const source=fs.readFileSync('src/assets/wave.svg')
function render(width){
  return new Resvg(source,{fitTo:{mode:'width',value:width},font:{loadSystemFonts:false}}).render()
}
function bitmap(size){
  const pixels=render(size).pixels
  // Windows DIB icons store BGRA instead of RGBA.
  for(let i=0;i<pixels.length;i+=4){
    const red=pixels[i]
    pixels[i]=pixels[i+2]
    pixels[i+2]=red
  }
  return pixels
}

module.exports=bitmap
if(require.main===module){
  fs.mkdirSync('dist',{recursive:true})
  fs.writeFileSync('dist/wave.png',render(64).asPng())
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
