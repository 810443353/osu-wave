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
const from42=smoke && process.argv.includes('--from-42')
fs.mkdirSync('out',{recursive:true})
const tmp=fs.mkdtempSync('out/build-')
const key=path.resolve('out/preview.keystore')
try {
  const assets=tmp+'/assets'
  fs.mkdirSync(assets)
  fs.copyFileSync('../../src/gallery.json',assets+'/gallery.json')
  const scripts=['room.js','room-link.js','room-relay.js','room-client.js']
  for(const name of scripts)fs.copyFileSync(name==='room-client.js'?name:'../../src/'+name,assets+'/'+name)
  if(smoke){
    fs.copyFileSync('../../src/assets/owc/2025.jpg',assets+'/art.jpg')
    fs.copyFileSync('test/loopback.js',assets+'/loopback.js')
    scripts.push('loopback.js')
  }
  fs.writeFileSync(assets+'/room.html',`<!doctype html><meta charset="utf-8">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src file:; connect-src wss://connect.osuwave.app/api/room; base-uri 'none'; form-action 'none'">
    `+scripts.map(name=>'<script src="'+name+'"></script>').join(''))
  run(tool('aapt2'),'compile','--dir','res','-o',tmp+'/res.zip')
  let manifest='AndroidManifest.xml'
  if(smoke){
    files.push('test/Device.java')
    let xml=fs.readFileSync(manifest,'utf8').replace('</manifest>',
      '<instrumentation android:name=".Device" android:targetPackage="com.tohrumeow.osuwave.preview"/></manifest>')
    // The upgrade fixture uses the previous version metadata and the same storage schema.
    if(from42)xml=xml.replace(/android:versionCode="\d+"/,'android:versionCode="42"')
      .replace(/android:versionName="[^"]+"/,'android:versionName="2.0-preview42"')
    manifest=tmp+'/AndroidManifest.xml'
    fs.writeFileSync(manifest,xml)
  }
  run(tool('aapt2'),'link','--manifest',manifest,'-I',platform,'-A',assets,'--java',tmp,'-o',tmp+'/app.apk',tmp+'/res.zip')
  run('javac','--release','8','-encoding','UTF-8','-classpath',platform,'-d',tmp+'/classes',...files,tmp+'/com/tohrumeow/osuwave/preview/R.java')
  run('javac','--release','8','-encoding','UTF-8','-classpath',tmp+'/classes','-d',tmp+'/test','test/MapsTest.java')
  run('java','-ea','-cp',tmp+'/classes'+path.delimiter+tmp+'/test','com.tohrumeow.osuwave.preview.MapsTest')
  run('jar','cf',tmp+'/classes.jar','-C',tmp+'/classes','.')
  run('java','-cp',jar('d8'),'com.android.tools.r8.D8','--min-api','26','--release','--lib',platform,'--output',tmp,tmp+'/classes.jar')
  run('jar','uf',tmp+'/app.apk','-C',tmp,'classes.dex')
  run(tool('zipalign'),'-f','4',tmp+'/app.apk',tmp+'/aligned.apk')
  if(!fs.existsSync(key))run('keytool','-genkeypair','-keystore',key,'-storepass','android','-keypass','android','-alias','preview','-keyalg','RSA','-validity','3650','-dname','CN=Local Preview')
  const apk=from42?'out/from-42.apk':smoke?'out/smoke.apk':'out/osu-wave-preview.apk'
  run('java','-jar',jar('apksigner'),'sign','--ks',key,'--ks-pass','pass:android','--out',apk,tmp+'/aligned.apk')
  run('java','-jar',jar('apksigner'),'verify','--verbose',apk)
  run(tool('aapt2'),'dump','badging',apk)
} finally {
  fs.rmSync(tmp,{recursive:true,force:true})
}
