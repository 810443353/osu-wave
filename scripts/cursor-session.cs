// Temporary arrow and link pointers. EOF, including a player crash, ends the session.
// Never change the registry or install input hooks.
using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Threading;

class CursorSession {
    const int Arrow = 32512, Hand = 32649;
    [DllImport("user32.dll")] static extern IntPtr LoadCursorW(IntPtr instance, IntPtr id);
    [DllImport("user32.dll")] static extern IntPtr CopyImage(IntPtr handle, uint type, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool SetSystemCursor(IntPtr cursor, int id);
    [DllImport("user32.dll")] static extern bool DestroyCursor(IntPtr cursor);
    [DllImport("user32.dll")] static extern bool SystemParametersInfoW(uint action, uint param, IntPtr value, uint flags);
    [DllImport("user32.dll")] static extern IntPtr CreateIconFromResourceEx(byte[] data, uint length, bool icon, uint version, int w, int h, uint flags);
    [DllImport("user32.dll")] static extern bool SetProcessDpiAwarenessContext(IntPtr context);

    sealed class Pointer : IDisposable {
        readonly int id;
        IntPtr replacement, saved;
        bool applied;
        public readonly int Size;
        public IntPtr Shared { get { return LoadCursorW(IntPtr.Zero,(IntPtr)id); } }
        public Pointer(int id) {
            this.id = id;
            byte[] data = Convert.FromBase64String(Console.ReadLine());
            if (data.Length < 44 || data.Length > 67628) throw new ArgumentException();
            int n = Size = BitConverter.ToInt32(data,8);
            if (n < 16 || n > 128 || BitConverter.ToUInt16(data,0) >= n ||
                BitConverter.ToUInt16(data,2) >= n || BitConverter.ToInt32(data,4) != 40 ||
                BitConverter.ToInt32(data,12) != 2*n || BitConverter.ToUInt16(data,16) != 1 ||
                BitConverter.ToUInt16(data,18) != 32 || BitConverter.ToInt32(data,20) != 0 ||
                data.Length != 44+4*n*n+((n+31)/32)*4*n) throw new ArgumentException();
            replacement = CreateIconFromResourceEx(data,(uint)data.Length,false,0x30000,n,n,0);
            if (replacement == IntPtr.Zero) throw new InvalidOperationException();
        }
        public void Save() {
            IntPtr original = Shared;
            if (original == IntPtr.Zero) throw new InvalidOperationException();
            IntPtr copy = CopyImage(original,2,0,0,0);
            if (copy == IntPtr.Zero || copy == original) throw new InvalidOperationException();
            saved = copy;
        }
        public void Apply() {
            applied = SetSystemCursor(replacement,id);
            replacement = IntPtr.Zero; // Windows consumes the handle.
            if (!applied) throw new InvalidOperationException();
        }
        public void Dispose() {
            if (replacement != IntPtr.Zero) DestroyCursor(replacement);
            if (applied) {
                if (!SetSystemCursor(saved,id) && !SystemParametersInfoW(0x0057,0,IntPtr.Zero,0))
                    throw new InvalidOperationException();
            } else if (saved != IntPtr.Zero) DestroyCursor(saved);
        }
    }

    static readonly AutoResetEvent changed = new AutoResetEvent(false);
    static volatile bool keep, stop, enabled;
    static void ReadCommands() {
        try {
            string cmd;
            while ((cmd = Console.ReadLine()) != null) {
                if (cmd == "keep") {
                    keep = true;
                    Console.WriteLine("active");
                } else if (cmd == "trail" || cmd == "plain") enabled = cmd == "trail";
                else break;
                changed.Set();
            }
        } catch {} finally { stop = true; changed.Set(); }
    }

    static void Run(bool check) {
        uint owner = uint.Parse(Console.ReadLine());
        using (Pointer arrow = new Pointer(Arrow))
        using (Pointer hand = new Pointer(Hand)) {
            string tail = Console.ReadLine();
            byte[] texture = tail == "dot" ? null : Convert.FromBase64String(tail);
            if (texture != null && texture.Length != 64*64*4) throw new ArgumentException();
            enabled = Console.ReadLine() == "trail";
            arrow.Save();
            hand.Save();
            if (!check) {
                arrow.Apply();
                hand.Apply();
            }
            Stopwatch clock = Stopwatch.StartNew();
            using (CursorTrail trail = new CursorTrail(owner,arrow.Shared,hand.Shared,arrow.Size,texture)) {
                if (check) trail.Verify();
                Console.WriteLine("trial");
                Thread reader = new Thread(ReadCommands);
                reader.IsBackground = true;
                reader.Start();
                while (!stop) {
                    bool confirmed = keep;
                    int remaining = confirmed ? Timeout.Infinite : 15000-(int)clock.ElapsedMilliseconds;
                    if (!confirmed && remaining <= 0) break;
                    int delay = remaining;
                    if (!check && enabled) {
                        int frame = trail.Tick(clock.ElapsedMilliseconds);
                        delay = remaining == Timeout.Infinite ? frame : Math.Min(remaining,frame);
                    } else trail.Suspend();
                    changed.WaitOne(delay);
                }
            }
        }
    }
    [STAThread]
    static int Main(string[] args) {
        if (args.Length != 1 || (args[0] != "--session" && args[0] != "--check")) return 1;
        try {
            bool check = args[0] == "--check";
            try { SetProcessDpiAwarenessContext((IntPtr)(-4)); } catch (EntryPointNotFoundException) {}
            // A second player must never save the first player's temporary pointers.
            bool first;
            using (Mutex session = new Mutex(false,check ? null : @"Local\osu-wave-cursor-session",out first)) {
                if (!check && !first) return 2;
                Run(check);
            }
            return 0;
        } catch { return 6; }
    }
}
