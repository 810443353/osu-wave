const {execFileSync}=require('node:child_process')
const fs=require('node:fs')
const {join}=require('node:path')
const {createHash}=require('node:crypto')
const {version}=require('../package.json')
const tag=require('../src/updates.cjs').buildLabel(require('../package.json'))
const run=(exe,args)=>execFileSync(exe,args,{stdio:'inherit',windowsHide:true})
const zip='dist/payload.zip'
const portable=join('dist','portable','osu!wave '+tag.replace(/^v/,'V')+'.exe')
fs.mkdirSync('dist/portable',{recursive:true})
run('tar.exe',['-a','-cf',zip,'-C','dist/osu-wave','.'])
const hash=createHash('sha256')
const buffer=Buffer.alloc(1024*1024),fd=fs.openSync(zip,'r')
try{
  for(let n;(n=fs.readSync(fd,buffer))>0;)hash.update(buffer.subarray(0,n))
}finally{fs.closeSync(fd)}
const id=hash.digest('hex').slice(0,20)
fs.writeFileSync('dist/Build.cs','[assembly:System.Reflection.AssemblyVersion("'+version+'.0")]\n[assembly:System.Reflection.AssemblyInformationalVersion("'+tag+'")]\nstatic class Build{ public const string Id="'+version+'-'+id+'"; }')
run(join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319','csc.exe'),[
  '/nologo','/target:winexe','/platform:x64','/optimize','/codepage:65001',
  '/reference:System.IO.Compression.dll','/reference:System.Windows.Forms.dll','/reference:System.Drawing.dll',
  '/win32icon:dist\\osu-wave.ico','/resource:dist\\osu-wave.ico,wave.ico','/resource:dist\\payload.zip,payload.zip',
  '/out:'+portable,join(__dirname,'Launcher.cs'),'dist\\Build.cs'
])
module.exports=portable
