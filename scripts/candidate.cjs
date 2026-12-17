// Wrap the already tested native build. No upload, update, signing or publishing.
const fs=require('node:fs')
const {join,resolve}=require('node:path')
const {createHash}=require('node:crypto')
const {execFileSync}=require('node:child_process')
const assert=require('node:assert/strict')
const meta=require('../package.json')
const win=process.platform==='win32',mac=process.platform==='darwin'
const root=resolve('dist/osu-wave')
const app=join(root,mac?'osu!wave.app/Contents/Resources/app':'resources/app')
const output=resolve('dist/candidate')
const filename=win?'osu-wave.exe':mac?'osu-wave-macos-'+process.arch+'.dmg':'osu-wave-linux-x64.AppImage'
const target=join(output,filename)
const run=(exe,args,opts={})=>execFileSync(exe,args,{stdio:'inherit',windowsHide:true,...opts})
async function digest(file){
  const hash=createHash('sha256')
  for await(const buf of fs.createReadStream(file))hash.update(buf)
  return hash.digest('hex')
}
async function build(){
  const packed=JSON.parse(fs.readFileSync(join(app,'package.json'),'utf8'))
  for(const key of ['version','preview','name','main'])assert.equal(packed[key],meta[key])
  const dir=join(app,'src')
  const sources=fs.readdirSync(dir,{recursive:true,withFileTypes:true})
  let count=0
  for(const f of sources){
    if(f.isDirectory())continue
    assert.ok(f.isFile())
    const file=join(f.parentPath,f.name)
    const src=join('src',file.slice(dir.length+1))
    assert.equal(await digest(file),await digest(src),src)
    count++
  }
  console.log('Verified',count,'source files')
  fs.mkdirSync(output,{recursive:true})
  if(win){
    require('./portable.cjs')
    fs.copyFileSync('dist/portable/osu-wave.exe',target)
  }else if(mac){
    run('codesign',['--verify','--deep','--strict',join(root,'osu!wave.app')])
    run('hdiutil',['create','-ov','-fs','HFS+','-volname','osu!wave','-format','UDZO','-srcfolder',root,target])
    run('hdiutil',['verify',target])
  }else{
    assert.equal(process.platform,'linux')
    const tool=resolve('dist/appimagetool'),runtime=resolve('dist/runtime-x86_64')
    assert.equal(await digest(tool),'e8c1169c4af66c3184d7ee110713d4be04befe671fa358e2c1591ee840553b03')
    assert.equal(await digest(runtime),'617aa77314d57c8b8e4fae9c3f0b35af7b30d5529cb69e98f64f92510ed98a46')
    fs.chmodSync(tool,0o755)
    fs.writeFileSync(join(root,'AppRun'),'#!/bin/sh\nexec "$(dirname "$0")/osu-wave" "$@"\n',{mode:0o755})
    fs.writeFileSync(join(root,'osu-wave.desktop'),[
      '[Desktop Entry]','Name=osu!wave','Exec=osu-wave','Icon=osu-wave','Type=Application',
      'Categories=AudioVideo;Audio;Player;','Terminal=false',''].join('\n'))
    fs.copyFileSync('dist/wave.png',join(root,'osu-wave.png'))
    run(tool,['--appimage-extract-and-run','--runtime-file',runtime,root,target],{env:{...process.env,ARCH:'x86_64'}})
    fs.chmodSync(target,0o755)
    const check=fs.mkdtempSync(resolve('dist/verify-'))
    run(target,['--appimage-extract'],{cwd:check,stdio:'ignore'})
    const extracted=join(check,'squashfs-root')
    for(const f of ['AppRun','osu-wave','resources/app/src/main.cjs','resources/app/package.json'])
      assert.equal(await digest(join(root,f)),await digest(join(extracted,f)),f)
  }
  const sha=await digest(target)
  fs.writeFileSync(target+'.sha256',sha+'  '+filename+'\n')
  console.log(require('../src/updates.cjs').buildLabel(meta),filename,sha)
}
build().catch(err=>{console.error(err);process.exitCode=1})
