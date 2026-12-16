// Local listening recap. A dated breakdown exists only for listens recorded since Preview 24.
const wrapped=(()=>{
  function periods(stats){
    const months=Object.keys(stats.periods||{}).filter(m=>/^\d{4}-(0[1-9]|1[0-2])$/.test(m)).sort().reverse()
    return ['all',...Array.from(new Set(months.map(m=>m.slice(0,4)))).flatMap(y=>[y,...months.filter(m=>m.startsWith(y))])]
  }
  function summarize(stats,period,group=data=>Object.values(data.tracks)){
    const tracks={},modes={},days={}
    for(const [month,bucket] of Object.entries(stats.periods||{})){
      if(period!=='all'&&month!==period&&month.slice(0,4)!==period)continue
      for(const [d,sec] of Object.entries(bucket.days))days[month+'-'+d.padStart(2,'0')]=sec
      if(period==='all')continue
      for(const [id,[seconds,plays]] of Object.entries(bucket.tracks)){
        if(!stats.tracks[id])continue
        const row=tracks[id]??={...stats.tracks[id],time:0,plays:0}
        row.time+=seconds
        row.plays+=plays
      }
      for(const [key,val] of Object.entries(bucket.modes))modes[key]=(modes[key]||0)+val
    }
    const data=period==='all'?stats:{tracks,modes}
    const songs=group(data).slice().sort((a,b)=>b.plays-a.plays||b.time-a.time)
    const artists=new Map()
    let seconds=0,plays=0
    for(const song of songs){
      seconds+=song.time
      plays+=song.plays
      const key=song.artist?.trim().toLowerCase()
      if(!key)continue
      const artist=artists.get(key)||{song,time:0}
      artist.time+=song.time
      artists.set(key,artist)
    }
    const mode=Object.entries(data.modes).sort((a,b)=>b[1]-a[1])[0]?.[0]
    const ranked=[...artists.values()].sort((a,b)=>b.time-a.time).map(a=>a.song)
    const dates=period==='all'?stats.days:days
    const peak=Object.entries(dates).sort((a,b)=>b[1]-a[1])[0]?.[0]
    return {songs,artist:ranked[0],artists:ranked,seconds,plays,mode,peak,
      days:Object.keys(dates).length,first:Object.keys(days).sort()[0]}
  }
  function draw(canvas,period,info,duration){
    const c=canvas.getContext('2d',{alpha:false})
    const pink='#ff80a9',white='#fff9fd',dim='#c2b9c3',black='#17151b'
    const labels=[]
    function text(value,x,y,size,weight,color=white,width=956){
      value=String(value||'—').replace(/\s+/g,' ')
      labels.push(value)
      c.font=weight+' '+size+'px Manrope, sans-serif'
      const chars=Array.from(value)
      if(c.measureText(value).width>width){
        while(chars.length&&c.measureText(chars.join('')+'…').width>width)chars.pop()
        value=chars.join('')+'…'
      }
      c.fillStyle=color
      c.fillText(value,x,y)
    }
    function circle(x,y,r,color,fill=false,line=1){
      c.beginPath()
      c.arc(x,y,r,0,Math.PI*2)
      if(fill){c.fillStyle=color;c.fill()}
      else{c.strokeStyle=color;c.lineWidth=line;c.stroke()}
    }
    const bg=c.createLinearGradient(0,0,610,1080)
    bg.addColorStop(0,'#37212f')
    bg.addColorStop(.58,black)
    bg.addColorStop(1,'#111015')
    c.fillStyle=bg;c.fillRect(0,0,1080,1350)
    for(let x=0;x<1080;x+=16)for(let y=0;y<385;y+=16)circle(x,y,(1-y/390)*3,'#ffb1d13a',true)
    // Draw the record from primitives so PNG export stays sharp, even offline.
    const cx=971,cy=114
    circle(cx,cy,352,'#0e0d11',true)
    circle(cx,cy,352,'#ffffff3d',false,2)
    for(let r=125;r<=346;r+=5)circle(cx,cy,r,r%25?'#28232c':'#403441',false,2)
    circle(cx,cy,117,pink,true)
    circle(cx,cy,88,'#df547f',false,3)
    circle(cx,cy,66,'#ff98ba',true)
    c.fillStyle=white;c.beginPath();c.moveTo(cx-23,cy-36);c.lineTo(cx+38,cy);c.lineTo(cx-23,cy+36);c.fill()
    text('osu!wave',62,93,58,800,pink)
    text('Wrapped',56,231,124,800)
    text(period,66,305,44,650,white,560)
    text(tr(info.artists.length>1?'Топ исполнителей':'Исполнитель'),64,413,33,600,dim,532)
    text(music.artist(info.artist),59,510,82,800,pink)
    if(info.artists.length>1)text(info.artists.slice(1,3).map((a,i)=>'0'+(i+2)+'   '+music.artist(a)).join('    /    '),64,566,33,650)
    text(tr('Чаще всего слушаю'),64,641,34,700,dim)
    info.songs.slice(0,3).forEach((song,i)=>{
      const y=722+i*135
      c.fillStyle='#ffffff22';c.fillRect(64,y-60,952,2)
      text('0'+(i+1),64,y,38,800,pink)
      text(music.title(song),159,y,45,800,white,852)
      text(music.artist(song),160,y+47,32,550,dim,852)
    })
    c.fillStyle=pink;c.fillRect(0,1090,1080,260)
    const speed=info.mode==='nm'?'1×':info.mode?.toUpperCase()
    const value=n=>n.toLocaleString(language())
    const [y,m,d]=info.peak?.split('-')||[]
    const peak=y?new Date(+y,m-1,+d).toLocaleDateString(language(),{month:'short',day:'numeric'}):'—'
    for(const [x,y,label,v] of [[56,1140,'Время прослушивания',duration(info.seconds)],[452,1140,'Прослушивания',value(info.plays)],
      [762,1140,'Треки',value(info.songs.length)],[56,1258,'Самый активный день',peak],[452,1258,'Дней с музыкой',value(info.days)],[762,1258,'Любимый режим',speed]]){
      text(tr(label),x,y,28,650,black,x===56?380:276)
      text(v,x,y+58,47,800,black,x===56?380:276)
    }
    canvas.setAttribute('aria-label',labels.join(' · '))
  }
  function open(stats,journal,duration){
    const select=$('wrappedPeriod'),art=$('wrappedArt'),button=$('wrappedExport'),status=$('wrappedInfo')
    const list=periods(stats)
    const date=key=>{const [y,m,d]=key.split('-');return new Date(+y,m-1,+d||1)}
    const label=key=>key==='all'?tr('За всё время'):key.length===4?key:
      date(key).toLocaleDateString(language(),{month:'long',year:'numeric'})
    select.replaceChildren(...list.map(key=>new Option(label(key),key)))
    const all=summarize(stats,'all',journal.totals)
    select.onchange=()=>{
      const info=select.value==='all'?all:summarize(stats,select.value,journal.totals)
      draw(art,label(select.value),info,duration)
      status.textContent=all.first?tr('Подробная статистика с')+' '+date(all.first).toLocaleDateString(language()):''
    }
    select.onchange()
    button.onclick=async()=>{
      button.disabled=true
      try{
        const result=await player.saveWrapped(art.toDataURL('image/png'))
        if(result)status.textContent=tr(result==='saved'?'Сохранено':'Не удалось сохранить PNG')
      }catch{status.textContent=tr('Не удалось сохранить PNG')}
      finally{button.disabled=false}
    }
    $('wrappedView').showModal()
  }
  return {periods,summarize,open}
})()
if(typeof module!=='undefined')module.exports=wrapped
