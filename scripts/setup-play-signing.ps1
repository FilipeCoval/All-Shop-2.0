param(
    [switch]$GenerateRandomCredentials
)

$ErrorActionPreference = 'Stop'

function ConvertTo-PlainText([Security.SecureString]$SecureValue) {
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($SecureValue)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer) }
}

function New-RandomPassword {
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    $bytes = New-Object byte[] 48
    $generator = [Security.Cryptography.RandomNumberGenerator]::Create()
    try { $generator.GetBytes($bytes) }
    finally { $generator.Dispose() }
    return -join ($bytes | ForEach-Object { $alphabet[$_ % $alphabet.Length] })
}

$projectRoot = Split-Path -Parent $PSScriptRoot
$portableJava = Get-ChildItem -LiteralPath (Join-Path $projectRoot '.tools') -Directory -Filter 'jdk-*' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending |
    Select-Object -First 1
if ($portableJava) { $env:JAVA_HOME = $portableJava.FullName }

$keytool = if ($env:JAVA_HOME) { Join-Path $env:JAVA_HOME 'bin\keytool.exe' } else { 'keytool.exe' }
if (-not (Get-Command $keytool -ErrorAction SilentlyContinue)) {
    throw 'Java keytool não foi encontrado. Instale o JDK 21 ou coloque-o em .tools/jdk-*.'
}

$secureRoot = Join-Path ([Environment]::GetFolderPath('MyDocuments')) 'All-Shop Google Play'
$keystorePath = Join-Path $secureRoot 'all-shop-upload.jks'
$certificatePath = Join-Path $secureRoot 'all-shop-upload-certificate.pem'
$credentialsPath = Join-Path $secureRoot 'CREDENCIAIS-ASSINATURA.txt'
$instructionsPath = Join-Path $secureRoot 'BACKUP-IMPORTANTE.txt'
$propertiesPath = Join-Path $projectRoot 'android\keystore.properties'
$alias = 'all-shop-upload'

if (Test-Path -LiteralPath $keystorePath) {
    throw "A chave já existe em $keystorePath. O script recusou substituí-la para proteger as futuras atualizações."
}

if ($GenerateRandomCredentials) {
    $password = New-RandomPassword
} else {
    $first = Read-Host 'Crie a palavra-passe da chave de upload' -AsSecureString
    $second = Read-Host 'Repita a palavra-passe' -AsSecureString
    $password = ConvertTo-PlainText $first
    $confirmation = ConvertTo-PlainText $second
    if ($password -ne $confirmation) { throw 'As palavras-passe não coincidem.' }
    if ($password.Length -lt 16) { throw 'Use pelo menos 16 caracteres.' }
}

New-Item -ItemType Directory -Force -Path $secureRoot | Out-Null

& $keytool -genkeypair -v `
    -keystore $keystorePath `
    -storetype PKCS12 `
    -storepass $password `
    -keypass $password `
    -alias $alias `
    -keyalg RSA `
    -keysize 4096 `
    -sigalg SHA256withRSA `
    -validity 10000 `
    -dname 'CN=All-Shop Upload, O=All-Shop, C=PT'
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível gerar a chave de upload.' }

& $keytool -exportcert -rfc `
    -keystore $keystorePath `
    -storepass $password `
    -alias $alias `
    -file $certificatePath
if ($LASTEXITCODE -ne 0) { throw 'Não foi possível exportar o certificado público.' }

$portablePath = $keystorePath.Replace('\', '/')
$properties = @"
storeFile=$portablePath
storePassword=$password
keyAlias=$alias
keyPassword=$password
"@
[IO.File]::WriteAllText($propertiesPath, $properties, [Text.UTF8Encoding]::new($false))

$certificateDetails = & $keytool -list -v -keystore $keystorePath -storepass $password -alias $alias
$sha256 = ($certificateDetails | Where-Object { $_ -match 'SHA256:' } | Select-Object -First 1).Trim()

$credentials = @"
ALL-SHOP — CHAVE DE UPLOAD DA GOOGLE PLAY

Ficheiro: $keystorePath
Alias: $alias
Palavra-passe: $password
Certificado público: $certificatePath
$sha256

Esta é a chave de UPLOAD. A Google Play mantém separadamente a chave de assinatura da aplicação.
Não publicar este ficheiro nem a palavra-passe no GitHub, email ou mensagens públicas.
"@
[IO.File]::WriteAllText($credentialsPath, $credentials, [Text.UTF8Encoding]::new($false))

$instructions = @"
BACKUP OBRIGATÓRIO

1. Faça duas cópias seguras de all-shop-upload.jks e CREDENCIAIS-ASSINATURA.txt.
2. Guarde-as em locais separados e privados, por exemplo num gestor de palavras-passe e numa pen cifrada.
3. Use sempre o package ID pt.allshop.app.
4. Na Play Console aceite Play App Signing e deixe a Google gerar/proteger a app signing key.
5. Para futuras versões, use esta upload key. Se ela se perder, solicite um reset da upload key na Play Console; não crie outra aplicação.
6. APKs de debug instaladas manualmente terão de ser desinstaladas antes da primeira instalação vinda da Google Play.
"@
[IO.File]::WriteAllText($instructionsPath, $instructions, [Text.UTF8Encoding]::new($false))

Write-Host 'Assinatura da Google Play preparada.' -ForegroundColor Green
Write-Host "Chave privada: $keystorePath"
Write-Host "Certificado público: $certificatePath"
Write-Host "Credenciais/backup: $credentialsPath"
Write-Host $sha256
