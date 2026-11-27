using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Reflection;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

namespace CourseAppSetup
{
    /// <summary>
    /// 安装程序：把同目录 app-data 复制到目标目录，创建快捷方式与卸载项。
    /// 支持交互式向导与静默安装（/S /D=&lt;path&gt;）、卸载（--uninstall）。
    /// </summary>
    internal static class Program
    {
        private const string AppName = "CourseApp";
        internal const string DisplayName = "复分析形式化互动教材";
        private const string Version = "1.6.1";
        private const string Publisher = "Physical Mathematics with Lean";
        private const string UninstallKey =
            @"Software\Microsoft\Windows\CurrentVersion\Uninstall\CourseApp";

        private static string LogFile;

        private static string SourceDataDir;
        private static string DefaultTarget;

        /// <summary>程序入口：解析参数并分派安装或卸载。</summary>
        [STAThread]
        private static void Main(string[] args)
        {
            bool silent = false;
            bool uninstall = false;
            bool noConsole = false;
            string target = null;

            foreach (string a in args)
            {
                if (a.Equals("/S", StringComparison.OrdinalIgnoreCase)) silent = true;
                else if (a.Equals("--uninstall", StringComparison.OrdinalIgnoreCase)) uninstall = true;
                else if (a.Equals("--no-console", StringComparison.OrdinalIgnoreCase)) noConsole = true;
                else if (a.StartsWith("/D=", StringComparison.OrdinalIgnoreCase))
                    target = a.Substring(3).Trim('"');
            }

            string exeDir = Path.GetDirectoryName(Assembly.GetExecutingAssembly().Location);
            LogFile = Path.Combine(exeDir, "CourseApp-Setup.log");
            SourceDataDir = Path.Combine(exeDir, "app-data");
            DefaultTarget = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                AppName);

            // 附加控制台窗口，使进度在无 GUI（或 GUI 被安全策略拦截）时仍可见。
            if (!noConsole)
            {
                AttachConsole();
            }

            Console.WriteLine("=== CourseApp 安装程序 ===");
            Console.WriteLine("源数据目录: " + SourceDataDir);
            Console.WriteLine("日志文件  : " + LogFile);

            Log("=== CourseApp-Setup 启动 ===");
            Log("参数: silent=" + silent + " uninstall=" + uninstall + " target=" + (target ?? "(默认)"));
            Log("源数据目录: " + SourceDataDir);

            try
            {
                if (uninstall)
                {
                    RunUninstall(silent, target);
                    return;
                }
                RunInstall(silent, target);
            }
            catch (Exception ex)
            {
                Log("致命错误: " + ex);
                Console.WriteLine("[错误] " + ex.Message);
                if (!silent)
                {
                    try
                    {
                        MessageBox.Show(ex.Message, DisplayName + " 安装失败",
                            MessageBoxButtons.OK, MessageBoxIcon.Error);
                    }
                    catch (Exception ex2)
                    {
                        Log("错误对话框显示失败（环境限制）: " + ex2.Message);
                    }
                }
                Environment.Exit(1);
            }
        }

        [System.Runtime.InteropServices.DllImport("kernel32.dll")]
        private static extern bool AttachConsole(uint dwProcessId);

        [System.Runtime.InteropServices.DllImport("kernel32.dll")]
        private static extern bool AllocConsole();

        /// <summary>附加或新建控制台窗口，使安装进度可见。</summary>
        private static void AttachConsole()
        {
            try
            {
                // 优先附加父进程控制台（从命令行启动时）；否则新建控制台窗口（双击启动时）。
                if (!AttachConsole(0xFFFFFFFF))
                {
                    AllocConsole();
                }
                var stdout = new System.IO.StreamWriter(Console.OpenStandardOutput())
                {
                    AutoFlush = true,
                };
                Console.SetOut(stdout);
            }
            catch (Exception ex)
            {
                Log("控制台附加失败（环境限制）: " + ex.Message);
            }
        }

        /// <summary>执行安装流程。</summary>
        private static void RunInstall(bool silent, string target)
        {
            if (!Directory.Exists(SourceDataDir))
            {
                throw new DirectoryNotFoundException(
                    "未找到应用数据目录 app-data，安装包可能不完整：" + SourceDataDir);
            }
            if (string.IsNullOrEmpty(target)) target = DefaultTarget;

            if (silent)
            {
                // 静默模式：把进度按 5% 粒度写入日志，便于自动化观察与排障。
                var consoleProgress = new SilentProgressReporter();
                InstallCore(target, consoleProgress);
                Environment.Exit(0);
            }

            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            using (var wizard = new SetupWizard(target))
            {
                Application.Run(wizard);
            }
        }

        /// <summary>执行卸载流程。</summary>
        private static void RunUninstall(bool silent, string target)
        {
            string installDir = target;
            if (string.IsNullOrEmpty(installDir))
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(UninstallKey))
                {
                    if (key != null)
                        installDir = key.GetValue("InstallLocation") as string;
                }
            }
            if (string.IsNullOrEmpty(installDir) || !Directory.Exists(installDir))
            {
                Log("卸载：未找到安装目录，无需卸载");
                if (!silent)
                    MessageBox.Show("未找到安装信息，应用可能未安装。", DisplayName,
                        MessageBoxButtons.OK, MessageBoxIcon.Information);
                Environment.Exit(0);
            }

            if (!silent)
            {
                DialogResult r = MessageBox.Show(
                    "确定要卸载《" + DisplayName + "》吗？\n\n安装目录：" + installDir +
                    "\n\n学习数据不会删除：payload\\user-data 将在卸载前自动保留至\n" +
                    KeepRootHint() + " 下的 uninstall-kept-<时间戳> 目录。",
                    "确认卸载", MessageBoxButtons.YesNo, MessageBoxIcon.Question);
                if (r != DialogResult.Yes) Environment.Exit(0);
            }

            // 先终止残留进程，释放文件占用（否则删除会失败）。
            KillRunningApp(installDir);

            bool removed;
            if (silent)
            {
                Log("卸载：删除目录 " + installDir);
                var silentProgress = new SilentProgressReporter();
                removed = UninstallCore(installDir, silentProgress);
            }
            else
            {
                // 交互式卸载：显示带进度条与速度/剩余时间的卸载向导。
                UninstallResult result = new UninstallResult();
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);
                using (var wizard = new UninstallWizard(installDir, result))
                {
                    Application.Run(wizard);
                }
                removed = result.Removed;
            }

            if (!removed)
            {
                Log("卸载：目录未能完全删除（文件被占用或受终端防护保护）");
            }

            RemoveShortcuts();
            try
            {
                Registry.CurrentUser.DeleteSubKeyTree(UninstallKey, false);
                Log("卸载：已移除注册表项");
            }
            catch (Exception ex) { Log("移除注册表项失败: " + ex.Message); }

            Log("卸载完成");
            string keptNote = string.IsNullOrEmpty(LastKeptUserDataPath)
                ? ""
                : "\n学习数据已保留至：" + LastKeptUserDataPath;
            Console.WriteLine("");
            Console.WriteLine(removed ? "=== 卸载成功 ===" : "=== 卸载完成（部分文件因占用未删除）===");
            if (!string.IsNullOrEmpty(keptNote)) Console.WriteLine(keptNote.TrimStart('\n'));
            if (!silent)
            {
                if (removed)
                {
                    MessageBox.Show("卸载完成。" + keptNote, DisplayName, MessageBoxButtons.OK, MessageBoxIcon.Information);
                }
                else
                {
                    MessageBox.Show(
                        "卸载已完成，但部分文件因被占用或受终端防护保护未能删除：\n" + installDir +
                        "\n\n请重启系统后手工删除该目录。" + keptNote,
                        DisplayName, MessageBoxButtons.OK, MessageBoxIcon.Warning);
                }
            }
            Environment.Exit(0);
        }


        /// <summary>卸载核心：带按字节进度地删除安装目录（供卸载向导在工作线程调用）。</summary>
        internal static bool UninstallCore(string installDir, IProgressReporter progress)
        {
            // 学习数据保留（v1.6.1 / REL-4）：payload\user-data 在删除前整体迁出到
            // %APPDATA%\PhysicalMathCourse\uninstall-kept-<时间戳>；迁移失败时退化为
            // 就地保留（删除阶段跳过该子树）。两种情况都不再误删学习记录。
            if (progress != null) progress.Report(0, 1, "", "正在保留学习数据");
            bool keepInPlace;   // 注：系统 csc（C# 5）不支持内联 out 声明，需先声明
            string keptPath = PreserveUserData(installDir, out keepInPlace);
            if (keepInPlace) keptPath = Path.Combine(installDir, "payload", "user-data");
            LastKeptUserDataPath = keptPath;
            if (!string.IsNullOrEmpty(keptPath)) Log("卸载：学习数据保留位置 = " + keptPath);

            if (progress != null) progress.Report(0, 1, "", "正在统计待删除文件");

            // 预扫描文件数/字节数，供进度按数据量推进。
            string[] files;
            try
            {
                files = Directory.GetFiles(installDir, "*", SearchOption.AllDirectories);
            }
            catch (Exception ex)
            {
                Log("卸载：枚举文件失败 —— " + ex.Message);
                files = new string[0];
            }
            long totalBytes = 0;
            foreach (string f in files)
            {
                try { totalBytes += new FileInfo(f).Length; } catch { /* 忽略 */ }
            }
            Log("卸载：待删除 " + files.Length + " 文件 / " + totalBytes + " 字节");

            long doneBytes = 0;
            int failed = 0;
            if (progress != null) progress.Report(0, totalBytes, "", "正在删除文件");
            // 逐文件删除（可上报进度且单文件失败不中断）。
            foreach (string f in files)
            {
                // 就地保留退化路径：跳过学习数据子树
                if (keepInPlace && IsUnderUserData(f, installDir))
                {
                    continue;
                }
                long size = 0;
                try { size = new FileInfo(f).Length; } catch { /* 忽略 */ }
                try
                {
                    if ((new FileInfo(f).Attributes & FileAttributes.ReadOnly) != 0)
                    {
                        File.SetAttributes(f, FileAttributes.Normal);
                    }
                    File.Delete(f);
                }
                catch (Exception ex)
                {
                    failed++;
                    Log("卸载：删除文件失败 " + f + " —— " + ex.Message);
                }
                doneBytes += size;
                if (progress != null) progress.Report(doneBytes, totalBytes, f.Substring(installDir.Length).TrimStart('\\'), "正在删除文件");
            }

            // 删除空目录（自底向上）。
            if (progress != null) progress.Report(totalBytes, totalBytes, "", "正在清理目录");
            try
            {
                foreach (string d in Directory.GetDirectories(installDir, "*", SearchOption.AllDirectories))
                {
                    // 就地保留退化路径：不删学习数据子树内的目录
                    if (keepInPlace && IsUnderUserData(d, installDir)) continue;
                    try { Directory.Delete(d, false); } catch { /* 非空或占用，忽略 */ }
                }
                if (!keepInPlace)
                {
                    Directory.Delete(installDir, true);
                }
                else
                {
                    // 就地保留：只删安装目录下已清空的其余部分（user-data 子树留在原地）
                    try { Directory.Delete(installDir, false); } catch { /* 非空（含 user-data），忽略 */ }
                }
            }
            catch (Exception ex) { Log("卸载：清理目录失败 —— " + ex.Message); }

            bool removed = !Directory.Exists(installDir);
            Log("卸载：完成（失败文件 " + failed + " 个，目录已删除=" + removed +
                (string.IsNullOrEmpty(keptPath) ? "" : "，学习数据保留于 " + keptPath) + "）");
            return removed;
        }

        /// <summary>最近一次卸载保留学习数据的落位（供完成提示展示；null/空 = 无数据可保留）。</summary>
        internal static string LastKeptUserDataPath;

        /// <summary>学习数据保留根的提示文本（确认对话框用）。</summary>
        private static string KeepRootHint()
        {
            return Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData),
                "PhysicalMathCourse");
        }

        /// <summary>判断路径是否位于安装目录的 payload\user-data 子树内。</summary>
        private static bool IsUnderUserData(string fullPath, string installDir)
        {
            string userDataRoot = Path.Combine(installDir, "payload", "user-data");
            string norm = fullPath.TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar);
            return norm.StartsWith(userDataRoot, StringComparison.OrdinalIgnoreCase);
        }

        /// <summary>
        /// 卸载前保留学习数据：把 payload\user-data 整体迁出到
        /// %APPDATA%\PhysicalMathCourse\uninstall-kept-<时间戳>。
        /// 返回保留位置；无可保留内容返回 null；迁移彻底失败时 keepInPlace=true（就地保留）。
        /// </summary>
        internal static string PreserveUserData(string installDir, out bool keepInPlace)
        {
            keepInPlace = false;
            try
            {
                string userData = Path.Combine(installDir, "payload", "user-data");
                if (!Directory.Exists(userData)) return null;
                bool hasContent = Directory.GetFiles(userData, "*", SearchOption.AllDirectories).Length > 0
                    || Directory.GetDirectories(userData, "*", SearchOption.AllDirectories).Length > 0;
                if (!hasContent)
                {
                    Log("卸载：payload\\user-data 为空，无需保留");
                    return null;
                }
                string kept = Path.Combine(
                    KeepRootHint(),
                    "uninstall-kept-" + DateTime.Now.ToString("yyyyMMdd-HHmmss"));
                Directory.CreateDirectory(Path.GetDirectoryName(kept));
                try
                {
                    Directory.Move(userData, kept);
                }
                catch (Exception moveEx)
                {
                    // 跨卷/占用等场景：退化为复制 + 删源
                    Log("卸载：Directory.Move 失败，退化为复制 —— " + moveEx.Message);
                    CopyDirectory(userData, kept);
                    try { Directory.Delete(userData, true); }
                    catch (Exception delEx)
                    {
                        Log("卸载：复制后删除源失败，改就地保留 —— " + delEx.Message);
                        keepInPlace = true;
                        return null;
                    }
                }
                Log("卸载：学习数据已保留至 " + kept);
                return kept;
            }
            catch (Exception ex)
            {
                Log("卸载：保留学习数据失败（改就地保留 payload\\user-data）—— " + ex.Message);
                keepInPlace = true;
                return null;
            }
        }

        /// <summary>递归复制目录（跨卷迁移的回退实现）。</summary>
        private static void CopyDirectory(string src, string dst)
        {
            Directory.CreateDirectory(dst);
            foreach (string f in Directory.GetFiles(src))
            {
                File.Copy(f, Path.Combine(dst, Path.GetFileName(f)), true);
            }
            foreach (string d in Directory.GetDirectories(src))
            {
                CopyDirectory(d, Path.Combine(dst, Path.GetFileName(d)));
            }
        }

        /// <summary>核心安装：预检 → 复制文件 + 建快捷方式 + 写注册表 + 生成卸载程序。</summary>
        internal static void InstallCore(string target, IProgressReporter progress)
        {
            Log("安装目标: " + target);

            // 预检 1：若目标已存在应用，先终止残留进程（否则文件被占用致覆盖失败）。
            KillRunningApp(target);

            // 预检 2：目标目录可写性（不存在则试建；已存在则试写探针文件）。
            EnsureWritable(target);

            Directory.CreateDirectory(target);

            // 先创建全部目录（含空目录）：git 仓库依赖 .git/refs 等空目录，仅复制文件会致 git 无法识别仓库。
            string[] dirs = Directory.GetDirectories(SourceDataDir, "*", SearchOption.AllDirectories);
            if (progress != null) progress.Report(0, 1, "", "正在创建目录结构");
            for (int i = 0; i < dirs.Length; i++)
            {
                string relDir = dirs[i].Substring(SourceDataDir.Length).TrimStart('\\');
                Directory.CreateDirectory(Path.Combine(target, relDir));
                if (progress != null && (i % 64 == 0 || i == dirs.Length - 1))
                {
                    progress.Report(i + 1, dirs.Length, relDir, "正在创建目录结构");
                }
            }
            Log("待创建目录数: " + dirs.Length);

            string[] files = Directory.GetFiles(SourceDataDir, "*", SearchOption.AllDirectories);
            Log("待复制文件数: " + files.Length);

            // 预扫描总字节数，使进度按真实数据量推进（文件个数与实际耗时不符）。
            long totalBytes = 0;
            foreach (string f in files)
            {
                try { totalBytes += new FileInfo(f).Length; } catch { /* 忽略统计失败 */ }
            }
            Log("待复制总字节数: " + totalBytes + "（约 " + (totalBytes / 1048576) + " MB）");

            var skipped = new System.Collections.Generic.List<string>();
            int copied = 0;
            long doneBytes = 0;

            if (progress != null) progress.Report(0, totalBytes, "", "正在复制文件");

            for (int i = 0; i < files.Length; i++)
            {
                string rel = files[i].Substring(SourceDataDir.Length).TrimStart('\\');
                string dest = Path.Combine(target, rel);
                long fileBytes = 0;
                try { fileBytes = new FileInfo(files[i]).Length; } catch { /* 忽略 */ }

                // 数据目录豁免（v1.6.1 / REL-4）：payload\user-data 是学习数据落位目录。
                // 覆盖安装/升级时**永远复制**，不做「同长度即跳过」判定 —— 否则发行载荷内
                // user-data 的占位文件会与既有学习记录同长度而被跳过，或用户数据未被刷新。
                bool isUserDataPath = rel.StartsWith("payload\\user-data", StringComparison.OrdinalIgnoreCase);

                try
                {
                    string destDir = Path.GetDirectoryName(dest);
                    if (!Directory.Exists(destDir)) Directory.CreateDirectory(destDir);

                    FileInfo srcInfo = new FileInfo(files[i]);
                    if (File.Exists(dest) && !isUserDataPath)
                    {
                        FileInfo dstInfo = new FileInfo(dest);
                        if (dstInfo.Length == srcInfo.Length)
                        {
                            doneBytes += fileBytes;
                            if (progress != null) progress.Report(doneBytes, totalBytes, rel, "正在复制文件");
                            continue;
                        }
                        // 清除只读属性（解压/前次安装可能遗留），否则覆盖会失败。
                        if ((dstInfo.Attributes & FileAttributes.ReadOnly) != 0)
                        {
                            dstInfo.Attributes &= ~FileAttributes.ReadOnly;
                        }
                    }

                    CopyWithRetry(files[i], dest, 3);
                    copied++;
                }
                catch (Exception ex)
                {
                    // 单个文件失败不中断整体安装（记录并在结束时报汇总）。
                    Log("复制失败（已跳过）: " + rel + " —— " + ex.Message);
                    skipped.Add(rel);
                }
                doneBytes += fileBytes;
                if (progress != null) progress.Report(doneBytes, totalBytes, rel, "正在复制文件");
            }

            Log("复制完成：成功 " + copied + " / 跳过 " + skipped.Count);

            if (skipped.Count > 0)
            {
                string summaryPath = Path.Combine(target, "install-skipped.txt");
                var sb = new System.Text.StringBuilder();
                sb.AppendLine("以下文件因占用/权限被跳过（共 " + skipped.Count + " 个）：");
                sb.AppendLine("处置建议：关闭正在运行的 CourseApp，然后重新运行安装程序；");
                sb.AppendLine("如仍失败，请重启系统后安装，或联系 IT 将安装目录加入终端防护白名单。");
                sb.AppendLine();
                foreach (string s in skipped) sb.AppendLine(s);
                File.WriteAllText(summaryPath, sb.ToString(), System.Text.Encoding.UTF8);
                Log("跳过清单已写入: " + summaryPath);
            }

            string appExe = Path.Combine(target, "CourseApp.exe");
            if (!File.Exists(appExe))
            {
                throw new InvalidOperationException(
                    "关键文件 CourseApp.exe 未能写入（可能被占用或权限不足）。请关闭正在运行的应用后重试。");
            }

            CreateShortcuts(appExe, target);
            WriteUninstallRegistry(target, appExe);
            CreateUninstaller(target);

            Log("安装完成: " + target);
            Console.WriteLine("");
            Console.WriteLine("=== 安装成功 ===");
            Console.WriteLine("安装位置: " + target);
            Console.WriteLine("可从桌面或开始菜单快捷方式启动。");
        }

        /// <summary>终止安装在目标目录下的残留应用进程，释放文件占用。</summary>
        private static void KillRunningApp(string target)
        {
            try
            {
                string exePath = Path.Combine(target, "CourseApp.exe");
                string exeName = Path.GetFileNameWithoutExtension(exePath);
                System.Diagnostics.Process[] procs =
                    System.Diagnostics.Process.GetProcessesByName(exeName);
                int killed = 0;
                foreach (System.Diagnostics.Process p in procs)
                {
                    try
                    {
                        p.Kill();
                        p.WaitForExit(5000);
                        killed++;
                    }
                    catch (Exception ex) { Log("终止进程失败 pid=" + p.Id + ": " + ex.Message); }
                }
                if (killed > 0)
                {
                    Log("已终止残留进程数: " + killed);
                    System.Threading.Thread.Sleep(1500);
                }
            }
            catch (Exception ex)
            {
                Log("进程清理阶段异常: " + ex.Message);
            }
        }

        /// <summary>确保目标目录可写（不存在则创建，存在则试写探针）。</summary>
        private static void EnsureWritable(string target)
        {
            if (!Directory.Exists(target))
            {
                Directory.CreateDirectory(target);
            }
            string probe = Path.Combine(target, ".write-probe-" + Environment.TickCount);
            try
            {
                File.WriteAllText(probe, "probe");
            }
            catch (Exception ex)
            {
                throw new UnauthorizedAccessException(
                    "目标目录不可写：" + target + "\n"
                    + "请改用默认位置（%LOCALAPPDATA%\\CourseApp），或以管理员身份运行安装程序，"
                    + "或将安装目录加入终端防护白名单。\n原始错误：" + ex.Message);
            }
            finally
            {
                try { if (File.Exists(probe)) File.Delete(probe); } catch { /* 忽略 */ }
            }
        }

        /// <summary>带重试的目录删除；返回是否完全删除。</summary>
        private static bool TryDeleteDirectory(string dir, int attempts)
        {
            for (int i = 0; i < attempts; i++)
            {
                try
                {
                    Directory.Delete(dir, true);
                    return !Directory.Exists(dir);
                }
                catch (Exception ex)
                {
                    Log("删除目录第 " + (i + 1) + " 次失败: " + ex.Message);
                    if (i < attempts - 1) System.Threading.Thread.Sleep(800 * (i + 1));
                }
            }
            return !Directory.Exists(dir);
        }

        /// <summary>带重试的文件复制（应对杀软/EDR 短暂锁定）。</summary>
        private static void CopyWithRetry(string src, string dest, int attempts)
        {
            for (int i = 0; i < attempts; i++)
            {
                try
                {
                    File.Copy(src, dest, true);
                    return;
                }
                catch (IOException ex)
                {
                    if (i >= attempts - 1) throw;
                    Log("复制重试（IOException）: " + Path.GetFileName(dest) + " —— " + ex.Message);
                    System.Threading.Thread.Sleep(400 * (i + 1));
                }
                catch (UnauthorizedAccessException ex)
                {
                    if (i >= attempts - 1) throw;
                    Log("复制重试（Access）: " + Path.GetFileName(dest) + " —— " + ex.Message);
                    System.Threading.Thread.Sleep(400 * (i + 1));
                }
            }
        }

        /// <summary>创建桌面与开始菜单快捷方式。</summary>
        private static void CreateShortcuts(string appExe, string installDir)
        {
            string desktop = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                DisplayName + ".lnk");
            string startMenu = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                DisplayName + ".lnk");
            CreateShortcut(desktop, appExe, installDir);
            CreateShortcut(startMenu, appExe, installDir);
            Log("快捷方式: " + desktop + " / " + startMenu);
        }

        /// <summary>经 WScript.Shell COM 创建单个快捷方式。</summary>
        private static void CreateShortcut(string linkPath, string targetPath, string workDir)
        {
            Type shellType = Type.GetTypeFromProgID("WScript.Shell");
            object shell = Activator.CreateInstance(shellType);
            object shortcut = shellType.InvokeMember("CreateShortcut",
                BindingFlags.InvokeMethod, null, shell, new object[] { linkPath });
            Type scType = shortcut.GetType();
            scType.InvokeMember("TargetPath", BindingFlags.SetProperty, null, shortcut,
                new object[] { targetPath });
            scType.InvokeMember("WorkingDirectory", BindingFlags.SetProperty, null, shortcut,
                new object[] { workDir });
            scType.InvokeMember("IconLocation", BindingFlags.SetProperty, null, shortcut,
                new object[] { targetPath + ",0" });
            scType.InvokeMember("Description", BindingFlags.SetProperty, null, shortcut,
                new object[] { DisplayName });
            scType.InvokeMember("Save", BindingFlags.InvokeMethod, null, shortcut, null);
        }

        /// <summary>移除快捷方式。</summary>
        private static void RemoveShortcuts()
        {
            string[] paths = new string[]
            {
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory),
                    DisplayName + ".lnk"),
                Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs),
                    DisplayName + ".lnk"),
            };
            foreach (string p in paths)
            {
                try { if (File.Exists(p)) File.Delete(p); }
                catch (Exception ex) { Log("删除快捷方式失败 " + p + ": " + ex.Message); }
            }
        }

        /// <summary>写入卸载注册表项。</summary>
        private static void WriteUninstallRegistry(string installDir, string appExe)
        {
            string uninstaller = Path.Combine(installDir, "uninstall.exe");
            using (RegistryKey key = Registry.CurrentUser.CreateSubKey(UninstallKey))
            {
                key.SetValue("DisplayName", DisplayName);
                key.SetValue("DisplayVersion", Version);
                key.SetValue("Publisher", Publisher);
                key.SetValue("InstallLocation", installDir);
                key.SetValue("DisplayIcon", appExe);
                key.SetValue("UninstallString", "\"" + uninstaller + "\" --uninstall");
                key.SetValue("NoModify", 1, RegistryValueKind.DWord);
                key.SetValue("NoRepair", 1, RegistryValueKind.DWord);
            }
            Log("注册表卸载项已写入: HKCU\\" + UninstallKey);
        }

        /// <summary>把安装器自身复制为 uninstall.exe。</summary>
        private static void CreateUninstaller(string installDir)
        {
            string self = Assembly.GetExecutingAssembly().Location;
            string dest = Path.Combine(installDir, "uninstall.exe");
            File.Copy(self, dest, true);
            Log("卸载程序: " + dest);
        }

        /// <summary>追加一行安装日志。</summary>
        internal static void Log(string message)
        {
            try
            {
                File.AppendAllText(LogFile,
                    DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + message + Environment.NewLine);
            }
            catch { /* 日志失败不影响流程 */ }
        }
    }

    /// <summary>进度回调接口（按字节上报，含速度与剩余时间估算）。</summary>
    internal interface IProgressReporter
    {
        /// <summary>上报进度。</summary>
        /// <param name="doneBytes">已完成字节数</param>
        /// <param name="totalBytes">总字节数</param>
        /// <param name="currentFile">当前文件相对路径</param>
        /// <param name="phase">阶段说明（如"正在复制文件"）</param>
        void Report(long doneBytes, long totalBytes, string currentFile, string phase);
    }

    /// <summary>卸载结果（供向导与调用方传递）。</summary>
    internal sealed class UninstallResult
    {
        /// <summary>目录是否已完全删除。</summary>
        public bool Removed;
    }

    /// <summary>静默进度上报：按 5% 粒度写入日志与控制台，便于观察进度。</summary>
    internal sealed class SilentProgressReporter : IProgressReporter
    {
        private int lastBucket = -1;

        /// <summary>上报进度（写入日志与控制台）。</summary>
        public void Report(long doneBytes, long totalBytes, string currentFile, string phase)
        {
            if (totalBytes <= 1) return;
            int bucket = (int)(doneBytes * 20 / totalBytes); // 0..20（5% 粒度）
            if (bucket == lastBucket) return;
            lastBucket = bucket;
            string line = "进度 " + (bucket * 5) + "%（" + (doneBytes / 1048576) + " / "
                + (totalBytes / 1048576) + " MB）阶段=" + phase;
            Program.Log(line);
            try
            {
                Console.WriteLine("[" + DateTime.Now.ToString("HH:mm:ss") + "] " + line);
            }
            catch (Exception) { /* 无控制台时忽略 */ }
        }
    }

    /// <summary>进度向导基类：提供共用的进度条 UI 与按字节/速度/剩余时间的刷新逻辑。</summary>
    internal abstract class ProgressWizardBase : Form, IProgressReporter
    {
        /// <summary>进度条。</summary>
        protected ProgressBar Bar;
        /// <summary>百分比标签。</summary>
        protected Label LblPercent;
        /// <summary>阶段标签。</summary>
        protected Label LblPhase;
        /// <summary>明细标签（已处理量/速度/剩余时间/当前文件）。</summary>
        protected Label LblDetail;

        /// <summary>上次刷新时刻（毫秒，用于节流）。</summary>
        protected long LastReportTick;
        /// <summary>起始时刻（毫秒，用于速度估算）。</summary>
        protected long StartTick;

        /// <summary>构造进度面板（位置与主标题由子类在 ClientSize 内安排）。</summary>
        protected void BuildProgressPanel(Panel panel, string titleText)
        {
            var title = new Label
            {
                Text = titleText,
                Font = new Font("Microsoft YaHei UI", 13F, FontStyle.Bold),
                Location = new Point(24, 24),
                AutoSize = true,
            };
            Bar = new ProgressBar { Location = new Point(24, 72), Width = 500, Height = 26 };
            LblPercent = new Label
            {
                Location = new Point(24, 106),
                Size = new Size(500, 24),
                Font = new Font("Microsoft YaHei UI", 10F, FontStyle.Bold),
            };
            LblPhase = new Label
            {
                Location = new Point(24, 134),
                Size = new Size(500, 22),
                ForeColor = Color.FromArgb(0, 90, 158),
            };
            LblDetail = new Label
            {
                Location = new Point(24, 162),
                Size = new Size(500, 130),
                ForeColor = Color.DimGray,
            };
            panel.Controls.AddRange(new Control[] { title, Bar, LblPercent, LblPhase, LblDetail });
        }

        /// <summary>上报进度（按字节，跨线程；含速度与剩余时间）。</summary>
        public void Report(long doneBytes, long totalBytes, string currentFile, string phase)
        {
            if (!IsHandleCreated) return;
            // 节流：最多每 80ms 刷新一次 UI，避免几十万次回调拖慢任务。
            long now = Environment.TickCount;
            if (now - LastReportTick < 80 && doneBytes < totalBytes) return;
            LastReportTick = now;
            if (StartTick == 0) StartTick = now;

            BeginInvoke(new Action(() =>
            {
                int pct = totalBytes > 0 ? (int)Math.Min(100, doneBytes * 100 / totalBytes) : 0;
                if (totalBytes <= 1) pct = 0; // 目录枚举等未知总量阶段保持 0，由阶段文案说明
                Bar.Value = Math.Max(0, Math.Min(100, pct));
                LblPercent.Text = pct + "%";
                LblPhase.Text = phase;

                var sb = new System.Text.StringBuilder();
                if (totalBytes > 1)
                {
                    sb.AppendLine("已处理：" + FormatSize(doneBytes) + " / " + FormatSize(totalBytes));
                    double elapsedSec = (now - StartTick) / 1000.0;
                    if (elapsedSec > 0.5 && doneBytes > 0)
                    {
                        double speed = doneBytes / elapsedSec;
                        sb.Append("速度：" + FormatSize((long)speed) + "/秒");
                        if (totalBytes > doneBytes && speed > 0)
                        {
                            sb.AppendLine("　剩余约：" + FormatDuration((totalBytes - doneBytes) / speed));
                        }
                        else
                        {
                            sb.AppendLine();
                        }
                    }
                }
                if (!string.IsNullOrEmpty(currentFile))
                {
                    sb.AppendLine(currentFile);
                }
                LblDetail.Text = sb.ToString();
            }));
        }

        /// <summary>格式化字节为人类可读单位。</summary>
        protected static string FormatSize(long bytes)
        {
            if (bytes < 1024) return bytes + " B";
            if (bytes < 1024 * 1024) return (bytes / 1024.0).ToString("F1") + " KB";
            if (bytes < 1024L * 1024 * 1024) return (bytes / 1048576.0).ToString("F1") + " MB";
            return (bytes / 1073741824.0).ToString("F2") + " GB";
        }

        /// <summary>格式化秒数为"x 分 y 秒"。</summary>
        protected static string FormatDuration(double seconds)
        {
            if (seconds < 1) return "不到 1 秒";
            if (seconds < 60) return ((int)seconds) + " 秒";
            int m = (int)(seconds / 60);
            int s = (int)(seconds % 60);
            if (m < 60) return m + " 分 " + s + " 秒";
            return (m / 60) + " 小时 " + (m % 60) + " 分";
        }
    }

    /// <summary>安装向导窗体：欢迎页（选目录）→ 进度页 → 完成页。</summary>
    internal sealed class SetupWizard : ProgressWizardBase
    {
        private const string DisplayName = "复分析形式化互动教材";

        private readonly string initialTarget;
        private Panel welcomePanel;
        private Panel progressPanel;
        private Panel donePanel;
        private TextBox txtDir;
        private CheckBox chkRun;
        private string installTarget;

        /// <summary>构造向导。</summary>
        public SetupWizard(string target)
        {
            initialTarget = target;
            Text = DisplayName + " 安装向导";
            ClientSize = new Size(560, 340);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            StartPosition = FormStartPosition.CenterScreen;
            MaximizeBox = false;
            MinimizeBox = false;
            Font = new Font("Microsoft YaHei UI", 9F);
            BuildWelcome();
            BuildProgress();
            BuildDone();
            ShowPanel(welcomePanel);
        }

        private void BuildWelcome()
        {
            welcomePanel = new Panel { Dock = DockStyle.Fill, Padding = new Padding(24) };
            var title = new Label
            {
                Text = "欢迎安装《" + DisplayName + "》",
                Font = new Font("Microsoft YaHei UI", 13F, FontStyle.Bold),
                Location = new Point(24, 24),
                AutoSize = true,
            };
            var desc = new Label
            {
                Text = "安装程序将把应用安装到以下目录（默认位于用户目录，无需管理员权限）：",
                Location = new Point(24, 70),
                Size = new Size(500, 40),
            };
            txtDir = new TextBox
            {
                Text = initialTarget,
                Location = new Point(24, 116),
                Width = 400,
            };
            var btnBrowse = new Button { Text = "浏览...", Location = new Point(432, 114), Width = 90 };
            btnBrowse.Click += (s, e) =>
            {
                using (var dlg = new FolderBrowserDialog())
                {
                    dlg.Description = "选择安装目录";
                    if (Directory.Exists(txtDir.Text)) dlg.SelectedPath = txtDir.Text;
                    if (dlg.ShowDialog(this) == DialogResult.OK) txtDir.Text = dlg.SelectedPath;
                }
            };
            var note = new Label
            {
                Text = "提示：安装包较大（数 GB，不含 Lean 判卷环境），复制过程可能需要数分钟。\n判卷环境请按随包《环境配置指南》（docs/环境配置.md）自行配置。",
                Location = new Point(24, 156),
                Size = new Size(500, 40),
                ForeColor = Color.DimGray,
            };
            var btnInstall = new Button
            {
                Text = "开始安装",
                Location = new Point(404, 276),
                Width = 120,
                Height = 32,
            };
            btnInstall.Click += (s, e) =>
            {
                if (string.IsNullOrWhiteSpace(txtDir.Text))
                {
                    MessageBox.Show(this, "请指定安装目录。", "提示");
                    return;
                }
                installTarget = txtDir.Text.Trim();
                ShowPanel(progressPanel);
                StartTick = 0;
                LastReportTick = 0;
                StartInstall();
            };
            var btnCancel = new Button { Text = "取消", Location = new Point(300, 276), Width = 90, Height = 32 };
            btnCancel.Click += (s, e) => Close();
            welcomePanel.Controls.AddRange(new Control[]
            {
                title, desc, txtDir, btnBrowse, note, btnInstall, btnCancel,
            });
        }

        private void BuildProgress()
        {
            progressPanel = new Panel { Dock = DockStyle.Fill, Padding = new Padding(24), Visible = false };

            BuildProgressPanel(progressPanel, "正在安装...");
        }

        private void BuildDone()
        {
            donePanel = new Panel { Dock = DockStyle.Fill, Padding = new Padding(24), Visible = false };
            var title = new Label
            {
                Text = "安装完成",
                Font = new Font("Microsoft YaHei UI", 13F, FontStyle.Bold),
                Location = new Point(24, 24),
                AutoSize = true,
            };
            var desc = new Label
            {
                Text = "应用已安装成功。可从桌面或开始菜单快捷方式启动。",
                Location = new Point(24, 70),
                Size = new Size(500, 60),
            };
            chkRun = new CheckBox
            {
                Text = "立即运行应用",
                Location = new Point(24, 140),
                Checked = true,
                AutoSize = true,
            };
            var btnFinish = new Button
            {
                Text = "完成",
                Location = new Point(404, 276),
                Width = 120,
                Height = 32,
            };
            btnFinish.Click += (s, e) =>
            {
                if (chkRun.Checked)
                {
                    try
                    {
                        Process.Start(Path.Combine(installTarget, "CourseApp.exe"));
                    }
                    catch (Exception ex) { Program.Log("启动应用失败: " + ex.Message); }
                }
                Close();
            };
            donePanel.Controls.AddRange(new Control[] { title, desc, chkRun, btnFinish });
        }

        private void ShowPanel(Panel panel)
        {
            welcomePanel.Visible = false;
            progressPanel.Visible = false;
            donePanel.Visible = false;
            panel.Visible = true;
            if (!Controls.Contains(panel)) Controls.Add(panel);
        }

        private void StartInstall()
        {
            var worker = new Thread(() =>
            {
                try
                {
                    Program.InstallCore(installTarget, this);
                    BeginInvoke(new Action(() => ShowPanel(donePanel)));
                }
                catch (Exception ex)
                {
                    Program.Log("安装失败: " + ex);
                    BeginInvoke(new Action(() =>
                    {
                        MessageBox.Show(this, ex.Message, "安装失败",
                            MessageBoxButtons.OK, MessageBoxIcon.Error);
                        ShowPanel(welcomePanel);
                    }));
                }
            });
            worker.IsBackground = true;
            worker.Start();
        }
    }

    /// <summary>卸载向导窗体：进度页 → 完成页（确认对话框由调用方先行弹出）。</summary>
    internal sealed class UninstallWizard : ProgressWizardBase
    {
        private const string DisplayName = "复分析形式化互动教材";

        private readonly string installDir;
        private readonly UninstallResult result;
        private Panel progressPanel;
        private Panel donePanel;
        private Label lblDoneTitle;

        /// <summary>构造卸载向导。</summary>
        public UninstallWizard(string installDir, UninstallResult result)
        {
            this.installDir = installDir;
            this.result = result;
            Text = DisplayName + " 卸载";
            ClientSize = new Size(560, 340);
            FormBorderStyle = FormBorderStyle.FixedDialog;
            StartPosition = FormStartPosition.CenterScreen;
            MaximizeBox = false;
            MinimizeBox = false;
            Font = new Font("Microsoft YaHei UI", 9F);
            BuildProgress();
            BuildDone();
            ShowPanel(progressPanel);
            Shown += (s, e) => StartUninstall();
        }

        private void BuildProgress()
        {
            progressPanel = new Panel { Dock = DockStyle.Fill, Padding = new Padding(24), Visible = false };
            BuildProgressPanel(progressPanel, "正在卸载...");
        }

        private void BuildDone()
        {
            donePanel = new Panel { Dock = DockStyle.Fill, Padding = new Padding(24), Visible = false };
            lblDoneTitle = new Label
            {
                Text = "卸载完成",
                Font = new Font("Microsoft YaHei UI", 13F, FontStyle.Bold),
                Location = new Point(24, 24),
                AutoSize = true,
            };
            var btnFinish = new Button
            {
                Text = "完成",
                Location = new Point(404, 276),
                Width = 120,
                Height = 32,
            };
            btnFinish.Click += (s, e) => Close();
            donePanel.Controls.AddRange(new Control[] { lblDoneTitle, btnFinish });
        }

        private void ShowPanel(Panel panel)
        {
            progressPanel.Visible = false;
            donePanel.Visible = false;
            panel.Visible = true;
            if (!Controls.Contains(panel)) Controls.Add(panel);
        }

        private void StartUninstall()
        {
            var worker = new Thread(() =>
            {
                try
                {
                    bool ok = Program.UninstallCore(installDir, this);
                    result.Removed = ok;
                    BeginInvoke(new Action(() =>
                    {
                        if (!string.IsNullOrEmpty(Program.LastKeptUserDataPath))
                        {
                            lblDoneTitle.Text = "卸载完成（学习数据已保留）";
                        }
                        else
                        {
                            lblDoneTitle.Text = ok ? "卸载完成" : "卸载未完全删除";
                        }
                        ShowPanel(donePanel);
                    }));
                }
                catch (Exception ex)
                {
                    Program.Log("卸载失败: " + ex);
                    result.Removed = false;
                    BeginInvoke(new Action(() =>
                    {
                        MessageBox.Show(this, ex.Message, "卸载失败",
                            MessageBoxButtons.OK, MessageBoxIcon.Error);
                        Close();
                    }));
                }
            });
            worker.IsBackground = true;
            worker.Start();
        }
    }
}