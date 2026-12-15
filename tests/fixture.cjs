// Creates a tiny, synthetic lazer-style import. No osu! installation required.
const Realm=require('realm')
const {join}=require('node:path')
const fs=require('node:fs')
const root=fs.mkdtempSync(join(require('node:os').tmpdir(),'beatloop-lazer-'))
const hash='a'.repeat(64)
const schema=[
  {name:'File',properties:{Hash:'string'}},
  {name:'NamedFile',properties:{Filename:'string',File:'File'}},
  {name:'Metadata',properties:{Title:'string',Artist:'string',AudioFile:'string'}},
  {name:'Map',properties:{Metadata:'Metadata'}},
  {name:'BeatmapSet',properties:{DateAdded:'date',Beatmaps:'Map[]',Files:'NamedFile[]'}}
]
const db=new Realm({path:join(root,'client.realm'),schema})
process.on('message',cmd=>{
  if(cmd==='add'){
    const dir=join(root,'files','a','aa')
    fs.mkdirSync(dir,{recursive:true})
    fs.writeFileSync(join(dir,hash),'')
    db.write(()=>db.create('BeatmapSet',{
      DateAdded:new Date(),
      Beatmaps:[{Metadata:{Title:'Fixture',Artist:'Test',AudioFile:'audio.mp3'}}],
      Files:[{Filename:'audio.mp3',File:{Hash:hash}}]
    }))
    process.send('added')
  }
})
process.on('disconnect',()=>{
  db.close()
  fs.rmSync(root,{recursive:true,force:true})
  process.exit()
})
process.send(root)
