// electron tests/mode-scenes.cjs [--frames] [--build-81]
const {app,BrowserWindow}=require('electron')
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const build=process.argv.find(a=>/^--build-\d+$/.test(a))?.slice(8)
const root=build?'dist/osu-wave-connect-preview19-'+build+'/resources/app/src':'src'
const out=path.resolve('dist','Preview-'+(build||'local'),'modes')
const scratch=fs.mkdtempSync(path.join(app.getPath('temp'),'wave-scenes-'))
app.setPath('userData',scratch)
const names=['osu','taiko','catch','mania']
const samples=[[.24,1.34,3.54,4.36,5.96],[.19,.47,1.23,5.29,5.73],
  [.55,1.35,3.74,5.01,6.94],[.03,.22,.52,.76,1.07]]
async function render(){
  const win=new BrowserWindow({show:false,webPreferences:{backgroundThrottling:false}})
  const js=code=>win.webContents.executeJavaScript(code)
  win.webContents.on('console-message',event=>{if(event.level==='error')console.error(event.message.slice(0,200))})
  await win.loadURL('about:blank')
  const source=fs.readFileSync(path.join(root,'mode-scenes.js'),'utf8')
  const sprite=fs.readFileSync(path.join(root,'assets/catch-girl.png')).toString('base64')
  await js(source+';window.scene=drawModeScene;window.times=modeDuration;window.mascot=new Image();mascot.src="data:image/png;base64,'+sprite+'";mascot.decode()')
  fs.mkdirSync(out,{recursive:true})
  const renderSheet=await js(`(()=>{
    const sheet=document.createElement("canvas"),tile=document.createElement("canvas")
    tile.width=300;tile.height=180;sheet.width=tile.width*5;sheet.height=tile.height*4
    const c=sheet.getContext("2d"),ctx=tile.getContext("2d")
    c.fillStyle="#19171b";c.fillRect(0,0,sheet.width,sheet.height)
    const shots=${JSON.stringify(samples)}
    shots.forEach((row,m)=>row.forEach((s,i)=>{
      scene(ctx,m,s,mascot)
      c.drawImage(tile,300*i,180*m)
      c.strokeStyle="#ffffff25";c.strokeRect(i*300+.5,m*180+.5,299,179)
    }))
    return sheet.toDataURL().split(",")[1]
  })()`)
  fs.writeFileSync(path.join(out,'../keyframes.png'),Buffer.from(renderSheet,'base64'))
  for(const [mode,name] of names.entries()){
    const n=await js('Math.round(times['+mode+']*25)')
    const dimensions=await js(`(()=>{
      const canvas=document.createElement("canvas")
      canvas.width=600;canvas.height=360
      const stride=canvas.width*4
      const ctx=canvas.getContext("2d",{willReadFrequently:true})
      window.draw=i=>scene(ctx,${mode},i/25,mascot)
      window.capture=()=>canvas.toDataURL().split(",")[1]
      draw(0);const first=capture()
      draw(${n});const loop=first===capture()
      let clipped=0,empty=0
      for(let i=0;i<${n};i++){
        draw(i)
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data
        let opaque=0
        for(let p=3;p<pixels.length;p+=4)if(pixels[p]>180)opaque++
        if(opaque<700)empty++
        for(let p=3;p<pixels.length;p+=stride)if(pixels[p]>180||pixels[p+stride-4]>180){clipped++;break}
      }
      return {loop,clipped,empty}
    })()`)
    console.log(name,n,dimensions)
    assert.ok(dimensions.loop)
    assert.equal(dimensions.empty,0)
    assert.equal(dimensions.clipped,0)
    if(mode===2){
      // Check the fastest sweeps in both directions. The catcher crosses
      // the centre with no marks to either side of the lower body.
      assert.ok(await js(`(()=>{
        const canvas=document.createElement("canvas")
        canvas.width=240;canvas.height=144
        const ctx=canvas.getContext("2d",{willReadFrequently:true})
        for(const t of [3.64,3.96,4.28,4.6]){
          scene(ctx,2,t,mascot)
          for(const x of [0,155]){
            const pixels=ctx.getImageData(x,104,85,32).data
            for(let i=3;i<pixels.length;i+=4)if(pixels[i]>24)return false
          }
        }
        return true
      })()`),'unexpected movement trail in catch')
    }
    if(mode===0){
      // At the in-app resolution, a feathered ring covers multiple
      // partially transparent samples on both sides of the stroke.
      assert.ok(await js(`(()=>{
        const canvas=document.createElement("canvas")
        canvas.width=600;canvas.height=360
        const ctx=canvas.getContext("2d",{willReadFrequently:true})
        scene(ctx,0,0,mascot)
        const alpha=ctx.getImageData(401,107,14,1).data
        let soft=0
        for(let p=3;p<alpha.length;p+=4)if(alpha[p]>4&&alpha[p]<250)soft++
        return soft>=5
      })()`),'approach circle has a hard edge')
      // After every hit in the star pattern only the next target and cursor
      // may occupy the playfield. Between them the background stays clear.
      assert.ok(await js(`(()=>{
        const canvas=document.createElement("canvas")
        canvas.width=480;canvas.height=288
        const ctx=canvas.getContext("2d",{willReadFrequently:true})
        for(let i=0;i<6;i++){
          const a=i*4*Math.PI/5,b=(i+1)*4*Math.PI/5
          scene(ctx,0,3.32+.56*i+.15,mascot)
          const data=ctx.getImageData(0,0,480,288).data
          for(let y=0;y<144;y++)for(let x=138;x<240;x++){
            const cursor=Math.hypot(x-174-43*Math.sin(a),y-67+43*Math.cos(a))
            const target=i===5?Math.hypot(x-146,y-43):Math.hypot(x-174-43*Math.sin(b),y-67+43*Math.cos(b))
            if(cursor>7&&target>23&&data[(y*2*480+x*2)*4+3]>128)return false
          }
        }
        return true
      })()`),'unexpected trace joining hit circles')
    }
    if(process.argv.includes('--frames')){
      await js(`(()=>{
        const hi=document.createElement("canvas"),gif=document.createElement("canvas")
        hi.width=1200;hi.height=720;gif.width=600;gif.height=360
        const src=hi.getContext("2d"),dst=gif.getContext("2d",{willReadFrequently:true})
        dst.imageSmoothingQuality="high"
        window.exportFrame=i=>{
          scene(src,${mode},i/25,mascot)
          dst.clearRect(0,0,gif.width,gif.height)
          dst.drawImage(hi,0,0,gif.width,gif.height)
          // GIF has binary transparency. Resolve partial coverage against
          // the card colour, preserving the transparent space around it.
          const frame=dst.getImageData(0,0,gif.width,gif.height),p=frame.data
          for(let j=0;j<p.length;j+=4){
            const alpha=p[j+3]
            if(alpha===255||alpha===0)continue
            if(alpha<10){p[j+3]=0;continue}
            const a=alpha/255
            p[j]=25+(p[j]-25)*a
            p[j+1]=24+(p[j+1]-24)*a
            p[j+2]=27+(p[j+2]-27)*a
            p[j+3]=255
          }
          dst.putImageData(frame,0,0)
          return gif.toDataURL().split(",")[1]
        }
      })()`)
      const f=path.join(out,'../'+name+'.bin')
      for(let i=0;i<n;i+=10){
        const frames=await js(`Array.from({length:Math.min(10,${n-i})},(_,j)=>exportFrame(${i}+j))`)
        fs.writeFileSync(f,Buffer.concat(frames.map(data=>Buffer.from(data,'base64'))),{flag:i?'a':'w'})
      }
    }
  }
  win.destroy()
}
app.whenReady().then(render).then(()=>app.quit(),e=>{console.error(e);app.exit(1)})
