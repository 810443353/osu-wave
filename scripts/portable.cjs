const {execFileSync}=require('node:child_process')
const fs=require('node:fs')
const {join}=require('node:path')
const {createHash}=require('node:crypto')
const {version}=require('../package.json')
const tag=require('../src/updates.cjs').buildLabel(require('../package.json'))
const run=(exe,args)=>execFileSync(exe,args,{stdio:'inherit',windowsHide:true})
const suffix=process.argv.find(arg=>/^--build-\d{1,8}$/.test(arg))?.slice(7)||''
const zip=join('dist','payload'+suffix+'.zip'),metadata=join('dist','Build'+suffix+'.cs')
const source='dist/osu-wave'+suffix
if(require('../src/updates.cjs').buildLabel(JSON.parse(fs.readFileSync(join(source,'resources/app/package.json'),'utf8')))!==tag)throw Error('Packed version mismatch')
const portable=join('dist','portable'+suffix,'osu!wave '+tag.replace(/^v/,'V')+'.exe')
fs.mkdirSync('dist/portable'+suffix,{recursive:true})
run(join(process.env.SystemRoot,'System32','tar.exe'),['-a','-cf',zip,'-C',source,'.'])
const hash=createHash('sha256')
const buffer=Buffer.alloc(1024*1024),fd=fs.openSync(zip,'r')
try{
  for(let n;(n=fs.readSync(fd,buffer))>0;)hash.update(buffer.subarray(0,n))
}finally{fs.closeSync(fd)}
const id=hash.digest('hex').slice(0,20)
fs.writeFileSync(metadata,'[assembly:System.Reflection.AssemblyVersion("'+version+'.0")]\n[assembly:System.Reflection.AssemblyInformationalVersion("'+tag+'")]\nstatic class Build{ public const string Id="'+version+'-'+id+'"; }')
run(join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),[
  '/nologo','/target:winexe','/platform:x64','/optimize','/codepage:65001',
  '/reference:System.IO.Compression.dll','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',
  '/win32icon:dist\\osu-wave.ico','/resource:dist\\osu-wave.ico,wave.ico','/resource:'+zip+',payload.zip',
  '/out:'+portable,join(__dirname,'Launcher.cs'),metadata
])
module.exports=portable
