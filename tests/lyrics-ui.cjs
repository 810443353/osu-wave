const path=require('node:path')
const assert=require('node:assert/strict')
const text=[
  'Фонари в пустом вагоне','Свет полосками на куртке','На стекле рисую солнце',
  'И считаю остановки','За окном мелькают крыши','В окнах вспыхивают звёзды',
  'Ты услышишь этот поезд','Даже с дальнего перрона','Я оставлю свет в прихожей',
  'Мы вернёмся до рассвета','И пока весь город дремлет','Дорисуем это лето'
].join('\n')
function fixture(source,temp){
  const files=require(path.join(source,'lyrics-file.cjs')).create(temp)
  const {select}=require(path.join(source,'lyrics-online.cjs'))
  const track={title:'Test',artist:'Test'}
  const result=select([{id:1,trackName:'Test',artistName:'Test',duration:30,plainLyrics:text},
    {id:2,trackName:'Test (edit)',artistName:'Test',duration:30,syncedLyrics:'[00:02.00]<00:02.00>Один <00:11.00>два\n[00:17.00]Три'}],track,30)
  const state={count:0,act(url,action,options){
    if(action!=='lookup')return files(url,action,options)
    assert.deepEqual(Object.keys(options),['duration'])
    state.count++
    if(state.late)return new Promise(resolve=>state.finish=()=>resolve(result))
    return result
  }}
  return state
}
async function check({js,until,delay,capture,lyricsFixture,wc,win}){
  await js("$('lang').value='ru';$('lang').onchange();startList(all,all[0]);$('theaterOpen').click();$('theaterMeter').click()")
  await until("!audio.paused&&audio.readyState>=2&&$('theaterCover').naturalWidth>0")
  await js("audio.pause();audio.currentTime=12;$('toast').hidden=true;$('lyricToggle').click()")
  await until("!$('lyricEditor').hidden&&!audio.seeking")
  await delay(600)
  assert.equal(lyricsFixture.count,0)
  await js("$('lyricAuto').click()")
  await until("$('lyricEditor').hidden&&$('lyricInfo').textContent.includes('≈')&&$('lyricLines').children.length===12")
  const change=async mode=>js("$('lyricMode').value='"+mode+"';$('lyricMode').onchange()")
  await change('karaoke')
  await until("!!document.querySelector('#lyricLines .singing')")
  await capture('47-karaoke')
  await change('focus')
  assert.equal(await js("[...$('lyricLines').children].filter(e=>e.offsetHeight).length"),1)
  await change('read')
  assert.ok(await js("!$('lyricLines').classList.contains('synced')&&$('lyricViewport').scrollHeight>$('lyricViewport').clientHeight"))
  await change('karaoke')
  await js("$('lyricEdit').click();$('lyricMatch').value='2';$('lyricMatch').onchange()")
  await until("document.querySelector('.singing')?.textContent==='два'")
  await js("document.querySelector('#lyricLines .sung').click()")
  await until("!audio.seeking&&audio.currentTime===2")
  await js("$('lyricEdit').click();$('lyricPaste').open=true;$('lyricInput').value="+JSON.stringify(text)+";$('lyricSave').click()")
  await until("$('lyricEditor').hidden&&$('lyricLines').children.length===12&&!$('lyricInfo').textContent.includes('LRCLIB')")
  await change('lines')
  await js("$('lyricEdit').click();$('lyricMark').click();$('lyricLines').children[0].click()")
  await until("$('lyricLines').children[0].dataset.stamp==='2.0 s'")
  await js("audio.currentTime=13;$('lyricLines').children[4].click()")
  await until("$('lyricLines').children[4].dataset.stamp==='13.0 s'")
  await capture('47-mark')
  await js("$('lyricFinish').click();$('lyricClose').click();$('lyricToggle').click()")
  await until("$('lyricLines').children[4]?.classList.contains('now')")
  await js("audio.currentTime=26")
  await until("!audio.seeking&&$('lyricLines').children[10].classList.contains('now')")
  await delay(600)
  assert.equal(lyricsFixture.count,1)
  await js("$('lyricEdit').click()")
  await capture('47-settings')
  await js("$('lyricReset').click()")
  await until("$('lyricReset').hidden")
  lyricsFixture.late=true
  await js("$('lyricSearch').click()")
  await delay(100)
  await js("$('lyricClose').click();$('lyricToggle').click()")
  lyricsFixture.finish()
  await until("$('lyricLines').children.length===12")
  assert.ok(await js("$('lyricMatch').hidden"))
  await js("$('lyricEdit').click();$('lyricAuto').click();$('lyricClose').click();$('theaterClose').click()")
  console.log('PASS · lyrics lookup, modes, enhanced LRC, paste, calibration, seek, persistence and late response')
  await js("$('mixToggle').click()")
  await until("$('mixMenu').matches(':popover-open')&&$('mixMenu').offsetWidth>0")
  await delay(350)
  const [x,y]=await js("(()=>{const box=$('musicDial').parentNode.getBoundingClientRect();return [Math.round(box.left+box.width/2),Math.round(box.top+6)]})()")
  for(const type of ['mouseDown','mouseUp'])wc.sendInputEvent({type,x,y,button:'left',clickCount:1})
  await until("Math.abs($('musicDial').value-50)<=1")
  assert.ok(await js("$('mixMenu').getBoundingClientRect().left>$('play').getBoundingClientRect().right"))
  await js("$('musicDial').value=73;$('musicDial').oninput();$('hitDial').value=41;$('hitDial').oninput()")
  assert.ok(await js("audio.musicVolume===.73&&audio.volume===.4&&$('hitVolume').value==='41'&&localStorage.waveHitVolume==='41'"))
  await js("$('mixHits').click()")
  assert.ok(await js("$('hits').checked&&localStorage.waveHits==='on'"))
  await capture('47-mixer')
  await js("$('mixReset').click();$('mixMenu').hidePopover();$('preferences').showModal();$('audioTab').click()")
  assert.ok(await js("audio.musicVolume===1&&$('hitVolume').value==='35'"))
  if(process.platform==='win32'){
    await js("$('capsuleTab').click();$('capsuleThemes').children[4].click()")
    await until("$('capsulePane').contains($('pill'))&&$('pill').offsetWidth>0&&$('pill').dataset.theme==='blossom'")
    await capture('47-capsule')
    for(const lang of ['ru','ja','en']){
      await js("$('lang').value='"+lang+"';$('lang').onchange()")
      assert.ok(await js("document.querySelector('#preferences .tabs').scrollWidth<=document.querySelector('#preferences .tabs').clientWidth+1"),lang)
    }
  }
  await js("$('lookTab').click();if($('animations').checked)$('animations').click();$('miniTab').click()")
  assert.ok(await js("document.documentElement.classList.contains('still')&&getComputedStyle($('miniPane')).animationName==='none'"))
  await js("$('lookTab').click();$('animations').click();$('preferences').close()")
  for(const width of [820,905,931,981,1021,1040,1101,1160]){
    win.setSize(width,620)
    await until('innerWidth==='+width)
    await js("$('rateNumber').value='1.38';$('rateNumber').onchange()")
    const overflow=await js("document.querySelector('.tools').scrollWidth-document.querySelector('.tools').clientWidth")
    assert.ok(overflow<=1,'Toolbar overflow at '+width+'px by '+overflow+'px')
  }
  console.log('PASS · music and hit levels, capsule themes, motion setting')
}
module.exports={fixture,check}
