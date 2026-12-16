$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $repoRoot ".env.local"
if (!(Test-Path $envFile)) {
    throw "Execute primeiro local-dev\configure.ps1."
}

$envValues = @{}
foreach ($line in Get-Content $envFile) {
    if ($line -match '^\s*([A-Z][A-Z0-9_]*)=(.*)$') {
        $envValues[$Matches[1]] = $Matches[2].Trim().Trim('"').Trim("'")
    }
}

$url = $envValues["SUPABASE_URL"]
$key = $envValues["SUPABASE_SERVICE_ROLE_KEY"]
if ($url -ne "http://127.0.0.1:54321" -or !$key -or $envValues["HOMOLOGATION_LOCAL"] -ne "true") {
    throw "Configuração não é de Supabase local. Usuário não criado."
}

$email = "homologacao@arquem.test"
$securePassword = Read-Host "Defina uma senha exclusiva para a conta fictícia local" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($securePassword)
try {
    $password = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr)
    if ($password.Length -lt 8) { throw "A senha precisa ter pelo menos 8 caracteres." }

    $body = @{
        email = $email
        password = $password
        email_confirm = $true
    } | ConvertTo-Json

    $headers = @{
        apikey = $key
        Authorization = "Bearer $key"
        "Content-Type" = "application/json"
    }

    try {
        $result = Invoke-RestMethod -Method Post -Uri "$url/auth/v1/admin/users" -Headers $headers -Body $body
        Write-Host "Conta fictícia criada: $email"
        Write-Host "Use a senha definida para entrar na homologação local."
    } catch {
        $status = $_.Exception.Response.StatusCode.value__
        if ($status -eq 422 -or $_.ErrorDetails.Message -match "already|exists|registered") {
            Write-Host "A conta $email já existe no Auth local. A senha não foi alterada."
        } else {
            throw
        }
    }
} finally {
    if ($bstr -ne [IntPtr]::Zero) {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
    }
    $password = $null
}
