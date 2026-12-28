# Makes the private key that signs the app. Run it once, in Windows PowerShell, and keep the file safe.
& {
  $ErrorActionPreference = 'Stop'
  $folder = "$HOME\Wallet key"
  $file = "$folder\wallet-signing-key.pfx"
  if (Test-Path $file) { Write-Host "You already have a key at $file. Nothing was changed."; return }
  $password = Read-Host 'Choose a password (12 or more letters and numbers)' -AsSecureString
  if ($password.Length -lt 12) { Write-Host 'That password is too short. Please run this again.'; return }
  New-Item -ItemType Directory -Force $folder | Out-Null
  $cert = New-SelfSignedCertificate -Subject 'CN=Wallet' -KeyAlgorithm RSA -KeyLength 4096 -KeyExportPolicy Exportable -NotAfter (Get-Date).AddYears(40) -CertStoreLocation Cert:\CurrentUser\My
  Export-PfxCertificate -Cert $cert -FilePath $file -Password $password | Out-Null
  Remove-Item "Cert:\CurrentUser\My\$($cert.Thumbprint)" -DeleteKey
  [Convert]::ToBase64String([IO.File]::ReadAllBytes($file)) | Set-Clipboard
  Write-Host "Done. Your key is in $folder, and the text for GitHub is copied."
}
