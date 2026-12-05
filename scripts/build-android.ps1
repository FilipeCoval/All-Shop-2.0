param(
    [ValidateSet('debug', 'bundle')]
    [string]$Target = 'debug'
)

$ErrorActionPreference = 'Stop'

$projectRoot = Split-Path -Parent $PSScriptRoot
$portableJava = Get-ChildItem -LiteralPath (Join-Path $projectRoot '.tools') -Directory -Filter 'jdk-*' -ErrorAction SilentlyContinue |
    Sort-Object Name -Descending |
    Select-Object -First 1

if ($portableJava) {
    $env:JAVA_HOME = $portableJava.FullName
}

if (-not $env:JAVA_HOME -or -not (Test-Path -LiteralPath (Join-Path $env:JAVA_HOME 'bin\java.exe'))) {
    throw 'Java 21 não foi encontrado. Instale o JDK 21 ou coloque a versão portátil em .tools/jdk-*.'
}

$androidSdk = $env:ANDROID_SDK_ROOT
if (-not $androidSdk) { $androidSdk = $env:ANDROID_HOME }
if (-not $androidSdk) { $androidSdk = Join-Path $env:LOCALAPPDATA 'Android\Sdk' }

if (-not (Test-Path -LiteralPath $androidSdk)) {
    throw "Android SDK não encontrado em $androidSdk"
}

$env:ANDROID_HOME = $androidSdk
$env:ANDROID_SDK_ROOT = $androidSdk
$localProperties = Join-Path $projectRoot 'android\local.properties'
$escapedSdk = $androidSdk.Replace('\', '\\')
[System.IO.File]::WriteAllText($localProperties, "sdk.dir=$escapedSdk`r`n")

Push-Location $projectRoot
try {
    & npm run build
    if ($LASTEXITCODE -ne 0) { throw 'A compilação web falhou.' }

    & npx cap sync android
    if ($LASTEXITCODE -ne 0) { throw 'A sincronização do projeto Android falhou.' }

    if ($Target -eq 'bundle' -and -not (Test-Path -LiteralPath (Join-Path $projectRoot 'android\keystore.properties'))) {
        throw 'A assinatura da Google Play não está configurada. Execute primeiro npm run android:setup-play-signing.'
    }

    Push-Location (Join-Path $projectRoot 'android')
    try {
        if ($Target -eq 'bundle') {
            & .\gradlew.bat bundleRelease --no-daemon
            $source = Join-Path $projectRoot 'android\app\build\outputs\bundle\release\app-release.aab'
            $destination = Join-Path $projectRoot 'artifacts\android\all-shop-play-signed.aab'
        } else {
            & .\gradlew.bat assembleDebug --no-daemon
            $source = Join-Path $projectRoot 'android\app\build\outputs\apk\debug\app-debug.apk'
            $destination = Join-Path $projectRoot 'artifacts\android\all-shop-debug.apk'
        }

        if ($LASTEXITCODE -ne 0) { throw 'A compilação Android falhou.' }
    } finally {
        Pop-Location
    }

    New-Item -ItemType Directory -Force -Path (Split-Path -Parent $destination) | Out-Null
    Copy-Item -LiteralPath $source -Destination $destination -Force
    Write-Host "Android criado: $destination" -ForegroundColor Green
} finally {
    Pop-Location
}
