<#
.SYNOPSIS
    Safe PostgreSQL custom-format (.dump) restore script for MessMate (Windows).

.DESCRIPTION
    Validates a .dump archive with pg_restore --list before touching any database,
    requires explicit target database name confirmation, enforces an additional
    confirmation phrase for production, avoids --clean/--create by default so restores
    target a fresh empty database, and protects credentials via temporary PGPASSFILE.
#>
[CmdletBinding()]
param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile,
    [string]$ConnectionEnvVar = 'RESTORE_DATABASE_URL',
    [Parameter(Mandatory = $true)]
    [ValidateSet('local', 'staging', 'production')]
    [string]$TargetEnv,
    [Parameter(Mandatory = $true)]
    [string]$ConfirmTargetDatabase,
    [switch]$AllowProductionRestore,
    [string]$ProductionConfirmPhrase = '',
    [switch]$DryRun,
    [string]$PgBinDir = ''
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'

function Resolve-PgBinary {
    param(
        [Parameter(Mandatory = $true)][string]$ExeName,
        [string]$CustomDir = ''
    )

    if ($CustomDir) {
        $candidate = Join-Path $CustomDir $ExeName
        if (Test-Path -LiteralPath $candidate) { return $candidate }
        return $null
    }

    $cmd = Get-Command $ExeName -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) { return $cmd.Source }

    $pgRoot = 'C:\Program Files\PostgreSQL'
    if (Test-Path -LiteralPath $pgRoot) {
        $dirs = Get-ChildItem -LiteralPath $pgRoot -Directory -ErrorAction SilentlyContinue |
            Sort-Object { $v = 0; [void][int]::TryParse($_.Name, [ref]$v); $v } -Descending
        foreach ($dir in $dirs) {
            $candidate = Join-Path (Join-Path $dir.FullName 'bin') $ExeName
            if (Test-Path -LiteralPath $candidate) { return $candidate }
        }
    }
    return $null
}

function Parse-PostgresConnectionUri {
    param([Parameter(Mandatory = $true)][string]$RawUri)
    $normalized = $RawUri.Trim() -replace '^postgres(ql)?://', 'http://'
    $uri = $null
    if (-not [System.Uri]::TryCreate($normalized, [System.UriKind]::Absolute, [ref]$uri)) {
        throw 'Invalid PostgreSQL connection URI format.'
    }
    if ([string]::IsNullOrWhiteSpace($uri.Host)) {
        throw 'Connection URI is missing database host.'
    }
    $port = if ($uri.Port -gt 0) { $uri.Port } else { 5432 }
    $dbName = $uri.AbsolutePath.TrimStart('/')
    if ([string]::IsNullOrWhiteSpace($dbName)) { $dbName = 'postgres' }

    $user = 'postgres'
    $pass = ''
    if (-not [string]::IsNullOrWhiteSpace($uri.UserInfo)) {
        $parts = $uri.UserInfo.Split(':', 2)
        if ($parts[0]) { $user = [System.Uri]::UnescapeDataString($parts[0]) }
        if ($parts.Length -gt 1) { $pass = [System.Uri]::UnescapeDataString($parts[1]) }
    }
    $sslMode = if ($uri.Query -match '(?:^|[?&])sslmode=([^&]+)') {
        [System.Uri]::UnescapeDataString($Matches[1])
    } elseif ($uri.Host -like '*.supabase.co') {
        'require'
    } else {
        'prefer'
    }

    return [PSCustomObject]@{
        Host     = $uri.Host
        Port     = $port
        Database = $dbName
        Username = $user
        Password = $pass
        SslMode  = $sslMode
    }
}

function Escape-PgPassField {
    param([string]$Value)
    if ($null -eq $Value) { return '' }
    return ($Value -replace '\\', '\\' -replace ':', '\:')
}

# 1. Validate backup file exists & is non-empty
if (-not (Test-Path -LiteralPath $BackupFile)) {
    Write-Error "Backup file not found: $BackupFile"
    exit 1
}
$resolvedBackup = (Get-Item -LiteralPath $BackupFile).FullName
if ((Get-Item -LiteralPath $resolvedBackup).Length -le 0) {
    Write-Error "Backup file is empty (0 bytes): $resolvedBackup"
    exit 1
}

# 2. Validate pg_restore availability & archive readability
$pgRestoreExe = Resolve-PgBinary -ExeName 'pg_restore.exe' -CustomDir $PgBinDir
if (-not $pgRestoreExe) {
    Write-Error 'pg_restore.exe was not found on PATH or in C:\Program Files\PostgreSQL\*\bin.'
    exit 1
}

& $pgRestoreExe --list $resolvedBackup | Out-Null
if ($LASTEXITCODE -ne 0) {
    Write-Error "Archive failed pg_restore --list validation (exit code $LASTEXITCODE)."
    exit 1
}

# 3. Read target connection URI & enforce confirmations
$rawConnectionUri = [System.Environment]::GetEnvironmentVariable($ConnectionEnvVar)
if ([string]::IsNullOrWhiteSpace($rawConnectionUri)) {
    Write-Error "Environment variable '$ConnectionEnvVar' is not set or empty."
    exit 1
}

$conn = Parse-PostgresConnectionUri -RawUri $rawConnectionUri
if ($conn.Database -cne $ConfirmTargetDatabase) {
    Write-Error "SAFETY ABORT: -ConfirmTargetDatabase ('$ConfirmTargetDatabase') does not match target URI database ('$($conn.Database)')."
    exit 1
}

$isProdHost = $conn.Host -like '*kaiimhojwfgefbkiwzkm.supabase.co*'
if ($isProdHost -or $TargetEnv -eq 'production') {
    if (-not $AllowProductionRestore -or $ProductionConfirmPhrase -cne 'RESTORE PRODUCTION BARAMATI MESSWALA') {
        Write-Error 'SAFETY ABORT: Production restore blocked. Explicit -AllowProductionRestore and exact -ProductionConfirmPhrase are required.'
        exit 1
    }
}

Write-Host '===================================================='
Write-Host 'MessMate Safe PostgreSQL Restore (No --clean/--create)'
Write-Host "Target Env  : $TargetEnv"
Write-Host "Target Host : $($conn.Host):$($conn.Port)"
Write-Host "Target DB   : $($conn.Database)"
Write-Host "Backup File : $([System.IO.Path]::GetFileName($resolvedBackup))"
Write-Host '===================================================='

if ($DryRun) {
    Write-Host "[Restore][DRY-RUN] Archive validated. Would run: `"$pgRestoreExe`" --no-owner --no-privileges --exit-on-error -h $($conn.Host) -p $($conn.Port) -d $($conn.Database) `"$resolvedBackup`""
    exit 0
}

$tempPgPass = Join-Path $env:TEMP ("messmate_pgpass_restore_" + [System.Guid]::NewGuid().ToString('N') + '.pgpass')
$prevPgPass = $env:PGPASSFILE
$prevSslMode = $env:PGSSLMODE

try {
    $pgPassLine = "{0}:{1}:{2}:{3}:{4}" -f `
        (Escape-PgPassField $conn.Host), `
        $conn.Port, `
        (Escape-PgPassField $conn.Database), `
        (Escape-PgPassField $conn.Username), `
        (Escape-PgPassField $conn.Password)
    [System.IO.File]::WriteAllText($tempPgPass, $pgPassLine + "`n", [System.Text.UTF8Encoding]::new($false))
    $env:PGPASSFILE = $tempPgPass
    $env:PGSSLMODE = $conn.SslMode

    & $pgRestoreExe --no-owner --no-privileges --exit-on-error -h $conn.Host -p $conn.Port -U $conn.Username -d $conn.Database $resolvedBackup
    if ($LASTEXITCODE -ne 0) {
        throw "pg_restore exited with code $LASTEXITCODE."
    }

    Write-Host '[Restore] Completed successfully. Run row-count, foreign-key, and Prisma checks next.'
} catch {
    Write-Error "Restore failed: $($_.Exception.Message)"
    exit 1
} finally {
    $env:PGPASSFILE = $prevPgPass
    $env:PGSSLMODE = $prevSslMode
    if (Test-Path -LiteralPath $tempPgPass) {
        Remove-Item -LiteralPath $tempPgPass -Force -ErrorAction SilentlyContinue
    }
}

exit 0
