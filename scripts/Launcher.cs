// Build with npm run portable. The archive is embedded once, not expanded on every launch.
using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Threading.Tasks;
using System.Windows.Forms;

[assembly: AssemblyTitle("osu!wave")]
[assembly: AssemblyProduct("osu!wave")]
[assembly: AssemblyCompany("tohrumeow")]

static class Launcher {
    [DllImport("shell32.dll",CharSet=CharSet.Unicode,ExactSpelling=true)]
    static extern void SHChangeNotify(int change,uint flags,string path,IntPtr unused);
    static readonly string Root=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"Beatloop","releases");
    static readonly string Release=Path.Combine(Root,Build.Id);
    static readonly string Exe=Path.Combine(Release,"osu-wave.exe");

    static string Localize(string ru,string en,string ja){
        var lang=System.Globalization.CultureInfo.CurrentUICulture.TwoLetterISOLanguageName;
        return lang=="ru"?ru:lang=="ja"?ja:en;
    }

    static bool Ready(){
        string app=Path.Combine(Release,"resources","app");
        return File.Exists(Exe) && File.Exists(Path.Combine(Release,"icudtl.dat"))
            && File.Exists(Path.Combine(app,"package.json"))
            && File.Exists(Path.Combine(app,"src","main.cjs"))
            && File.Exists(Path.Combine(app,"src","index.html"))
            && File.Exists(Path.Combine(app,"src","preload.cjs"))
            && File.Exists(Path.Combine(app,"src","ui.js"))
            && File.Exists(Path.Combine(app,"node_modules","realm","prebuilds","node","realm.node"))
            && File.Exists(Path.Combine(app,"bar-metrics.exe"))
            && File.Exists(Path.Combine(app,"cursor-session.exe"));
    }

    static void Unpack(IProgress<int> progress){
        Directory.CreateDirectory(Root);
        string staging=Path.Combine(Root,"install-"+Guid.NewGuid().ToString("N"));
        Directory.CreateDirectory(staging);
        try{
            using(var data=Assembly.GetExecutingAssembly().GetManifestResourceStream("payload.zip"))
            using(var zip=new ZipArchive(data,ZipArchiveMode.Read)){
                long size=0,done=0;
                foreach(var entry in zip.Entries)size+=entry.Length;
                int percent=-1;
                byte[] buffer=new byte[131072];
                foreach(var entry in zip.Entries){
                    if(entry.Name.Length==0)continue;
                    string path=Path.GetFullPath(Path.Combine(staging,entry.FullName));
                    if(!path.StartsWith(staging+Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase))
                            throw new InvalidDataException(Localize("Путь вне папки приложения","Invalid application path","アプリのパスが無効です"));
                    Directory.CreateDirectory(Path.GetDirectoryName(path));
                    using(var input=entry.Open())
                    using(var output=new FileStream(path,FileMode.CreateNew,FileAccess.Write,FileShare.None)){
                        int n;
                        while((n=input.Read(buffer,0,buffer.Length))>0){
                            output.Write(buffer,0,n);
                            done+=n;
                            int current=(int)(done*100/size);
                            if(current!=percent){percent=current;progress.Report(current);}
                        }
                    }
                }
            }
            if(Ready())return;
            if(Directory.Exists(Release))Directory.Move(Release,staging+"-incomplete");
            try{Directory.Move(staging,Release);}
            catch(IOException){if(!Ready())throw;}
        }finally{
            if(Directory.Exists(staging))Directory.Delete(staging,true);
        }
    }

    static void Prepare(){
        Application.EnableVisualStyles();
        using(var data=Assembly.GetExecutingAssembly().GetManifestResourceStream("wave.ico"))
        using(var icon=new Icon(data,32,32))
        using(var form=new Form()){
            form.Text="osu!wave";
            form.FormBorderStyle=FormBorderStyle.None;
            form.StartPosition=FormStartPosition.CenterScreen;
            form.ClientSize=new Size(336,86);
            form.BackColor=Color.FromArgb(26,25,30);
            form.Icon=icon;
            var label=new Label{Left=22,Top=15,Width=300,Height=34,ForeColor=Color.White,
                Font=new Font("Segoe UI",13,FontStyle.Bold),Text="osu!wave"};
            var subtitle=new Label{Left=24,Top=49,Width=290,Height=25,ForeColor=Color.Silver,
                Font=new Font("Segoe UI",9),Text=Localize("Первый запуск…","First launch…","初回起動中…")};
            var line=new Panel{Left=0,Top=82,Height=4,Width=1,BackColor=Color.FromArgb(255,104,161)};
            form.Controls.AddRange(new Control[]{label,subtitle,line});
            Exception failure=null;
            bool finished=false;
            form.FormClosing+=(s,e)=>{if(!finished)e.Cancel=true;};
            form.Shown+=async (sender,args)=>{
                var progress=new Progress<int>(value=>{
                    line.Width=form.ClientSize.Width*value/100;
                    subtitle.Text=Localize("Подготовка первого запуска","Preparing first launch","初回起動の準備中")+"     "+value+" %";
                });
                try{await Task.Run(()=>Unpack(progress));}
                catch(Exception ex){failure=ex;}
                finished=true;
                form.Close();
            };
            Application.Run(form);
            if(failure!=null)throw failure;
        }
    }
    [STAThread]
    static void Main(string[] args){
        try{
            if(!Ready()){
                // Refresh only this launcher in Explorer (SHCNE_UPDATEITEM, SHCNF_PATHW).
                SHChangeNotify(0x2000,0x5,Application.ExecutablePath,IntPtr.Zero);
                Prepare();
            }
            var start=new ProcessStartInfo(Exe){WorkingDirectory=Release,UseShellExecute=false};
            start.EnvironmentVariables["OSUWAVE_LAUNCHER"]=Application.ExecutablePath;
            if(args.Length==1 && args[0]=="--wave-login")start.Arguments="--wave-login";
            if(args.Length==1 && args[0].StartsWith("--user-data-dir=") && !args[0].Contains("\""))
                start.Arguments="\""+args[0]+"\"";
            Process.Start(start);
        }catch(Exception e){
            MessageBox.Show(Localize("Не удалось открыть плеер.","Could not start the player.","プレイヤーを起動できません。")+"\n"+e.Message,"osu!wave",MessageBoxButtons.OK,MessageBoxIcon.Error);
        }
    }
}
