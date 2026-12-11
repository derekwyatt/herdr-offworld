# Bring a program's main window to the front:  raise.ps1 <process name>
# link.js runs this from Herdr on the Windows side, right after the person's click, so it
# is a child of the foreground app, which Windows allows to set the foreground. Belt and
# braces for the cases where that isn't enough: restore a minimized window, tap Alt (the
# process that sent the last input may take the foreground), SetForegroundWindow, AppActivate.
param([Parameter(Mandatory = $true)][string]$Name)
$p = Get-Process $Name -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { exit 0 }
Add-Type -Namespace LinkRouter -Name Win -MemberDefinition @'
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
'@
$h = $p.MainWindowHandle
if ([LinkRouter.Win]::IsIconic($h)) { [LinkRouter.Win]::ShowWindow($h, 9) | Out-Null }
[LinkRouter.Win]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
[LinkRouter.Win]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
[LinkRouter.Win]::SetForegroundWindow($h) | Out-Null
(New-Object -ComObject WScript.Shell).AppActivate($p.Id) | Out-Null
