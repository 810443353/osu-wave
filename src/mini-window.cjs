// Coordinates are in Electron display-independent pixels. Keep the two nearest
// edges fixed when the size or a monitor's usable desktop changes.
const clamp=(value,min,max)=>Math.max(min,Math.min(value,max))
function size(width,alpha){
  return {
    width:Number.isFinite(width)?clamp(Math.round(width),360,588):420,
    alpha:Number.isFinite(alpha)?clamp(Math.round(alpha),25,100):100
  }
}
function anchor(bounds,display){
  const area=display.workArea
  const left=bounds.x-area.x,top=bounds.y-area.y
  const right=area.width-bounds.width-left,bottom=area.height-bounds.height-top
  return {id:display.id,right:right<=left,bottom:bottom<=top,
    x:Math.max(0,Math.min(left,right)),y:Math.max(0,Math.min(top,bottom))}
}
function valid(value){
  return value&&Number.isSafeInteger(value.id)&&typeof value.right==='boolean'&&typeof value.bottom==='boolean'&&
    [value.x,value.y].every(n=>Number.isSafeInteger(n)&&n>=0)
}
function place(width,position,displays,fallback){
  const display=valid(position)&&displays.find(d=>d.id===position.id)
  const area=(display||displays.find(d=>d.id===fallback.id)||displays[0]||fallback).workArea
  const a=display?position:{x:18,y:18,right:true,bottom:true}
  width=Math.min(size(width).width,area.width,Math.floor(area.height*2.8))
  const height=Math.round(width/2.8)
  const xRoom=area.width-width,yRoom=area.height-height
  return {x:area.x+clamp(a.right?xRoom-a.x:a.x,0,xRoom),
    y:area.y+clamp(a.bottom?yRoom-a.y:a.y,0,yRoom),width,height}
}
function resize(bounds,width,display,edge){
  const {workArea:area}=display
  const a=anchor(bounds,display)
  // Keep the side opposite the handle still, even across the screen midpoint.
  a.right=edge==='left'
  a.x=Math.max(0,a.right?area.x+area.width-bounds.x-bounds.width:bounds.x-area.x)
  return place(width,a,[display],display)
}

// A detached monitor can leave the library's drag area out of reach.
function restoreLibrary(bounds,displays,fallback){
  const {x,y,width,height}=bounds
  if(displays.some(({workArea:a})=>y>=a.y&&y+35<=a.y+a.height&&
    Math.min(x+width,a.x+a.width)-Math.max(x,a.x)>=180))return bounds
  const a=fallback.workArea
  return {x:a.x+Math.max(0,Math.floor((a.width-width)/2)),
    y:a.y+Math.max(0,Math.floor((a.height-height)/2)),
    width:Math.min(width,a.width),height:Math.min(height,a.height)}
}

function layout(win,screen,positionFile,wayland,platform=process.platform){
  const fs=require('node:fs')
  let position,target,timer
  try{
    const saved=JSON.parse(fs.readFileSync(positionFile,'utf8'))
    if(valid(saved))position=saved
  }catch{}
  function flush(){
    if(!timer)return
    clearTimeout(timer)
    timer=null
    try{fs.writeFileSync(positionFile,JSON.stringify(position))}catch{}
  }
  function remember(bounds){
    position=anchor(bounds,screen.getDisplayMatching(bounds))
    clearTimeout(timer)
    timer=setTimeout(flush,250)
  }
  function moved(){
    if(wayland||!target||win.isMinimized()||win.isMaximized())return
    const b=win.getBounds()
    if(Math.abs(b.width-target.width)>1||Math.abs(b.height-target.height)>1||b.x===target.x&&b.y===target.y)return
    target=b
    remember(b)
  }
  function apply(width,edge){
    if(platform==='linux'&&win.setMaximumSize){
      // Give tiling window managers an explicit fixed-size hint before resize.
      win.setMinimumSize(1,1)
      win.setMaximumSize(width,Math.round(width/2.8))
      win.setMinimumSize(width,Math.round(width/2.8))
    }
    if(wayland){
      win.setSize(width,Math.round(width/2.8))
      return
    }
    const current=win.getBounds()
    const dragging=edge==='left'||edge==='right'
    const fallback=target?screen.getDisplayMatching(current):screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
    target=dragging?resize(current,width,fallback,edge):place(width,position,screen.getAllDisplays(),fallback)
    win.setBounds(target)
    if(dragging)remember(target)
  }
  function reset(){
    clearTimeout(timer)
    timer=position=target=null
    try{fs.unlinkSync(positionFile)}catch{}
  }
  return {apply,reset,moved,flush,leave(){flush();target=null}}
}
// Windows can temporarily decline the topmost flag during a display switch.
// Verify the actual flag. Some Windows shells emit a successful change for
// 'floating' while immediately clearing the topmost style under the taskbar.
function pin(win){
  win.setAlwaysOnTop(true,'floating')
  if(!win.isAlwaysOnTop())win.setAlwaysOnTop(true,'normal')
}
function pinRecovery(win,wanted,initialDelay=180){
  let timer,delay=initialDelay
  const active=()=>!win.isDestroyed()&&wanted()&&win.isVisible()&&!win.isMinimized()
  function cancel(){
    clearTimeout(timer)
    timer=null
    delay=initialDelay
  }
  function schedule(){
    if(!timer&&active())timer=setTimeout(verify,delay)
  }
  function verify(){
    timer=null
    if(!active()||win.isAlwaysOnTop())return cancel()
    delay=Math.min(4000,delay*2)
    pin(win)
    if(!active()||win.isAlwaysOnTop())cancel()
    else schedule()
  }
  win.on('always-on-top-changed',(_,pinned)=>{if(!pinned)schedule()})
  for(const name of ['focus','blur','show','restore'])win.on(name,schedule)
  for(const name of ['hide','minimize','closed'])win.on(name,cancel)
  return {schedule,cancel}
}
module.exports={size,anchor,valid,place,resize,restoreLibrary,layout,pinRecovery,pin}
