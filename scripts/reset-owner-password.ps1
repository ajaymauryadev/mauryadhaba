param([switch]$Local)

$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$mode = if ($Local) { '--local' } else { '--remote' }
$database = 'mauryadhaba-orders'
$username = $null
$plain = $null
$confirmPlain = $null
$passwordBytes = $null

function Read-PrivateText([string]$prompt) {
  $secure = Read-Host $prompt -AsSecureString
  $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
  try { [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
  finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

Push-Location $repo
try {
  $accountJson = & npx.cmd wrangler d1 execute $database $mode --command "SELECT json_extract(value, '$.username') AS username FROM app_state WHERE key='owner'" --json
  if ($LASTEXITCODE -ne 0) { throw 'Could not read the owner account from D1.' }
  $account = ConvertFrom-Json -InputObject ($accountJson -join "`n")
  $username = $account[0].results[0].username
  if (-not $username) { throw 'No owner account exists in this D1 database.' }
  Write-Host "Resetting password for $username in $(if ($Local) { 'local' } else { 'LIVE' }) D1."

  $plain = Read-PrivateText 'New password (8–128 characters)'
  $confirmPlain = Read-PrivateText 'Repeat new password'
  if ($plain.Length -lt 8 -or $plain.Length -gt 128) { throw 'Password must be 8–128 characters.' }
  if ($plain -cne $confirmPlain) { throw 'Passwords do not match.' }

  $salt = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(16)).ToLowerInvariant()
  $passwordBytes = [Text.Encoding]::UTF8.GetBytes($plain)
  $saltBytes = [Text.Encoding]::UTF8.GetBytes($salt)
  $derived = [Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2($passwordBytes, $saltBytes, 100000, [Security.Cryptography.HashAlgorithmName]::SHA256, 32)
  $hash = [Convert]::ToHexString($derived).ToLowerInvariant()
  $sql = "UPDATE app_state SET value=json_set(value, '$.salt', '$salt', '$.hash', '$hash') WHERE key='owner'"

  $updateJson = & npx.cmd wrangler d1 execute $database $mode --command $sql --json
  if ($LASTEXITCODE -ne 0) { throw 'Password update failed.' }
  $update = ConvertFrom-Json -InputObject ($updateJson -join "`n")
  if (-not $update[0].success -or $update[0].meta.changes -ne 1) { throw 'Owner row was not updated.' }

  & npx.cmd wrangler d1 execute $database $mode --command 'DELETE FROM sessions' --json | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Password changed, but old sessions could not be cleared. Run the script again.' }
  Write-Host 'Password changed. Existing admin sessions were signed out.'
} finally {
  if ($passwordBytes) { [Array]::Clear($passwordBytes, 0, $passwordBytes.Length) }
  $plain = $null
  $confirmPlain = $null
  Pop-Location
}
