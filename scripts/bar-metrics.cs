// Read-only Windows probes for the taskbar, mini-player monitor and osu! installation.
// Emits physical pixels. No resizing or reparenting of Explorer windows.
using System;
using System.Runtime.InteropServices;
using System.Windows.Automation;
using System.Threading;
using System.Text;
using System.Collections.Generic;

class BarMetrics {
    [StructLayout(LayoutKind.Sequential)]
    struct Rect { public int Left, Top, Right, Bottom; }
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr FindWindow(string cls, string name);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern IntPtr FindWindowEx(IntPtr parent, IntPtr prev, string cls, string name);
    [DllImport("user32.dll")]
    static extern bool GetWindowRect(IntPtr window,out Rect bounds);
    [DllImport("user32.dll")]
    static extern bool SetProcessDpiAwarenessContext(IntPtr context);
    [DllImport("user32.dll")]
    static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")]
    static extern bool IsIconic(IntPtr hwnd);
    [StructLayout(LayoutKind.Sequential)]
    struct Point { public int X, Y; }
    [DllImport("user32.dll")]
    static extern IntPtr WindowFromPoint(Point point);
    [DllImport("user32.dll")]
    static extern IntPtr GetAncestor(IntPtr hwnd,uint flag);
    [DllImport("user32.dll", CharSet=CharSet.Unicode)]
    static extern int GetClassName(IntPtr hwnd,StringBuilder name,int length);

    [DllImport("user32.dll")]
    static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")]
    static extern int GetSystemMetrics(int index);
    static bool Visible(IntPtr bar, Rect r) {
        if(bar==IntPtr.Zero || !IsWindowVisible(bar) || r.Top<0 ||
           r.Top+24>GetSystemMetrics(1) || r.Bottom>GetSystemMetrics(1)+2)return false;
        int y=(r.Top+r.Bottom)/2;
        // Test the tray itself, never a point inside our own capsule.
        var clock=GetAncestor(WindowFromPoint(new Point {X=r.Right-24,Y=y}),2);
        var start=GetAncestor(WindowFromPoint(new Point {X=r.Left+8,Y=y}),2);
        if(clock!=bar && start!=bar)return false;
        Rect bounds;
        var foreground=GetForegroundWindow();
        if(foreground!=bar && !IsIconic(foreground) && GetWindowRect(foreground,out bounds) &&
           bounds.Left<=r.Left+1 && bounds.Right>=r.Right-1 && bounds.Top<=0 && bounds.Bottom>=r.Bottom-1){
            var cls=new StringBuilder(128);
            GetClassName(foreground,cls,cls.Capacity);
            if(cls.ToString()!="Progman" && cls.ToString()!="WorkerW")return false;
        }
        return true;
    }
    static string Read(bool debug) {
        IntPtr bar=FindWindow("Shell_TrayWnd",null);
        Rect r,tray;
        if(!GetWindowRect(bar,out r))return "missing";
        var occupied=new List<Rect>();
        int right=GetWindowRect(FindWindowEx(bar,IntPtr.Zero,"TrayNotifyWnd",null),out tray)
            ? tray.Left : r.Right;
        if(debug)Console.Error.WriteLine("Taskbar {0},{1},{2},{3} Tray {4}",r.Left,r.Top,r.Right,r.Bottom,right);
        var root=AutomationElement.FromHandle(bar);
        var condition=new OrCondition(
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.Button),
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.ListItem),
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.CheckBox),
            new PropertyCondition(AutomationElement.ControlTypeProperty,ControlType.MenuItem));
        foreach(AutomationElement e in root.FindAll(TreeScope.Descendants,condition)){
            var b=e.Current.BoundingRectangle;
            if(b.IsEmpty || b.Width<2 || b.Height<2 || b.Bottom<=r.Top || b.Top>=r.Bottom)continue;
            string cls=e.Current.ClassName;
            if(debug)Console.Error.WriteLine("{0} {1}",cls,b);
            if(b.Right<=r.Left || b.Left>=r.Right)continue;
            if(cls.StartsWith("SystemTray."))right=Math.Min(right,(int)Math.Floor(b.Left));
            else occupied.Add(new Rect { Left=(int)Math.Floor(b.Left), Right=(int)Math.Ceiling(b.Right) });
        }
        // A centred Windows taskbar can leave room on either side of Start.
        // Report only free ranges, never the text or identity of an app.
        if(right>=r.Right || right<=r.Left)return "missing";
        occupied.Sort((a,b)=>a.Left.CompareTo(b.Left));
        int left=r.Left;
        var gaps=new StringBuilder();
        foreach(var app in occupied){
            if(app.Left>=right)break;
            if(app.Left>left)gaps.AppendFormat(" {0} {1}",left,app.Left);
            left=Math.Max(left,app.Right);
        }
        if(left==r.Left)return "missing";
        if(left<right)gaps.AppendFormat(" {0} {1}",left,right);
        if(gaps.Length==0)return "missing";
        var spot=new Point { X=right-50, Y=(r.Top+r.Bottom)/2 };
        // Explorer can jump ahead of topmost windows after a click in the tray.
        bool covered=GetAncestor(WindowFromPoint(spot),2)==bar;
        return string.Join(" ",r.Left,r.Top,right,r.Bottom,covered?1:0)+gaps.ToString();
    }
    // The mini player only needs the foreground rectangle, not any process
    // names or window titles. Do not start the taskbar UI Automation worker.
    static string ForegroundBounds(){
        var foreground=GetForegroundWindow();
        Rect r;
        if(foreground==IntPtr.Zero || !IsWindowVisible(foreground) ||
           IsIconic(foreground) || !GetWindowRect(foreground,out r))return "clear";
        var cls=new StringBuilder(128);
        GetClassName(foreground,cls,cls.Capacity);
        switch(cls.ToString()){
            case "Progman": case "WorkerW": case "Shell_TrayWnd": case "Shell_SecondaryTrayWnd":
                return "clear";
        }
        return string.Join(" ",r.Left,r.Top,r.Right,r.Bottom);
    }
    static void WatchForeground(){
        ThreadPool.QueueUserWorkItem(delegate { Console.ReadLine(); Environment.Exit(0); });
        string previous=null;
        while(true){
            var next=ForegroundBounds();
            if(next!=previous){Console.WriteLine(next);previous=next;}
            Thread.Sleep(80);
        }
    }
    // Read only the installation path. Never execute the association command
    // or forward its arguments to the player.
    static void FindGame(){
        Console.OutputEncoding=new UTF8Encoding(false);
        foreach(var type in new[]{"osustable.File.osz","osustable.Uri.osu","osu.File.osz"}){
            try{
                string key=@"HKEY_CLASSES_ROOT\"+type+@"\shell\open\command";
                string command=Microsoft.Win32.Registry.GetValue(key,"",null) as string;
                if(String.IsNullOrEmpty(command))continue;
                var match=System.Text.RegularExpressions.Regex.Match(command,
                    @"^\s*""?([a-zA-Z]:\\[^""\r\n]*?\\osu!\.exe)(?:""|\s|$)",
                    System.Text.RegularExpressions.RegexOptions.IgnoreCase);
                if(!match.Success)continue;
                string exe=match.Groups[1].Value;
                if(System.IO.File.Exists(exe))Console.WriteLine(System.IO.Path.GetDirectoryName(exe));
            }catch(System.Exception){ /* Optional association may be unavailable. */ }
        }
    }
    static void Main(string[] args){
        if(args.Length==1 && args[0]=="--find-osu"){FindGame();return;}
        try { SetProcessDpiAwarenessContext(new IntPtr(-4)); } catch(EntryPointNotFoundException){}
        if(args.Length==1 && args[0]=="--mini"){WatchForeground();return;}
        if(args.Length>0){
            IntPtr bar=FindWindow("Shell_TrayWnd",null);
            Rect r;
            if(GetWindowRect(bar,out r)){
                int y=(r.Top+r.Bottom)/2;
                Console.WriteLine("Taskbar {0}, bounds {1}/{2}, screen {3}, visible {4}, window {5}",bar,r.Top,r.Bottom,GetSystemMetrics(1),Visible(bar,r),IsWindowVisible(bar));
                foreach(var x in new int[]{r.Left+8,r.Right-24}){
                    var handle=GetAncestor(WindowFromPoint(new Point {X=x,Y=y}),2);
                    var name=new StringBuilder(128);
                    GetClassName(handle,name,name.Capacity);
                    Console.WriteLine("{0}: {1} {2}",x,handle,name);
                }
            }
            Console.WriteLine(Read(true));return;
        }
        // The player supplies the current capsule centre in physical pixels.
        // Closing the parent pipe still stops this helper immediately.
        ThreadPool.QueueUserWorkItem(delegate {
            string line;
            while((line=Console.ReadLine())!=null){
                int centre;
                if(int.TryParse(line,out centre))capsuleX=centre;
            }
            Environment.Exit(0);
        });
        // UI Automation can block on Explorer. Measure the gap separately so the
        // visibility check keeps running when the foreground window changes.
        ThreadPool.QueueUserWorkItem(delegate {
            while(true){
                try { geometry=Read(false); } catch { geometry="missing"; }
                Thread.Sleep(1500);
            }
        });
        string last=null;
        while(true){
            IntPtr bar=FindWindow("Shell_TrayWnd",null);
            Rect r;
            string next="missing";
            if(GetWindowRect(bar,out r) && Visible(bar,r)){
                string[] fields=geometry.Split(' ');
                if(fields.Length>=7 && int.Parse(fields[0])==r.Left && int.Parse(fields[1])==r.Top &&
                   int.Parse(fields[2])<=r.Right && int.Parse(fields[3])==r.Bottom){
                    int x=capsuleX, right=int.Parse(fields[2]);
                    var spot=new Point {X=x>int.Parse(fields[0])&&x<right?x:right-50,Y=(r.Top+r.Bottom)/2};
                    fields[4]=GetAncestor(WindowFromPoint(spot),2)==bar?"1":"0";
                    next=string.Join(" ",fields);
                }
            }
            if(next!=last){Console.WriteLine(next);last=next;}
            Thread.Sleep(24);
        }
    }
    static volatile string geometry="missing";
    static volatile int capsuleX=int.MinValue;
}
