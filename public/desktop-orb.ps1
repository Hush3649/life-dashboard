# Life dashboard: the orb on your desktop, version 2.
#
# A small glass globe with a house in it. Drag it anywhere. Click it to open your dashboard. Right-click it to write a note,
# a task, a diary line or something to buy, to see what is on, and to call the cat out. Cards from the dashboard can stand on
# the desktop too, and some can be written on: see its options, or right-click a card in the dashboard.
#
# To set up: open your dashboard on this computer, go to Connections, find Desktop orb and follow the steps there.
# To remove: right-click the orb, open its options and choose "Remove from this computer", or press Disconnect on the dashboard.
#
# What it puts on this computer: a folder called LifeDashboardOrb in your local app data, and a shortcut in your Startup folder.
# It needs no administrator rights and listens to nothing. It has a key of its own, which is not your password. With it, it can read
# a short summary that your dashboard writes for it, with what is on the cards you put here, and leave things for the dashboard to file. It cannot read or change
# anything else. What you write is kept here, locked to your Windows account, only until your dashboard has it.
# The summary is held in memory and never saved here.
#
# For Windows PowerShell 5.1, which comes with Windows. Keep this file plain ASCII. Nothing is compiled, on purpose:
# Smart App Control can stop programs that are built on the spot.
param([switch]$Background, [string]$Invite = '', [string]$Folder = '', [string]$Server = 'https://fxptitbpuwablasrxuay.supabase.co', [string]$Site = 'https://hush3649.github.io/life-dashboard/', [switch]$Trial)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$PublicKey = 'sb_publishable_J-nD6caBTqPk81EskISe_g_2zEec7uR' # the same one the web page uses; it opens nothing by itself
if (-not $Folder) { $Folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'LifeDashboardOrb' }
$Installed = Join-Path $Folder 'desktop-orb.ps1'
$KeyFile = Join-Path $Folder 'key.txt'
$StateFile = Join-Path $Folder 'state.json'
$TrayFile = Join-Path $Folder 'unsent.txt'
$AddedFile = Join-Path $Folder 'added.txt'
$DraftFile = Join-Path $Folder 'drafts.txt'
$Problems = Join-Path $Folder 'problems.txt'
$StopFile = Join-Path $Folder 'stop'
$AwakeFile = Join-Path $Folder 'awake'
$Shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Life dashboard orb.lnk'
$RunArguments = "-NoProfile -STA -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Installed`" -Background"
foreach ($name in 'Folder', 'Server', 'Site') { if ($PSBoundParameters.ContainsKey($name)) { $RunArguments += " -$name `"$($PSBoundParameters[$name])`"" } } # the running copy uses the same places as the set-up
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Write-Problem($what) { try { "$(Get-Date -Format s) $($what | Out-String)$($what.ScriptStackTrace)" | Add-Content -LiteralPath $Problems -Encoding UTF8 } catch { } }
function Send-Server($name, $body) {
  $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $body -Depth 8 -Compress))
  Invoke-RestMethod -Uri "$Server/rest/v1/rpc/$name" -Method Post -Headers @{ apikey = $PublicKey } -ContentType 'application/json; charset=utf-8' -Body $bytes -UseBasicParsing -TimeoutSec 15
}
# Both the key and unsent words are locked to this Windows account.
function Save-Locked($path, [string]$text) { ConvertTo-SecureString $text -AsPlainText -Force | ConvertFrom-SecureString | Set-Content -LiteralPath $path -Encoding Ascii }
function Read-Locked($path) {
  if (-not (Test-Path -LiteralPath $path)) { return $null }
  (New-Object Net.NetworkCredential '', (ConvertTo-SecureString (Get-Content -LiteralPath $path -Raw).Trim())).Password
}
function New-Secret {
  $bytes = New-Object byte[] 32
  $random = [Security.Cryptography.RandomNumberGenerator]::Create(); $random.GetBytes($bytes); $random.Dispose()
  -join ($bytes | ForEach-Object { $_.ToString('x2') })
}

# ---------------------------------------------------------------- What it looks like
$OrbLook = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
  Title="Desktop orb" WindowStyle="None" AllowsTransparency="True" Background="{x:Null}" ShowInTaskbar="False" ShowActivated="False" ResizeMode="NoResize" SizeToContent="WidthAndHeight" WindowStartupLocation="Manual">
  <Grid Name="Whole" Width="150" Height="150" Opacity=".88" RenderTransformOrigin=".5,.5">
    <Grid.LayoutTransform><ScaleTransform x:Name="Size"/></Grid.LayoutTransform>
    <Grid.RenderTransform><ScaleTransform x:Name="Lift"/></Grid.RenderTransform>
    <Ellipse Name="Halo" IsHitTestVisible="False" Opacity=".55"><Ellipse.Fill><RadialGradientBrush>
      <GradientStop x:Name="Halo0" Color="#00F2B066" Offset=".6"/><GradientStop x:Name="Halo1" Color="#66F2B066" Offset=".67"/><GradientStop x:Name="Halo2" Color="#1EF2B066" Offset=".82"/><GradientStop x:Name="Halo3" Color="#00F2B066" Offset="1"/></RadialGradientBrush></Ellipse.Fill></Ellipse>
    <Ellipse Width="84" Height="16" VerticalAlignment="Bottom" Margin="0,0,0,13" IsHitTestVisible="False"><Ellipse.Fill><RadialGradientBrush><GradientStop Color="#70000000" Offset="0"/><GradientStop Color="#00000000" Offset="1"/></RadialGradientBrush></Ellipse.Fill></Ellipse>
    <Grid Name="Globe" Width="100" Height="100" Cursor="Hand">
      <Grid.Clip><EllipseGeometry Center="50,50" RadiusX="50" RadiusY="50"/></Grid.Clip>
      <Rectangle><Rectangle.Fill><LinearGradientBrush StartPoint="0,0" EndPoint="0,1"><GradientStop x:Name="Sky0" Color="#FF0A1028" Offset="0"/><GradientStop x:Name="Sky1" Color="#FF2A3A70" Offset=".8"/></LinearGradientBrush></Rectangle.Fill></Rectangle>
      <Canvas IsHitTestVisible="False">
        <Canvas Name="Stars"><!--stars--></Canvas>
        <Ellipse Canvas.Left="56" Canvas.Top="4" Width="36" Height="36"><Ellipse.Fill><RadialGradientBrush><GradientStop x:Name="MoonGlow" Color="#70E8EEFF" Offset=".2"/><GradientStop x:Name="MoonEdge" Color="#00E8EEFF" Offset="1"/></RadialGradientBrush></Ellipse.Fill></Ellipse>
        <Ellipse Canvas.Left="68.5" Canvas.Top="16.5" Width="11" Height="11"><Ellipse.Fill><SolidColorBrush x:Name="Moon" Color="#FFF3F1E4"/></Ellipse.Fill></Ellipse>
        <Path Opacity=".55" Data="M-2,66 C14,52 26,58 40,60 C58,50 78,50 102,62 L102,102 L-2,102 Z"><Path.Fill><SolidColorBrush x:Name="Far" Color="#FF1B2650"/></Path.Fill></Path>
        <Path Data="M12,74 L17,58 L22,74 Z M18,76 L24,54 L30,76 Z M80,75 L85,57 L90,75 Z"><Path.Fill><SolidColorBrush x:Name="Trees" Color="#FF0F1937"/></Path.Fill></Path>
        <Path Data="M-2,78 C20,68 74,67 102,76 L102,102 L-2,102 Z"><Path.Fill><LinearGradientBrush StartPoint="0,0" EndPoint="0,1"><GradientStop x:Name="Ground0" Color="#FF25335F" Offset="0"/><GradientStop x:Name="Ground1" Color="#FF0B1230" Offset="1"/></LinearGradientBrush></Path.Fill></Path>
        <Ellipse Name="Light" Canvas.Left="20" Canvas.Top="38" Width="64" Height="52"><Ellipse.Fill><RadialGradientBrush><GradientStop Color="#90FFC06A" Offset="0"/><GradientStop Color="#00FFC06A" Offset="1"/></RadialGradientBrush></Ellipse.Fill></Ellipse>
        <Ellipse Name="Smoke1" Canvas.Left="60" Canvas.Top="33" Width="5" Height="5" Fill="#B0D5DCF0" Opacity="0"><Ellipse.RenderTransform><TranslateTransform/></Ellipse.RenderTransform></Ellipse>
        <Ellipse Name="Smoke2" Canvas.Left="60" Canvas.Top="33" Width="6.5" Height="6.5" Fill="#90D5DCF0" Opacity="0"><Ellipse.RenderTransform><TranslateTransform/></Ellipse.RenderTransform></Ellipse>
        <Rectangle Canvas.Left="60" Canvas.Top="38" Width="6" Height="14" Fill="#FF4A3A58"/>
        <Path Fill="#FF3A3152" Data="M34,55 L70,55 L70,77 L34,77 Z"/>
        <Path Fill="#FF2F2745" Data="M58,55 L70,55 L70,77 L58,77 Z"/>
        <Path Fill="#FF573F5C" Data="M30,57 L50,37.5 L54,37.5 L74,57 Z"/>
        <Path Name="RoofEdge" Stroke="#A0FFD7A0" StrokeThickness=".9" Data="M30,57 L50,37.5 L54,37.5 L74,57"/>
        <Path Fill="#FF1C1730" Data="M49,77 L49,66.5 A3.5,3.5 0 0 1 56,66.5 L56,77 Z"/>
        <Rectangle Name="Pane1" Canvas.Left="38.5" Canvas.Top="61" Width="7" Height="8" RadiusX=".8" RadiusY=".8" Fill="#FF241E38"/>
        <Rectangle Name="Pane2" Canvas.Left="59.5" Canvas.Top="61" Width="7" Height="8" RadiusX=".8" RadiusY=".8" Fill="#FF241E38"/>
        <Ellipse Name="Pane3" Canvas.Left="49" Canvas.Top="45.5" Width="6" Height="6" Fill="#FF241E38"/>
        <Path Stroke="#903A3152" StrokeThickness=".8" Data="M42,61 L42,69 M38.5,65 L45.5,65 M63,61 L63,69 M59.5,65 L66.5,65 M52,45.5 L52,51.5"/>
        <Canvas Name="Fall"><Canvas.RenderTransform><TranslateTransform/></Canvas.RenderTransform></Canvas>
      </Canvas>
      <Ellipse IsHitTestVisible="False"><Ellipse.Fill><RadialGradientBrush GradientOrigin=".4,.3"><GradientStop Color="#00FFFFFF" Offset=".62"/><GradientStop Color="#28060A1C" Offset=".82"/><GradientStop Color="#A0060A1C" Offset="1"/></RadialGradientBrush></Ellipse.Fill></Ellipse>
      <Ellipse Width="62" Height="36" VerticalAlignment="Top" HorizontalAlignment="Left" Margin="12,5,0,0" IsHitTestVisible="False" RenderTransformOrigin=".5,.5"><Ellipse.RenderTransform><RotateTransform Angle="-24"/></Ellipse.RenderTransform><Ellipse.Fill><LinearGradientBrush StartPoint=".5,0" EndPoint=".5,1"><GradientStop Color="#70FFFFFF" Offset="0"/><GradientStop Color="#00FFFFFF" Offset=".75"/></LinearGradientBrush></Ellipse.Fill></Ellipse>
      <Path IsHitTestVisible="False" Stroke="#70FFFFFF" StrokeThickness="1.6" StrokeStartLineCap="Round" StrokeEndLineCap="Round" Data="M84,74 A42,42 0 0 1 62,91"/>
      <Ellipse IsHitTestVisible="False" StrokeThickness="1.4"><Ellipse.Stroke><LinearGradientBrush StartPoint="0,0" EndPoint="1,1"><GradientStop Color="#D0FFFFFF" Offset="0"/><GradientStop Color="#30FFFFFF" Offset=".5"/><GradientStop Color="#90FFFFFF" Offset="1"/></LinearGradientBrush></Ellipse.Stroke></Ellipse>
    </Grid>
  </Grid>
</Window>
'@

$PanelLook = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
  Title="Life dashboard notes" WindowStyle="None" AllowsTransparency="True" Background="{x:Null}" ShowInTaskbar="False" ResizeMode="NoResize" Width="384" SizeToContent="Height" WindowStartupLocation="Manual"
  FontFamily="Segoe UI Variable Text, Segoe UI" FontSize="13.5" Foreground="#FFE9ECF5" TextOptions.TextFormattingMode="Display" UseLayoutRounding="True">
  <Window.Resources>
    <Style TargetType="Button">
      <Setter Property="Foreground" Value="#FFE9ECF5"/><Setter Property="Background" Value="#14FFFFFF"/><Setter Property="Cursor" Value="Hand"/><Setter Property="Padding" Value="11,7"/><Setter Property="FocusVisualStyle" Value="{x:Null}"/>
      <Setter Property="Template"><Setter.Value><ControlTemplate TargetType="Button">
        <Border Name="B" Background="{TemplateBinding Background}" CornerRadius="10" Padding="{TemplateBinding Padding}" BorderThickness="1" BorderBrush="#00FFFFFF"><ContentPresenter HorizontalAlignment="{TemplateBinding HorizontalContentAlignment}" VerticalAlignment="Center"/></Border>
        <ControlTemplate.Triggers><Trigger Property="IsMouseOver" Value="True"><Setter TargetName="B" Property="BorderBrush" Value="#40FFFFFF"/></Trigger><Trigger Property="IsKeyboardFocused" Value="True"><Setter TargetName="B" Property="BorderBrush" Value="#FFF2B066"/></Trigger><Trigger Property="IsEnabled" Value="False"><Setter Property="Opacity" Value=".45"/></Trigger></ControlTemplate.Triggers>
      </ControlTemplate></Setter.Value></Setter>
    </Style>
    <Style x:Key="Quiet" TargetType="Button" BasedOn="{StaticResource {x:Type Button}}"><Setter Property="Background" Value="#00FFFFFF"/><Setter Property="Padding" Value="8,5"/><Setter Property="Foreground" Value="#FFAAB3CC"/></Style>
    <Style TargetType="ScrollBar"><Setter Property="Width" Value="6"/><Setter Property="MinWidth" Value="6"/><Setter Property="Template"><Setter.Value><ControlTemplate TargetType="ScrollBar">
      <Track Name="PART_Track" IsDirectionReversed="True"><Track.Thumb><Thumb><Thumb.Template><ControlTemplate TargetType="Thumb"><Border CornerRadius="3" Background="#40FFFFFF"/></ControlTemplate></Thumb.Template></Thumb></Track.Thumb></Track>
    </ControlTemplate></Setter.Value></Setter></Style>
  </Window.Resources>
  <Border Margin="12" CornerRadius="20" BorderThickness="1" BorderBrush="#38FFFFFF">
    <Border.Effect><DropShadowEffect BlurRadius="22" ShadowDepth="4" Opacity=".45" Direction="270"/></Border.Effect>
    <Border.Background><LinearGradientBrush StartPoint="0,0" EndPoint=".6,1"><GradientStop Color="#F7242C4A" Offset="0"/><GradientStop Color="#F7141929" Offset=".55"/><GradientStop Color="#F70F1322" Offset="1"/></LinearGradientBrush></Border.Background>
    <StackPanel Margin="16,14,16,12">
      <DockPanel Margin="2,0,0,12"><Button Name="Shut" Style="{StaticResource Quiet}" DockPanel.Dock="Right" FontFamily="Segoe MDL2 Assets" FontSize="11" AutomationProperties.Name="Close" ToolTip="Close">&#xE711;</Button><StackPanel><TextBlock Name="Day" FontSize="17" FontWeight="SemiBold"/><TextBlock Name="Sum" Foreground="#FFAAB3CC" FontSize="12.5" TextTrimming="CharacterEllipsis"/></StackPanel></DockPanel>
      <UniformGrid Name="Kinds" Rows="1" Margin="-3,0,-3,10"/>
      <Border CornerRadius="12" Background="#1AFFFFFF" BorderBrush="#26FFFFFF" BorderThickness="1"><Grid>
        <TextBlock Name="Hint" Foreground="#FF8C96B4" Margin="13,10,13,10" IsHitTestVisible="False" TextWrapping="Wrap"/>
        <TextBox Name="Words" Background="#00000000" BorderThickness="0" Foreground="#FFF4F6FC" CaretBrush="#FFF2B066" SelectionBrush="#FFF2B066" Padding="9,8" MinHeight="62" MaxHeight="150" TextWrapping="Wrap" AcceptsReturn="True" MaxLength="8000" VerticalScrollBarVisibility="Auto" SpellCheck.IsEnabled="True" AutomationProperties.Name="Write here"/>
      </Grid></Border>
      <DockPanel Margin="0,9,0,0"><Button Name="Save" DockPanel.Dock="Right" Background="#FFF2B066" Foreground="#FF1B1408" FontWeight="SemiBold" Padding="18,7">Save</Button>
        <Grid><StackPanel Name="Due" Orientation="Horizontal"/><TextBlock Name="Said" Foreground="#FFF2C78E" FontSize="12.5" TextWrapping="Wrap" VerticalAlignment="Center" Margin="2,0,10,0" Visibility="Collapsed" AutomationProperties.LiveSetting="Polite"/></Grid></DockPanel>
      <Rectangle Height="1" Fill="#1EFFFFFF" Margin="0,13,0,9"/>
      <StackPanel Name="Tabs" Orientation="Horizontal" Margin="-4,0,0,5"/>
      <ScrollViewer VerticalScrollBarVisibility="Auto" Height="186"><StackPanel Name="Rows" Margin="0,0,6,0"/></ScrollViewer>
      <Rectangle Height="1" Fill="#1EFFFFFF" Margin="0,9,0,10"/>
      <DockPanel><Button Name="More" Style="{StaticResource Quiet}" DockPanel.Dock="Right" FontFamily="Segoe MDL2 Assets" FontSize="15" AutomationProperties.Name="Options" ToolTip="Options">&#xE713;</Button>
        <StackPanel Orientation="Horizontal"><Button Name="Open" Margin="0,0,8,0">Open dashboard</Button><Button Name="Cat">Call the cat</Button></StackPanel></DockPanel>
    </StackPanel>
  </Border>
</Window>
'@

# ---------------------------------------------------------------- Windows itself
# .NET's own window toolkit already knows these calls. Borrowing them means that nothing has to be compiled here.
# Without them the orb still works; it is only less clever about staying beneath other windows.
$Calls = @{}
function Find-Call($name, $count) {
  if (-not $Calls.ContainsKey($name)) {
    $Calls[$name] = $null
    foreach ($type in 'SafeNativeMethods', 'UnsafeNativeMethods') {
      $m = [Windows.Forms.Form].Assembly.GetType("System.Windows.Forms.$type").GetMethods([Reflection.BindingFlags]'Static,Public,NonPublic') | Where-Object { $_.Name -eq $name -and $_.GetParameters().Count -eq $count } | Select-Object -First 1
      if ($m) { $Calls[$name] = $m; break }
    }
    if (-not $Calls[$name]) { Write-Problem "This Windows has no $name to borrow." }
  }
  $Calls[$name]
}
function Invoke-Call($name, [object[]]$with) {
  $m = Find-Call $name $with.Count
  if (-not $m) { return $null }
  $types = $m.GetParameters(); $plain = New-Object object[] $with.Count # PowerShell's own wrapping is taken off: these calls want the bare thing
  for ($i = 0; $i -lt $with.Count; $i++) {
    $v = if ($null -eq $with[$i]) { $null } else { $with[$i].PSObject.BaseObject }
    if ($v -is [IntPtr] -and $types[$i].ParameterType -eq [Runtime.InteropServices.HandleRef]) { $v = (New-Object Runtime.InteropServices.HandleRef $null, $v).PSObject.BaseObject }
    $plain[$i] = $v
  }
  $m.Invoke($null, $plain)
}
function Get-Words($name, [IntPtr]$h) { $s = New-Object Text.StringBuilder 300; $null = Invoke-Call $name @($h, $s, 300); $s.ToString() }
# Beneath your windows, unless the desktop itself is in front, or you chose otherwise. Otherwise "Show desktop" would hide it too.
$script:Above = $null
function Set-Level([switch]$Now) {
  $front = Invoke-Call 'GetForegroundWindow' @()
  if (-not $front -or $front -eq [IntPtr]::Zero) { $front = $null } # between two windows
  $held = @($script:Cards.Values | Where-Object { $_.handle -eq $front }).Count # one of our own cards is being used: everything stays as it is
  $desk = if ($held -or -not $front) { [bool]$script:Desk } else { [bool]($front -and (Get-Words 'GetClassName' $front) -in 'Progman', 'WorkerW') }
  $above = $State.above -or $script:Dragging -or $Panel.IsVisible -or $desk
  if ($State.above -and -not $Panel.IsVisible -and $front -and $front -ne $script:Handle -and -not $held) {
    # Out of the way of films and games: no window of ours over one that fills the screen.
    $screen = [Windows.Forms.Screen]::FromHandle($front)
    $r = $null; try { $r = [Windows.Automation.AutomationElement]::FromHandle($front).Current.BoundingRectangle } catch { }
    if ($r -and $r.Left -le $screen.Bounds.Left -and $r.Top -le $screen.Bounds.Top -and $r.Right -ge $screen.Bounds.Right -and $r.Bottom -ge $screen.Bounds.Bottom -and -not $desk) { $above = $false }
  }
  if ($above -ne $script:Above -or $Now) {
    $script:Above = $above
    $Orb.Topmost = $above
    if (-not $above) { $null = Invoke-Call 'SetWindowPos' @($script:Handle, [IntPtr]1, 0, 0, 0, 0, 0x13) } # to the back, where it stands, without waking it
  }
  if ($desk -ne $script:Desk -or $Now) {
    $script:Desk = $desk
    foreach ($c in $script:Cards.Values) {
      $c.win.Topmost = $desk
      if (-not $desk -and $c.handle -ne $front) { $null = Invoke-Call 'SetWindowPos' @($c.handle, [IntPtr]1, 0, 0, 0, 0, 0x13) }
    }
  }
}
# The dashboard, if it is open and its tab is the one showing.
function Open-Page($page) {
  $Panel.Hide()
  if (-not $page) {
    $mark = " $([char]0xB7) Life"
    $h = $null
    try {
      for ($h = Invoke-Call 'GetWindow' @($script:Handle, 0); $h -and $h -ne [IntPtr]::Zero; $h = Invoke-Call 'GetWindow' @($h, 2)) {
        if ((Invoke-Call 'IsWindowVisible' @(, $h)) -and (Get-Words 'GetWindowText' $h) -match "$([regex]::Escape($mark))($| - |\s)") { break }
      }
    } catch { Write-Problem $_; $h = $null }
    if ($h -and $h -ne [IntPtr]::Zero) {
      $small = try { [Windows.Automation.AutomationElement]::FromHandle($h).GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern).Current.WindowVisualState -eq 'Minimized' } catch { $false }
      if ($small) { $null = Invoke-Call 'ShowWindow' @($h, 9) } # back to the size it was
      if (Invoke-Call 'SetForegroundWindow' @(, $h)) { return }
    }
  }
  Start-Process "$Site$(if ($page) { "#$page" })"
}

# ---------------------------------------------------------------- Talking to the dashboard's server, without holding up the window
$script:Waiting = New-Object Collections.ArrayList
function Start-Ask($url, $headers, $body, $seconds, [scriptblock]$then) {
  $message = New-Object Net.Http.HttpRequestMessage ([Net.Http.HttpMethod]::Post), $url
  foreach ($h in $headers.Keys) { $null = $message.Headers.TryAddWithoutValidation($h, $headers[$h]) }
  $message.Content = New-Object Net.Http.StringContent ((ConvertTo-Json $body -Depth 8 -Compress), [Text.Encoding]::UTF8, 'application/json')
  $stop = New-Object Threading.CancellationTokenSource ([int]($seconds * 1000))
  $null = $script:Waiting.Add(@{ task = $Http.SendAsync($message, $stop.Token); then = $then; stop = $stop })
  $script:Listen.Start()
}
# Each answer goes to its own block as $ok, $answer and $code.
function Receive-Answers {
  foreach ($w in @($script:Waiting)) {
    if (-not $w.task.IsCompleted) { continue }
    $script:Waiting.Remove($w)
    $ok = $false; $answer = $null; $code = 0
    try {
      if ($w.task.Status -eq 'RanToCompletion') {
        $code = [int]$w.task.Result.StatusCode; $ok = $w.task.Result.IsSuccessStatusCode
        $text = [Text.Encoding]::UTF8.GetString($w.task.Result.Content.ReadAsByteArrayAsync().Result)
        if ($ok -and $text) { $answer = ConvertFrom-Json $text }
      }
    } catch { $ok = $false; Write-Problem $_ }
    $w.stop.Dispose()
    try { & $w.then $ok $answer $code } catch { Write-Problem $_ }
  }
  if (-not $script:Waiting.Count) { $script:Listen.Stop() }
}
function Ask-Server($name, $body, [scriptblock]$then) { $body.secret = $script:Secret; Start-Ask "$Server/rest/v1/rpc/$name" @{ apikey = $PublicKey } $body 15 $then }

$script:Tray = @(); $script:Sending = $false; $script:Online = $true
function Save-Tray { if ($script:Tray.Count) { Save-Locked $TrayFile (ConvertTo-Json @($script:Tray) -Depth 4 -Compress) } elseif (Test-Path -LiteralPath $TrayFile) { Remove-Item -LiteralPath $TrayFile -Force } }
function Add-ToTray($what, [string]$text, $due) {
  $now = Get-Date
  $script:Tray += @{ id = [guid]::NewGuid().ToString(); what = $what; text = $text; day = $now.ToString('yyyy-MM-dd', $Plain); time = $now.ToString('HH:mm', $Plain); due = $due }
  Save-Tray
  Send-Tray
}
function Send-Tray {
  if ($script:Sending -or -not $script:Tray.Count) { return }
  $script:Sending = $true
  $script:Going = @($script:Tray | Select-Object -First 50)
  Ask-Server 'orb_add' @{ items = $script:Going } {
    param($ok, $answer, $code)
    $script:Sending = $false; $script:Online = $ok
    if ($ok -and $answer.state -eq 'gone') { Leave-ForGood; return }
    if ($ok) { $sent = @($script:Going | ForEach-Object { $_.id }); $script:Tray = @($script:Tray | Where-Object { $_.id -notin $sent }); Save-Tray; if ($script:Tray.Count) { Send-Tray } }
    elseif ($code -ge 400) { Write-Problem "The server answered $code to what was sent." }
    Show-Sum; Show-Cards
  }
}
$script:Glance = $null; $script:GlanceAt = $null; $script:LookedAt = [DateTime]::MinValue
function Get-Glance {
  $script:LookedAt = Get-Date
  $body = @{}; if ($null -ne $script:GlanceAt) { $body.have = $script:GlanceAt }
  Ask-Server 'orb_look' $body {
    param($ok, $answer)
    $script:Online = $ok
    if (-not $ok) { Show-Sum; Show-Cards; return }
    if ($answer.state -eq 'gone') { Leave-ForGood; return }
    if ($answer.PSObject.Properties['glance'] -and $answer.glance) { $script:Glance = $answer.glance; $script:GlanceAt = $answer.at; $script:Ticked = @($script:Ticked | Where-Object { (Get-Date) - $_.at -lt [TimeSpan]::FromMinutes(5) }); $left = @($script:Added | Where-Object { $_.at -gt $script:Glance.made }); if ($left.Count -ne $script:Added.Count) { $script:Added = $left; Save-Added }; Set-Scene; Show-Rows; Show-Cat; Show-Cards; Save-State }
    Show-Sum
  }
}
# Disconnected on the dashboard. Anything not sent yet is left where it can be found.
function Leave-ForGood {
  $words = @($script:Tray | Where-Object { $_.what -ne 'tick' })
  if ($words.Count) { ($words | ForEach-Object { "$($_.day) $($_.time) $($_.what): $($_.text)" }) | Add-Content -LiteralPath (Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'Life dashboard unsent notes.txt') -Encoding UTF8 }
  $script:End = 'remove'; $Pump.InvokeShutdown()
}

# ---------------------------------------------------------------- What is on
$script:Ticked = @()
function Get-Key($i) { "$($i.p)|$($i.d)|$($i.id)" }
function Test-Ticked($i) { $k = Get-Key $i; [bool]@($script:Ticked | Where-Object { $_.key -eq $k }).Count }
# Everything on a day, and what was missed before it.
function Get-Day($offset) {
  $day = (Get-Date).Date.AddDays($offset).ToString('yyyy-MM-dd', $Plain)
  if (-not $script:Glance) { return @() }
  @($script:Glance.days | Where-Object { $_.on -eq $day -or ($offset -eq 0 -and $_.on -lt $day -and $_.must -and -not $_.done) })
}
function Get-Left { @(Get-Day 0 | Where-Object { -not $_.done -and -not (Test-Ticked $_) }).Count }
function Show-Sum {
  $left = Get-Left
  $said = if ($script:Tray.Count -and -not $script:Online) { "$($script:Tray.Count) waiting to be sent" } elseif (-not $script:Online) { 'No connection just now' } elseif (-not $script:Glance) { 'Open the dashboard once to fill this in' } elseif (-not $left) { 'Nothing left for today' } else { "$left left for today" }
  $ui.Sum.Text = $said
  # One lit window for each thing left, up to three.
  $n = 0; foreach ($p in $look.Pane1, $look.Pane2, $look.Pane3) { $n++; $p.Fill = if ($n -le $left) { $Lit } else { $Dark } }
  $look.Light.Opacity = [Math]::Min(3, $left) / 3
}
function New-Brush($c) { $b = New-Object Windows.Media.SolidColorBrush ([Windows.Media.ColorConverter]::ConvertFromString($c)); $b.Freeze(); $b }
function Add-Note([string]$text, $into = $ui.Rows) { $t = New-Object Windows.Controls.TextBlock; $t.Text = $text; $t.Foreground = $Faint; $t.TextWrapping = 'Wrap'; $t.Margin = '4,8,4,8'; $null = $into.Children.Add($t) }
function Add-Heading([string]$text) { $t = New-Object Windows.Controls.TextBlock; $t.Text = $text; $t.Foreground = $Faint; $t.FontSize = 11.5; $t.FontWeight = 'SemiBold'; $t.Margin = '4,7,0,2'; $null = $ui.Rows.Children.Add($t) }
function Add-Row($i, [string]$side, $into = $ui.Rows, [switch]$Flush) {
  $row = New-Object Windows.Controls.DockPanel
  $done = $i.done -or (Test-Ticked $i)
  if ($i.tick) {
    $t = New-Object Windows.Controls.Button; $t.Style = $Panel.Resources['Quiet']; $t.Padding = '5,4'; $t.FontFamily = 'Segoe MDL2 Assets'; $t.FontSize = 15
    $t.Content = if ($done) { [string][char]0xE73D } else { [string][char]0xE739 }; $t.Foreground = if ($done) { $Warm } else { $Faint }
    $t.Tag = $i; $t.IsEnabled = -not $done; [Windows.Automation.AutomationProperties]::SetName($t, "Done: $($i.t)")
    $t.Add_Click({ param($s) try { $script:Ticked += @{ key = Get-Key $s.Tag; at = Get-Date }; Add-ToTray 'tick' (Get-Key $s.Tag) $null; Show-Rows; Show-Cards; Show-Sum } catch { Write-Problem $_ } })
    [Windows.Controls.DockPanel]::SetDock($t, 'Left'); $null = $row.Children.Add($t)
  }
  if ($side) { $w = New-Object Windows.Controls.TextBlock; $w.Text = $side; $w.Foreground = $Faint; $w.FontSize = 12; $w.VerticalAlignment = 'Center'; $w.Margin = '8,0,4,0'; [Windows.Controls.DockPanel]::SetDock($w, 'Right'); $null = $row.Children.Add($w) }
  $b = New-Object Windows.Controls.Button; $b.Style = $Panel.Resources['Quiet']; $b.HorizontalContentAlignment = 'Left'; $b.Padding = if ($i.tick) { '4,5' } elseif ($Flush) { '8,4' } else { '30,5,4,5' } # words line up, tick or not
  $x = New-Object Windows.Controls.TextBlock; $x.Text = $i.t; $x.TextWrapping = 'Wrap'; $x.Foreground = if ($done) { $Faint } else { $White }; if ($done) { $x.TextDecorations = [Windows.TextDecorations]::Strikethrough }
  $b.Content = $x; $b.Tag = $i.p; $b.ToolTip = 'Open in the dashboard'; [Windows.Automation.AutomationProperties]::SetName($b, "Open: $($i.t)")
  $b.Add_Click({ param($s) try { Open-Page $s.Tag } catch { Write-Problem $_ } })
  $null = $row.Children.Add($b); $null = $into.Children.Add($row)
}
function Get-Side($i, $today) { if ($i.on -lt $today) { 'late' } elseif ($i.at) { $i.at } else { '' } }
function Show-Rows {
  $ui.Rows.Children.Clear()
  foreach ($b in $ui.Tabs.Children) { $on = $b.Tag -eq $script:Tab; $b.Foreground = if ($on) { $White } else { $Faint }; $b.Background = if ($on) { $Chosen } else { $Clear } }
  $ui.More.Foreground = if ($script:Tab -eq 'options') { $White } else { $Faint }
  if ($script:Tab -eq 'options') { Show-Options; return }
  $g = $script:Glance
  if (-not $g) { Add-Note 'Nothing here yet. Open your dashboard once, on any device, and it will send what is on.'; return }
  $today = (Get-Date).ToString('yyyy-MM-dd', $Plain)
  switch ($script:Tab) {
    'today' { $l = @(Get-Day 0); if ($l.Count) { foreach ($i in $l) { Add-Row $i (Get-Side $i $today) } } else { Add-Note 'Nothing on today.' } }
    'week' {
      $any = $false
      foreach ($n in 1..7) { $l = @(Get-Day $n); if ($l.Count) { $any = $true; Add-Heading $(if ($n -eq 1) { 'Tomorrow' } else { (Get-Date).AddDays($n).ToString('dddd d MMMM', $English) }); foreach ($i in $l) { Add-Row $i $i.at } } }
      if (-not $any) { Add-Note 'Nothing in the next seven days.' }
    }
    'tasks' { $new = @($script:Added | Where-Object { $_.what -eq 'todo' -and $_.at -gt $g.made }); foreach ($a in $new) { Add-Row ([pscustomobject]@{ t = $a.text; p = 'todo' }) 'new' }; $l = @($g.tasks); foreach ($i in $l) { Add-Row $i $(if ($i.due) { ([DateTime]$i.due).ToString('d MMM', $English) }) }; if (-not $l.Count -and -not $new.Count) { Add-Note 'No tasks on your list.' } }
    'shopping' { $new = @($script:Added | Where-Object { $_.what -eq 'shopping' -and $_.at -gt $g.made }); foreach ($a in $new) { Add-Row ([pscustomobject]@{ t = $a.text; p = 'shopping' }) 'new' }; $l = @($g.shopping); foreach ($i in $l) { Add-Row $i '' }; if (-not $l.Count -and -not $new.Count) { Add-Note 'Nothing to buy.' } }
    'keep' { $l = @($g.keep); foreach ($i in $l) { Add-Row $i '' }; if (-not $l.Count) { Add-Note 'Things you mark as important in the dashboard are kept here, such as a note with a reference number. Right click anything there and choose "Mark as important".' } }
  }
}
function Add-Option([string]$text, [string]$glyph, [scriptblock]$run, $tag = $null) {
  $b = New-Object Windows.Controls.Button; $b.Style = $Panel.Resources['Quiet']; $b.HorizontalContentAlignment = 'Left'; $b.Foreground = $White
  $s = New-Object Windows.Controls.StackPanel; $s.Orientation = 'Horizontal'
  $i = New-Object Windows.Controls.TextBlock; $i.FontFamily = 'Segoe MDL2 Assets'; $i.FontSize = 14; $i.Width = 26; $i.VerticalAlignment = 'Center'; $i.Text = $glyph; $i.Foreground = $Warm
  $x = New-Object Windows.Controls.TextBlock; $x.Text = $text; $null = $s.Children.Add($i); $null = $s.Children.Add($x)
  $b.Content = $s; $b.Tag = $tag; [Windows.Automation.AutomationProperties]::SetName($b, $text); $b.Add_Click($run); $null = $ui.Rows.Children.Add($b)
}
function Show-Options {
  Add-Option 'Keep above my windows' $(if ($State.above) { [string][char]0xE73D } else { [string][char]0xE739 }) { try { $State.above = -not $State.above; Save-State; Set-Level -Now; Show-Rows } catch { Write-Problem $_ } }
  $row = New-Object Windows.Controls.StackPanel; $row.Orientation = 'Horizontal'; $row.Margin = '8,4,0,4'
  foreach ($z in @('Small', .6), @('Medium', .8), @('Large', 1.1)) {
    $b = New-Object Windows.Controls.Button; $b.Content = $z[0]; $b.Padding = '11,5'; $b.Margin = '0,0,6,0'; $b.Tag = $z[1]; if ($State.size -eq $z[1]) { $b.Background = $Chosen }
    $b.Add_Click({ param($s) try { $State.size = $s.Tag; Set-Size; Save-State; Show-Rows } catch { Write-Problem $_ } }); $null = $row.Children.Add($b)
  }
  $null = $ui.Rows.Children.Add($row)
  Add-Heading 'Cards on the desktop'
  $on = @(Get-Desk | ForEach-Object { $_.id })
  foreach ($id in $Own.Keys) { Add-Option $Own[$id][0] $(if ($id -in $on) { [string][char]0xE73D } else { [string][char]0xE739 }) { param($s) try { Set-Desk $s.Tag ($s.Tag -notin @(Get-Desk | ForEach-Object { $_.id })); Show-Rows } catch { Write-Problem $_ } } $id }
  Add-Heading 'The orb'
  Add-Option 'Close until Windows starts again' ([string][char]0xE7E8) { $script:End = 'close'; $Pump.InvokeShutdown() }
  Add-Option 'Remove from this computer' ([string][char]0xE74D) {
    try {
      $script:Busy = $true
      $words = @($script:Tray | Where-Object { $_.what -ne 'tick' }).Count
      $sure = [Windows.MessageBox]::Show($(if ($words) { "Remove the orb from this computer? $words things you wrote have not been sent yet. They will be saved in your Documents folder." } else { 'Remove the orb from this computer? Everything you wrote with it stays in your dashboard.' }), 'Desktop orb', 'OKCancel')
      if ($sure -eq 'OK') { Leave-ForGood }
    } catch { Write-Problem $_ } finally { $script:Busy = $false }
  }
}

# ---------------------------------------------------------------- Writing something down
$Kinds = [ordered]@{
  note = @('Note', 0xE70B, 'A thought, a number, anything to keep', 'Saved to your notes')
  todo = @('Task', 0xE73A, 'What needs doing? End with a day, such as Friday, to say when', 'Added to your tasks')
  diary = @('Diary', 0xE82D, 'A line for today''s diary', 'Added to today''s diary')
  shopping = @('Shopping', 0xE7BF, 'Something to buy, one on each line', 'Added to your shopping list')
}
$script:Kind = 'note'; $script:Due = ''; $script:Added = @()
function Show-Kind {
  foreach ($b in $ui.Kinds.Children) { $on = $b.Tag -eq $script:Kind; $b.Background = if ($on) { $Chosen } else { $Clear }; $b.Foreground = if ($on) { $White } else { $Faint } }
  $ui.Hint.Text = $Kinds[$script:Kind][2]
  $ui.Due.Visibility = if ($script:Kind -eq 'todo' -and -not $ui.Said.Text) { 'Visible' } else { 'Hidden' }
  foreach ($b in $ui.Due.Children) { $on = $b.Tag -eq $script:Due; $b.Background = if ($on) { $Chosen } else { $Clear }; $b.Foreground = if ($on) { $White } else { $Faint } }
}
# In the place of the dates, so that nothing below moves.
function Say([string]$text) { $ui.Said.Text = $text; $ui.Said.Visibility = if ($text) { 'Visible' } else { 'Collapsed' }; Show-Kind }
function Save-Added { if ($script:Added.Count) { Save-Locked $AddedFile (ConvertTo-Json @($script:Added | Select-Object -Last 30) -Compress) } elseif (Test-Path -LiteralPath $AddedFile) { Remove-Item -LiteralPath $AddedFile -Force } }
# Sent, and shown here until the summary has it.
function Add-Words([string]$kind, [string]$text, $due) {
  Add-ToTray $kind $text $due
  $shown = switch ($kind) { 'shopping' { $text -split "`n" } 'todo' { ($text -split "`n")[0] } default { $text.Substring(0, [Math]::Min(1000, $text.Length)) } }
  foreach ($t in @($shown)) { if ($t.Trim()) { $script:Added += @{ what = $kind; text = $t.Trim(); at = Get-Now; day = (Get-Date).ToString('yyyy-MM-dd', $Plain); time = (Get-Date).ToString('HH:mm', $Plain) } } }
  Save-Added; Show-Rows; Show-Cards
}
function Save-Words {
  $text = $ui.Words.Text.Replace("`r`n", "`n").Trim()
  if (-not $text) { Say 'Write something first.'; return }
  $due = switch ($script:Due) { 'today' { (Get-Date).ToString('yyyy-MM-dd', $Plain) } 'tomorrow' { (Get-Date).AddDays(1).ToString('yyyy-MM-dd', $Plain) } default { $null } }
  Add-Words $script:Kind $text $(if ($script:Kind -eq 'todo') { $due })
  $ui.Words.Clear(); $script:Due = ''; Show-Kind; Show-Rows; Say "$($Kinds[$script:Kind][3])."
}

# ---------------------------------------------------------------- Cards on the desktop
# Which ones, and what most of them show, comes with the summary. Some can be written on, and that goes the same way as from the panel.
$CardLook = @'
<Window xmlns="http://schemas.microsoft.com/winfx/2006/xaml/presentation" xmlns:x="http://schemas.microsoft.com/winfx/2006/xaml"
  Title="Life dashboard card" WindowStyle="None" AllowsTransparency="True" Background="{x:Null}" ShowInTaskbar="False" ShowActivated="False" ResizeMode="NoResize" WindowStartupLocation="Manual"
  FontFamily="Segoe UI Variable Text, Segoe UI" FontSize="13.5" Foreground="#FFE9ECF5" TextOptions.TextFormattingMode="Display" UseLayoutRounding="True">
  <!--resources-->
  <Border Margin="10" CornerRadius="18" BorderThickness="1" BorderBrush="#38FFFFFF">
    <Border.Effect><DropShadowEffect BlurRadius="18" ShadowDepth="3" Opacity=".4" Direction="270"/></Border.Effect>
    <Border.Background><LinearGradientBrush StartPoint="0,0" EndPoint=".6,1"><GradientStop Color="#EA242C4A" Offset="0"/><GradientStop Color="#EA141929" Offset=".55"/><GradientStop Color="#EE0F1322" Offset="1"/></LinearGradientBrush></Border.Background>
    <Grid>
      <DockPanel Margin="14,10,12,12">
        <Border Name="Head" DockPanel.Dock="Top" Background="#00FFFFFF" Cursor="SizeAll" Margin="0,0,0,8" ToolTip="Drag to move"><DockPanel>
          <Button Name="Off" Style="{StaticResource Quiet}" DockPanel.Dock="Right" Padding="6,5" FontFamily="Segoe MDL2 Assets" FontSize="10" Opacity="0" AutomationProperties.Name="Take off the desktop" ToolTip="Take off the desktop">&#xE711;</Button>
          <Button Name="Go" Style="{StaticResource Quiet}" DockPanel.Dock="Right" Padding="6,5" FontFamily="Segoe MDL2 Assets" FontSize="12" Opacity="0" AutomationProperties.Name="Open in the dashboard" ToolTip="Open in the dashboard">&#xE8A7;</Button>
          <StackPanel VerticalAlignment="Center"><TextBlock Name="Name" FontSize="15" FontWeight="SemiBold" TextTrimming="CharacterEllipsis"/><TextBlock Name="Under" Foreground="#FFAAB3CC" FontSize="12" TextTrimming="CharacterEllipsis"/></StackPanel>
        </DockPanel></Border>
        <Border Name="Box" DockPanel.Dock="Top" CornerRadius="11" Background="#1AFFFFFF" BorderBrush="#26FFFFFF" BorderThickness="1" Margin="0,0,0,6"><Grid>
          <TextBlock Name="Hint" Foreground="#FF8C96B4" Margin="11,8" IsHitTestVisible="False" TextTrimming="CharacterEllipsis"/>
          <TextBox Name="Words" Background="#00000000" BorderThickness="0" Foreground="#FFF4F6FC" CaretBrush="#FFF2B066" SelectionBrush="#FFF2B066" Padding="7,6" MaxHeight="120" TextWrapping="Wrap" AcceptsReturn="True" MaxLength="8000" VerticalScrollBarVisibility="Auto" SpellCheck.IsEnabled="True"/>
        </Grid></Border>
        <ScrollViewer VerticalScrollBarVisibility="Auto"><StackPanel Name="Rows" Margin="-4,0,4,0"/></ScrollViewer>
      </DockPanel>
      <Thumb Name="Corner" Width="18" Height="18" HorizontalAlignment="Right" VerticalAlignment="Bottom" Cursor="SizeNWSE" ToolTip="Drag to resize"><Thumb.Template><ControlTemplate TargetType="Thumb"><Border Background="#00FFFFFF"><Path Stroke="#60FFFFFF" StrokeThickness="1.2" Data="M6,13 L13,6 M10,13 L13,10"/></Border></ControlTemplate></Thumb.Template></Thumb>
    </Grid>
  </Border>
</Window>
'@
# What they are called, what is written on them, what the empty box says, and the page they open
$Own = [ordered]@{
  diary = @('Diary', 'diary', 'Write a line for today', 'notes'); notes = @('Quick notes', 'note', 'A thought, a number, anything', 'notes'); today = @('Today', '', '', '')
  todo = @('Tasks', 'todo', 'What needs doing?', 'todo'); shopping = @('Shopping', 'shopping', 'Something to buy', 'shopping')
}
$script:Cards = @{}; $script:Desk = $null; $script:Drafts = @{}
function Get-Now { [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() }
function ConvertTo-Table($from) { $t = @{}; if ($from) { foreach ($p in $from.PSObject.Properties) { $t[$p.Name] = $p.Value } }; $t }
# The cards that should be there: as the dashboard last said, then what was changed here since.
function Get-Desk {
  $g = $script:Glance
  if ($g -and $g.PSObject.Properties['cards']) {
    $State.list = @($g.cards | Where-Object { $_ } | ForEach-Object { @{ id = $_.id; t = $_.t } })
    foreach ($id in @($State.desk.Keys)) { if ($State.desk[$id].at -le $g.made) { $State.desk.Remove($id) } }
  }
  $all = @($State.list | Where-Object { $_ -and -not ($State.desk.ContainsKey($_.id) -and -not $State.desk[$_.id].on) })
  foreach ($id in $State.desk.Keys) { if ($State.desk[$id].on -and $Own.Contains($id) -and $id -notin @($all | ForEach-Object { $_.id })) { $all += @{ id = $id; t = $Own[$id][0] } } }
  $all
}
function Set-Desk([string]$id, [bool]$on) {
  $State.desk[$id] = @{ on = $on; at = Get-Now }
  Show-Cards; Save-State
  Add-ToTray 'tick' "desk|$(if ($on) { 'on' } else { 'off' })|$id" $null
}
function Get-Sent([string]$id) { if ($script:Glance -and $script:Glance.PSObject.Properties['cards']) { $script:Glance.cards | Where-Object { $_.id -eq $id } | Select-Object -First 1 } }
# Written here, and not in the summary yet. The newest is first.
function Get-Added([string]$what) { $made = if ($script:Glance) { $script:Glance.made } else { 0 }; $l = @($script:Added | Where-Object { $_.what -eq $what -and $_.at -gt $made }); [array]::Reverse($l); $l }
function Get-When($i) {
  if (-not $i.on) { return '' }
  $n = ([DateTime]$i.on - (Get-Date).Date).Days
  $d = if ($n -eq 0) { if ($i.at) { return $i.at }; 'Today' } elseif ($n -eq 1) { 'Tomorrow' } else { ([DateTime]$i.on).ToString('d MMM', $English) }
  "$d $($i.at)".Trim()
}
# Each line of a card, and the words at its side.
function Get-CardLines([string]$id) {
  $g = $script:Glance; $today = (Get-Date).ToString('yyyy-MM-dd', $Plain); $sent = Get-Sent $id
  switch ($id) {
    'today' { foreach ($i in @(Get-Day 0)) { @{ i = $i; side = Get-Side $i $today } } }
    'todo' { foreach ($a in @(Get-Added 'todo')) { @{ i = [pscustomobject]@{ t = $a.text; p = 'todo' }; side = 'new' } }; if ($g) { foreach ($i in @($g.tasks)) { if ($i) { @{ i = $i; side = $(if ($i.due) { ([DateTime]$i.due).ToString('d MMM', $English) }) } } } } }
    'shopping' { foreach ($a in @(Get-Added 'shopping')) { @{ i = [pscustomobject]@{ t = $a.text; p = 'shopping' }; side = '' } }; if ($g) { foreach ($i in @($g.shopping)) { if ($i) { @{ i = $i; side = '' } } } } }
    'notes' { foreach ($a in @(Get-Added 'note')) { @{ i = [pscustomobject]@{ t = $a.text; p = 'notes' }; side = '' } }; if ($sent) { foreach ($i in @($sent.lines)) { if ($i) { @{ i = $i; side = '' } } } } }
    'diary' {
      $new = @(Get-Added 'diary' | Where-Object { $_.day -eq $today }); [array]::Reverse($new)
      $text = @(if ($sent -and $sent.day -eq $today -and $sent.text) { $sent.text -split "`r?`n" }) + @($new | ForEach-Object { "$($_.time) $($_.text)" -split "`n" })
      foreach ($t in $text) { if ($t) { @{ text = $t } } }
    }
    default { if ($sent) { foreach ($i in @($sent.lines)) { if ($i) { @{ i = $i; side = Get-When $i } } } } }
  }
}
$Empty = @{ diary = 'Nothing written today yet.'; notes = 'No quick notes yet.'; today = 'Nothing on today.'; todo = 'No tasks on your list.'; shopping = 'Nothing to buy.' }
function Show-Card($c, [string]$title) {
  $lines = @(Get-CardLines $c.id)
  $under = if ($script:Tray.Count -and -not $script:Online) { 'Waiting for a connection' } elseif ($c.id -in 'diary', 'today') { (Get-Date).ToString('dddd d MMMM', $English) } else { '' }
  $done = @($lines | ForEach-Object { if ($_.i) { [bool](Test-Ticked $_.i) } })
  $key = ConvertTo-Json @($title, $under, $lines, $done) -Depth 5 -Compress
  if ($key -eq $c.key) { return } # left alone, so that nothing moves while it is being read
  $c.key = $key
  $c.ui.Name.Text = $title; $c.win.Title = "Life dashboard card: $title"; $c.ui.Under.Text = $under; $c.ui.Under.Visibility = if ($under) { 'Visible' } else { 'Collapsed' }
  $c.ui.Rows.Children.Clear()
  $flat = -not @($lines | Where-Object { $_.i -and $_.i.tick }).Count # no boxes to line up with
  foreach ($l in $lines) {
    if ($l.i) { Add-Row $l.i $l.side $c.ui.Rows -Flush:$flat; continue }
    $row = New-Object Windows.Controls.DockPanel; $row.Margin = '8,3,4,3'; $words = $l.text
    if ($words -match '^(\d\d:\d\d) (.*)$') { $words = $Matches[2]; $w = New-Object Windows.Controls.TextBlock; $w.Text = $Matches[1]; $w.Foreground = $Faint; $w.FontSize = 12; $w.Width = 42; $w.Margin = '0,1,0,0'; $null = $row.Children.Add($w) }
    $x = New-Object Windows.Controls.TextBlock; $x.Text = $words; $x.TextWrapping = 'Wrap'; $x.Foreground = $White; $null = $row.Children.Add($x); $null = $c.ui.Rows.Children.Add($row)
  }
  if (-not $lines.Count) { Add-Note $(if ($Empty[$c.id]) { $Empty[$c.id] } else { 'Nothing here just now.' }) $c.ui.Rows }
  if ($c.id -eq 'diary') { $c.ui.Rows.Parent.ScrollToEnd() } # the last thing written
}
function Show-Cards {
  $want = @(Get-Desk); $ids = @($want | ForEach-Object { $_.id })
  foreach ($id in @($script:Cards.Keys)) { if ($id -notin $ids) { Close-Card $id } }
  foreach ($w in (@($want | Where-Object { (Get-Sent $_.id).at }) + @($want | Where-Object { -not (Get-Sent $_.id).at }))) { # those with a place of their own first, so that the rest keep clear of them
    $sent = Get-Sent $w.id
    if (-not $script:Cards.ContainsKey($w.id)) { New-Card $w.id $sent }
    elseif ($sent -and $sent.at -and $State.cards[$w.id].drop -ne "$($sent.at)") { Move-Card $script:Cards[$w.id] $sent.at } # dropped there again
    Show-Card $script:Cards[$w.id] $w.t
  }
}
function New-Card([string]$id, $sent) {
  $win = [Windows.Markup.XamlReader]::Parse($CardLook.Replace('<!--resources-->', [regex]::Match($PanelLook, '(?s)<Window\.Resources>.*</Window\.Resources>').Value))
  $c = @{ id = $id; win = $win; key = ''; ui = @{} }; foreach ($n in 'Head', 'Off', 'Go', 'Name', 'Under', 'Box', 'Hint', 'Words', 'Rows', 'Corner') { $c.ui[$n] = $win.FindName($n) }
  $win.Tag = $id; foreach ($n in 'Head', 'Off', 'Go', 'Words', 'Corner') { $c.ui[$n].Tag = $id }
  $kind = if ($Own.Contains($id)) { $Own[$id][1] } else { '' }
  if ($kind) { $c.ui.Hint.Text = $Own[$id][2]; [Windows.Automation.AutomationProperties]::SetName($c.ui.Words, $Own[$id][2]); if ($script:Drafts[$id]) { $c.ui.Words.Text = $script:Drafts[$id]; $c.ui.Hint.Visibility = 'Hidden' } } else { $c.ui.Box.Visibility = 'Collapsed' }
  $was = $State.cards[$id]
  $win.Width = if ($was.w) { $was.w } else { 310 }; $win.Height = if ($was.h) { $was.h } else { 290 }
  $win.Owner = $Owner; $c.handle = (New-Object Windows.Interop.WindowInteropHelper $win).EnsureHandle()
  $script:Cards[$id] = $c
  if ($null -ne $was.x) { $win.Left = $was.x; $win.Top = $was.y; Set-CardInside $c } elseif ($sent -and $sent.at) { Move-Card $c $sent.at } else { Set-FreePlace $c }
  $win.Add_MouseEnter({ param($s) $c = $script:Cards[$s.Tag]; if ($c) { foreach ($n in 'Off', 'Go') { Move-To $c.ui[$n] ([Windows.UIElement]::OpacityProperty) 1 } } })
  $win.Add_MouseLeave({ param($s) $c = $script:Cards[$s.Tag]; if ($c) { foreach ($n in 'Off', 'Go') { Move-To $c.ui[$n] ([Windows.UIElement]::OpacityProperty) 0 } } })
  $win.Add_Closing({ param($s, $e) if ($script:Cards.ContainsKey($s.Tag)) { $e.Cancel = $true } })
  $win.Add_Deactivated({ try { Save-Drafts; $script:Left = $true } catch { Write-Problem $_ } })
  $c.ui.Head.Add_MouseLeftButtonDown({ param($s, $e) try { $c = $script:Cards[$s.Tag]; $e.Handled = $true; $c.win.DragMove(); Set-CardInside $c; Save-Card $c; Set-Level -Now } catch { Write-Problem $_ } })
  $c.ui.Corner.Add_DragDelta({ param($s, $e) $w = $script:Cards[$s.Tag].win; $w.Width = [Math]::Max(230, [Math]::Min(700, $w.Width + $e.HorizontalChange)); $w.Height = [Math]::Max(150, [Math]::Min(1000, $w.Height + $e.VerticalChange)) })
  $c.ui.Corner.Add_DragCompleted({ param($s) try { Set-CardInside $script:Cards[$s.Tag]; Save-Card $script:Cards[$s.Tag] } catch { Write-Problem $_ } })
  $c.ui.Off.Add_Click({ param($s) try { Set-Desk $s.Tag $false } catch { Write-Problem $_ } })
  $c.ui.Go.Add_Click({ param($s) try { $id = $s.Tag; Open-Page $(if ($Own.Contains($id)) { $Own[$id][3] } else { $id -replace '^page:' }) } catch { Write-Problem $_ } })
  $c.ui.Words.Add_TextChanged({ param($s) $c = $script:Cards[$s.Tag]; if ($c) { $c.ui.Hint.Visibility = if ($s.Text) { 'Hidden' } else { 'Visible' } } })
  $c.ui.Words.Add_PreviewKeyDown({ param($s, $e) try { if ($e.Key -eq 'Return' -and -not ([Windows.Input.Keyboard]::Modifiers -band [Windows.Input.ModifierKeys]::Shift)) { $e.Handled = $true; Save-CardWords $script:Cards[$s.Tag] } } catch { Write-Problem $_ } })
  $win.Show(); Save-Card $c; Set-Level -Now
}
function Save-CardWords($c) {
  $text = $c.ui.Words.Text.Replace("`r`n", "`n").Trim()
  if (-not $text) { return }
  Add-Words $Own[$c.id][1] $text $null
  $c.ui.Words.Clear(); Save-Drafts
}
# Words still in its box are kept: they go to the dashboard like any others.
function Close-Card([string]$id) {
  $c = $script:Cards[$id]; if ($Own.Contains($id) -and $Own[$id][1]) { Save-CardWords $c }
  $script:Cards.Remove($id); $State.cards.Remove($id); $c.win.Close()
}
function Save-Card($c) { $was = $State.cards[$c.id]; $State.cards[$c.id] = @{ x = $c.win.Left; y = $c.win.Top; w = $c.win.Width; h = $c.win.Height; drop = $was.drop }; Save-State }
# Words that were begun and not saved outlive a restart.
function Save-Drafts {
  $now = @{}; foreach ($c in $script:Cards.Values) { if ($c.ui.Words.Text) { $now[$c.id] = $c.ui.Words.Text } }
  if ((ConvertTo-Json $now -Compress) -eq (ConvertTo-Json $script:Drafts -Compress)) { return }
  $script:Drafts = $now
  if ($now.Count) { Save-Locked $DraftFile (ConvertTo-Json $now -Compress) } elseif (Test-Path -LiteralPath $DraftFile) { Remove-Item -LiteralPath $DraftFile -Force }
}
function Set-CardInside($c) {
  $w = $c.win; $a = Get-Area ($w.Left + $w.Width / 2) ($w.Top + 30)
  $w.Left = [Math]::Max($a.l - 10, [Math]::Min($a.r - $w.Width + 10, $w.Left)); $w.Top = [Math]::Max($a.t - 10, [Math]::Min([Math]::Max($a.t, $a.b - $w.Height + 10), $w.Top))
}
function Move-Card($c, $at) { $c.win.Left = $at[0]; $c.win.Top = $at[1]; Set-CardInside $c; Save-Card $c; $State.cards[$c.id].drop = "$at"; Save-State }
# Down the right-hand side, clear of the orb and the other cards, then in the next column.
function Set-FreePlace($c) {
  $a = Get-Area ($Orb.Left + 75) ($Orb.Top + 75); $w = $c.win.Width; $size = 150 * $State.size
  $taken = @(@{ x = $Orb.Left; y = $Orb.Top; w = $size; h = $size }) + @($script:Cards.Values | Where-Object { $_.id -ne $c.id } | ForEach-Object { @{ x = $_.win.Left; y = $_.win.Top; w = $_.win.Width; h = $_.win.Height } })
  foreach ($h in $c.win.Height, 190) { # shorter when there is no room at its full height
    for ($x = $a.r - $w; $x -ge $a.l; $x -= $w) { for ($y = $a.t; $y + $h -le $a.b; $y += 10) {
      if (-not @($taken | Where-Object { $x -lt $_.x + $_.w -and $_.x -lt $x + $w -and $y -lt $_.y + $_.h -and $_.y -lt $y + $h }).Count) { $c.win.Left = $x; $c.win.Top = $y; $c.win.Height = $h; return }
    } }
  }
  $n = 36 * ($script:Cards.Count - 1); $c.win.Left = $a.r - $w - $n; $c.win.Top = $a.t + $n # with no room left, one a little below the other
}

# ---------------------------------------------------------------- The cat, if his own helper is here
$CatPort = 47315; $script:CatIs = 'none'
function Ask-Cat($what, [scriptblock]$then) { Start-Ask "http://127.0.0.1:$CatPort/$what" @{ Origin = ([Uri]$Site).GetLeftPart('Authority') } @{} 3 $then }
function Get-CatName { if ($script:Glance -and $script:Glance.cat) { $script:Glance.cat } else { 'the cat' } }
function Show-Cat { $ui.Cat.Content = if ($script:CatIs -eq 'out') { "Send $(Get-CatName) in" } else { "Call $(Get-CatName)" } }
function Call-Cat {
  if ($script:CatIs -eq 'out') { Ask-Cat 'home' { param($ok) if ($ok) { $script:CatIs = 'home' }; Show-Cat }; return }
  # Without his helper, or before it has been sent his pictures, the dashboard says how to let him out.
  Ask-Cat 'out' { param($ok, $a) if ($ok -and $a.out) { $script:CatIs = 'out'; Show-Cat; Say "$(Get-CatName) is on his way.".Replace('the cat', 'The cat') } else { Say "$(Get-CatName) is not set up on this desktop yet. Settings shows how, under Your cat.".Replace('the cat', 'The cat'); Start-Process "$Site#preferences" } }
}

# ---------------------------------------------------------------- The scene in the glass
function Set-Colour($name, $value) { $part = $Orb.FindName($name); $part.Color = [Windows.Media.ColorConverter]::ConvertFromString($value) }
# Near enough for Edinburgh: when the sun rises and sets, by the day of the year.
function Get-Light {
  $now = (Get-Date).ToUniversalTime(); $h = $now.TimeOfDay.TotalHours; $k = [Math]::Cos(2 * [Math]::PI * ($now.DayOfYear + 10) / 365)
  $rise = 6.1 + 2.5 * $k; $set = 18.2 - 2.6 * $k
  if ([Math]::Abs($h - $rise) -lt .8) { 'dawn' } elseif ([Math]::Abs($h - $set) -lt .8) { 'dusk' } elseif ($h -gt $rise -and $h -lt $set) { 'day' } else { 'night' }
}
$Skies = @{ # sky top, sky bottom, far hills, trees, ground top, ground bottom, moon or sun, its glow
  night = '#FF0A1028', '#FF2A3A70', '#FF1B2650', '#FF0F1937', '#FF25335F', '#FF0B1230', '#FFF3F1E4', 'E8EEFF'
  dawn = '#FF2D3364', '#FFE8A284', '#FF5A4A78', '#FF2A2850', '#FF4B4470', '#FF1E1E40', '#FFFFE3B8', 'FFD9A0'
  day = '#FF3F6EA8', '#FFB4D2E8', '#FF6C8FB4', '#FF27486A', '#FF53789A', '#FF24405E', '#FFFFF4CF', 'FFF2C0'
  dusk = '#FF231F4C', '#FFCF7882', '#FF54406C', '#FF251F42', '#FF41365F', '#FF17152F', '#FFFFD7B0', 'FFB890'
}
$script:Scene = ''
function Set-Scene {
  $light = if ($Trial -and $script:TrialLight) { $script:TrialLight } else { Get-Light }
  $fall = if ($script:Glance -and $script:Glance.night) { $script:Glance.night } else { 'rain' }
  $accent = if ($script:Glance -and $script:Glance.accent -match '^#[0-9a-fA-F]{6}$') { $script:Glance.accent.Substring(1) } else { 'F2B066' }
  $still = $script:Glance -and $script:Glance.calm
  $next = "$light $fall $accent $still"
  if ($next -eq $script:Scene) { return }
  $script:Scene = $next
  $c = $Skies[$light]; $n = 0
  foreach ($part in 'Sky0', 'Sky1', 'Far', 'Trees', 'Ground0', 'Ground1', 'Moon') { Set-Colour $part $c[$n]; $n++ }
  Set-Colour 'MoonGlow' "#70$($c[7])"; Set-Colour 'MoonEdge' "#00$($c[7])"
  Set-Colour 'Halo0' "#00$accent"; Set-Colour 'Halo1' "#66$accent"; Set-Colour 'Halo2' "#1E$accent"; Set-Colour 'Halo3' "#00$accent"
  $look.Stars.Opacity = @{ night = 1; dawn = .35; day = 0; dusk = .5 }[$light]
  $look.Fall.Children.Clear()
  $dice = New-Object Random 7
  if ($fall -in 'rain', 'snow') {
    # The same drops twice, one height apart, so that the loop has no seam.
    foreach ($i in 1..$(if ($fall -eq 'snow') { 22 } else { 20 })) {
      $x = $dice.Next(2, 98); $y = $dice.Next(0, 100); $far = .35 + $dice.NextDouble() * .5
      foreach ($up in 0, 100) {
        $d = if ($fall -eq 'snow') { New-Object Windows.Shapes.Ellipse -Property @{ Width = 1 + 1.6 * $far; Height = 1 + 1.6 * $far; Fill = $Flake } } else { New-Object Windows.Shapes.Line -Property @{ X1 = 0; Y1 = 0; X2 = -1; Y2 = 5 * $far + 2; Stroke = $Drop; StrokeThickness = .8 } }
        $d.Opacity = $far; [Windows.Controls.Canvas]::SetLeft($d, $x); [Windows.Controls.Canvas]::SetTop($d, $y - $up); $null = $look.Fall.Children.Add($d)
      }
    }
  }
  $moves = ($Trial -or [Windows.SystemParameters]::ClientAreaAnimation) -and -not $still
  Start-Loop $look.Fall.RenderTransform 'Y' 0 100 $(if ($fall -eq 'snow') { 11 } else { 1.9 }) ($moves -and $fall -ne 'still')
  Start-Loop $look.Halo 'Opacity' .4 .8 3.6 $moves -Back
  $wait = 0
  foreach ($s in $look.Smoke1, $look.Smoke2) { Start-Loop $s.RenderTransform 'Y' 0 -22 5 $moves $wait; Start-Loop $s.RenderTransform 'X' 0 7 5 $moves $wait; Start-Loop $s 'Opacity' .75 0 5 $moves $wait; $wait += 2.5 }
}
function Start-Loop($of, [string]$what, [double]$from, [double]$to, [double]$seconds, [bool]$on, [double]$wait = 0, [switch]$Back) {
  $property = switch ($what) { 'Y' { [Windows.Media.TranslateTransform]::YProperty } 'X' { [Windows.Media.TranslateTransform]::XProperty } default { [Windows.UIElement]::OpacityProperty } }
  if (-not $on) { $of.BeginAnimation($property, $null); return }
  $a = New-Object Windows.Media.Animation.DoubleAnimation $from, $to, (New-Object Windows.Duration ([TimeSpan]::FromSeconds($seconds)))
  $a.RepeatBehavior = [Windows.Media.Animation.RepeatBehavior]::Forever; $a.AutoReverse = [bool]$Back; $a.BeginTime = [TimeSpan]::FromSeconds($wait)
  [Windows.Media.Animation.Timeline]::SetDesiredFrameRate($a, 20)
  $of.BeginAnimation($property, $a)
}
function Move-To($of, $property, [double]$to) { $of.BeginAnimation($property, (New-Object Windows.Media.Animation.DoubleAnimation $to, (New-Object Windows.Duration ([TimeSpan]::FromMilliseconds(180))))) }

# ---------------------------------------------------------------- Where it stands
function Set-Size { $s = $Orb.FindName('Size'); $middle = @(($Orb.Left + 75 * $s.ScaleX), ($Orb.Top + 75 * $s.ScaleY)); $s.ScaleX = $s.ScaleY = $State.size; $Orb.UpdateLayout(); if ($Orb.IsVisible) { $Orb.Left = $middle[0] - 75 * $State.size; $Orb.Top = $middle[1] - 75 * $State.size } }
function Save-State { $State.x = $Orb.Left; $State.y = $Orb.Top; ConvertTo-Json $State -Depth 5 | Set-Content -LiteralPath $StateFile -Encoding Ascii }
# Screens in this window's own units. One that was unplugged must not take the orb with it.
function Get-Area([double]$x, [double]$y) {
  $a = [Windows.Forms.Screen]::FromPoint((New-Object Drawing.Point ([int]($x * $Dpi)), ([int]($y * $Dpi)))).WorkingArea
  @{ l = $a.Left / $Dpi; t = $a.Top / $Dpi; r = $a.Right / $Dpi; b = $a.Bottom / $Dpi }
}
function Set-Inside {
  $half = 75 * $State.size; $edge = 50 * $State.size; $x = $Orb.Left + $half; $y = $Orb.Top + $half; $a = Get-Area $x $y
  $Orb.Left = [Math]::Max($a.l + $edge, [Math]::Min($a.r - $edge, $x)) - $half; $Orb.Top = [Math]::Max($a.t + $edge, [Math]::Min($a.b - $edge, $y)) - $half
}
function Show-Panel {
  $ui.Day.Text = (Get-Date).ToString('dddd d MMMM', $English); Say ''
  if ($script:Tab -eq 'options') { $script:Tab = 'today' }
  Show-Kind; Show-Rows; Show-Sum; Show-Cat; Get-Glance; Send-Tray
  Ask-Cat 'hello' { param($ok, $a) $script:CatIs = if (-not $ok) { 'none' } elseif ($a.out) { 'out' } else { 'home' }; Show-Cat }
  $Panel.Show(); Set-PanelPlace
  $null = $Panel.Activate(); $null = $ui.Words.Focus(); $ui.Words.CaretIndex = $ui.Words.Text.Length
}
# When only its height changes, its top stays where it is.
function Set-PanelPlace([switch]$Stay) {
  $half = 75 * $State.size; $x = $Orb.Left + $half; $y = $Orb.Top + $half; $a = Get-Area $x $y; $gap = 56 * $State.size
  $w = $Panel.ActualWidth; $h = $Panel.ActualHeight
  $left = if ($x + $gap + $w -le $a.r) { $x + $gap } else { $x - $gap - $w }
  $Panel.Left = [Math]::Max($a.l, [Math]::Min($a.r - $w, $left)); $Panel.Top = [Math]::Max($a.t, [Math]::Min($a.b - $h, $(if ($Stay) { $Panel.Top } else { $y - $h / 2 })))
}

function Start-Orb {
  if (-not (Enter-Only 0)) { return }
  if (Test-Path -LiteralPath $StopFile) { Remove-Item -LiteralPath $StopFile -Force }
  $script:End = 'stop'
  try {
    Add-Type -AssemblyName PresentationFramework, PresentationCore, WindowsBase, System.Xaml, System.Windows.Forms, System.Drawing, System.Net.Http, UIAutomationClient, UIAutomationTypes
    $script:Secret = Read-Locked $KeyFile
    if (-not $script:Secret) { throw 'The key is missing.' }
    $script:Plain = [Globalization.CultureInfo]::InvariantCulture; $script:English = [Globalization.CultureInfo]::GetCultureInfo('en-GB')
    $script:State = @{ x = $null; y = $null; size = .8; above = $false; cards = @{}; desk = @{}; list = @() }
    try { $was = Get-Content -LiteralPath $StateFile -Raw | ConvertFrom-Json; foreach ($k in 'x', 'y', 'size', 'above') { if ($null -ne $was.$k) { $script:State[$k] = $was.$k } }
      foreach ($k in 'cards', 'desk') { $script:State[$k] = ConvertTo-Table $was.$k }; $script:State.list = @($was.list | Where-Object { $_ }) } catch { }
    try { $left = Read-Locked $TrayFile; if ($left) { $script:Tray = @(ConvertFrom-Json $left | ForEach-Object { $_ }) } } catch { Write-Problem $_ }
    try { $left = Read-Locked $AddedFile; if ($left) { $script:Added = @(ConvertFrom-Json $left | ForEach-Object { $_ }) } } catch { Write-Problem $_ }
    try { $left = Read-Locked $DraftFile; if ($left) { $script:Drafts = ConvertTo-Table (ConvertFrom-Json $left) } } catch { Write-Problem $_ }
    $script:Http = New-Object Net.Http.HttpClient; $script:Http.Timeout = [Threading.Timeout]::InfiniteTimeSpan
    $script:Pump = [Windows.Threading.Dispatcher]::CurrentDispatcher
    $script:White = New-Brush '#FFE9ECF5'; $script:Faint = New-Brush '#FFA3ADC8'; $script:Warm = New-Brush '#FFF2B066'; $script:Chosen = New-Brush '#2EFFFFFF'; $script:Clear = New-Brush '#00FFFFFF'
    $script:Lit = New-Brush '#FFFFD58C'; $script:Dark = New-Brush '#FF241E38'; $script:Flake = New-Brush '#FFF2F5FF'; $script:Drop = New-Brush '#FFB9CDF5'
    $dice = New-Object Random 3
    $stars = -join (1..16 | ForEach-Object { '<Ellipse Canvas.Left="{0}" Canvas.Top="{1}" Width="{2}" Height="{2}" Fill="#FFFFFFFF" Opacity="{3}"/>' -f $dice.Next(8, 92), $dice.Next(6, 44), (@('.9', '1.3')[$dice.Next(2)]), (@('.4', '.6', '.85')[$dice.Next(3)]) })
    $script:Orb = [Windows.Markup.XamlReader]::Parse($OrbLook.Replace('<!--stars-->', $stars)); $script:Panel = [Windows.Markup.XamlReader]::Parse($PanelLook)
    $script:look = @{}; foreach ($n in 'Whole', 'Globe', 'Halo', 'Stars', 'Fall', 'Light', 'Smoke1', 'Smoke2', 'Pane1', 'Pane2', 'Pane3') { $script:look[$n] = $Orb.FindName($n) }
    $script:ui = @{}; foreach ($n in 'Day', 'Sum', 'Shut', 'Kinds', 'Hint', 'Words', 'Save', 'Due', 'Said', 'Tabs', 'Rows', 'More', 'Open', 'Cat') { $script:ui[$n] = $Panel.FindName($n) }
    $script:Tab = 'today'; $script:Dragging = $false; $script:Busy = $false

    foreach ($k in $Kinds.Keys) {
      $b = New-Object Windows.Controls.Button; $b.Tag = $k; $b.Margin = '3,0,3,0'; $b.Padding = '4,8'
      $s = New-Object Windows.Controls.StackPanel; $g = New-Object Windows.Controls.TextBlock; $g.FontFamily = 'Segoe MDL2 Assets'; $g.FontSize = 17; $g.HorizontalAlignment = 'Center'; $g.Text = [string][char]$Kinds[$k][1]
      $x = New-Object Windows.Controls.TextBlock; $x.Text = $Kinds[$k][0]; $x.FontSize = 12; $x.Margin = '0,4,0,0'; $x.HorizontalAlignment = 'Center'; $null = $s.Children.Add($g); $null = $s.Children.Add($x); $b.Content = $s
      [Windows.Automation.AutomationProperties]::SetName($b, $Kinds[$k][0])
      $b.Add_Click({ param($s) try { $script:Kind = $s.Tag; Say ''; Show-Kind; $null = $ui.Words.Focus() } catch { Write-Problem $_ } }); $null = $ui.Kinds.Children.Add($b)
    }
    foreach ($d in @('', 'No date'), @('today', 'Today'), @('tomorrow', 'Tomorrow')) {
      $b = New-Object Windows.Controls.Button; $b.Tag = $d[0]; $b.Content = $d[1]; $b.Padding = '10,6'; $b.Margin = '0,0,4,0'; $b.FontSize = 12.5; [Windows.Automation.AutomationProperties]::SetName($b, "Due: $($d[1])")
      $b.Add_Click({ param($s) try { $script:Due = $s.Tag; Show-Kind; $null = $ui.Words.Focus() } catch { Write-Problem $_ } }); $null = $ui.Due.Children.Add($b)
    }
    foreach ($t in @('today', 'Today'), @('week', 'Next 7 days'), @('tasks', 'Tasks'), @('shopping', 'To buy'), @('keep', 'Important')) {
      $b = New-Object Windows.Controls.Button; $b.Tag = $t[0]; $b.Content = $t[1]; $b.Padding = '8,5'; $b.Margin = '0,0,2,0'; $b.FontSize = 12.5; [Windows.Automation.AutomationProperties]::SetName($b, "Show: $($t[1])")
      $b.Add_Click({ param($s) try { $script:Tab = $s.Tag; Show-Rows } catch { Write-Problem $_ } }); $null = $ui.Tabs.Children.Add($b)
    }
    $ui.Words.Add_TextChanged({ if ($ui.Words.Text -and $ui.Said.Text) { Say '' }; $ui.Hint.Visibility = if ($ui.Words.Text) { 'Hidden' } else { 'Visible' } })
    $ui.Words.Add_PreviewKeyDown({ param($s, $e) try { if ($e.Key -eq 'Return' -and -not ([Windows.Input.Keyboard]::Modifiers -band [Windows.Input.ModifierKeys]::Shift)) { $e.Handled = $true; Save-Words } } catch { Write-Problem $_ } })
    $ui.Save.Add_Click({ try { Save-Words } catch { Write-Problem $_; Say 'That could not be saved. Your words are still here.' } })
    $ui.Shut.Add_Click({ $Panel.Hide() }); $ui.Open.Add_Click({ try { Open-Page '' } catch { Write-Problem $_ } }); $ui.Cat.Add_Click({ try { Call-Cat } catch { Write-Problem $_ } })
    $ui.More.Add_Click({ try { $script:Tab = if ($script:Tab -eq 'options') { 'today' } else { 'options' }; Show-Rows } catch { Write-Problem $_ } })
    $Panel.Add_PreviewKeyDown({ param($s, $e) if ($e.Key -eq 'Escape') { $e.Handled = $true; $Panel.Hide() } })
    $Panel.Add_Deactivated({ if (-not $script:Busy) { $Panel.Hide() } }) # what was being written is still there next time
    $Panel.Add_SizeChanged({ if ($Panel.IsVisible) { try { Set-PanelPlace -Stay } catch { Write-Problem $_ } } })
    $Panel.Add_Closing({ param($s, $e) $e.Cancel = $true; $Panel.Hide() }); $Orb.Add_Closing({ param($s, $e) $e.Cancel = $true })

    $look.Globe.Add_MouseEnter({ Move-To $look.Whole ([Windows.UIElement]::OpacityProperty) 1; foreach ($p in [Windows.Media.ScaleTransform]::ScaleXProperty, [Windows.Media.ScaleTransform]::ScaleYProperty) { Move-To $Orb.FindName('Lift') $p 1.07 } })
    $look.Globe.Add_MouseLeave({ Move-To $look.Whole ([Windows.UIElement]::OpacityProperty) .88; foreach ($p in [Windows.Media.ScaleTransform]::ScaleXProperty, [Windows.Media.ScaleTransform]::ScaleYProperty) { Move-To $Orb.FindName('Lift') $p 1 } })
    $look.Globe.Add_MouseLeftButtonDown({
      param($s, $e)
      try {
        $e.Handled = $true; $x = $Orb.Left; $y = $Orb.Top; $script:Dragging = $true; $Panel.Hide()
        $Orb.DragMove() # comes back once the button is let go
        $script:Dragging = $false
        if ([Math]::Abs($Orb.Left - $x) + [Math]::Abs($Orb.Top - $y) -lt 4) { $Orb.Left = $x; $Orb.Top = $y; Open-Page '' } else { Set-Inside; Save-State }
        Set-Level -Now
      } catch { Write-Problem $_ } finally { $script:Dragging = $false }
    })
    $look.Globe.Add_MouseRightButtonUp({ param($s, $e) try { $e.Handled = $true; Show-Panel } catch { Write-Problem $_ } })

    # Owned by a small tool window that is never shown, which keeps both out of Alt Tab.
    $script:Owner = New-Object Windows.Window -Property @{ WindowStyle = 'ToolWindow'; ShowInTaskbar = $false; ShowActivated = $false; Width = 1; Height = 1; Left = -20000; Top = -20000; Title = 'Desktop orb' }
    $null = (New-Object Windows.Interop.WindowInteropHelper $Owner).EnsureHandle(); $Owner.Show(); $Owner.Hide()
    $Orb.Owner = $Owner; $Panel.Owner = $Owner; $Panel.Topmost = $true
    $script:Handle = (New-Object Windows.Interop.WindowInteropHelper $Orb).EnsureHandle()
    $script:Dpi = [Windows.Interop.HwndSource]::FromHwnd($Handle).CompositionTarget.TransformToDevice.M11
    $script:Listen = New-Object Windows.Threading.DispatcherTimer; $Listen.Interval = [TimeSpan]::FromMilliseconds(120); $Listen.Add_Tick({ Receive-Answers })
    Set-Size
    if ($null -eq $State.x) { $a = [Windows.SystemParameters]::WorkArea; $State.x = $a.Right - 190 * $State.size; $State.y = $a.Top + 40 }
    $Orb.Left = $State.x; $Orb.Top = $State.y; Set-Inside
    Show-Kind; Set-Scene; Show-Sum; $Orb.Show(); Set-Level -Now
    Show-Cards
    Get-Glance; Add-ToTray 'tick' 'desk|v|2' $null # so that the dashboard knows it can send cards
    $script:Beat = New-Object Windows.Threading.DispatcherTimer; $Beat.Interval = [TimeSpan]::FromMilliseconds(700)
    $script:Minute = ''; $script:Near = $false; $script:Left = $false
    $Beat.Add_Tick({
      try {
        if (Test-Path -LiteralPath $StopFile) { $script:End = 'stop'; Save-Drafts; $Pump.InvokeShutdown(); return }
        Set-Level -Now:$script:Left; $script:Left = $false # a card that was used goes back beneath
        $m = (Get-Date).ToString('HH:mm')
        if ($m -ne $script:Minute) { $script:Minute = $m; Set-Scene; Show-Sum; Show-Cards; if ($script:Tray.Count) { Send-Tray } } # a new day, or a connection that came back
        # Often while the dashboard is in front, and once more as it is left, so that what is changed there shows here at once.
        $front = Invoke-Call 'GetForegroundWindow' @(); $near = $front -and (Get-Words 'GetWindowText' $front) -match " $([char]0xB7) Life($| - |\s)"
        $since = ((Get-Date) - $script:LookedAt).TotalSeconds
        if ($since -ge 600 -or ($near -and $since -ge 5) -or ($script:Near -and -not $near)) { Get-Glance }
        $script:Near = $near
        if ($Trial) { Write-Trial }
      } catch { Write-Problem $_ }
    })
    $Beat.Start()
    Set-Content -LiteralPath $AwakeFile '' -Encoding Ascii
    [Windows.Threading.Dispatcher]::Run()
  } catch { Write-Problem $_ } finally {
    # Taken off before the next copy is let in, so that a set-up that is waiting never loses its files half way.
    try { if ($script:End -eq 'remove') { Uninstall } } finally { $Only.ReleaseMutex() }
  }
}
function Find-Places($from) {
  $at = @{}; $all = New-Object Collections.Queue; $all.Enqueue($from)
  while ($all.Count) {
    $v = $all.Dequeue(); for ($i = 0; $i -lt [Windows.Media.VisualTreeHelper]::GetChildrenCount($v); $i++) { $all.Enqueue([Windows.Media.VisualTreeHelper]::GetChild($v, $i)) }
    if (($v -is [Windows.Controls.Button] -or $v -is [Windows.Controls.TextBox]) -and $v.IsVisible) { $n = [Windows.Automation.AutomationProperties]::GetName($v); if (-not $n) { $n = [string]$v.Content }; $p = $v.PointToScreen((New-Object Windows.Point ($v.ActualWidth / 2), ($v.ActualHeight / 2))); $at[$n] = @([int]$p.X, [int]$p.Y) }
  }
  $at
}
# Only for the test: where everything is on the screen, and a chosen time of day.
function Write-Trial {
  $file = Join-Path $Folder 'light.txt'; if (Test-Path -LiteralPath $file) { $script:TrialLight = (Get-Content -LiteralPath $file -Raw).Trim(); Set-Scene }
  $at = if ($Panel.IsVisible) { Find-Places $Panel } else { @{} }
  $cards = @{}
  foreach ($k in $script:Cards.Values) { $h = $k.ui.Name.PointToScreen((New-Object Windows.Point 20, 8)); $z = $k.ui.Corner.PointToScreen((New-Object Windows.Point 9, 9)); $cards[$k.id] = @{ head = @([int]$h.X, [int]$h.Y); corner = @([int]$z.X, [int]$z.Y); w = $k.win.Width; h = $k.win.Height; at = Find-Places $k.win; rows = $k.ui.Rows.Children.Count; above = $k.win.Topmost; words = $k.ui.Words.Text } }
  $c = $look.Globe.PointToScreen((New-Object Windows.Point 50, 50))
  $now = @{ orb = @([int]$c.X, [int]$c.Y); open = $Panel.IsVisible; at = $at; words = $ui.Words.Text; said = $ui.Said.Text; sum = $ui.Sum.Text; above = $script:Above; tray = $script:Tray.Count; rows = $ui.Rows.Children.Count; cards = $cards }
  $new = Join-Path $Folder 'trial.new'; [IO.File]::WriteAllText($new, (ConvertTo-Json $now -Depth 7)); Move-Item -LiteralPath $new (Join-Path $Folder 'trial.json') -Force
}

# ---------------------------------------------------------------- Coming and going
function Uninstall {
  foreach ($path in $Shortcut, $KeyFile, $StateFile, $TrayFile, $AddedFile, $DraftFile, $Problems, $StopFile, $AwakeFile, $Installed) { if (Test-Path -LiteralPath $path) { Remove-Item -LiteralPath $path -Force } }
  # Only when it is empty. Remove-Item would stop to ask about a file that a set-up puts there at this very moment, in a window nobody sees.
  try { [IO.Directory]::Delete($Folder) } catch { }
}
# Only one copy runs at a time. A new one asks the old one to stop, and waits for it.
$Only = New-Object Threading.Mutex $false, 'LifeDashboardOrb'
function Enter-Only([int]$wait) { try { $Only.WaitOne($wait) } catch [Threading.AbandonedMutexException] { $true } }
function Stop-Background {
  try { Set-Content -LiteralPath $StopFile '' -Encoding Ascii } catch { } # no folder: that copy is taking itself off already
  $free = Enter-Only 15000
  if ($free) { $Only.ReleaseMutex() }
  if (Test-Path -LiteralPath $StopFile) { Remove-Item -LiteralPath $StopFile -Force }
  $free
}
function Start-Background { Start-Process (Join-Path $PSHOME 'powershell.exe') -ArgumentList $RunArguments -WindowStyle Hidden }
function Show-Gone { Write-Host '  This orb was disconnected on your dashboard. Copy a new line from there: Connections, then Desktop orb.' }
function Set-Up {
  Write-Host ''
  Write-Host '  Life dashboard: the orb on your desktop' -ForegroundColor Yellow
  Write-Host ''
  $there = Test-Path -LiteralPath $KeyFile
  if ($there -and -not $Invite) {
    $answer = Read-Host '  The orb is already set up here. Press Enter to update it, or type R to remove it'
    if (-not (Stop-Background)) { Write-Host '  The old copy is still busy. Restart the computer and try again.'; return }
    if ($answer -match '^\s*r') { Uninstall; Write-Host '  Removed. Nothing is left on this computer.'; return }
    if (-not (Test-Path -LiteralPath $KeyFile)) { Uninstall; Show-Gone; return }
  } elseif (-not $Invite) { Write-Host '  Copy the line from your dashboard: Connections, then Desktop orb.'; return }
  elseif ($there -and -not (Stop-Background)) { Write-Host '  The old copy is still busy. Restart the computer and try again.'; return }
  $done = $false
  try {
    $null = New-Item $Folder -ItemType Directory -Force
    if ($Invite) {
      $secret = New-Secret
      if (-not (Send-Server 'orb_join' @{ invite = $Invite; secret = $secret })) { Write-Host '  That line has run out or was used already. Copy a new one from your dashboard.' -ForegroundColor Red; if ($there) { $done = $true; Start-Background }; return }
      Save-Locked $KeyFile $secret
    }
    foreach ($old in $AwakeFile, $Problems) { if (Test-Path -LiteralPath $old) { Remove-Item -LiteralPath $old -Force } }
    if ($PSCommandPath -ne $Installed) { Copy-Item -LiteralPath $PSCommandPath $Installed -Force }
    $link = (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut)
    $link.TargetPath = Join-Path $PSHOME 'powershell.exe'; $link.Arguments = $RunArguments; $link.WindowStyle = 7; $link.Description = 'The life dashboard orb, on your desktop'
    $link.Save()
    Start-Background
    Write-Host '  Starting...'
    for ($i = 0; $i -lt 60 -and -not $done -and (Test-Path -LiteralPath $KeyFile); $i++) { Start-Sleep -Milliseconds 500; $done = Test-Path -LiteralPath $AwakeFile }
    if ($done) { Write-Host '  Ready. The orb is at the top right of your desktop. Drag it where you like, and right-click it to write something.' -ForegroundColor Green }
    elseif (-not (Test-Path -LiteralPath $KeyFile)) { Show-Gone }
    else {
      Write-Host '  The orb did not appear, so it was taken off again.' -ForegroundColor Red
      if (Test-Path -LiteralPath $Problems) { Get-Content -LiteralPath $Problems | Select-Object -First 12 | ForEach-Object { Write-Host "  $_" } }
    }
  } catch { Write-Host "  It did not work: $($_.Exception.Message)" -ForegroundColor Red }
  finally { if (-not $done) { $null = Stop-Background; Uninstall } }
}
if ($Background) { Start-Orb } else {
  try { Set-Up } catch { Write-Host "  It did not work: $($_.Exception.Message)" -ForegroundColor Red }
  Write-Host ''; $null = Read-Host '  Press Enter to close'
}
