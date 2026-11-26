# Downloads a portable Node.js (the official zip from nodejs.org) into -Dest. Used only by this
# project: nothing is installed system-wide and the Node.js your other projects use is not changed.
param(
  [Parameter(Mandatory = $true)][string]$Dest,
  [int]$Major = 24
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'   # makes downloads much faster on Windows PowerShell
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12

# Find the newest Node.js $Major Windows zip and its checksum from the official list.
$base = "https://nodejs.org/dist/latest-v$Major.x"
$response = Invoke-WebRequest -Uri "$base/SHASUMS256.txt" -UseBasicParsing
if ($response.Content -is [byte[]]) { $sums = [Text.Encoding]::UTF8.GetString($response.Content) } else { $sums = [string]$response.Content }
$match = [regex]::Match($sums, '(?m)^([0-9a-f]{64})\s+(node-v[0-9.]+-win-x64\.zip)\s*$')
if (-not $match.Success) { throw "Could not find the Windows download for Node.js $Major on nodejs.org." }
$expected = $match.Groups[1].Value
$file = $match.Groups[2].Value
$name = $file.Substring(0, $file.Length - 4)
$zip = Join-Path $env:TEMP $file
$work = Join-Path $env:TEMP ('hotel-node-' + [guid]::NewGuid().ToString('N'))

Write-Host "Downloading $file ..."
Invoke-WebRequest -Uri "$base/$file" -OutFile $zip -UseBasicParsing
$actual = (Get-FileHash -Algorithm SHA256 -Path $zip).Hash.ToLowerInvariant()
if ($actual -ne $expected) {
  Remove-Item -Force $zip -ErrorAction SilentlyContinue
  throw "The download of $file was damaged (checksum did not match). Run it again."
}

Write-Host 'Unpacking ...'
New-Item -ItemType Directory -Path $work | Out-Null
$unpacked = $false
if (Get-Command tar.exe -ErrorAction SilentlyContinue) {
  tar.exe -xf $zip -C $work
  $unpacked = ($LASTEXITCODE -eq 0)
}
if (-not $unpacked) { Expand-Archive -Path $zip -DestinationPath $work -Force }

$src = Join-Path $work $name
if (-not (Test-Path (Join-Path $src 'node.exe'))) { throw "node.exe was not found after unpacking $file" }

New-Item -ItemType Directory -Force -Path (Split-Path -Parent $Dest) | Out-Null
if (Test-Path $Dest) { Remove-Item -Recurse -Force $Dest }
Move-Item -Path $src -Destination $Dest
Remove-Item -Force $zip -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force $work -ErrorAction SilentlyContinue
Write-Host "$name is ready for this project ($Dest)."
