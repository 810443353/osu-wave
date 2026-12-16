const {spawn}=require('node:child_process')
const {createInterface}=require('node:readline')
const {existsSync}=require('node:fs')
const {join}=require('node:path')

function observe(report){
  const packed=join(__dirname,'..','bar-metrics.exe')
  const exe=existsSync(packed)?packed:join(__dirname,'..','dist','bar-metrics.exe')
  const child=spawn(exe,['--mini'],{windowsHide:true})
  const lines=createInterface({input:child.stdout})
  lines.on('line',report)
  const lost=()=>report('clear')
  child.once('error',lost)
  child.once('exit',lost)
  child.stdin.on('error',lost)
  return ()=>{
    lines.close()
    child.stdin.end()
  }
}

function covers(line,display){
  const rect=line.split(' ').map(Number)
  if(rect.length!==4||!rect.every(Number.isSafeInteger))return false
  const [left,top,right,bottom]=rect
  return left<=display.x+1&&top<=display.y+1&&right>=display.x+display.width-1&&bottom>=display.y+display.height-1
}

// Only restore a window that this watcher hid. A deliberate hide, minimize,
// change of mode or quit cancels both the watcher and any pending restore.
function monitor(win,screen,start=observe,delay=180){
  let active,last='clear',autoHidden=false,timer
  function restore(){
    clearTimeout(timer)
    timer=null
    if(!autoHidden)return
    autoHidden=false
    if(!win.isDestroyed()&&!win.isMinimized())win.showInactive()
  }
  function check(){
    if(!active||win.isDestroyed()||win.isMinimized())return
    const display=screen.getDisplayMatching(win.getBounds())
    if(covers(last,screen.dipToScreenRect(null,display.bounds))){
      clearTimeout(timer)
      timer=null
      if(!autoHidden&&win.isVisible()){
        autoHidden=true
        win.hide()
      }
    }else if(autoHidden&&!timer){
      // Ignore transient Explorer windows when a game switches display modes.
      timer=setTimeout(restore,delay)
    }
  }
  function stop(resume=false){
    const previous=active
    active=null
    previous?.close()
    last='clear'
    if(!resume)autoHidden=false
    restore()
  }
  function watch(){
    if(active)return check()
    if(win.isDestroyed()||win.isMinimized()||!win.isVisible())return
    const token=active={}
    token.close=start(line=>{
      if(active!==token)return
      last=line
      check()
    })
  }
  return {watch,stop,check,hidden:()=>autoHidden}
}
module.exports={monitor,covers}
