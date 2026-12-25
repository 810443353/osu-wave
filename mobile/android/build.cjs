// JDK 17 + standalone Android SDK 35. No Gradle download or signing credentials required.
const {execFileSync}=require('node:child_process')
const fs=require('node:fs'),path=require('node:path')
process.chdir(__dirname)
const sdk=process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
const tools=process.env.WAVE_BUILD_TOOLS || path.resolve(sdk,'build-tools/35.0.0')
const platform=process.env.WAVE_ANDROID_JAR || path.resolve(sdk,'platforms/android-35/android.jar')
const run=(bin,...args)=>execFileSync(bin,args,{stdio:'inherit',windowsHide:true})
const tool=name=>path.join(tools,name+(process.platform==='win32'?'.exe':''))
const jar=name=>path.join(tools,'lib',name+'.jar')
const files=fs.readdirSync('src').filter(x=>x.endsWith('.java')).map(x=>'src/'+x)
const smoke=process.argv.includes('--smoke')
const release=process.argv.includes('--release')
if(release&&smoke)throw Error('Release builds must not contain test instrumentation')
const devices=smoke && process.argv.includes('--room-devices')
const localRelay=devices&&!process.argv.includes('--live-room')
const roomEndpoint=localRelay?'ws://127.0.0.1:37821/api/room':'wss://connect.osuwave.app/api/room'
const from43=smoke && process.argv.includes('--from-43')
fs.mkdirSync('out',{recursive:true})
const zxing='libs/zxing-core-3.5.3.jar'
if(require('node:crypto').createHash('sha256').update(fs.readFileSync(zxing)).digest('hex')!=='8d8064c1636fdaef7189dd9055c7d59950a8940a12f2293956446ec3c109fd82')throw Error('Unexpected ZXing Core')
const tmp=fs.mkdtempSync('out/build-')
const key=path.resolve(process.env.OSUWAVE_ANDROID_KEYSTORE||'out/preview.keystore')
try {
  if(release&&!fs.existsSync(key))throw Error('Restore the original Android signing key to keep installed copies updatable')
  const assets=tmp+'/assets'
  fs.mkdirSync(assets)
  fs.copyFileSync('libs/ZXING-LICENSE.txt',assets+'/ZXING-LICENSE.txt')
  fs.copyFileSync('res/raw/manrope.ttf',assets+'/manrope.ttf')
  fs.copyFileSync('../../src/gallery.json',assets+'/gallery.json')
  for(const name of ['connect-peer.html','connect-peer.js'])fs.copyFileSync('../../src/'+name,assets+'/'+name)
  const scripts=['room.js','room-link.js','room-relay.js','room-client.js']
  for(const name of scripts)fs.copyFileSync(name==='room-client.js'?name:'../../src/'+name,assets+'/'+name)
  if(devices){
    const relay=assets+'/room-relay.js'
    fs.writeFileSync(relay,fs.readFileSync(relay,'utf8').replace('wss://connect.osuwave.app/api/room',roomEndpoint))
  }else if(smoke){
    fs.copyFileSync('../../src/assets/owc/2025.jpg',assets+'/art.jpg')
    for(let i=0;i<6;i++)fs.copyFileSync('../../src/assets/owc/'+(2025-i)+'.jpg',assets+'/art'+i+'.jpg')
    fs.copyFileSync('test/loopback.js',assets+'/loopback.js')
    scripts.push('loopback.js')
  }
  fs.writeFileSync(assets+'/room.html',`<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src file:; connect-src ${roomEndpoint}; base-uri 'none'; form-action 'none'">
    `+scripts.map(name=>'<script src="'+name+'"></script>').join(''))
  run(tool('aapt2'),'compile','--dir','res','-o',tmp+'/res.zip')
  let manifest='AndroidManifest.xml'
  if(smoke){
    files.push(devices?'test/RoomDevices.java':'test/Device.java')
    let xml=fs.readFileSync(manifest,'utf8').replace('</manifest>',
      '<instrumentation android:name=".Device" android:targetPackage="com.tohrumeow.osuwave.preview"/></manifest>')
    // The upgrade fixture uses the previous version metadata and the same storage schema.
    if(from43)xml=xml.replace(/android:versionCode="\d+"/,'android:versionCode="43"')
      .replace(/android:versionName="[^"]+"/,'android:versionName="2.0"')
    if(devices)xml=xml.replace('android:name=".Device"','android:name=".RoomDevices"')
    if(localRelay)xml=xml.replace('android:usesCleartextTraffic="false"','android:usesCleartextTraffic="true"')
    manifest=tmp+'/AndroidManifest.xml'
    fs.writeFileSync(manifest,xml)
  }
  run(tool('aapt2'),'link','--manifest',manifest,'-I',platform,'-A',assets,'--java',tmp,'-o',tmp+'/app.apk',tmp+'/res.zip')
  run('javac','--release','8','-encoding','UTF-8','-classpath',platform+path.delimiter+zxing,'-d',tmp+'/classes',...files,tmp+'/com/tohrumeow/osuwave/preview/R.java')
  run('javac','--release','8','-encoding','UTF-8','-classpath',tmp+'/classes','-d',tmp+'/test','test/MapsTest.java')
  run('java','-ea','-cp',tmp+'/classes'+path.delimiter+tmp+'/test','com.tohrumeow.osuwave.preview.MapsTest')
  run('javac','--release','8','-encoding','UTF-8','-classpath',tmp+'/classes'+path.delimiter+platform,'-d',tmp+'/test','test/HitsoundsTest.java')
  run('java','-ea','-cp',tmp+'/classes'+path.delimiter+tmp+'/test'+path.delimiter+platform,'com.tohrumeow.osuwave.preview.HitsoundsTest')
  run('javac','--release','8','-encoding','UTF-8','-classpath',tmp+'/classes'+path.delimiter+tmp+'/test'+path.delimiter+platform,'-d',tmp+'/test','test/OnlineSearchTest.java')
  run('java','-ea','-cp',tmp+'/classes'+path.delimiter+tmp+'/test'+path.delimiter+platform,'com.tohrumeow.osuwave.preview.OnlineSearchTest')
  run('jar','cf',tmp+'/classes.jar','-C',tmp+'/classes','.')
  run('java','-cp',jar('d8'),'com.android.tools.r8.D8','--min-api','26','--release','--lib',platform,'--output',tmp,tmp+'/classes.jar',zxing)
  run('jar','uf',tmp+'/app.apk','-C',tmp,'classes.dex')
  const classic=path.resolve('../../.mobile-tools/classic-legacy')
  if(fs.existsSync(classic)){
    const hitRoot=path.join(tmp,'classic-assets')
    const hitDir=path.join(hitRoot,'assets','hit-skins','classic-legacy')
    fs.mkdirSync(hitDir,{recursive:true})
    for(const name of fs.readdirSync(classic))if(/\.wav$/i.test(name))fs.copyFileSync(path.join(classic,name),path.join(hitDir,name))
    // Use jar (not Windows aapt2 -A) so nested asset paths keep POSIX forward slashes.
    run('jar','uf',tmp+'/app.apk','-C',hitRoot,'assets')
  }
  require(path.resolve('vorbis.cjs'))(tmp,run,sdk)
  run(tool('zipalign'),'-f','4',tmp+'/app.apk',tmp+'/aligned.apk')
  if(!fs.existsSync(key))run('keytool','-genkeypair','-keystore',key,'-storepass','android','-keypass','android','-alias','preview','-keyalg','RSA','-validity','3650','-dname','CN=Local Preview')
  const apk=devices?(localRelay?'out/devices.apk':'out/devices-live.apk'):
    from43?'out/from-43.apk':smoke?'out/smoke.apk':release?'out/osu-wave.apk':'out/osu-wave-preview.apk'
  run('java','-jar',jar('apksigner'),'sign','--ks',key,'--ks-pass','pass:android','--out',apk,tmp+'/aligned.apk')
  run('java','-jar',jar('apksigner'),'verify','--verbose',apk)
  const badging=execFileSync(tool('aapt2'),['dump','badging',apk],{encoding:'utf8',windowsHide:true})
  process.stdout.write(badging)
  if(!smoke){
    const match=badging.match(/^package: name='com\.tohrumeow\.osuwave\.preview' versionCode='(\d+)' versionName='([0-9.]+(?:-preview\d+)?)'/)
    if(!match || badging.includes('instrumentation:') || release&&match[2]+'.0'!==require('../../package.json').version)throw Error('Unexpected APK metadata')
    const output='out/osu-wave-android-v'+match[2]+'-'+match[1]+'.apk'
    fs.copyFileSync(apk,output)
    console.log('Verified APK: '+output)
  }
} finally {
  fs.rmSync(tmp,{recursive:true,force:true})
}
