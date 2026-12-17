if(process.platform!=='win32')return
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const fs=require('node:fs')
const framework=path.join(process.env.SystemRoot,'Microsoft.NET','Framework64','v4.0.30319')
const references=['UIAutomationClient','UIAutomationTypes','WindowsBase']
fs.mkdirSync('dist',{recursive:true})
execFileSync(path.join(framework,'csc.exe'),[
  '/nologo','/optimize','/target:exe','/out:dist/cursor-session.exe',
  '/reference:System.Drawing.dll','/reference:System.Windows.Forms.dll',
  path.join(__dirname,'cursor-session.cs'),path.join(__dirname,'cursor-trail.cs')
],{stdio:'inherit',windowsHide:true})
execFileSync(path.join(framework,'csc.exe'),[
  '/nologo','/optimize','/target:exe','/out:dist/bar-metrics.exe',
  ...references.map(name=>'/reference:'+path.join(framework,'WPF',name+'.dll')),
  path.join(__dirname,'bar-metrics.cs')
],{stdio:'inherit',windowsHide:true})
