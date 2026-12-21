// Time in seconds. Hit times drive both the incoming objects and the character.
// The same transparent stages are used for the library and exported animations.
const modeDuration=[6.4,6.4,8,4.8]
function drawModeScene(c,mode,time,girl){
  const pink='#ff80ab',rose='#ff538d',pale='#ffd4e3',paper='#fff6f9'
  const ink='#411128',plum='#732042',rim='#242025',muted='#c3b9c0'
  const pi=Math.PI,tau=2*pi,sin=Math.sin,cos=Math.cos
  const period=modeDuration[mode],t=time%period
  const clamp=x=>Math.max(0,Math.min(x,1))
  const smooth=x=>clamp(x)**2*(3-2*clamp(x))
  const mix=(a,b,k)=>a+(b-a)*k
  const peak=(age,width)=>1-smooth(Math.abs(age)/width)
  function paint(fill,stroke,width=1.5){
    if(fill){c.fillStyle=fill;c.fill()}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke()}
  }
  function disk(x,y,r,fill,stroke,width){
    c.beginPath();c.arc(x,y,r,0,tau);paint(fill,stroke,width)
  }
  // Subpixel falloff keeps thin strokes smooth when the card changes size.
  function softCircle(x,y,r,stops){
    const gradient=c.createRadialGradient(x,y,0,x,y,r)
    for(const [distance,color] of stops)gradient.addColorStop(distance/r,color)
    c.fillStyle=gradient
    c.fillRect(x-r,y-r,2*r,2*r)
  }
  function ring(x,y,r,color,width=1.15){
    const half=width/2,fade=.62
    softCircle(x,y,r+half+fade,[
      [r-half-fade,color+'00'],[r-half+.42,color],
      [r+half-.42,color],[r+half+fade,color+'00']
    ])
  }
  function note(x,y,r,fill,border){
    softCircle(x,y,r+1.2,[
      [r-1.08,fill],[r-.18,border],[r+.18,border],[r+1.2,border+'00']
    ])
  }
  function line(x,y,u,v,color,width){
    c.beginPath();c.moveTo(x,y);c.lineTo(u,v);paint(null,color,width)
  }
  function box(x,y,w,h,r,fill,stroke,width){
    c.beginPath();c.roundRect(x,y,w,h,r);paint(fill,stroke,width)
  }
  function path(d,fill,stroke,width=1.5){
    const p=new Path2D(d)
    if(fill){c.fillStyle=fill;c.fill(p)}
    if(stroke){c.lineWidth=width;c.strokeStyle=stroke;c.stroke(p)}
  }
  function star(x,y,r,col,turn=0){
    c.beginPath()
    for(let i=0;i<8;i++){
      const a=i*pi/4+turn,s=i%2?r*.32:r
      c.lineTo(x+s*cos(a),y+s*sin(a))
    }
    c.closePath();paint(col)
  }
  function burst(x,y,r,age,color,duration=.32){
    const k=age/duration
    if(k<0||k>=1)return
    c.save();c.globalAlpha*=1-k
    ring(x,y,r+11*k,color,1.35-.46*k)
    for(let i=0;i<6;i++){
      const a=i*tau/6+.22*k,d=r+5+k*16
      star(x+cos(a)*d,y+sin(a)*d,3.8-2*k,i%2?paper:color,a)
    }
    c.restore()
  }
  // The feet line up at 94.7% of the original PNG height.
  function mascot(x,feet,h,angle=0){
    const w=h*girl.naturalWidth/girl.naturalHeight
    c.save();c.translate(x,feet);c.rotate(angle)
    c.drawImage(girl,-w/2,-h*.947,w,h);c.restore()
  }
  function label(letter,x,y,size,color){
    c.fillStyle=color;c.font='800 '+size+'px Manrope, system-ui'
    c.textAlign='center';c.textBaseline='middle'
    c.fillText(letter,x,y)
  }

  function mania(){
    const keys=[1,2,3,1,0,2,1,3,2,0,1,0]
    const step=t*keys.length/period,i=Math.floor(step),phase=step-i
    const lane=index=>keys[(index+keys.length)%keys.length]
    const center=k=>45+k*50
    const from=center(lane(i)),to=center(lane(i+1))
    // Short contact at either end of the arc, with the key travelling under the feet.
    const flight=clamp((phase-.13)/.84),lift=4*flight*(1-flight)
    const pressure=peak(phase-.045,.18)
    const x=mix(from,to,smooth(flight)),y=111+5*pressure-lift*(23+Math.abs(from-to)*.06)
    for(let k=0;k<4;k++){
      const mid=center(k),hit=k===lane(i)?pressure:0
      const top=111+hit*5
      box(mid-22,top,44,21-hit*5,6,rim,k%2?pale:pink,1.6)
      box(mid-21,top,42,14,5,hit>.35?paper:k%2?pale:pink)
      line(mid-6,top+7,mid+6,top+7,plum,2)
      if(hit>.1)burst(mid,111,12,phase*.4,paper,.13)
    }
    for(let j=1;j<=3;j++){
      const k=lane(i+j),u=1-(j-phase)/2.28
      if(u<=0)continue
      const mid=center(k),bottom=mix(-4,111,u)
      c.save();c.globalAlpha=smooth(u*6)
      const col=k%2?pale:pink
      for(let d=0;d<3;d++)box(mid-10,bottom-11-d*5,20,2.4,1.2,col+['78','46','20'][d])
      box(mid-14,bottom-8,28,8,4,col,paper,1.05)
      c.restore()
    }
    mascot(x,y,84,Math.sign(to-from)*.115*sin(tau*flight))
    for(const dir of [-1,1]){
      const k=clamp(phase*2.7)
      if(k<1){
        c.save();c.globalAlpha=1-k
        const dx=dir*(13+18*k)
        star(from+dx,104-k*12,4.2,paper,k*.6)
        line(from+dx,109-k*5,from+dx+dir*6,106-k*6,pink,2)
        c.restore()
      }
    }
  }

  function fruit(type,x,y,angle){
    c.save();c.translate(x,y);c.rotate(angle)
    c.scale(.94,.94)
    if(type==='banana'){
      path('M-10 -5 Q-2 2 7 -6 L9 -9 L11 -8 L10 -5 Q10 6 -1 7 Q-9 7 -11 -3 Z',pale,plum,1.25)
      path('M-8 -2 Q0 5 8 -4',null,paper,1.45)
      line(9,-7,11,-9,rose,2.4);disk(-10,-4,1.5,ink)
    }else if(type==='cherry'){
      path('M-6 2 Q-6 -5 3 -10 Q2 -7 6 1',null,pale,1.6)
      path('M2 -9 Q7 -14 11 -10 Q7 -7 2 -9',pink)
      for(const dir of [-1,1]){
        note(dir*5,4,5.7,dir===1?rose:pink,paper)
        disk(dir*5-1.8,2.6,1.4,paper)
      }
    }else if(type==='berry'){
      path('M-8 -5 Q-1 -9 8 -5 C13 -1 4 11 0 11 S-13 -2 -8 -5',rose,paper,1.18)
      path('M-1 -5 L-9 -10 L-3 -9 L0 -13 L3 -9 L8 -10 L3 -5 L1 -2 Z',pale,plum,1.1)
      for(const [a,b] of [[-5,-1],[0,2],[5,-1],[-3,5],[3,5]])disk(a,b,1,paper)
    }else{
      note(0,1,9,pink,paper)
      path('M0 -7 Q3 -15 10 -12 Q9 -7 0 -7',pale,plum,1.1)
      line(0,-6,-2,-10,paper,2)
      disk(-3,-2,2.3,paper)
    }
    c.restore()
  }
  function catcher(){
    const route=[[0,120],[.65,60],[1.14,136],[1.63,190],[2.12,97],[2.61,46],[3.1,140],
      [3.48,194],[3.8,44],[4.12,193],[4.44,47],[4.76,195],[5.08,43],[5.4,194],
      [5.72,44],[6.04,189],[6.36,120],[8,120]]
    function position(s){
      const i=route.findIndex(p=>p[0]>=s)
      if(i<=0)return 120
      const [a,x]=route[i-1],[b,y]=route[i]
      return mix(x,y,smooth((s-a)/(b-a)))
    }
    const dizzy=smooth((t-6.17)*4)*(1-smooth((t-7.5)*2.1))
    const shake=sin(14*(t-6.2))*dizzy
    const x=position(t)+shake*3
    const velocity=(position(t+.018)-position(t-.018))/26
    const angle=.105*velocity+shake*.14
    const tray=x+sin(angle)*72
    // The impact travels with the tray. Nothing remains at a past position.
    let contact=0
    for(const [i,[at]] of route.slice(1,7).entries()){
      const age=t-at
      if(age<-.81||age>.14)continue
      if(age<0)fruit(['apple','cherry','berry'][i%3],position(at),-14+63*((age+.81)/.81)**1.37,age*.8)
      else contact=1-smooth(age/.14)
    }
    // A dense shower follows the catcher's alternating sweeps. Every banana
    // has a target on the tray, including those between the direction changes.
    for(let i=0;i<36;i++){
      const at=3.48+i*.075,age=t-at
      if(age<-.69||age>.075)continue
      if(age<0)fruit('banana',position(at)+sin(i*2.14)*14,-15+65*((age+.69)/.69)**1.22,age*5+i*1.72)
      else contact=1-smooth(age/.075)
    }
    mascot(x,138,82,angle)
    c.save();c.translate(tray,59+contact*1.5);c.rotate(velocity*.042+shake*.1)
    path('M-32 -2 L32 -2 Q29 5 22 5 H-22 Q-29 5 -32 -2',pink,plum,1.7)
    box(-33,-3,66,4,2,paper)
    c.restore()
    if(dizzy){
      c.save();c.globalAlpha=dizzy
      c.translate(x,138);c.rotate(angle)
      for(const center of [-10.5,9.5]){
        disk(center,-48,6.2,paper)
        c.beginPath()
        for(let i=0;i<56;i++){
          const a=i*.23+t*10,r=.4+i*.095
          c.lineTo(center+cos(a)*r,-48+sin(a)*r)
        }
        paint(null,plum,1.7)
      }
      c.translate(0,-103);c.rotate(-.16)
      c.beginPath();c.ellipse(0,0,28,8,0,0,tau);paint(null,'#ffc4dbb8',1.5)
      for(let i=0;i<4;i++){
        const a=t*7+i*pi/2
        star(28*cos(a),8*sin(a),5+sin(a),i%2?pink:paper,t*3)
      }
      c.restore()
    }
  }
  // Vector parts traced from the supplied taiko reference. Local origin is
  // the centre of the shell, so the feet can kick independently during a flip.
  function pippidon(x,y,turn,step,joy){
    c.save();c.translate(x,y);c.rotate(turn)
    for(const [i,[ax,ay]] of [[-30,18],[-8,24],[19,20]].entries()){
      const dx=ax+(i===0?-1:1)*joy*5
      const dy=ay+7+step*(i===1?-2:2)
      line(ax,ay-2,dx,dy,ink,4)
      disk(dx,dy,5,paper,ink,1.6)
    }
    path('M-25 -26 C-49 -22 -46 15 -31 23 L-5 27 L6 -26 Z',paper,ink,2)
    path('M-14 -27 Q-34 -28 -37 -5 Q-40 20 -20 26 L13 29 L19 -24 Z',pink,ink,2)
    path('M-21 -23 L-27 -17 L-24 -13 L-29 -10 L-26 -6 M-28 6 L-24 10 L-27 14 L-23 18 L-24 22',null,paper,3)
    disk(-27,0,6.6,paper,ink,1.4);disk(-27,0,3.8,pink,plum,1)
    path('M4 13 Q-1 35 19 34 L29 37 L30 25 Z',plum,ink,1.8)
    path('M17 25 L31 23 L29 35 L24 33 L20 37 Z',rose,ink,1.7)
    line(11,26,26,29,paper,2)
    path('M-9 12 C-18 -14 -7 -36 15 -25 Q39 -26 39 1 Q38 25 18 27 Q-3 27 -9 12',ink,ink,1.6)
    path('M1 -4 Q8 -23 20 -20 Q35 -20 37 0 Q38 20 21 21 Q0 21 1 -4',pale,ink,1.4)
    path('M-5 14 Q-11 -7 -5 -20 Q2 -32 18 -22 Q33 -32 38 -10 Q40 3 35 11 Q34 -8 28 -12 L28 -3 Q21 -11 15 -13 Q7 -14 3 7 L0 21 Z',pink,ink,1.7)
    path('M18 -22 Q25 -19 28 -12 M-25 -12 L-23 -17 L-18 -17',null,ink,1.2)
    line(2,-17,5,-21,paper,2)
    for(const a of [12,28]){
      if(joy>.2){
        c.beginPath();c.arc(a,1,3.5,pi,2*pi);paint(null,ink,2.1)
      }else{
        c.beginPath();c.ellipse(a,1,3.4,4.2,0,0,tau);paint(ink)
        disk(a+1,-.4,.85,paper)
      }
    }
    line(7,7,10,7,pink,2.6);line(30,7,33,7,pink,2.6)
    if(joy>.2)path('M14 7 Q20 9 26 7 Q20 21 14 7',rose,ink,1.4)
    else path('M14 9 Q17 13 20 9 Q23 13 26 9',null,ink,1.5)
    c.restore()
  }

  function taikoDrum(x,y,press){
    // Pink lacquer shell under a stretched skin. The two halves of the head
    // and the two shoulders of the hoop react independently to each hit.
    const impact=Math.max(...press)
    c.save();c.translate(x,y-5+impact*1.35)
    const shell=c.createLinearGradient(-31,0,31,0)
    shell.addColorStop(0,ink);shell.addColorStop(.24,'#c94270')
    shell.addColorStop(.54,'#ec648b');shell.addColorStop(1,plum)
    path('M-31 0 V10 C-31 41 31 41 31 10 V0 Z',shell,ink,2)
    path('M-30 12 C-25 40 25 40 30 12',null,pale,2)
    for(let side=0;side<2;side++){
      path('M0 24 L7 32 L14 22 L20 27 L25 15 L29 19 L31 5',null,pale,1.25)
      c.scale(-1,1)
    }
    c.scale(1,.79)
    disk(0,0,31,shell,ink,2)
    disk(0,0,30,null,pink,1.45)
    const skin=c.createRadialGradient(-5,-8,3,0,0,25)
    skin.addColorStop(0,paper);skin.addColorStop(.82,'#ffe2e6');skin.addColorStop(1,'#e7abb9')
    disk(0,0,25,skin,ink,1.7)
    for(const dir of [-1,1]){
      const head=press[dir<0?1:2],edge=press[dir<0?0:3]
      const a=dir<0?pi/2:-pi/2
      c.save()
      c.globalAlpha=edge
      c.beginPath();c.arc(0,0,27.7,a+.03,a+pi-.03);paint(null,paper,5.5)
      c.globalAlpha=head
      c.beginPath();c.arc(0,0,24,a,a+pi);paint(pink)
      c.restore()
      // The outside keys sit at the rim, clear of the two playing surfaces.
      label(dir<0?'X':'C',dir*10,3+head*2,12,plum)
      label(dir<0?'Z':'V',dir*31,-23+edge*2,11.5,edge>.3?pink:paper)
    }
    line(0,-24,0,24,'#79314a63',1.25)
    for(let i=0;i<16;i++){
      const a=(i+.5)*tau/16
      disk(27.5*cos(a),27.5*sin(a),1.25,ink)
    }
    c.restore()
  }

  function taiko(){
    // Outer keys play the rim, inner keys the head. All hits are timed
    // to the centre of the target, including the pair of quick doubles.
    const notes=[[.4,1],[.8,2],[1.2,0],[1.4,3],[1.8,1],[2.2,3],[2.6,2],
      [2.8,1],[3.2,0],[3.6,3],[3.8,0],[4.2,2],[4.4,1],[4.6,2],[4.8,1]]
    const x=46,y=108,zone=103
    const press=[0,0,0,0]
    line(82,y-19,228,y-19,'#ffecf338',1)
    line(82,y+19,228,y+19,'#ffecf338',1)
    ring(zone,y,14.5,muted)
    for(const dir of [-1,1])line(zone,y+dir*16,zone,y+dir*19,paper,1.15)
    for(const [at,key] of notes){
      let age=t-at
      if(age>period-1)age-=period
      if(age< -1||age>=.29)continue
      const outside=key===0||key===3,col=outside?paper:pink
      if(age>=0){
        press[key]=Math.max(press[key],1-smooth(age/.23))
        if(age<.16){
          c.save();c.globalAlpha=1-smooth(age/.16)
          const radius=9.4-age*32
          softCircle(zone,y,radius+1,[[radius-.35,col],[radius+1,col+'00']])
          ring(zone,y,13+age*30,col,1.25)
          c.restore()
        }
        continue
      }
      const u=zone-130*age
      c.save();c.globalAlpha=smooth((age+1)/.18)
      note(u,y,9.55,outside?rim:pink,outside?paper:pale)
      const face=outside?paper:ink
      for(const dir of [-1,1])disk(u+dir*3.1,y-1.6,1.1,face)
      c.beginPath();c.arc(u,y+.8,2.7,.1*pi,.9*pi);paint(null,face,1.15)
      c.restore()
    }
    taikoDrum(x,y,press)
    const flip=smooth((t-4.9)/1.02),cheer=sin(flip*pi)
    const smile=smooth((t-4.78)*6)*(1-smooth((t-6.1)*4))
    const hop=Math.max(...press),beat=t/.4
    const px=55+81*cheer,py=39.5-3*hop+4*cheer+cos(beat*tau)
    c.save();c.translate(px,py);c.scale(.91,.91)
    pippidon(0,0,tau*flip+.037*sin(pi*beat),sin(pi*beat),smile)
    c.restore()
    if(cheer>0){
      star(px-47,py-15,cheer*4,paper,flip*pi)
      star(px+47,py-8,cheer*5,pink,flip*pi)
    }
  }
  function standard(){
    const points=[[.4,146,43],[.96,194,88],[1.52,202,36],[2.08,141,82],[2.64,182,54]]
    // Only the order of the taps follows a star. Never connect or retain hit targets.
    for(let i=0;i<6;i++){
      const a=i*tau*2/5
      points.push([3.32+i*.56,174+43*sin(a),67-43*cos(a)])
    }
    const index=points.findLastIndex(([at])=>at<=t)
    const [a,x,y]=index<0?[points.at(-1)[0]-period,...points.at(-1).slice(1)]:points[index]
    const [b,u,v]=points[index+1]||[period+points[0][0],...points[0].slice(1)]
    const k=smooth((t-b+.32)/.29),cx=mix(x,u,k),cy=mix(y,v,k)
    const press=Math.max(peak(t-a,.14),peak(t-b,.09))
    const lean=(cx-172)*.0011,px=53+(cx-170)*.112
    mascot(px,135-2*press,133,lean)
    // The pen nib and the cursor share the same coordinates on two scales.
    path('M76 104 L124 104 L134 122 L64 122 Z',rim,ink,4)
    path('M76 104 L124 104 L134 122 L64 122 Z','#33232e',pale,1.5)
    path('M79 107 H121 L127 119 H72 Z','#59263d',pink,1)
    const tx=100+(cx-174)*.39,ty=113+(cy-66)*.12
    disk(tx,ty,2.7+press*1.6,pink)
    if(press>.05)ring(tx,ty,5.5+press*2,paper)
    const angle=.23-(cx-174)*.003,dx=sin(angle),dy=-cos(angle)
    const tip=ty-4+press*4
    line(tx,tip,tx+dx*52,tip+dy*52,ink,7)
    line(tx+dx*4,tip+dy*4,tx+dx*52,tip+dy*52,paper,4.4)
    line(tx+dx*35,tip+dy*35,tx+dx*39,tip+dy*39,rose,4.8)
    line(tx+dx*14,tip+dy*14,tx+dx*21,tip+dy*21,plum,1.8)
    disk(tx,tip,1.65,pink)
    for(let i=0;i<points.length;i++){
      const [at,px,py]=points[i]
      const until=(at-t+period)%period
      if(until<=0||until>.84)continue
      const color=i%2?pale:pink
      c.save();c.globalAlpha=smooth((.84-until)/.22)
      // Let the shrinking ring melt into the white rim just before contact.
      ring(px,py,11.5+13*until,color,1.35)
      note(px,py,11.5,color,paper)
      label(String(i<5?i+1:i-4),px,py+.5,13,ink)
      c.restore()
    }
    const r=5.5-.85*press
    softCircle(cx,cy,r+1.4,[
      [1.35,rose],[2.5,paper],[r-1.45,paper],[r-.42,plum],[r+1.4,plum+'00']
    ])
  }

  c.save()
  c.clearRect(0,0,c.canvas.width,c.canvas.height)
  c.scale(c.canvas.width/240,c.canvas.height/144)
  c.lineCap=c.lineJoin='round'
  c.imageSmoothingQuality='high'
  if(mode===0)standard()
  if(mode===1)taiko()
  if(mode===2)catcher()
  if(mode===3)mania()
  c.restore()
}
