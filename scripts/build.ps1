$ErrorActionPreference = 'Stop'
Push-Location (Join-Path $PSScriptRoot '..')
try {
  $version = (Get-Content manifest.json -Raw | ConvertFrom-Json).version
  New-Item -ItemType Directory -Force dist | Out-Null
  $dest = "dist/chatgpt-exporter-$version.zip"
  tar.exe -a -cf $dest manifest.json background.js LICENSE content export popup src vendor icons
  if ($LASTEXITCODE -ne 0) { throw 'Packaging failed' }
  Write-Output (Resolve-Path $dest).Path
} finally { Pop-Location }
