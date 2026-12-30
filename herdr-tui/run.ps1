# run.sh for Windows: starts showcase.ts with Node.js, which has to be one that runs TypeScript.
$env:PSModulePath = "$PSHOME\Modules" # as in build.ps1
$node = Get-Command node.exe -CommandType Application -ErrorAction SilentlyContinue | Select-Object -First 1 -ExpandProperty Source
if ($node) { & $node -e 'process.exit(process.features.typescript ? 0 : 1)' }
if ($node -and $LASTEXITCODE -eq 0) {
  & $node (Join-Path $PSScriptRoot 'showcase.ts') @args
  exit $LASTEXITCODE
}
[Console]::Error.WriteLine('Showcase needs Node.js 22.18 or newer: https://nodejs.org')
if ($args[0] -eq 'view') { $null = [Console]::ReadLine() } # keep the pane, or nobody sees why
exit 1
