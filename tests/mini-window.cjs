const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {size,anchor,place,resize,restoreLibrary,layout,pinRecovery}=require('../src/mini-window.cjs')
const primary={id:1,workArea:{x:0,y:0,width:1920,height:1040}}
const monitor={id:2,workArea:{x:-1280,y:-100,width:1280,height:960}}
const both=[primary,monitor]
const fullscreen=require('../src/mini-fullscreen.cjs')

test('Windows mini verifies the actual native flag before falling back to normal',()=>{
  const {pin}=require('../src/mini-window.cjs')
  for(const accepted of ['floating','normal',null]){
    const calls=[]
    const win={setAlwaysOnTop(value,level){assert.equal(value,true);calls.push(level)},
      isAlwaysOnTop:()=>accepted===calls.at(-1)}
    pin(win)
    assert.deepEqual(calls,accepted==='floating'?['floating']:['floating','normal'])
  }
})
test('Windows mini recovers a lost pin without taking focus or polling a healthy window',async t=>{
  let pinned=false,wanted=true,visible=true,attempts=0,reads=0,allow=false
  const events={}
  const win={
    on:(name,fn)=>{events[name]=fn},
    isDestroyed:()=>false,isVisible:()=>visible,isMinimized:()=>false,
    isAlwaysOnTop:()=>{reads++;return pinned},
    setAlwaysOnTop:(value,level)=>{
      assert.equal(value,true)
      assert.ok(level==='floating'||level==='normal')
      attempts++
      pinned=allow
      events['always-on-top-changed']({},pinned)
    }
  }
  const guard=pinRecovery(win,()=>wanted,5)
  t.after(guard.cancel)
  const settle=()=>new Promise(r=>setTimeout(r,40))
  events.show()
  await settle()
  assert.ok(attempts>0&&!pinned)
  allow=true
  for(let i=0;i<10&&!pinned;i++)await settle()
  assert.ok(pinned)
  const checks=reads,first=attempts
  await settle()
  assert.equal(reads,checks)
  pinned=false
  events.blur()
  events.focus()
  events['always-on-top-changed']({},false)
  await settle()
  assert.ok(pinned)
  assert.equal(attempts,first+1)
  pinned=false
  events.blur()
  wanted=false
  await settle()
  assert.equal(attempts,first+1)
  wanted=true
  for(const name of ['hide','minimize','closed']){
    events.restore()
    events[name]()
    await settle()
    assert.equal(attempts,first+1)
  }
  visible=false
  events['always-on-top-changed']({},false)
  await settle()
  assert.equal(attempts,first+1)
})

test('only a foreground window covering the actual mini display hides the player',()=>{
  const display={x:-1920,y:-150,width:1920,height:1440}
  assert.ok(fullscreen.covers('-1920 -150 0 1290',display))
  assert.ok(fullscreen.covers('-1920 -150 1920 1290',display))
  for(const line of ['clear','0 0 1920 1080','-1920 -150 0 1242','-1920 -150 0 NaN']){
    assert.equal(fullscreen.covers(line,display),false)
  }
})
test('fullscreen pause of the overlay handles DPI, monitor changes, transient windows and manual hide',async()=>{
  let visible=true,restored=0,stopped=0,report,display=primary
  const win={getBounds:()=>({}),isVisible:()=>visible,isDestroyed:()=>false,isMinimized:()=>false,
    hide:()=>{visible=false},showInactive:()=>{visible=true;restored++}}
  const screen={getDisplayMatching:()=>({bounds:display.workArea}),dipToScreenRect:(_,r)=>
    Object.fromEntries(Object.entries(r).map(([k,v])=>[k,v*1.5]))}
  const watcher=fullscreen.monitor(win,screen,fn=>{report=fn;return ()=>stopped++},5)
  const settle=()=>new Promise(r=>setTimeout(r,25))
  watcher.watch()
  const game='-1920 -150 0 1290'
  report(game)
  assert.ok(visible)
  display=monitor
  watcher.check()
  assert.ok(!visible&&watcher.hidden())
  report('clear')
  report(game)
  await settle()
  assert.equal(restored,0)
  report('clear')
  await settle()
  assert.ok(visible&&!watcher.hidden())
  report(game)
  report('clear')
  watcher.stop()
  await settle()
  assert.equal(restored,1)
  assert.ok(!visible)
  visible=true
  const stale=report
  watcher.watch()
  stale(game)
  assert.ok(visible)
  report(game)
  watcher.stop(true)
  assert.ok(visible)
  assert.equal(stopped,2)
})

test('library reopens on a connected screen if the previous display disappeared in mini mode',()=>{
  const b={x:-1200,y:-30,width:1160,height:760}
  assert.deepEqual(restoreLibrary(b,both,primary),b)
  assert.deepEqual(restoreLibrary(b,[primary],primary),{x:380,y:140,width:1160,height:760})
  const small={workArea:{x:10,y:15,width:1024,height:600}}
  assert.deepEqual(restoreLibrary(b,[small],small),small.workArea)
})
test('mini defaults stay clear of taskbar, bad settings cannot hide the player',()=>{
  assert.deepEqual(size(null,NaN),{width:420,alpha:100})
  assert.deepEqual(size(25,0),{width:360,alpha:25})
  assert.deepEqual(size(1000,190),{width:588,alpha:100})
  const expected={x:1482,y:872,width:420,height:150}
  for(const a of [null,{id:1,x:-100,y:5,right:true,bottom:false},{id:1,x:'6',y:42,right:false,bottom:true}]){
    assert.deepEqual(place(420,a,both,primary),expected)
  }
})
test('mini follows the nearest edges on another display and recovers when unplugged',()=>{
  const b={x:-456,y:-75,width:420,height:150}
  const a=anchor(b,monitor)
  assert.deepEqual(a,{id:2,right:true,bottom:false,x:36,y:25})
  assert.deepEqual(place(420,a,both,primary),b)
  assert.deepEqual(place(588,a,both,primary),{x:-624,y:-75,width:588,height:210})
  assert.deepEqual(place(588,a,[primary],primary),{x:1314,y:812,width:588,height:210})
  const small={id:2,workArea:{x:60,y:30,width:500,height:185}}
  assert.deepEqual(place(588,a,[small],small),{x:60,y:36,width:500,height:179})
})
test('resizing by either side keeps the opposite edge fixed away from the work area boundary',()=>{
  const b={x:700,y:800,width:420,height:150}
  assert.deepEqual(resize(b,560,primary,'left'),{x:560,y:750,width:560,height:200})
  assert.deepEqual(resize(b,560,primary,'right'),{x:700,y:750,width:560,height:200})
  assert.equal(resize({...b,x:0},560,primary,'left').x,0)
})
test('mini position survives closing, automatic moves and monitor loss until reset',t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'wave-window-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  const filename=path.join(dir,'position.json')
  let b={x:0,y:0,width:1160,height:760},displays=both
  const screen={getAllDisplays:()=>displays,getDisplayMatching:b=>b.x<0?monitor:primary,
    getCursorScreenPoint:()=>({x:10,y:15}),getDisplayNearestPoint:()=>primary}
  const win={getBounds:()=>b,setBounds:bounds=>{b=bounds},isMinimized:()=>false,isMaximized:()=>false}
  const session=()=>layout(win,screen,filename,false)
  let ui=session()
  ui.apply(420)
  ui.moved()
  ui.flush()
  assert.ok(!fs.existsSync(filename))
  b={x:-900,y:111,width:420,height:150}
  ui.moved()
  ui.leave()
  ui=session()
  ui.apply(420)
  assert.equal(b.x,-900)
  assert.equal(b.y,111)
  displays=[primary]
  ui.apply(420)
  ui.moved()
  assert.ok(b.x>0)
  displays=both
  ui.apply(420)
  assert.equal(b.x,-900)
  ui.apply(476,'left')
  ui.leave()
  ui=session()
  ui.apply(476)
  assert.equal(b.x,-956)
  ui.reset()
  ui.apply(420)
  assert.equal(b.x,1482)
  assert.ok(!fs.existsSync(filename))
})
test('Wayland uses size only and never requests unsupported desktop coordinates',()=>{
  let result
  const ui=layout({setSize:(width,height)=>{result={width,height}}},{},'missing-file',true)
  ui.apply(420)
  ui.moved()
  assert.deepEqual(result,{width:420,height:150})
})
