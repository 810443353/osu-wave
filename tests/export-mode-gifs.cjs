// Run after "electron tests/mode-scenes.cjs --build-81 --frames".
const fs=require('node:fs'),path=require('node:path')
const assert=require('node:assert/strict')
const build=process.argv.find(a=>/^--build-\d+$/.test(a))?.slice(8)
const out=path.resolve('dist','Preview-'+(build||'local'))
function verify(data,count){
  assert.equal(data.toString('ascii',0,6),'GIF89a')
  assert.equal(data.readUInt16LE(6),600)
  assert.equal(data.readUInt16LE(8),360)
  let i=13+(data[10]&128?3*(2<<(data[10]&7)):0),frames=0,trans=0,duration=0
  while(i<data.length&&data[i]!==59){
    if(data[i]===33){
      if(data[i+1]===249){
        if(data[i+3]&1)trans++
        assert.equal((data[i+3]>>2)&7,2,'GIF must clear each previous frame')
        duration+=data.readUInt16LE(i+4)
      }
      i+=2
    }else if(data[i]===44){
      frames++
      const f=data[i+9]
      i+=11+(f&128?3*(2<<(f&7)):0)
    }else throw Error('Bad GIF block')
    while(data[i])i+=1+data[i]
    i++
  }
  assert.equal(frames,count)
  assert.equal(trans,count)
  assert.equal(duration,4*count)
}
global.self={location:{href:'file:///ffmpeg.js'}}
async function encode(){
  const core=await require('@ffmpeg/core')({wasmBinary:fs.readFileSync(require.resolve('@ffmpeg/core/wasm')),locateFile:p=>p})
  core.setLogger(({message})=>{if(!message.startsWith('Aborted'))console.log(message.slice(-180))})
  for(const [name,count] of Object.entries({osu:160,taiko:160,catch:200,mania:120})){
    core.reset()
    core.setTimeout(60000)
    const source=path.join(out,name+'.bin')
    core.FS.writeFile('frame.bin',fs.readFileSync(source))
    const status=core.exec('-loglevel','error','-f','image2pipe','-framerate','25','-vcodec','png','-i','frame.bin',
      '-filter_complex','split[a][b];[a]palettegen=reserve_transparent=1[p];[b][p]paletteuse=dither=none:alpha_threshold=112',
      '-loop','0',name+'.gif')
    if(status!==0)throw Error('GIF conversion failed '+status)
    const data=Buffer.from(core.FS.readFile(name+'.gif'))
    verify(data,count)
    console.log(name,count,'transparent frames',data.length,'bytes')
    fs.writeFileSync(path.join(out,'modes',name+'.gif'),data)
    core.FS.unlink('frame.bin')
    core.FS.unlink(name+'.gif')
  }
}
encode().catch(e=>{console.error(e);process.exitCode=1})
