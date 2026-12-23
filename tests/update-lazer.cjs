// Generate a synthetic local osu!lazer library, never opening a user's database.
const Realm=require('realm')
const fs=require('node:fs')
const path=require('node:path')
const {createHash}=require('node:crypto')
const schema=[
  {name:'File',properties:{Hash:'string'}},
  {name:'NamedFile',properties:{Filename:'string',File:'File'}},
  {name:'Metadata',properties:{Title:'string',Artist:'string',AudioFile:'string'}},
  {name:'Map',properties:{Metadata:'Metadata',Hash:'string',MD5Hash:'string',OnlineID:'int',DifficultyName:'string'}},
  {name:'BeatmapCollection',properties:{Name:'string',BeatmapMD5Hashes:'string[]'}},
  {name:'BeatmapSet',properties:{ID:'string',OnlineID:'int',DateAdded:'date',Beatmaps:'Map[]',Files:'NamedFile[]'}}
]

function lazer(root,sources){
  const dir=path.join(root,'osu!lazer')
  fs.mkdirSync(dir)
  const dbPath=path.join(dir,'client.realm'),files=[],checksums=[]
  function store(file){
    const bytes=fs.readFileSync(file)
    const Hash=createHash('sha256').update(bytes).digest('hex')
    const folder=path.join(dir,'files',Hash[0],Hash.slice(0,2))
    fs.mkdirSync(folder,{recursive:true})
    files.push(path.join(folder,Hash))
    fs.writeFileSync(files.at(-1),bytes)
    return {Filename:path.basename(file),File:{Hash}}
  }
  const db=new Realm({path:dbPath,schema})
  try{
    db.write(()=>{
      for(let i=1;i<=6;i++){
        const audio=store(sources[2*i-2]),map=store(sources[2*i-1])
        const MD5Hash=createHash('md5').update(fs.readFileSync(files.at(-1))).digest('hex')
        checksums.push(MD5Hash)
        db.create('BeatmapSet',{ID:String(i),OnlineID:7100+i,DateAdded:new Date(),Files:[audio,map],
          Beatmaps:[{Hash:map.File.Hash,OnlineID:8100+i,DifficultyName:'Test',MD5Hash,
            Metadata:{Title:'Track '+i,Artist:'Artist '+i,AudioFile:audio.Filename}}]})
      }
      db.create('BeatmapCollection',{Name:'lazer ✦',BeatmapMD5Hashes:[checksums[4],checksums[0],checksums[2]]})
    })
  }finally{db.close()}
  fs.writeFileSync(path.join(root,'folders.json'),JSON.stringify([dir]))
  return [...files,dbPath,path.join(root,'folders.json')]
}

if(require.main===module){
  const root=process.argv[2]
  const files=lazer(root,JSON.parse(fs.readFileSync(0,'utf8')))
  fs.writeFileSync(path.join(root,'fixture-files.json'),JSON.stringify(files))
  process.exit(0)
}
