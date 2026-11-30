# INDIE CORE LAUNCHPAD - GitHub Releases'e yeni surum yayinlar (deveciozgur/indie-core-arcade)
# Kullanim: PowerShell'de proje klasorunde  .\PUBLISH_RELEASE.ps1
# Token hicbir dosyaya yazilmaz; yalnizca bu oturum icin bellekte tutulur.
$ErrorActionPreference = 'Stop'
Set-Location $PSScriptRoot

$version = (Get-Content package.json -Raw | ConvertFrom-Json).version
Write-Host "Yayinlanacak surum: v$version  ->  github.com/deveciozgur/indie-core-arcade/releases" -ForegroundColor Cyan

if (-not $env:GH_TOKEN) {
  $sec = Read-Host -AsSecureString "GitHub token (ghp_... / github_pat_..., ekranda gorunmez)"
  $env:GH_TOKEN = [Runtime.InteropServices.Marshal]::PtrToStringBSTR([Runtime.InteropServices.Marshal]::SecureStringToBSTR($sec))
}
try {
  npm run release:win
  if ($LASTEXITCODE -ne 0) { throw "Yayinlama basarisiz (cikis kodu $LASTEXITCODE)" }
  Write-Host "Tamam: v$version yayinlandi. Kiosklar 4 saat icinde (veya Admin > Sistem > Guncellemeleri Denetle) bulur." -ForegroundColor Green
} finally {
  Remove-Item Env:GH_TOKEN -ErrorAction SilentlyContinue
}
