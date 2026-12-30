# Makes <folder>\showcase.exe of showcase.cs, with the C# compiler that comes with Windows.
#   powershell -NoProfile -ExecutionPolicy Bypass -File build.ps1 <folder>
param([Parameter(Mandatory)][string]$Folder)
$ErrorActionPreference = 'Stop'
$env:PSModulePath = "$PSHOME\Modules" # whoever starts this from PowerShell 7 passes on its modules, which don't work here
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
$source = Get-Item -LiteralPath (Join-Path $PSScriptRoot 'showcase.cs')
$from = "$($source.FullName)|$($source.Length)|$($source.LastWriteTimeUtc.Ticks)"
$Folder = (New-Item -ItemType Directory -Force -Path $Folder).FullName
$exe = Join-Path $Folder 'showcase.exe'
$note = Join-Path $Folder 'showcase.from'

# Two views may ask for it at the same moment.
$turn = New-Object Threading.Mutex $false, ('showcase-build-' + ($Folder.ToLowerInvariant() -replace '[^a-z0-9]', '-'))
try { $null = $turn.WaitOne(60000) } catch [Threading.AbandonedMutexException] { }
try {
  if ((Test-Path -LiteralPath $exe) -and (Test-Path -LiteralPath $note) -and (Get-Content -Raw -LiteralPath $note) -eq $from) { exit 0 }
  $net = [Runtime.InteropServices.RuntimeEnvironment]::GetRuntimeDirectory()
  $new = Join-Path $Folder "showcase-$PID.exe"
  $references = 'System.Runtime.dll', 'System.Runtime.WindowsRuntime.dll', 'System.Runtime.InteropServices.WindowsRuntime.dll', 'System.Web.Extensions.dll', 'System.Windows.Forms.dll'
  $references += 'Foundation', 'Storage', 'Data', 'Graphics', 'Media' | ForEach-Object { Join-Path $env:windir "System32\WinMetadata\Windows.$_.winmd" }
  # No console, so that no window flashes up.
  $said = & (Join-Path $net 'csc.exe') /nologo /target:winexe /optimize /codepage:65001 "/out:$new" ($references | ForEach-Object { "/reference:$_" }) $source.FullName 2>&1 | Out-String
  if ($LASTEXITCODE -ne 0) { [Console]::Error.WriteLine("can't make showcase.exe:`n$said"); exit 1 }
  # One that still plays a sound can't be written over, but it can be moved out of the way.
  Get-ChildItem -LiteralPath $Folder -Filter 'old-*.exe' | Remove-Item -Force -ErrorAction SilentlyContinue
  if (Test-Path -LiteralPath $exe) { Move-Item -LiteralPath $exe (Join-Path $Folder "old-$PID.exe") }
  Move-Item -LiteralPath $new $exe
  [IO.File]::WriteAllText($note, $from)
  Remove-Item -LiteralPath (Join-Path $Folder "old-$PID.exe") -Force -ErrorAction SilentlyContinue
} finally { $turn.ReleaseMutex() }
