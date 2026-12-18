using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace HengCe {
    internal sealed partial class Workspace : Form {
        // This origin is served in memory. No server, socket, localhost file, or external script is used.
        private const string Address = "https://hengce.localhost/index.html";
        private readonly WebView2 web = new WebView2();
        private readonly Label waiting = new Label();
        private readonly byte[] page = Program.Page();
        private CoreWebView2 core;
        private CoreWebView2Environment runtime;
        private bool ready, checking, closing, busy;
        private readonly Timer deadline = new Timer();

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr handle, int attribute, ref int value, int size);

        private void ApplyTheme(bool dark) {
            BackColor = dark ? Color.FromArgb(14,19,25) : Color.FromArgb(244,242,236);
            web.DefaultBackgroundColor = BackColor;
            waiting.ForeColor = dark ? Color.FromArgb(82,186,156) : Color.FromArgb(14,111,96);
            if (IsHandleCreated) ApplyCaption(this, dark);
        }

        private static void ApplyCaption(Form window, bool dark) {
            // Older Windows versions can ignore the optional caption color.
            try {
                int value = dark ? 1 : 0;
                DwmSetWindowAttribute(window.Handle, 20, ref value, sizeof(int));
                if (!SystemInformation.HighContrast) {
                    // Match the very top of the WebView's ambient layer on Windows 11.
                    int caption = ColorTranslator.ToWin32(dark ? Color.FromArgb(17,31,36) : Color.FromArgb(230,233,224));
                    int text = ColorTranslator.ToWin32(dark ? Color.FromArgb(239,238,232) : Color.FromArgb(36,43,46));
                    DwmSetWindowAttribute(window.Handle, 35, ref caption, sizeof(int));
                    DwmSetWindowAttribute(window.Handle, 36, ref text, sizeof(int));
                }
            } catch (DllNotFoundException) { } catch (EntryPointNotFoundException) { }
        }

        internal Workspace() {
            Text = "Fathom  ·  策略回测工作台";
            Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            ApplyTheme(true);
            HandleCreated += delegate { ApplyTheme(true); };
            StartPosition = FormStartPosition.CenterScreen;
            AutoScaleMode = AutoScaleMode.None;
            Rectangle screen = Screen.PrimaryScreen.WorkingArea;
            float scale;
            using (var graphics = Graphics.FromHwnd(IntPtr.Zero)) scale = graphics.DpiX / 96f;
            MinimumSize = new Size(Math.Min((int)(840*scale),screen.Width), Math.Min((int)(585*scale),screen.Height));
            Size = new Size(Math.Min((int)(1500*scale), screen.Width), Math.Min((int)(1000*scale), screen.Height));
            if (Program.Testing) {
                ClientSize = new Size((int)(1440*scale), (int)(942*scale));
                Opacity = 0;
                ShowInTaskbar = false;
            } else if (screen.Width < 1500*scale || screen.Height < 1000*scale) {
                WindowState = FormWindowState.Maximized;
            }
            web.Dock = DockStyle.Fill;
            waiting.Dock = DockStyle.Fill;
            waiting.Font = new Font("Microsoft YaHei UI", 13, FontStyle.Regular);
            waiting.TextAlign = ContentAlignment.MiddleCenter;
            waiting.Text = "Fathom\r\n\r\n正在载入本地行情…";
            Controls.Add(web);
            Controls.Add(waiting);
            waiting.BringToFront();
            Shown += Initialize;
            FormClosing += ConfirmExit;
            FormClosed += delegate { deadline.Stop(); deadline.Dispose(); };
        }

        private async void Initialize(object sender, EventArgs args) {
            try {
                deadline.Interval = Program.OnlineTest ? 145000 : 60000;
                deadline.Tick += delegate { Fail(new TimeoutException("载入本地工作台超时，请重新打开。")); };
                deadline.Start();
                CoreWebView2Environment.SetLoaderDllFolderPath(Program.Loader);
                runtime = await CoreWebView2Environment.CreateAsync(null, Path.Combine(Program.Home, "Profile"));
                if (IsDisposed) return;
                await web.EnsureCoreWebView2Async(runtime);
                if (IsDisposed) return;
                core = web.CoreWebView2;
                Program.Log("WebView2 " + runtime.BrowserVersionString);
                var settings = core.Settings;
                settings.AreBrowserAcceleratorKeysEnabled = false;
                settings.IsStatusBarEnabled = false;
                settings.AreDevToolsEnabled = false;
                settings.IsZoomControlEnabled = false;
                settings.IsSwipeNavigationEnabled = false;
                settings.IsPasswordAutosaveEnabled = false;
                settings.IsGeneralAutofillEnabled = false;
                settings.AreHostObjectsAllowed = false;
                settings.IsWebMessageEnabled = true;
                core.AddWebResourceRequestedFilter("*", CoreWebView2WebResourceContext.All);
                core.WebResourceRequested += Serve;
                core.NavigationStarting += delegate(object s, CoreWebView2NavigationStartingEventArgs e) {
                    if (e.Uri != Address) e.Cancel = true;
                };
                core.NewWindowRequested += OpenSource;
                core.PermissionRequested += delegate(object s, CoreWebView2PermissionRequestedEventArgs e) {
                    e.State = CoreWebView2PermissionState.Deny;
                };
                core.DownloadStarting += delegate(object s, CoreWebView2DownloadStartingEventArgs e) {
                    e.Cancel = true;
                };
                core.WebMessageReceived += OnMessage;
                core.NavigationCompleted += Loaded;
                core.ProcessFailed += delegate(object s, CoreWebView2ProcessFailedEventArgs e) {
                    if (e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited ||
                        e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) {
                        Fail(new InvalidOperationException("工作台进程退出，请重新打开程序。"));
                    }
                };
                if(Program.Testing) await core.AddScriptToExecuteOnDocumentCreatedAsync(
                    "window.__hcTesting='" + (Program.OnlineTest ? "online" : "offline") + "';");
                core.Navigate(Address);
            } catch (Exception e) { Fail(e); }
        }

        private void Serve(object sender, CoreWebView2WebResourceRequestedEventArgs e) {
            if (e.Request.Uri == Address && e.Request.Method == "GET" &&
                e.ResourceContext == CoreWebView2WebResourceContext.Document) {
                e.Response = runtime.CreateWebResourceResponse(new MemoryStream(page, false), 200, "OK",
                    "Content-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nX-Content-Type-Options: nosniff");
            } else {
                e.Response = runtime.CreateWebResourceResponse(new MemoryStream(new byte[0]), 403, "Blocked",
                    "Content-Type: text/plain\r\nCache-Control: no-store");
            }
        }

        private void OpenSource(object sender, CoreWebView2NewWindowRequestedEventArgs e) {
            e.Handled = true;
            if (!e.IsUserInitiated || Program.Testing) return;
            string url = e.Uri;
            switch (url) {
                case "https://finance.yahoo.com/quote/VOO/history/":
                case "https://finance.yahoo.com/quote/QQQ/history/":
                case "https://finance.yahoo.com/quote/BTC-USD/history/":
                case "https://www.cboe.com/tradable_products/vix/vix_historical_data/":
                    BeginInvoke(new Action(delegate {
                        try { Process.Start(new ProcessStartInfo(url) { UseShellExecute = true }); }
                        catch (Exception) { Notify("无法用默认浏览器打开行情来源。"); }
                    }));
                    break;
            }
        }

        private async void Loaded(object sender, CoreWebView2NavigationCompletedEventArgs args) {
            if (closing || IsDisposed) return;
            try {
                if (!args.IsSuccess) throw new InvalidOperationException("载入工作台失败 " + args.WebErrorStatus);
                await Task.Delay(80);
                if (closing || IsDisposed) return;
                for(int i=0;i<100;i++){
                    if(await core.ExecuteScriptAsync("!!(window.hengceReady || window.hengceError)")=="true") break;
                    await Task.Delay(80);
                    if(closing || IsDisposed) return;
                }
                string ok = await core.ExecuteScriptAsync(
                    "!!(window.hengceUnsaved && document.querySelector('#plot[data-kind=price]') && document.querySelector('#table tbody tr'))");
                if (ok != "true") {
                    string detail = await core.ExecuteScriptAsync("document.querySelector('#dirty')?.innerText || '应用启动失败'");
                    throw new InvalidOperationException("数据或图表未成功初始化 " + detail);
                }
                waiting.Visible = false;
                web.Focus();
                ready = true;
                if (Program.Testing) await RunChecks();
                else {
                    deadline.Stop();
                    Program.ExitCode = 0;
                }
            } catch (Exception ex) { Fail(ex); }
        }

        private async void ConfirmExit(object sender, FormClosingEventArgs e) {
            if (!ready || closing || Program.Testing || e.CloseReason != CloseReason.UserClosing) return;
            e.Cancel = true;
            if (checking || busy) return;
            checking = true;
            try {
                await Task.Yield();
                string unsaved = await core.ExecuteScriptAsync("Boolean(window.hengceUnsaved && window.hengceUnsaved())");
                if (IsDisposed) return;
                if (unsaved == "true" && MessageBox.Show(this, "仍有未提交的设置、规则或研究任务。退出会丢弃未保存的修改和进度。需要保留计算时请先暂停并保存进度。确定退出？",
                    "Fathom", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes) return;
            } catch (Exception) {
                if (IsDisposed) return;
            } finally { checking = false; }
            closing = true;
            Close();
        }

        private void Fail(Exception e) {
            if (IsDisposed || closing) return;
            closing = true;
            deadline.Stop();
            BeginInvoke(new Action(delegate { Program.Error(e); Close(); }));
        }

        private void Notify(string s) {
            if (!closing && !IsDisposed) core.PostWebMessageAsString(s);
        }

        private static bool IsValidExport(string name) {
            if (name.Length > 135 || (!name.StartsWith("Fathom_", StringComparison.Ordinal) && !name.StartsWith("衡策_", StringComparison.Ordinal)) ||
                name.IndexOfAny(Path.GetInvalidFileNameChars()) >= 0 || Path.GetFileName(name) != name) return false;
            string ext = Path.GetExtension(name);
            return ext == ".json" || ext == ".csv";
        }

        private void OnMessage(object sender, CoreWebView2WebMessageReceivedEventArgs e) {
            if (e.Source != Address || closing) return;
            string message;
            try { message = e.TryGetWebMessageAsString(); } catch (ArgumentException) { return; }
            if (String.IsNullOrEmpty(message)) return;
            if (message == "theme:dark" || message == "theme:light") {
                ApplyTheme(message == "theme:dark");
                return;
            }
            if (message == "market:full" || message == "market:quick") {
                Synchronize(message == "market:full");
                return;
            }
            if (busy) return;
            if (message == "licenses") {
                if (!Program.Testing) BeginInvoke(new Action(ShowNotices));
                return;
            }
            if (message.Length > 32000000 || !message.StartsWith("save:",StringComparison.Ordinal)) return;
            int split = message.IndexOf('\n');
            if (split < 6 || split > 140) return;
            string name = message.Substring(5, split-5);
            if (!IsValidExport(name)) return;
            string content = message.Substring(split+1);
            busy = true;
            // Dialogs are created after the WebView2 callback has returned.
            BeginInvoke(new Action(delegate {
                try { Save(name, content); }
                catch (Exception ex) {
                    if (Program.Testing) Fail(ex);
                    else MessageBox.Show(this, "文件未保存。\n" + ex.Message, "保存与导出", MessageBoxButtons.OK, MessageBoxIcon.Warning);
                } finally { busy = false; }
            }));
        }

        private void Save(string name, string content) {
            string ext = Path.GetExtension(name);
            string target;
            if (Program.Testing) {
                target = Path.Combine(Program.Home, "output" + ext);
            } else {
                using (var save = new SaveFileDialog()) {
                    save.Title = ext==".json" ? "保存回测方案" : "导出回测数据";
                    save.Filter = ext==".json" ? "回测方案 (*.json)|*.json" : "CSV 表格 (*.csv)|*.csv";
                    save.DefaultExt = ext.Substring(1);
                    save.FileName = name;
                    save.AddExtension = save.RestoreDirectory = save.OverwritePrompt = true;
                    if (save.ShowDialog(this) != DialogResult.OK) return;
                    target = save.FileName;
                    if (!String.Equals(Path.GetExtension(target), ext, StringComparison.OrdinalIgnoreCase))
                        throw new ArgumentException("文件扩展名应为 " + ext);
                }
            }
            string tmp = Path.Combine(Path.GetDirectoryName(target), ".hengce-" + Guid.NewGuid().ToString("N") + ".tmp");
            try {
                File.WriteAllText(tmp, content, Program.Utf8);
                if (File.Exists(target)) File.Replace(tmp, target, null);
                else File.Move(tmp, target);
            } finally { if (File.Exists(tmp)) File.Delete(tmp); }
            Notify("已保存 " + Path.GetFileName(target));
        }

        private void ShowNotices() {
            using (var dialog = new Form()) {
                dialog.Text = "Microsoft.Web.WebView2 1.0.4402.50  ·  许可和声明";
                dialog.StartPosition = FormStartPosition.CenterParent;
                dialog.Size = new Size(Math.Min(810, Width), Math.Min(600, Height));
                dialog.ShowInTaskbar = false;
                dialog.Icon = Icon;
                bool dark = BackColor.GetBrightness() < .5f;
                dialog.BackColor = SystemInformation.HighContrast ? SystemColors.Window : BackColor;
                dialog.ForeColor = SystemInformation.HighContrast ? SystemColors.WindowText :
                    (dark ? Color.FromArgb(239,238,232) : Color.FromArgb(36,43,46));
                dialog.HandleCreated += delegate { ApplyCaption(dialog, dark); };
                var notice = new TextBox {
                    Multiline = true, ReadOnly = true, Dock = DockStyle.Fill, ScrollBars = ScrollBars.Vertical,
                    Font = new Font("Consolas",10), BackColor = dialog.BackColor, ForeColor = dialog.ForeColor,
                    BorderStyle = BorderStyle.None
                };
                notice.Text = (Encoding.UTF8.GetString(Program.Bytes("LICENSE.txt")) + "\n\n" +
                    Encoding.UTF8.GetString(Program.Bytes("NOTICE.txt"))).Replace("\r\n","\n").Replace("\n","\r\n");
                notice.Select(0,0);
                dialog.Padding = new Padding(16);
                dialog.Controls.Add(notice);
                dialog.ShowDialog(this);
            }
        }
    }
}
