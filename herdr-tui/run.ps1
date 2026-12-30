# run.sh for Windows: starts showcase.js with Node.js.
$env:PSModulePath = "$PSHOME\Modules" # as in build.ps1
$node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
if ($node) { & $node -e 'process.exit(parseInt(process.versions.node) < 20 ? 1 : 0)' }
if ($node -and $LASTEXITCODE -eq 0) {
  & $node (Join-Path $PSScriptRoot 'showcase.js') @args
  exit $LASTEXITCODE
}
[Console]::Error.WriteLine('Showcase needs Node.js 20 or newer: https://nodejs.org')
if ($args[0] -eq 'view') { $null = [Console]::ReadLine() } # keep the pane, or nobody sees why
exit 1
