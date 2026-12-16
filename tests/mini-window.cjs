const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path'),os=require('node:os')
const {size,anchor,place,resize,restoreLibrary,layout}=require('../src/mini-window.cjs')
const primary={id:1,workArea:{x:0,y:0,width:1920,height:1040}}
const monitor={id:2,workArea:{x:-1280,y:-100,width:1280,height:960}}
const both=[primary,monitor]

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
