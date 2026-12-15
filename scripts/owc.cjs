// Public tournament metadata only. See README for the osu! wiki attribution.
const fs=require('node:fs/promises')
const years=[...Array.from({length:14},(_,i)=>2026-i),3,2,1]
const mods={NoMod:'NM',Hidden:'HD',HardRock:'HR',DoubleTime:'DT',FreeMod:'FM',Tiebreaker:'TB'}
const base='https://raw.githubusercontent.com/ppy/osu-wiki/master/wiki/'
async function read(id){
  const key=id==='originals'?'Community/Bespoke_music':'Tournaments/OWC/'+id
  if(process.argv.includes('--offline'))return fs.readFile('dist/wiki/'+id+'.md','utf8')
  const response=await fetch(base+key+'/en.md',{signal:AbortSignal.timeout(30000)})
  if(!response.ok)throw Error(key)
  return response.text()
}
async function generate(){
  const songs=await read('originals')
  const packs={},rows=[]
  for(const year of years){
    const raw=(await read(year)).replaceAll('\r','')
    const body=raw.split('## Mappools\n')[1].split('\n## ')[0]
    const bespoke=songs.split('](/wiki/Tournaments/OWC/'+year+')')[1]?.split(/\n#+ /)[0]||''
    const originals=new Set([...bespoke.matchAll(/beatmapsets\/(\d+)/g)].map(m=>Number(m[1])))
    // The originals page lists a different set ID for INORI NO HOSHI.
    if(year===2026 && originals.delete(2658339))originals.add(2658340)
    let stage,mod,slot
    const entries=[]
    for(const line of body.split('\n')){
      if(line.startsWith('### ')){stage=line.slice(4).trim();mod=null}
      const url=line.match(/\((https:\/\/packs\.ppy\.sh\/[^)]+\.zip(?:\?\d+)?)\)/i)?.[1]
      if(url)packs[year+' '+stage]=url
      if(line.startsWith('- ')){
        mod=mods[line.slice(2).split(' (')[0].replaceAll(' ','')]
        slot=0
      }
      if(!line.includes('osu.ppy.sh/beatmapsets/'))continue
      const m=line.replace(/\\([*[\]()_~<>#])/g,'$1').match(/\[(.+) \(([^()]*)\) \[.*\]\]\(https:\/\/osu\.ppy\.sh\/beatmapsets\/(\d+)#osu\/(\d+)\)/)
      if(!stage||!mod||!m)throw Error(year+' '+line)
      const [,label,mapper,set,map]=m
      const split=label.indexOf(' - ')
      const artist=split<0?'':label.slice(0,split),title=split<0?label:label.slice(split+3)
      const setId=Number(set),mapId=Number(map)
      entries.push({year,stage,mod,slot:++slot,setId,mapId,artist,title,mapper,...originals.has(setId)?{custom:true}:{}})
    }
    const missing=[...originals].filter(id=>!entries.some(t=>t.setId===id))
    console.log(year,entries.length,'custom',entries.filter(t=>t.custom).length,'outside pool',missing.join(','))
    if(!entries.length||entries.length!==(body.match(/osu\.ppy\.sh\/beatmapsets\//g)||[]).length)throw Error('Incomplete '+year)
    rows.push(...entries)
  }
  await fs.writeFile('src/owc.json','{"packs":'+JSON.stringify(packs,null,2)+',"rows":[\n'+rows.map(t=>JSON.stringify(t)).join(',\n')+'\n]}\n')
}
generate().catch(error=>{console.error(error);process.exitCode=1})
