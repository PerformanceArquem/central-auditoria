$ErrorActionPreference = "Stop"

$repoRoot = Split-Path -Parent $PSScriptRoot
$dbProject = Join-Path (Split-Path -Parent $repoRoot) "central-auditoria-supabase-local"
$envFile = Join-Path $repoRoot ".env.local"

if (!(Test-Path (Join-Path $dbProject "supabase\config.toml"))) {
    throw "Projeto Supabase local não encontrado em: $dbProject"
}

if (Test-Path $envFile) {
    throw ".env.local já existe. Não foi sobrescrito. Revise-o ou renomeie-o antes de continuar."
}

Write-Host "Lendo somente as credenciais do Supabase local..."
$lines = & npx --yes supabase@latest status --workdir $dbProject --env --output-format text
if ($LASTEXITCODE -ne 0) {
    throw "Não foi possível consultar o status local do Supabase."
}

$values = @{}
foreach ($line in $lines) {
    if ($line -match '^\s*([A-Z][A-Z0-9_]*)=(.*)$') {
        $name = $Matches[1]
        $value = $Matches[2].Trim()
        if (($value.StartsWith('"') -and $value.EndsWith('"')) -or
            ($value.StartsWith("'") -and $value.EndsWith("'"))) {
            $value = $value.Substring(1, $value.Length - 2)
        }
        $values[$name] = $value
    }
}

$apiUrl = $values["API_URL"]
$anonKey = $values["ANON_KEY"]
$serviceKey = $values["SERVICE_ROLE_KEY"]

if ($apiUrl -ne "http://127.0.0.1:54321") {
    throw "URL local inesperada. Esperado http://127.0.0.1:54321; recebido: $apiUrl"
}
if ([string]::IsNullOrWhiteSpace($anonKey) -or [string]::IsNullOrWhiteSpace($serviceKey)) {
    throw "O CLI não retornou ANON_KEY e SERVICE_ROLE_KEY. Nenhum arquivo foi criado."
}

$content = @"
HOMOLOGATION_LOCAL=true
SUPABASE_URL=$apiUrl
SUPABASE_ANON_KEY=$anonKey
SUPABASE_SERVICE_ROLE_KEY=$serviceKey
SUPABASE_ALLOWED_EMAILS=homologacao@arquem.test
"@

Set-Content -Path $envFile -Value $content -Encoding UTF8
Write-Host "Arquivo .env.local criado. As chaves não foram exibidas."
Write-Host "Conta fictícia reservada: homologacao@arquem.test"
Write-Host "Nenhuma configuração remota foi alterada."
