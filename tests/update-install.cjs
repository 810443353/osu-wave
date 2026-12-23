const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs/promises')
const os=require('node:os')
const path=require('node:path')
const {createHash}=require('node:crypto')
const {target,artifact,download}=require('../src/update-install.cjs')
const {swap}=require('../src/update-worker.cjs')

const sha=data=>'sha256:'+createHash('sha256').update(data).digest('hex')
const prefix='https://github.com/tohrumeow/osu-wave/releases/download/v3.0/'
function fixture(platform){
  const data=Buffer.alloc(4096)
  if(platform==='win32'){
    data.write('MZ')
    data.writeUInt32LE(128,60)
    data.write('PE',128)
  }else{
    data.writeUInt32BE(0x7f454c46)
    data.writeUInt16LE(62,18)
    data.write('AI',8)
    data[10]=2
  }
  return data
}
async function folder(t){
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'wave-update-test-'))
  t.after(()=>fs.rm(dir,{recursive:true,force:true}))
  return dir
}
test('update metadata requires exact repository, size, platform and SHA-256',()=>{
  const name='osu-wave.exe'
  const asset={name,state:'uploaded',browser_download_url:prefix+name,digest:sha('ok'),size:4096}
  const sig={name:name+'.sig',state:'uploaded',size:64,browser_download_url:prefix+name+'.sig'}
  const parse=(patch,signature=sig)=>artifact({assets:[{...asset,...patch},signature],tag_name:'v3.0'},name)
  assert.equal(artifact({assets:[asset],tag_name:'v3.0'},name),undefined)
  for(const patch of [{size:63},{state:'new'},{browser_download_url:'https://example.com/'}])
    assert.equal(parse({},{...sig,...patch}),undefined)
  assert.equal(parse({}).url,prefix+name)
  for(const patch of [{browser_download_url:'https://example.com'},{digest:null},{size:-1},{name:'other.exe'}])
    assert.equal(parse(patch),undefined)
  assert.equal(target('linux',{APPIMAGE:'relative.AppImage'}),null)
  assert.equal(target('win32',{OSUWAVE_LAUNCHER:'wrong'}),null)
})
for(const platform of ['win32','linux']){
  const data=fixture(platform)
  const asset={url:prefix+(platform==='win32'?'osu-wave.exe':'osu-wave-linux-x64.AppImage'),digest:sha(data),size:data.length}
  test(platform+' download verifies binary, blocks redirects, truncation and cancellation',async t=>{
    const dir=await folder(t)
    let id=0
    const load=(response,signal=new AbortController().signal)=>download(asset,path.join(dir,String(++id)),platform,signal,()=>{},async()=>response)
    await load(new Response(data))
    await assert.rejects(load(Response.redirect('https://example.com/update')),/origin/)
    await assert.rejects(load(new Response(data.subarray(5))),/size/)
    await assert.rejects(load(new Response(Buffer.alloc(data.length))),/digest/)
    await assert.rejects(load(new Response(data),AbortSignal.abort()),{name:'AbortError'})
    await assert.rejects(download(asset,path.join(dir,'wrong'),platform==='linux'?'win32':'linux',new AbortController().signal,()=>{},async()=>new Response(data)),/format/)
  })
  for(const scenario of ['success','tamper','failed boot']){
    test(platform+' portable update: '+scenario,async t=>{
      const root=await folder(t)
      const file=path.join(root,platform==='win32'?'Плеер osу.exe':'Плеер.AppImage')
      const dir=await fs.mkdtemp(path.join(root,'.osuwave-update-'))
      const old=Buffer.from(data)
      old[old.length-1]=1
      await fs.writeFile(file,old,{mode:0o755})
      await fs.writeFile(path.join(dir,'next'),scenario==='tamper'?'bad':data,{mode:0o700})
      let started=false,recovered=false
      const result=await swap({file,dir,previous:sha(old),next:sha(data)},async current=>{
        started=true
        assert.deepEqual(await fs.readFile(current),data)
        if(scenario==='failed boot')throw Error('timeout')
      },async current=>{recovered=true;assert.deepEqual(await fs.readFile(current),old)})
      assert.equal(result,scenario==='success')
      assert.equal(started,scenario!=='tamper')
      assert.equal(recovered,!result)
      assert.deepEqual(await fs.readFile(file),result?data:old)
      assert.deepEqual(await fs.readdir(root),[path.basename(file)])
    })
  }
}
test('release signing only accepts the reviewed first-party desktop run',()=>{
  const {validate}=require('../scripts/desktop-release.cjs')
  const run={head_repository:{full_name:'tohrumeow/osu-wave'},head_sha:'head',path:'.github/workflows/desktop-preview.yml',event:'push',conclusion:'success'}
  validate(run,'head')
  for(const patch of [{head_repository:null},{head_sha:'old'},{path:'other'},{event:'pull_request'},{conclusion:'failure'}])
    assert.throws(()=>validate({...run,...patch},'head'))
})
for(const platform of ['win32','linux']){
  test(platform+' signed update authenticates before download and rejects substitutions',async t=>{
    const crypto=require('node:crypto')
    const root=await folder(t)
    // Use a disposable copy with a test-only trust anchor. No release key in CI.
    for(const f of ['update-signature.cjs','update-install.cjs','updates.cjs','update-worker.cjs'])
      await fs.copyFile(path.resolve(__dirname,'../src',f),path.join(root,f))
    const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519')
    await fs.writeFile(path.join(root,'update-key.pem'),publicKey.export({format:'pem',type:'spki'}))
    const {installer}=require(path.join(root,'update-install.cjs'))
    const {message}=require(path.join(root,'update-signature.cjs'))
    const data=fixture(platform)
    const name=platform==='linux'?'osu-wave-linux-x64.AppImage':'osu-wave.exe'
    const asset={name,url:prefix+name,tag:'v3.0',digest:sha(data),size:data.length}
    const sig=crypto.sign(null,message(asset),privateKey)
    const other=crypto.sign(null,message(asset),crypto.generateKeyPairSync('ed25519').privateKey)
    const file=path.join(root,name)
    const old=Buffer.from(data)
    old[200]=1
    await fs.writeFile(file,old)
    let reply=sig,downloads=0,launches=0
    t.mock.method(globalThis,'fetch',async url=>{
      if(url.href===asset.url+'.sig')return new Response(reply)
      downloads++
      return new Response(data)
    })
    const app=installer({file,platform,progress(){},quit(){},launch(){launches++}})
    for(const bad of [other,Buffer.alloc(64),sig.subarray(1),Buffer.concat([sig,sig])]){
      reply=bad
      assert.equal(await app.install(asset),'failed')
    }
    reply=sig
    for(const patch of [{name:platform==='linux'?'osu-wave.exe':'osu-wave-linux-x64.AppImage'},{tag:'v3.1'},{size:5000},{digest:sha(old)}])
      assert.equal(await app.install({...asset,...patch}),'failed')
    assert.equal(downloads,0)
    assert.equal(launches,0)
    assert.equal(await app.install(asset),'restart')
    assert.equal(downloads,1)
    assert.equal(launches,1)
  })
}
