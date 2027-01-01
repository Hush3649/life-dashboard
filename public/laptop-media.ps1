# Life dashboard: laptop helper, version 2.
#
# It tells your dashboard what is playing on this computer, and presses play, pause, next, previous, seek
# and volume when you do so on the dashboard. It uses the same Windows feature as the media keys on a keyboard.
# It can also open programs for you, but only ones whose shortcuts you put in the folder "Life dashboard programs",
# which it makes in your user folder. The dashboard can see their names and ask for one. It can never add to the folder.
#
# To set up: right-click this file, choose Properties, tick Unblock and press OK. Then right-click it again and choose
# "Run with PowerShell". The first time, it shows six digits to type into the dashboard. A newer version of this file
# takes the place of the old one in the same way, and stays connected.
# To remove: choose Disconnect on the dashboard's Connections page, or run this file again and type R.
#
# What it puts on this computer: a folder called LifeDashboardMedia in your local app data, and a shortcut in your
# Startup folder, and the folder for your program shortcuts. It needs no administrator rights, opens nothing to the network, and can only run the actions below.
# What it sends, to your own dashboard's server only: the title, artist, cover, position and app of what is playing,
# and the names of the shortcuts in that folder.
#
# For Windows PowerShell 5.1, which comes with Windows. Keep this file plain ASCII.
param([switch]$Background)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
$Server = 'https://fxptitbpuwablasrxuay.supabase.co'
$PublicKey = 'sb_publishable_J-nD6caBTqPk81EskISe_g_2zEec7uR' # the same one the web page uses; it opens nothing by itself
$Folder = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'LifeDashboardMedia'
$KeyFile = Join-Path $Folder 'key.txt'
$StopFile = Join-Path $Folder 'stop'
$Installed = Join-Path $Folder 'laptop-media.ps1'
$Programs = Join-Path ([Environment]::GetFolderPath('UserProfile')) 'Life dashboard programs'
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12

function Send-Server($name, $body) {
  $bytes = [Text.Encoding]::UTF8.GetBytes((ConvertTo-Json $body -Depth 6 -Compress))
  Invoke-RestMethod -Uri "$Server/rest/v1/rpc/$name" -Method Post -Headers @{ apikey = $PublicKey } -ContentType 'application/json; charset=utf-8' -Body $bytes -UseBasicParsing -TimeoutSec 15
}

#region Windows
$Shortcut = Join-Path ([Environment]::GetFolderPath('Startup')) 'Life dashboard media.lnk'
$RunArguments = "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$Installed`" -Background"

function Add-Startup {
  $link = (New-Object -ComObject WScript.Shell).CreateShortcut($Shortcut)
  $link.TargetPath = Join-Path $PSHOME 'powershell.exe'
  $link.Arguments = $RunArguments
  $link.WindowStyle = 7
  $link.Description = 'Shows what is playing on your life dashboard'
  $link.Save()
}
function Start-Background { Start-Process (Join-Path $PSHOME 'powershell.exe') -ArgumentList $RunArguments -WindowStyle Hidden }

# Windows PowerShell cannot wait for a Windows Runtime call by itself, so it goes through a .NET task.
function Wait-For($operation, [Type]$type) {
  $task = $script:AsTask.MakeGenericMethod($type).Invoke($null, @($operation))
  if (-not $task.Wait(4000)) { throw 'Windows did not answer in time.' }
  $task.Result
}
function Open-Media {
  Add-Type -AssemblyName System.Runtime.WindowsRuntime
  Add-Type -AssemblyName System.Drawing
  $script:AsTask = @([WindowsRuntimeSystemExtensions].GetMethods() | Where-Object {
    $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
  $null = [Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager, Windows.Media.Control, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamReference, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $null = [Windows.Storage.Streams.IRandomAccessStreamWithContentType, Windows.Storage.Streams, ContentType = WindowsRuntime]
  $script:Manager = Wait-For ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager]::RequestAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionManager])
  $script:Shell = New-Object -ComObject WScript.Shell
}
# Every player Windows knows about, the one the media keys would reach first.
function Get-Players {
  $first = $script:Manager.GetCurrentSession()
  $all = @($script:Manager.GetSessions())
  if ($first) { $all = @($all | Where-Object { $_.SourceAppUserModelId -eq $first.SourceAppUserModelId }) + @($all | Where-Object { $_.SourceAppUserModelId -ne $first.SourceAppUserModelId }) }
  $all | Select-Object -First 4
}
function Get-Playing {
  foreach ($s in Get-Players) {
    try {
      $about = Wait-For ($s.TryGetMediaPropertiesAsync()) ([Windows.Media.Control.GlobalSystemMediaTransportControlsSessionMediaProperties])
      $info = $s.GetPlaybackInfo()
      $time = $s.GetTimelineProperties()
      if (-not $about.Title) { continue }
      $playing = "$($info.PlaybackStatus)" -eq 'Playing'
      $length = ($time.EndTime - $time.StartTime).TotalSeconds
      $at = ($time.Position - $time.StartTime).TotalSeconds
      # Players say where they are only now and then, so the time since is added.
      if ($playing -and $time.LastUpdatedTime.Year -gt 2000) { $at += ([DateTimeOffset]::Now - $time.LastUpdatedTime).TotalSeconds }
      @{
        app = $s.SourceAppUserModelId; title = $about.Title; artist = $about.Artist; album = $about.AlbumTitle; playing = $playing
        length = $length; at = $at; seek = [bool]$info.Controls.IsPlaybackPositionEnabled
        next = [bool]$info.Controls.IsNextEnabled; previous = [bool]$info.Controls.IsPreviousEnabled; cover = $about.Thumbnail
      }
    } catch { } # a player that closed while it was being asked
  }
}
# The cover, made small: at most 160 pixels across, as a JPEG.
function Get-Cover($reference) {
  $open = [Windows.Storage.Streams.IRandomAccessStreamReference].GetMethod('OpenReadAsync').Invoke($reference, $null)
  $stream = Wait-For $open ([Windows.Storage.Streams.IRandomAccessStreamWithContentType])
  $reader = [IO.WindowsRuntimeStreamExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsStreamForRead' -and $_.GetParameters().Count -eq 1 } | Select-Object -First 1
  $picture = [Drawing.Image]::FromStream($reader.Invoke($null, @($stream)))
  $scale = [Math]::Min(1, 160 / [Math]::Max($picture.Width, $picture.Height))
  $small = New-Object Drawing.Bitmap $picture, ([int][Math]::Max(1, $picture.Width * $scale)), ([int][Math]::Max(1, $picture.Height * $scale))
  $out = New-Object IO.MemoryStream
  $small.Save($out, [Drawing.Imaging.ImageFormat]::Jpeg)
  $small.Dispose(); $picture.Dispose()
  'data:image/jpeg;base64,' + [Convert]::ToBase64String($out.ToArray())
}
function Open-Shortcut($file) { Invoke-Item -LiteralPath $file.FullName }
function Show-Programs { Start-Process explorer.exe -ArgumentList "`"$Programs`"" }
# The only things the dashboard can make this computer do, besides opening a shortcut from the folder.
function Invoke-Press($press) {
  switch ($press.button) {
    'louder' { $script:Shell.SendKeys([string][char]175 * 2); return }
    'quieter' { $script:Shell.SendKeys([string][char]174 * 2); return }
    'mute' { $script:Shell.SendKeys([string][char]173); return }
  }
  $s = Get-Players | Where-Object { -not $press.app -or $_.SourceAppUserModelId -eq $press.app } | Select-Object -First 1
  if (-not $s) { return }
  $call = switch ($press.button) {
    'play' { $s.TryPlayAsync() }
    'pause' { $s.TryPauseAsync() }
    'next' { $s.TrySkipNextAsync() }
    'previous' { $s.TrySkipPreviousAsync() }
    'seek' { $s.TryChangePlaybackPositionAsync([long]([double]$press.seconds * 1e7) + $s.GetTimelineProperties().StartTime.Ticks) }
  }
  if ($call) { $null = Wait-For $call ([bool]) }
}
#endregion

# The shortcuts that were put in the folder by hand. Nothing in folders inside it, and no other kind of file.
function Get-Programs { if (Test-Path -LiteralPath $Programs) { Get-ChildItem -LiteralPath $Programs -File | Where-Object { $_.Extension -in '.lnk', '.url' -and $_.BaseName.Length -le 120 } | Sort-Object Name | Select-Object -First 60 } }
# The name asked for is only compared with the files that are there. It is never made into a path.
function Open-Program([string]$name) {
  $file = Get-Programs | Where-Object { $_.BaseName -ceq $name } | Select-Object -First 1
  if ($file) { Open-Shortcut $file }
}

function Get-AppName([string]$id) {
  switch -Regex ($id) {
    'spotify' { return 'Spotify' }
    'msedge|MicrosoftEdge' { return 'Edge' }
    'chrome' { return 'Chrome' }
    'firefox|308046B0AF4A39CB' { return 'Firefox' }
    'brave' { return 'Brave' }
    'opera' { return 'Opera' }
    'vlc' { return 'VLC' }
    'ZuneMusic|ZuneVideo' { return 'Media Player' }
    'AppleMusic' { return 'Apple Music' }
  }
  $name = ($id -split '!')[0] -replace '_[0-9a-z]{13}$' -replace '\.exe$'
  $name = ($name -split '[.\\/]')[-1]
  if ($name) { $name } else { 'This computer' }
}
function Limit-Text([string]$text, [int]$most) { if ($text.Length -gt $most) { $text.Substring(0, $most) } else { $text } }

function Get-Secret {
  if (-not (Test-Path $KeyFile)) { return $null }
  $secure = Get-Content $KeyFile -Raw | ForEach-Object { ConvertTo-SecureString $_.Trim() }
  (New-Object Net.NetworkCredential '', $secure).Password
}
# The key is locked to this Windows account, so a copy of the file is no use anywhere else.
function New-Secret {
  $bytes = New-Object byte[] 32
  $random = [Security.Cryptography.RandomNumberGenerator]::Create(); $random.GetBytes($bytes); $random.Dispose()
  $secret = -join ($bytes | ForEach-Object { $_.ToString('x2') })
  ConvertTo-SecureString $secret -AsPlainText -Force | ConvertFrom-SecureString | Set-Content $KeyFile -Encoding Ascii
  $secret
}
function Uninstall {
  if ((Test-Path -LiteralPath $Programs) -and -not (Get-ChildItem -LiteralPath $Programs -Force)) { Remove-Item -LiteralPath $Programs -Force } # with shortcuts in it, it stays
  foreach ($path in $Shortcut, $KeyFile, $StopFile, $Installed) { if (Test-Path $path) { Remove-Item $path -Force } }
  if ((Test-Path $Folder) -and -not (Get-ChildItem $Folder -Force)) { Remove-Item $Folder -Force }
}
# Only one copy runs at a time. A new one asks the old one to stop, and waits for it.
$Only = New-Object Threading.Mutex $false, 'LifeDashboardMedia'
function Enter-Only([int]$wait) { try { $Only.WaitOne($wait) } catch [Threading.AbandonedMutexException] { $true } }
function Stop-Background {
  Set-Content $StopFile '' -Encoding Ascii
  $free = Enter-Only 30000
  if ($free) { $Only.ReleaseMutex() }
  if (Test-Path $StopFile) { Remove-Item $StopFile -Force }
  $free
}

function Start-Loop {
  if (-not (Enter-Only 0)) { return }
  $secret = Get-Secret
  if (-not $secret) { return }
  Open-Media
  $last = ''; $lastAt = @(); $sentAt = [DateTime]::MinValue; $heardAt = $sentAt; $coverFor = ''; $cover = $null; $coverTries = 0; $sentCover = ''; $sentPrograms = $null; $wait = 5
  while (-not (Test-Path $StopFile)) {
    try {
      $players = @(Get-Playing)
      $sessions = @($players | ForEach-Object { @{
        app = Limit-Text $_.app 300; name = Limit-Text (Get-AppName $_.app) 60; title = Limit-Text $_.title 300; artist = Limit-Text $_.artist 200; album = Limit-Text $_.album 200
        playing = $_.playing; length = [Math]::Round([Math]::Max(0, $_.length), 1); seek = $_.seek; next = $_.next; previous = $_.previous
      } })
      # A new song's cover often arrives a moment after its title, so it is asked for a few times.
      $song = if ($players.Count) { "$($players[0].app)|$($players[0].title)|$($players[0].artist)" } else { '' }
      if ($song -ne $coverFor) { $coverFor = $song; $cover = $null; $coverTries = 0 }
      if ($song -and -not $cover -and $coverTries -lt 4) {
        $coverTries++
        if ($players[0].cover) { try { $cover = Get-Cover $players[0].cover; if ($cover.Length -gt 60000) { $cover = $null } } catch { $cover = $null } }
      }
      $art = $null
      if ($cover) {
        $sha = [Security.Cryptography.SHA256]::Create()
        $art = [BitConverter]::ToString($sha.ComputeHash([Text.Encoding]::ASCII.GetBytes($cover)), 0, 8); $sha.Dispose()
      }
      $shape = ConvertTo-Json @{ art = $art; sessions = $sessions } -Depth 6 -Compress
      # After a sleep the dashboard has forgotten what was playing, so everything is said again.
      if (([DateTime]::UtcNow - $heardAt).TotalSeconds -gt 60) { $last = ''; $sentCover = ''; $sentPrograms = $null }
      $passed = ([DateTime]::UtcNow - $sentAt).TotalSeconds
      $moved = $false
      for ($i = 0; $i -lt $players.Count -and $i -lt $lastAt.Count; $i++) {
        $expected = $lastAt[$i] + $(if ($players[$i].playing) { $passed } else { 0 })
        if ([Math]::Abs($players[$i].at - $expected) -gt 3) { $moved = $true }
      }
      $body = @{ secret = $secret }
      $changed = $shape -ne $last -or $moved
      if ($changed) {
        for ($i = 0; $i -lt $sessions.Count; $i++) { $sessions[$i].at = [Math]::Round([Math]::Max(0, $players[$i].at), 1) }
        $body.playing = @{ v = 1; art = $art; sessions = $sessions }
        if ($art -and $art -ne $sentCover) { $body.art = $cover }
      }
      $names = [string[]]@(Get-Programs | ForEach-Object { [string]$_.BaseName } | Select-Object -Unique)
      $listed = ConvertTo-Json $names -Compress
      if ($null -eq $sentPrograms -or $listed -ne $sentPrograms) { $body.programs = $names }
      $answer = Send-Server 'player_beat' $body
      $heardAt = [DateTime]::UtcNow
      # Disconnected on the dashboard: nothing is left behind.
      if ($answer.state -eq 'gone') { Uninstall; return }
      if ($changed -and $answer.state -eq 'on') {
        $last = $shape; $lastAt = @($players | ForEach-Object { $_.at }); $sentAt = [DateTime]::UtcNow
        $sentCover = $art
      }
      if ($answer.state -eq 'on') { $sentPrograms = $listed }
      $pressed = @($answer.presses | Where-Object { $_ })
      foreach ($press in $pressed) { try { if ($press.button -eq 'open') { Open-Program $press.app } else { Invoke-Press $press } } catch { } }
      $wait = if ($pressed.Count) { 0.4 } elseif ($answer.watched) { 1.5 } else { 5 }
    } catch {
      $wait = [Math]::Min(60, [Math]::Max(5, $wait * 2)) # no connection, or the computer just woke up
      $last = ''; $sentCover = ''; $sentPrograms = $null
    }
    Start-Sleep -Milliseconds ([int]($wait * 1000))
  }
}

function Install-Helper {
  if ($PSCommandPath -ne $Installed) { Copy-Item -LiteralPath $PSCommandPath $Installed -Force }
  $null = New-Item $Programs -ItemType Directory -Force
  Add-Startup
  Start-Background
}
function Show-Folder {
  Write-Host ''
  Write-Host '  To open a program from the dashboard, put its shortcut in this folder:'
  Write-Host "  $Programs"
  Write-Host '  You can drag one there from the desktop or the Start menu.'
  try { Show-Programs } catch { }
}
function Set-Up {
  Write-Host ''
  Write-Host '  Life dashboard: laptop helper' -ForegroundColor Yellow
  Write-Host ''
  if (Test-Path $KeyFile) {
    $answer = Read-Host '  This computer is already set up. Press Enter to update the helper, or type R to remove it'
    if (-not (Stop-Background)) { Write-Host '  The old copy is still busy. Restart the computer and try again.'; return }
    if ($answer -match '^\s*r') {
      Uninstall
      Write-Host '  Removed.'
      if (Test-Path -LiteralPath $Programs) { Write-Host "  Your shortcuts are still in $Programs" }
      return
    }
    # A key that still works stays, so no new code is needed.
    $state = ''
    try { $state = (Send-Server 'player_beat' @{ secret = Get-Secret }).state }
    catch { Start-Background; Write-Host "  The dashboard could not be reached, so nothing was changed: $($_.Exception.Message)" -ForegroundColor Red; return }
    if ($state -eq 'on') {
      Install-Helper
      Write-Host '  Updated, and still connected.' -ForegroundColor Green
      Show-Folder
      return
    }
    Uninstall
  }
  $null = New-Item $Folder -ItemType Directory -Force
  try {
    Open-Media
    $null = @(Get-Playing)
  } catch { Write-Host "  Windows would not say what is playing: $($_.Exception.Message)" -ForegroundColor Red; Uninstall; return }
  $done = $false
  try {
    $secret = New-Secret
    $code = Send-Server 'player_ask' @{ secret = $secret }
    Write-Host '  On your dashboard, open Connections, find Laptop media, and type this code:'
    Write-Host ''
    Write-Host "      $($code.Substring(0, 3)) $($code.Substring(3))" -ForegroundColor Green
    Write-Host ''
    Write-Host '  It works for ten minutes. Waiting...'
    while ($true) {
      Start-Sleep -Seconds 3
      try { $state = (Send-Server 'player_beat' @{ secret = $secret }).state } catch { continue }
      if ($state -eq 'gone') { Write-Host '  The code ran out. Run this file again for a new one.'; return }
      if ($state -eq 'on') { break }
    }
    Install-Helper
    $done = $true
    Write-Host ''
    Write-Host '  Connected. It runs quietly from now on, and starts with Windows.' -ForegroundColor Green
    Show-Folder
  } catch { Write-Host "  It did not work: $($_.Exception.Message)" -ForegroundColor Red }
  finally { if (-not $done) { Uninstall } }
}

if ($Background) { Start-Loop } else {
  # Whatever goes wrong is shown, and the window stays open so that it can be read.
  try { Set-Up } catch { Write-Host "  It did not work: $($_.Exception.Message)" -ForegroundColor Red }
  Write-Host ''; $null = Read-Host '  Press Enter to close this window'
}
