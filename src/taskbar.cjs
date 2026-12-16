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

function positionCapsule(win,screen,line,options){
  const [x,y,right,bottom,covered]=line.split(' ').map(Number)
  const gap=right>x && bottom>y ? screen.screenToDipRect(null,{x,y,width:right-x,height:bottom-y}):null
  const display=screen.getPrimaryDisplay()
  const rect=placement(display,gap,options)
  if(!rect){if(win.isVisible())win.hide();return}
  win.setBounds(rect)
  // On Windows a hidden window can lose its topmost flag when shown.
  if(!win.isVisible())win.showInactive()
  const area=display.workArea
  const travel=Math.floor(Math.min(area.x+area.width,gap.x+gap.width))-Math.ceil(Math.max(area.x,gap.x))-16-rect.width
  win.webContents.send('pill-layout',{...contentBox(rect,win.getBounds()),travel})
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

module.exports={attach,placement,contentBox,positionCapsule}
