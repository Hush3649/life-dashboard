# The mouse and the camera for run.mjs. Reads one command a line, answers one line.
Add-Type -AssemblyName System.Windows.Forms, System.Drawing
Add-Type -Name Hand -Namespace T -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y); [DllImport("user32.dll")] public static extern void mouse_event(uint f, uint x, uint y, uint d, IntPtr e);'
$shell = New-Object -ComObject Shell.Application
while ($null -ne ($line = [Console]::In.ReadLine())) {
  $w = $line -split '\|'
  try {
    switch ($w[0]) {
      'move' { $null = [T.Hand]::SetCursorPos([int]$w[1], [int]$w[2]) }
      'press' { [T.Hand]::mouse_event(2, 0, 0, 0, [IntPtr]::Zero) }
      'release' { [T.Hand]::mouse_event(4, 0, 0, 0, [IntPtr]::Zero) }
      'menu' { [T.Hand]::mouse_event(8, 0, 0, 0, [IntPtr]::Zero); [T.Hand]::mouse_event(16, 0, 0, 0, [IntPtr]::Zero) }
      'keys' { [Windows.Forms.SendKeys]::SendWait($w[1]) }
      'bare' { $shell.MinimizeAll() }
      'photo' {
        $b = [Windows.Forms.Screen]::PrimaryScreen.Bounds; $p = New-Object Drawing.Bitmap $b.Width, $b.Height
        $g = [Drawing.Graphics]::FromImage($p); $g.CopyFromScreen(0, 0, 0, 0, $p.Size); $g.Dispose(); $p.Save($w[1], [Drawing.Imaging.ImageFormat]::Jpeg); $p.Dispose()
      }
    }
    [Console]::Out.WriteLine('ok')
  } catch { [Console]::Out.WriteLine("failed $($_.Exception.Message)") }
}
