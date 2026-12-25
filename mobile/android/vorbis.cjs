const fs=require('node:fs'),path=require('node:path')
module.exports=function buildVorbis(tmp,run,sdk){
  const root=process.env.ANDROID_NDK_HOME||process.env.ANDROID_NDK_ROOT||process.env.NDK_HOME
  const local=path.resolve('../../.mobile-tools/android-ndk-r27c')
  const ndks=sdk&&path.join(sdk,'ndk')
  const installed=ndks&&fs.existsSync(ndks)?fs.readdirSync(ndks).filter(n=>/^\d+\./.test(n)).sort((a,b)=>b.localeCompare(a,'en',{numeric:true})): []
  const ndk=root||(fs.existsSync(local)?local:installed.length?path.join(ndks,installed[0]):null)
  if(!ndk){
    const prebuilt=path.resolve('../../.mobile-tools/vorbis-prebuilt')
    if(fs.existsSync(path.join(prebuilt,'lib'))){
      fs.cpSync(path.join(prebuilt,'lib'),path.join(tmp,'lib'),{recursive:true})
      const licenseSrc=path.join(prebuilt,'assets','licenses')
      if(fs.existsSync(licenseSrc))fs.cpSync(licenseSrc,path.join(tmp,'assets','licenses'),{recursive:true})
      const args=['uf',tmp+'/app.apk','-C',tmp,'lib']
      if(fs.existsSync(path.join(tmp,'assets','licenses')))args.push('-C',tmp,'assets/licenses')
      run('jar',...args)
      console.log('Bundled prebuilt libwavevorbis.so from .mobile-tools/vorbis-prebuilt')
      return
    }
    console.warn('Android NDK not found. Only system playback will be available for Vorbis.')
    return
  }
  const host={win32:'windows',linux:'linux',darwin:'darwin'}[process.platform]
  const clang=path.join(ndk,'toolchains/llvm/prebuilt',host+'-x86_64','bin',host==='windows'?'clang.exe':'clang')
  const crypto=require('node:crypto')
  const sources=[["ogg","1.3.6","83e6704730683d004d20e21b8f7f55dcb3383cdf84c0daedf30bde175f774638"],["vorbis","1.3.7","0e982409a9c3fc82ee06e08205b1355e5c6aa4c36bca58146ef399621b0ce5ab"]]
  const license=path.join(tmp,'assets','licenses')
  fs.mkdirSync(license,{recursive:true})
  const roots=sources.map(([name,version,hash])=>{
    const folder='lib'+name+'-'+version,archive='out/'+folder+'.tar.gz'
    if(!fs.existsSync(archive))run('curl','-fsSL','--proto','=https','--proto-redir','=https','-o',archive,'https://downloads.xiph.org/releases/'+name+'/'+folder+'.tar.gz')
    if(crypto.createHash('sha256').update(fs.readFileSync(archive)).digest('hex')!==hash)throw Error('Unexpected '+archive)
    run('tar','-xzf',archive,'-C',tmp)
    const dir=path.join(tmp,folder)
    fs.copyFileSync(path.join(dir,'COPYING'),path.join(license,name+'.txt'))
    return dir
  })
  const [ogg,vorbis]=roots
  fs.writeFileSync(ogg+'/include/ogg/config_types.h','#include <stdint.h>\n'+[16,32,64].map(n=>'typedef int'+n+'_t ogg_int'+n+'_t; typedef uint'+n+'_t ogg_uint'+n+'_t;').join('\n'))
  const files='mdct smallft block envelope window lsp lpc analysis synthesis psy info floor1 floor0 res0 mapping0 registry codebook sharedbook lookup bitrate vorbisfile'.split(' ').map(n=>vorbis+'/lib/'+n+'.c')
  const key=crypto.createHash('sha256').update(fs.readFileSync(__filename)).update(fs.readFileSync('vorbis.c')).update(ndk).digest('hex').slice(0,20)
  const targets={'arm64-v8a':'aarch64','armeabi-v7a':'armv7a','x86':'i686','x86_64':'x86_64'}
  for(const [abi,arch] of Object.entries(targets)){
    const dir=path.join(tmp,'lib',abi)
    fs.mkdirSync(dir,{recursive:true})
    const cache='out/vorbis-'+key+'-'+abi+'.so'
    if(!fs.existsSync(cache))run(clang,'--target='+arch+'-linux-android'+(arch==='armv7a'?'eabi':'')+'26',
      '-std=gnu11','-DHAVE_ALLOCA_H','-I'+ogg+'/include','-I'+vorbis+'/include','-I'+vorbis+'/lib','-O2','-fPIC','-shared','-fvisibility=hidden','-DNDEBUG','-fstack-protector-strong',
      '-Wl,-z,max-page-size=16384,-z,relro,-z,now,--no-undefined,-s','vorbis.c',ogg+'/src/framing.c',ogg+'/src/bitwise.c',...files,'-lm','-o',cache)
    fs.copyFileSync(cache,path.join(dir,'libwavevorbis.so'))
  }
  run('jar','uf',tmp+'/app.apk','-C',tmp,'lib','-C',tmp,'assets/licenses')
}
