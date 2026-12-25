// Real renderer playback with generated charts in CI. --modes explicitly
// opts into reading installed maps. Only counts, ruleset and client are logged.
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const {pathToFileURL}=require('node:url')
const names=['osu!','taiko','catch','mania']
function fixture(tracks,temp){
  const row=tracks.at(-1)
  row.source='stable'
  row.charts=names.map((name,mode)=>{
    const file=mode+'.osu'
    const object=[
      '1000,1,2,1:2:1:0:',
      '1000,1,12,3:3:1:0:',
      '1000,2,0,L|120:20,2,140,0|8|4,0:0|2:2|3:3,0:0:1:50:',
      '1000,128,8,1450:1:2:0:80:'
    ][mode]
    fs.writeFileSync(path.join(temp,file),'osu file format v14\n[General]\nMode:'+mode+
      '\n[TimingPoints]\n0,500,4,1,1,80,1,0\n[HitObjects]\n20,20,'+object+'\n')
    return {name,mode,file}
  })
  row.map=pathToFileURL(path.join(temp,'0.osu')).href
}
async function check({js,until,delay,source,tracks,local}){
  const {load}=require(path.join(source,'hitsounds.cjs'))
  const {visible}=require(path.join(source,'media-index.cjs'))
  await js("audio.pause();setSpeed('nm');$('lang').value='ru';$('lang').onchange()")
  await until('!outputs.state().busy&&audio.paused')
  assert.ok(await js("!$('hits').checked"))
  assert.equal(await js("$('hitSync').value"),'off')
  const levels=code=>js(code+";[audio.volume,audio.muted,+$('hitVolume').value,+$('musicDial').value,+$('hitDial').value]")
  await js("window.startingVolume=audio.volume;changeVolume(100);$('hitDial').value=80;$('hitDial').oninput();$('hitSync').value='relative';$('hitSync').onchange()")
  assert.deepEqual(await levels('changeVolume(10)'),[.1,false,0,10,0])
  assert.deepEqual(await levels("$('musicDial').value=100;$('musicDial').oninput()"),[1,false,80,100,80])
  assert.deepEqual(await levels("changeVolume(30);$('hitDial').value=60;$('hitDial').oninput();changeVolume(95)"),[.95,false,100,95,100])
  assert.deepEqual(await levels('changeVolume(40)'),[.4,false,70,40,70])
  assert.deepEqual(await levels("$('mute').click();$('hitSync').value='linked';$('hitSync').onchange();$('hitDial').value=25;$('hitDial').oninput()"),[.25,true,25,25,25])
  assert.deepEqual(await levels("$('hitVolume').value=81;$('hitVolume').oninput()"),[.81,true,81,81,81])
  await js("$('mute').click();$('hitSync').value='off';$('hitSync').onchange();changeVolume(window.startingVolume*100)")
  // Observe actual starts on the effects context, including native buffers.
  await js(`(()=>{
    const ctx=outputs.effects(),create=ctx.createBufferSource.bind(ctx)
    const connects=new WeakMap()
    window.noteStarts=0
    ctx.createBufferSource=()=>{
      const src=create(),start=src.start.bind(src),connect=src.connect.bind(src)
      src.connect=(to,...args)=>{connects.set(src,to);return connect(to,...args)}
      src.start=(...args)=>{
        start(...args)
        const output=connects.get(connects.get(src))
        if(output)window.lastBusLevel=output.gain.value
        window.noteStarts++
      }
      return src
    }
    const gain=ctx.createGain.bind(ctx)
    ctx.createGain=()=>{
      const node=gain(),connect=node.connect.bind(node)
      node.connect=(to,...args)=>{connects.set(node,to);return connect(to,...args)}
      return node
    }
    window.musicBeforeTest=audio.volume
    changeVolume(0)
    $('hitVolume').value=100
    $('hitVolume').oninput()
    $('hits').click()
  })()`)
  let seen=0
  for(const client of local?['stable','lazer']:['stable']){
    for(const [mode,label] of names.entries()){
      const candidates=tracks.filter(t=>t.source===client&&t.map&&t.charts?.some(c=>c.mode===mode))
      let row,index,chart,first
      for(const candidate of candidates.slice(0,12)){
        const i=candidate.charts.findIndex(c=>c.mode===mode)
        const data=await load(candidate,i)
        const note=data?.events.find(e=>e[0]>=1000)
        if(!note)continue
        if(!chart||data.events.length>chart.events.length){
          row=candidate
          index=i
          chart=data
          first=note
        }
        if(chart.events.length>=100)break
      }
      if(candidates.length)assert.ok(row,'No playable hit events in '+client+' '+label)
      if(!row&&local){console.log('SKIP · no chart',client,label);continue}
      assert.ok(row)
      const rate=[1.11,1.38,.75,1.5][mode]
      await js('(()=>{const t='+JSON.stringify(visible(row))+';select(lineup.start([t],t))})()')
      await until("audio.readyState>=1&&$('hitChart').options.length>0")
      await js("$('hitChart').selectedIndex="+index+";$('hitChart').onchange()")
      await until("$('hitInfo').textContent.startsWith('Удары')")
      assert.equal(await js("$('hitChart').selectedIndex"),index)
      await js("$('rateNumber').value='"+rate+"';$('keepPitch').checked=true;$('rateNumber').onchange();audio.currentTime="+(first[0]/1000-.35*rate))
      await until("!audio.seeking&&audio.readyState>=3")
      await js("window.noteStarts=0;start()")
      await until("!audio.paused&&window.noteStarts>0&&audio.currentTime>"+(first[0]/1000+.12*rate))
      await js("audio.pause()")
      await until("audio.paused")
      const count=await js("window.noteStarts")
      assert.deepEqual(await js("[audio.volume,audio.muted,window.lastBusLevel]"),[0,false,1])
      await delay(120)
      assert.equal(await js("window.noteStarts"),count)
      assert.equal(await js("audio.playbackRate"),rate)
      console.log('PASS ·',client,label,rate+'x',chart.events.length,'events',count,'sample starts')
      seen++
    }
  }
  if(!local){
    const song=JSON.stringify(visible(tracks.at(-1)))
    await js("$('hitPreferMap').click()")
    await until("$('hitInfo').textContent.includes('отключены')")
    // Rescanning may present the same difficulties in a different order.
    await js('(()=>{const t='+song+';t.charts.reverse();hitPlayer.track(t)})()')
    await until("$('hitChart').selectedIndex===0&&$('hitChart').title.includes('mania')")
    await js("$('hitPreferMap').click()")
  }
  await js("$('hits').click();changeVolume(window.musicBeforeTest*100)")
  assert.equal(await js('localStorage.waveHits'),'off')
  assert.ok(local?seen>0:seen===4)
}
module.exports={fixture,check}
