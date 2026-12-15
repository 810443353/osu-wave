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
  {name:'Map',properties:{Metadata:'Metadata',MD5Hash:'string',OnlineMD5Hash:'string?'}},
  {name:'BeatmapCollection',properties:{Name:'string',BeatmapMD5Hashes:'string[]'}},
  {name:'BeatmapSet',properties:{DateAdded:'date',Beatmaps:'Map[]',Files:'NamedFile[]'}}
]
const db=new Realm({path:join(root,'client.realm'),schema})
process.on('message',cmd=>{
  if(cmd==='add'){
    const dir=join(root,'files','a','aa')
    fs.mkdirSync(dir,{recursive:true})
    fs.writeFileSync(join(dir,hash),'')
    const metadata={Title:'Fixture',Artist:'Test',AudioFile:'audio.mp3'}
    db.write(()=>{
      db.create('BeatmapSet',{
        DateAdded:new Date(),
        Beatmaps:[{Metadata:metadata,MD5Hash:'1'.repeat(32)},
          {Metadata:metadata,MD5Hash:'a'.repeat(32),OnlineMD5Hash:'b'.repeat(32)}],
        Files:[{Filename:'audio.mp3',File:{Hash:hash}}]
      })
      db.create('BeatmapCollection',{Name:'+HD',BeatmapMD5Hashes:['A'.repeat(32)]})
      db.create('BeatmapCollection',{Name:'+NM',BeatmapMD5Hashes:['1'.repeat(32),'b'.repeat(32),'c'.repeat(32)]})
    })
    process.send('added')
  }
})
process.on('disconnect',()=>{
  db.close()
  fs.rmSync(root,{recursive:true,force:true})
  process.exit()
})
process.send(root)
