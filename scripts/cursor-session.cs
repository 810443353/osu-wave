// An opt-in, temporary replacement of the standard arrow only. No registry writes.
// The player owns the input pipe. EOF (including a player crash) restores the arrow.
using System;
using System.Runtime.InteropServices;
using System.Threading;
class CursorSession {
    const int Arrow = 32512;
    [DllImport("user32.dll")] static extern IntPtr LoadCursorW(IntPtr instance, IntPtr id);
    [DllImport("user32.dll")] static extern IntPtr CopyImage(IntPtr handle, uint type, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool SetSystemCursor(IntPtr cursor, uint id);
    [DllImport("user32.dll")] static extern bool DestroyCursor(IntPtr cursor);
    [DllImport("user32.dll")] static extern bool SystemParametersInfoW(uint action, uint param, IntPtr value, uint flags);
    [DllImport("user32.dll")] static extern IntPtr CreateIconFromResourceEx(byte[] data, uint length, bool icon, uint version, int w, int h, uint flags);

    static int Run(bool check) {
        byte[] data = Convert.FromBase64String(Console.ReadLine());
        if (data.Length < 44 || data.Length > 67628) return 2;
        int n = BitConverter.ToInt32(data,8);
        if (n < 16 || n > 128 || BitConverter.ToUInt16(data,0) >= n ||
            BitConverter.ToUInt16(data,2) >= n || BitConverter.ToInt32(data,4) != 40 ||
            BitConverter.ToInt32(data,12) != 2*n || BitConverter.ToUInt16(data,16) != 1 ||
            BitConverter.ToUInt16(data,18) != 32 || BitConverter.ToInt32(data,20) != 0 ||
            data.Length != 44+4*n*n+((n+31)/32)*4*n) return 2;
        IntPtr cur = CreateIconFromResourceEx(data,(uint)data.Length,false,0x30000,n,n,0);
        if (cur == IntPtr.Zero) return 3;
        IntPtr saved = IntPtr.Zero;
        bool applied = false;
        try {
            IntPtr arrow = LoadCursorW(IntPtr.Zero,(IntPtr)Arrow);
            if (arrow == IntPtr.Zero) return 4;
            saved = CopyImage(arrow,2,0,0,0);
            if (saved == IntPtr.Zero || saved == arrow) { saved = IntPtr.Zero; return 4; }
            if (!check) {
                applied = SetSystemCursor(cur,Arrow);
                cur = IntPtr.Zero; // ownership transferred to Windows
                if (!applied) return 5;
            }
            Console.WriteLine("trial");
            ManualResetEvent first = new ManualResetEvent(false), stop = new ManualResetEvent(false);
            Thread reader = new Thread(delegate() {
                try {
                    if (Console.ReadLine() == "keep") {
                        Console.WriteLine("active");
                        first.Set();
                        Console.ReadLine();
                    }
                } catch {} finally { stop.Set(); first.Set(); }
            });
            reader.IsBackground = true;
            reader.Start();
            if (first.WaitOne(15000)) stop.WaitOne();
        } finally {
            if (cur != IntPtr.Zero) DestroyCursor(cur);
            if (applied) {
                // A failed copy restore falls back to reloading the saved Windows scheme.
                if (!SetSystemCursor(saved,Arrow) && !SystemParametersInfoW(0x0057,0,IntPtr.Zero,0))
                    throw new InvalidOperationException();
            } else if (saved != IntPtr.Zero) DestroyCursor(saved);
        }
        return 0;
    }
    static int Main(string[] args) {
        if (args.Length != 1 || (args[0] != "--session" && args[0] != "--check")) return 1;
        try { return Run(args[0] == "--check"); }
        catch { return 6; }
    }
}
