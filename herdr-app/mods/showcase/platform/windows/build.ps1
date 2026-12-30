# Makes <folder>\showcase.exe and showcase-cli.exe of showcase.cs, with the C# compiler that comes with Windows.
#   powershell -NoProfile -ExecutionPolicy Bypass -File build.ps1 <folder>
param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME\Modules" # whoever starts this from PowerShell 7 passes on its modules, which don't work here
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$source = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'showcase.cs')
$from = "$($source.FullName)|$($source.Length)|$($source.LastWriteTimeUtc.Ticks)"
$Folder = (New-Item -ItemType Directory -Force -Path $Folder).FullName
$exe = Join-Path $Folder 'showcase.exe'
$cli = Join-Path $Folder 'showcase-cli.exe'
$note = Join-Path $Folder 'showcase.from'

# Two views may ask for it at the same moment.
$turn = New-Object Threading.Mutex $false, ('showcase-build-' + ($Folder.ToLowerInvariant() -replace '[^a-z0-9]', '-'))
try { $mine = $turn.WaitOne(60000) } catch [Threading.AbandonedMutexException] { $mine = $true }
if (!$mine) { [Console]::Error.WriteLine("can't make showcase.exe: another one is still at it"); exit 1 }
try {
  if ((Test-Path -LiteralPath $exe) -and (Test-Path -LiteralPath $cli) -and (Test-Path -LiteralPath $note) -and (Get-Content -Raw -LiteralPath $note) -eq $from) { exit 0 }
  $net = [Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
  $new = Join-Path $Folder "showcase-$PID.exe"
  $references = 'System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll', 'System.Web.Extensions.dll', 'System.Windows.Forms.dll'
  $references += 'Foundation', 'Storage', 'Data', 'Graphics', 'Media' | ForEach-Object { Join-Path $env:windir "System32\WinMetadata\Windows.$_.winmd" }
  # No console, so that no window flashes up.
  $said = & (Join-Path $net 'csc.exe') /nologo /target:winexe /optimize /codepage:65001 "/out:$new" ($references | ForEach-Object { "/reference:$_" }) $source.FullName 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { [Console]::Error.WriteLine("can't make showcase.exe:`n$said"); exit 1 }
  # The one for agents has a console. A single number in the file says so.
  $newCli = Join-Path $Folder "showcase-cli-$PID.exe"
  $bytes = [IO.File]::ReadAllBytes($new)
  $bytes[[BitConverter]::ToInt32($bytes, 0x3c) + 0x5c] = 3
  [IO.File]::WriteAllBytes($newCli, $bytes)
  # One that still plays a sound can't be written over, but it can be moved out of the way.
  Get-ChildItem -LiteralPath $Folder -Filter 'old-*.exe' | Remove-Item -Force -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $exe) { Move-Item -LiteralPath $exe (Join-Path $Folder "old-$PID.exe") }
  if (Test-Path -LiteralPath $cli) { Move-Item -LiteralPath $cli (Join-Path $Folder "old-$PID-cli.exe") }
  Move-Item -LiteralPath $new $exe
  Move-Item -LiteralPath $newCli $cli
  [IO.File]::WriteAllText($note, $from)
  Get-ChildItem -LiteralPath $Folder -Filter "old-$PID*.exe" | Remove-Item -Force -ErrorAction SilentlyContinue
} finally { $turn.ReleaseMutex() }
