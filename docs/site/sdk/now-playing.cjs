// Pipe the key via stdin. Never put it in command line arguments.
const input=require('node:readline').createInterface({input:process.stdin})
input.once('line',key=>{
  input.close()
  const player=require('./player.cjs')(key)
  let previous
  player.subscribe(state=>{
    const line=state.title?state.artist+' — '+state.title:'osu!wave'
    const label=[state.playing?'▶':'Ⅱ',line.replace(/[\x00-\x1f\x7f-\x9f]/g,''),state.volume+'%'].join(' ')
    if(previous!==label)console.log(label)
    previous=label
  },()=>console.log('Disconnected'))
})
