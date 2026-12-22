const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {join}=require('node:path')
const {existsSync}=require('node:fs')
const capsule=require('./capsule.js')

// Only place the capsule inside a visible strip of the primary taskbar.
function placement(display,gap,options){
  const area=display.workArea
  const bottom=display.bounds.y+display.bounds.height
  const top=gap?gap.y:bottom
  if(gap && Math.abs(bottom-gap.y-gap.height)<=3 && bottom-top>=25){
    // Clip rounded DPI measurements to the visible strip and leave the
    // notification area and running app buttons their own click targets.
    const {size,position}=capsule.read(options)
    const [maxWidth,maxHeight]=capsule.sizes[size]
    const left=Math.ceil(Math.max(area.x,gap.x))+8
    const right=Math.floor(Math.min(area.x+area.width,gap.x+gap.width))-8
    const width=Math.min(maxWidth,right-left)
    const y=Math.max(top,gap.y)
    const available=Math.min(bottom,gap.y+gap.height)-y
    if(width>=114 && available>=29 && available<=106){
      const height=Math.min(maxHeight,Math.floor(available)-4)
      const x=left+Math.round((right-left-width)*position/100)
      return {x,y:Math.round(y+(available-height)/2),width,height}
    }
  }
  return null
}

// Windows may enlarge or shift a transparent host near the bottom edge.
// Align the painted capsule to the requested screen coordinates inside it.
function contentBox(target,host){
  const width=Math.min(target.width,host.width)
  const height=Math.min(target.height,host.height)
  return {
    left:Math.max(0,Math.min(target.x-host.x,host.width-width)),
    top:Math.max(0,Math.min(target.y-host.y,host.height-height)),
    width,height
  }
}

function nearestGap(display,strip,gaps,options){
  const desired=placement(display,strip,options)
  if(!desired)return null
  const centre=desired.x+desired.width/2
  let best,distance=Infinity
  for(const gap of gaps){
    const first=placement(display,gap,{...options,align:'left'})
    if(!first)continue
    const last=placement(display,gap,{...options,align:'right'})
    const x=Math.max(first.x,Math.min(last.x,Math.round(centre-first.width/2)))
    const delta=Math.abs(x+first.width/2-centre)
    if(delta<distance){distance=delta;best={...first,x}}
  }
  return best
}

function positionCapsule(win,screen,line,options){
  const fields=line.split(' ').map(Number)
  const [x,y,right,bottom,covered,...ranges]=fields
  const hide=()=>{if(win.isVisible())win.hide()}
  if(!fields.every(Number.isSafeInteger)||fields.length<5||ranges.length%2||right<=x||bottom<=y)return hide()
  const convert=(start,end)=>screen.screenToDipRect(null,{x:start,y,width:end-start,height:bottom-y})
  const gap=convert(x,right),gaps=[]
  for(let i=0;i<ranges.length;i+=2){
    const start=ranges[i],end=ranges[i+1]
    if(start<(i?ranges[i-1]:x)||start>=end||end>right)return hide()
    gaps.push(convert(start,end))
  }
  const display=screen.getPrimaryDisplay()
  const rect=gaps.length?nearestGap(display,gap,gaps,options):placement(display,gap,options)
  if(!rect)return hide()
  win.setBounds(rect)
  // On Windows a hidden window can lose its topmost flag when shown.
  if(!win.isVisible())win.showInactive()
  const area=display.workArea
  const start=Math.ceil(Math.max(area.x,gap.x))+8
  const travel=Math.floor(Math.min(area.x+area.width,gap.x+gap.width))-start-8-rect.width
  const layout={...contentBox(rect,win.getBounds()),travel}
  if(gaps.length&&travel>0)layout.position=100*(rect.x-start)/travel
  win.webContents.send('pill-layout',layout)
  if(!win.isAlwaysOnTop()||covered){
    win.setAlwaysOnTop(true,'screen-saver')
    win.moveTop()
  }
  return Math.round(x+(rect.x+rect.width/2-gap.x)*(right-x)/gap.width)
}

function attach(win,screen,getStyle){
  const exe=join(__dirname,'..','bar-metrics.exe')
  const child=spawn(existsSync(exe)?exe:join(__dirname,'..','dist','bar-metrics.exe'),[],{windowsHide:true})
  let last='missing',closed=false,previous
  child.stdin.on('error',()=>position('missing'))
  function position(line){
    if(closed||win.isDestroyed())return
    last=line
    const point=positionCapsule(win,screen,line,getStyle())
    if(Number.isInteger(point)&&point!==previous&&child.stdin.writable)child.stdin.write(point+'\n')
    previous=point
  }
  const relayout=()=>position(last)
  const lines=createInterface({input:child.stdout})
  lines.on('line',position)
  child.once('error',()=>position('missing'))
  child.once('exit',()=>position('missing'))
  screen.on('display-metrics-changed',relayout)
  function detach(){
    closed=true
    screen.off('display-metrics-changed',relayout)
    lines.close()
    child.stdin.end()
  }
  detach.relayout=relayout
  return detach
}

// X11 exposes reserved desktop edges, but not individual panel applets.
// Never fall back to a floating controller inside the work area.
function panelRect({bounds,workArea},options){
  if(!bounds||!workArea)return null
  const bottom=workArea.y+workArea.height
  const strips=[{y:bottom,height:bounds.y+bounds.height-bottom},
    {y:bounds.y,height:workArea.y-bounds.y}]
  const strip=strips.find(r=>r.height>=26&&r.height<=106)
  if(!strip)return null
  const {size,position}=capsule.read(options)
  const [width,h]=capsule.sizes[size]
  const margin=Math.max(12,Math.min(240,Math.round(workArea.width*.2)))
  const travel=workArea.width-2*margin-width
  if(travel<0)return null
  const height=Math.min(h,strip.height-2)
  const rect={x:workArea.x+margin+Math.round(travel*position/100),y:strip.y+Math.floor((strip.height-height)/2),width,height}
  return {rect,travel,position,strip}
}

function attachPanel(win,screen,options,wayland){
  const hide=()=>{if(win.isVisible())win.hide()}
  function relayout(){
    if(win.isDestroyed())return
    const target=!wayland&&panelRect(screen.getPrimaryDisplay(),options())
    if(!target)return hide()
    const {rect,travel,position,strip}=target
    win.setBounds(rect)
    const actual=win.getBounds()
    if(actual.y<strip.y||actual.y+actual.height>strip.y+strip.height||actual.x!==rect.x)return hide()
    win.webContents.send('pill-layout',{...contentBox(rect,actual),travel,position})
    if(!win.isVisible())win.showInactive()
    if(!win.isAlwaysOnTop())win.setAlwaysOnTop(true)
  }
  const events=['display-added','display-removed','display-metrics-changed']
  for(const name of events)screen.on(name,relayout)
  function detach(){for(const name of events)screen.removeListener(name,relayout)}
  detach.relayout=relayout
  relayout()
  return detach
}
module.exports={attachPanel,panelRect,attach,placement,nearestGap,contentBox,positionCapsule}
