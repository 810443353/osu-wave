const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {join}=require('node:path')
const {existsSync}=require('node:fs')

// Only place the capsule inside a visible strip of the primary taskbar.
function placement(display,gap){
  const area=display.workArea
  const bottom=display.bounds.y+display.bounds.height
  const top=gap?gap.y:bottom
  if(gap && Math.abs(bottom-gap.y-gap.height)<=3 && bottom-top>=25){
    // Clip rounded DPI measurements to the visible strip and leave the
    // notification area and running app buttons their own click targets.
    const left=Math.max(area.x,gap.x)+8
    const right=Math.min(area.x+area.width,gap.x+gap.width)-8
    const width=Math.min(162,Math.floor(right)-Math.ceil(left))
    const y=Math.max(top,gap.y)
    const available=Math.min(bottom,gap.y+gap.height)-y
    if(width>=114 && available>=29 && available<=106){
      const height=Math.min(32,Math.floor(available)-4)
      return {x:Math.floor(right)-width,y:Math.round(y+(available-height)/2),width,height}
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

function positionCapsule(win,screen,line){
  const [x,y,right,bottom,covered]=line.split(' ').map(Number)
  const gap=right>x && bottom>y ? screen.screenToDipRect(null,{x,y,width:right-x,height:bottom-y}):null
  const rect=placement(screen.getPrimaryDisplay(),gap)
  if(!rect){if(win.isVisible())win.hide();return}
  win.setBounds(rect)
  // On Windows a hidden window can lose its topmost flag when shown.
  if(!win.isVisible())win.showInactive()
  win.webContents.send('pill-layout',contentBox(rect,win.getBounds()))
  if(!win.isAlwaysOnTop()||covered){
    win.setAlwaysOnTop(true,'screen-saver')
    win.moveTop()
  }
}

function attach(win,screen){
  const exe=join(__dirname,'..','bar-metrics.exe')
  const child=spawn(existsSync(exe)?exe:join(__dirname,'..','dist','bar-metrics.exe'),[],{windowsHide:true})
  let last='missing',closed=false
  function position(line){
    if(closed||win.isDestroyed())return
    last=line
    positionCapsule(win,screen,line)
  }
  const relayout=()=>position(last)
  const lines=createInterface({input:child.stdout})
  lines.on('line',position)
  child.once('error',()=>position('missing'))
  child.once('exit',()=>position('missing'))
  screen.on('display-metrics-changed',relayout)
  return ()=>{
    closed=true
    screen.off('display-metrics-changed',relayout)
    lines.close()
    child.stdin.end()
  }
}

module.exports={attach,placement,contentBox,positionCapsule}
