// The standard processor keeps running its FFT even when stop() is called.
// This player only uses live input. Park inactive processors and clear their
// history on transport discontinuities, without modifying node_modules.
const fs=require('node:fs')
const path=require('node:path')
function build(app){
  const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8')
  const source=read('node_modules/signalsmith-stretch/SignalsmithStretch.mjs')
  const marker='let currentMapSegment = this.timeMap[0];'
  const process=source.indexOf('process(inputList, outputList, parameters)')
  const at=source.indexOf(marker,process)
  if(process<0||at<0)throw Error('Check the Signalsmith live-input adapter before upgrading')
  const before=source.slice(0,at+marker.length)
  const after=source.slice(at+marker.length)
  const guard=`
      // osu!wave only connects a live source during playback.
      if (!currentMapSegment.active || !inputList[0]?.length) {
        if (this.wasPlaying) this.wasmModule._reset();
        this.wasPlaying = false;
        return true;
      }
      this.wasPlaying = true;
  `
  const dir=path.join(app,'dist')
  fs.mkdirSync(dir,{recursive:true})
  const license=read('licenses/Signalsmith-Stretch.txt')
  fs.writeFileSync(path.join(dir,'stretch.mjs'),'/*\n'+license+'\n*/\n'+before+guard+after)
}
module.exports=build
if(require.main===module)build(path.resolve(__dirname,'..'))
