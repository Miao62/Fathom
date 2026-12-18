using System;
using System.Drawing;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Security.Cryptography;
using System.Text;
using System.Windows.Forms;

[assembly: AssemblyTitle("Fathom")]
[assembly: AssemblyDescription("历史行情与自定义策略回测工作台")]
[assembly: AssemblyProduct("Fathom")]
[assembly: AssemblyVersion("1.6.2.0")]
[assembly: AssemblyFileVersion("1.6.2.0")]

namespace HengCe {
    internal static class Program {
        internal static bool Testing, OnlineTest;
        internal static string Home;
        internal static string Loader;
        internal static int ExitCode = 1;
        internal static readonly UTF8Encoding Utf8 = new UTF8Encoding(false);
        private static readonly Assembly App = Assembly.GetExecutingAssembly();

        [STAThread]
        private static int Main(string[] args) {
            OnlineTest = args.Length == 1 && args[0] == "--online-test";
            Testing = OnlineTest || (args.Length == 1 && args[0] == "--self-test");
            try {
                // Self-tests have an independent profile; they never open the user's saved workspace.
                Home = Testing
                    ? Path.Combine(Environment.CurrentDirectory, "selftest-" + Guid.NewGuid().ToString("N"))
                    : Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "HengCe");
                Directory.CreateDirectory(Home);
                Log("Testing " + App.GetName().Version + " | " + Environment.OSVersion);
                AppDomain.CurrentDomain.AssemblyResolve += ResolveSdk;
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
                Loader = PrepareLoader();
                RunWindow();
            } catch (Exception e) {
                Error(e);
            }
            return ExitCode;
        }

        // Delay JIT compilation of the method referring to the WebView2 form until ResolveSdk is installed.
        [MethodImpl(MethodImplOptions.NoInlining)]
        private static void RunWindow() {
            using (var window = new Workspace()) Application.Run(window);
        }

        private static Assembly ResolveSdk(object sender, ResolveEventArgs e) {
            string id = new AssemblyName(e.Name).Name;
            if (id != "Microsoft.Web.WebView2.Core" && id != "Microsoft.Web.WebView2.WinForms") return null;
            return Assembly.Load(Bytes(id + ".dll"));
        }

        internal static byte[] Bytes(string resource) {
            using (Stream s = App.GetManifestResourceStream(resource))
            using (var buf = new MemoryStream()) {
                if (s == null) throw new InvalidDataException("缺少程序资源 " + resource);
                s.CopyTo(buf);
                return buf.ToArray();
            }
        }

        internal static byte[] Page() {
            using (Stream s = App.GetManifestResourceStream("app.gz"))
            using (var gzip = new GZipStream(s, CompressionMode.Decompress))
            using (var buf = new MemoryStream()) {
                gzip.CopyTo(buf);
                return buf.ToArray();
            }
        }

        private static string Hash(byte[] data) {
            using (var sha = SHA256.Create()) {
                return BitConverter.ToString(sha.ComputeHash(data)).Replace("-", "");
            }
        }

        // Only the unmodified native Microsoft loader needs a filesystem path.
        private static string PrepareLoader() {
            const string name = "WebView2Loader.dll";
            byte[] original = Bytes(name);
            string hash = Hash(original);
            string folder = Path.Combine(Home, "Runtime", hash.Substring(0,16));
            string file = Path.Combine(folder, name);
            Directory.CreateDirectory(folder);
            if (!File.Exists(file)) {
                string tmp = file + "." + Guid.NewGuid().ToString("N") + ".tmp";
                try {
                    File.WriteAllBytes(tmp, original);
                    try { File.Move(tmp, file); }
                    catch (IOException) { if (!File.Exists(file)) throw; }
                } finally {
                    if (File.Exists(tmp)) File.Delete(tmp);
                }
            }
            if (new FileInfo(file).Length != original.Length || Hash(File.ReadAllBytes(file)) != hash)
                throw new InvalidDataException("本机加载组件校验失败，请检查 " + file);
            return folder;
        }

        internal static void Log(string message) {
            if (Testing && Directory.Exists(Home))
                File.AppendAllText(Path.Combine(Home, "report.txt"), message + Environment.NewLine, Utf8);
        }

        internal static void Error(Exception e) {
            ExitCode = 1;
            if (Testing) {
                try { Log("FAIL " + e); } catch (IOException) {}
                return;
            }
            MessageBox.Show("Fathom 未能正常运行。\n\n" + e.GetBaseException().Message +
                "\n\n如缺少 Microsoft Edge WebView2 运行时，请从 Microsoft 官方网站安装 x64 版后重试。" +
                "\nhttps://developer.microsoft.com/microsoft-edge/webview2/",
                "Fathom", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }
}
