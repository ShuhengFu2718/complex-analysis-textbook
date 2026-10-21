<#
.SYNOPSIS
    诊断脚本：枚举 CourseApp-Setup 窗口的控件树，验证进度条/标签等 UI 元素存在。

.DESCRIPTION
    通过 Win32 EnumChildWindows 遍历目标进程窗口的子控件，输出类名与文本，
    用于在无图形观察条件下机械验证安装器/卸载器 UI 结构。
    引用分析器输出约定：进度条类名 WindowsForms10.Window.8.app.* / msctls_progress32。

.PARAMETER ProcessName
    目标进程名（默认 CourseApp-Setup）。
#>
[CmdletBinding()]
param(
    [string]$ProcessName = 'CourseApp-Setup'
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Continue'

$sig = @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;
public class WinEnum {
  [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr hWndParent, EnumWindowsProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] static extern int GetWindowTextW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] static extern int GetClassNameW(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint pid);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr hWnd);
  delegate bool EnumWindowsProc(IntPtr hWnd, IntPtr lParam);
  public static List<string> Dump(uint targetPid) {
    var list = new List<string>();
    EnumWindows((h, l) => {
      uint pid; GetWindowThreadProcessId(h, out pid);
      if (pid == targetPid && IsWindowVisible(h)) {
        var sb = new StringBuilder(256); GetWindowTextW(h, sb, 256);
        var cb = new StringBuilder(256); GetClassNameW(h, cb, 256);
        list.Add("[TOP] class=" + cb + " text=" + sb);
        EnumChildWindows(h, (ch, l2) => {
          var cs = new StringBuilder(256); GetClassNameW(ch, cs, 256);
          var ts = new StringBuilder(256); GetWindowTextW(ch, ts, 256);
          uint cpid; GetWindowThreadProcessId(ch, out cpid);
          list.Add("  [CHILD] class=" + cs + " text=" + ts);
          return true;
        }, IntPtr.Zero);
      }
      return true;
    }, IntPtr.Zero);
    return list;
  }
}
'@
Add-Type -TypeDefinition $sig -Language CSharp

$procs = Get-Process -Name $ProcessName -ErrorAction SilentlyContinue
if (-not $procs) { Write-Output "未找到进程 $ProcessName"; return }

foreach ($p in $procs) {
    Write-Output "==== PID $($p.Id) 控件树 ===="
    [WinEnum]::Dump([uint32]$p.Id) | ForEach-Object { Write-Output $_ }
}
return