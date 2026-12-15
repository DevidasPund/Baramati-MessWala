<#
.SYNOPSIS
    Secure PostgreSQL custom-format backup and retention script for MessMate (Windows).

.DESCRIPTION
    Creates a timestamped PostgreSQL custom-format (.dump) backup using pg_dump -Fc,
    verifies archive integrity with pg_restore --list, enforces configurable daily
    retention while always preserving at least the newest backup, and protects
    credentials via temporary PGPASSFILE without ever printing passwords or full URLs.
#>
[CmdletBinding()]
param(
    [string]$ConnectionEnvVar = 'BACKUP_DATABASE_URL',
    [string]$BackupDir = (Join-Path (Split-Path -Parent $PSScriptRoot) 'backups\postgres'),
    [ValidateSet('local', 'staging', 'production')]
    [string]$Environment = 'staging',
    [ValidateRange(1, 3650)]
    [int]$RetentionDays = 14,
    [switch]$DryRun,
    [switch]$SkipRetention,
    [switch]$AllowProductionBackup,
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
        if (Test-Path -LiteralPath $candidate) {
            return $candidate
        }
        return $null
    }

    $cmd = Get-Command $ExeName -ErrorAction SilentlyContinue
    if ($cmd -and $cmd.Source) {
        return $cmd.Source
    }

    $pgRoot = 'C:\Program Files\PostgreSQL'
    if (Test-Path -LiteralPath $pgRoot) {
        $dirs = Get-ChildItem -LiteralPath $pgRoot -Directory -ErrorAction SilentlyContinue |
            Sort-Object {
                $v = 0
                [void][int]::TryParse($_.Name, [ref]$v)
                $v
            } -Descending
        foreach ($dir in $dirs) {
            $candidate = Join-Path (Join-Path $dir.FullName 'bin') $ExeName
            if (Test-Path -LiteralPath $candidate) {
                return $candidate
            }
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
    if ([string]::IsNullOrWhiteSpace($dbName)) {
        $dbName = 'postgres'
    }

    $user = ''
    $pass = ''
    if (-not [string]::IsNullOrWhiteSpace($uri.UserInfo)) {
        $parts = $uri.UserInfo.Split(':', 2)
        $user = [System.Uri]::UnescapeDataString($parts[0])
        if ($parts.Length -gt 1) {
            $pass = [System.Uri]::UnescapeDataString($parts[1])
        }
    }
    if ([string]::IsNullOrWhiteSpace($user)) {
        $user = 'postgres'
    }

    $sslMode = 'prefer'
    if ($uri.Query -match '(?:^|[?&])sslmode=([^&]+)') {
        $sslMode = [System.Uri]::UnescapeDataString($Matches[1])
    } elseif ($uri.Host -like '*.supabase.co') {
        $sslMode = 'require'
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

function Invoke-RetentionCleanup {
    param(
        [Parameter(Mandatory = $true)][string]$TargetDir,
        [Parameter(Mandatory = $true)][int]$KeepDays,
        [switch]$IsDryRun
    )

    if (-not (Test-Path -LiteralPath $TargetDir)) {
        Write-Host "[Retention] Backup directory does not exist yet: $TargetDir"
        return
    }

    $resolvedDir = [System.IO.Path]::GetFullPath($TargetDir).TrimEnd('\')
    $allBackups = @(
        Get-ChildItem -LiteralPath $resolvedDir -File -Filter '*.dump' -ErrorAction Stop |
            Sort-Object LastWriteTimeUtc -Descending
    )

    if ($allBackups.Count -le 1) {
        Write-Host "[Retention] Preserving all backups (found $($allBackups.Count); at least 1 backup is always retained)."
        return
    }

    $cutoffUtc = (Get-Date).ToUniversalTime().AddDays(-$KeepDays)
    $newestBackup = $allBackups[0]
    $candidates = @(
        $allBackups | Where-Object {
            $_.FullName -ne $newestBackup.FullName -and $_.LastWriteTimeUtc -lt $cutoffUtc
        }
    )

    if ($candidates.Count -eq 0) {
        Write-Host "[Retention] No expired backups older than $KeepDays day(s) found."
        return
    }

    foreach ($file in $candidates) {
        $parentDir = [System.IO.Path]::GetDirectoryName($file.FullName).TrimEnd('\')
        if ($parentDir -ne $resolvedDir) {
            throw "Safety abort: attempted to touch file outside backup directory: $($file.Name)"
        }

        if ($IsDryRun) {
            Write-Host "[Retention][DRY-RUN] Would delete expired backup: $($file.Name) (Modified UTC: $($file.LastWriteTimeUtc.ToString('u')))"
        } else {
            Remove-Item -LiteralPath $file.FullName -Force
            Write-Host "[Retention] Deleted expired backup: $($file.Name)"
        }
    }
}

# 1. Read database URI strictly from environment variable
$rawConnectionUri = [System.Environment]::GetEnvironmentVariable($ConnectionEnvVar)
if ([string]::IsNullOrWhiteSpace($rawConnectionUri)) {
    Write-Error "Environment variable '$ConnectionEnvVar' is not set or is empty. Never hardcode credentials in scripts."
    exit 1
}

try {
    $conn = Parse-PostgresConnectionUri -RawUri $rawConnectionUri
} catch {
    Write-Error "Failed to parse database URI from '$ConnectionEnvVar': $($_.Exception.Message)"
    exit 1
}

# 2. Production safety guard
$isProdHost = $conn.Host -like '*kaiimhojwfgefbkiwzkm.supabase.co*'
if (($isProdHost -or $Environment -eq 'production') -and -not $AllowProductionBackup) {
    Write-Error "SAFETY ABORT: Production backup requires explicit -AllowProductionBackup flag. Target host: $($conn.Host)"
    exit 1
}

# 3. Verify pg_dump and pg_restore binaries exist
$pgDumpExe = Resolve-PgBinary -ExeName 'pg_dump.exe' -CustomDir $PgBinDir
if (-not $pgDumpExe) {
    Write-Error 'pg_dump.exe was not found on PATH or in C:\Program Files\PostgreSQL\*\bin. Install PostgreSQL 17 client tools first.'
    exit 1
}

$pgRestoreExe = Resolve-PgBinary -ExeName 'pg_restore.exe' -CustomDir $PgBinDir
if (-not $pgRestoreExe) {
    Write-Error 'pg_restore.exe was not found; archive validation requires pg_restore.exe.'
    exit 1
}

# 4. Prepare configurable backup directory & timestamped filename
$resolvedBackupDir = [System.IO.Path]::GetFullPath($BackupDir)
if (-not $DryRun -and -not (Test-Path -LiteralPath $resolvedBackupDir)) {
    New-Item -ItemType Directory -Path $resolvedBackupDir -Force | Out-Null
}

$timestamp = (Get-Date).ToString('yyyyMMdd_HHmmss')
$backupFileName = "messmate_${Environment}_${timestamp}.dump"
$backupFilePath = Join-Path $resolvedBackupDir $backupFileName

Write-Host '===================================================='
Write-Host 'MessMate PostgreSQL Custom-Format Backup'
Write-Host "Environment : $Environment"
Write-Host "Target Host : $($conn.Host):$($conn.Port)"
Write-Host "Database    : $($conn.Database)"
Write-Host "Output File : $backupFileName"
Write-Host "Retention   : $RetentionDays day(s) (DryRun=$DryRun)"
Write-Host '===================================================='

if ($DryRun) {
    Write-Host "[Backup][DRY-RUN] Would run: `"$pgDumpExe`" -Fc --no-owner --no-privileges -h $($conn.Host) -p $($conn.Port) -d $($conn.Database) -f `"$backupFilePath`""
    if (-not $SkipRetention) {
        Invoke-RetentionCleanup -TargetDir $resolvedBackupDir -KeepDays $RetentionDays -IsDryRun
    }
    exit 0
}

# 5. Execute pg_dump -Fc using temporary PGPASSFILE (never pass password on CLI)
$tempPgPass = Join-Path $env:TEMP ("messmate_pgpass_" + [System.Guid]::NewGuid().ToString('N') + '.pgpass')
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

    & $pgDumpExe -Fc --no-owner --no-privileges -h $conn.Host -p $conn.Port -U $conn.Username -d $conn.Database -f $backupFilePath
    if ($LASTEXITCODE -ne 0) {
        throw "pg_dump exited with code $LASTEXITCODE."
    }

    if (-not (Test-Path -LiteralPath $backupFilePath)) {
        throw "Expected backup file was not created: $backupFileName"
    }

    $fileInfo = Get-Item -LiteralPath $backupFilePath
    if ($fileInfo.Length -le 0) {
        Remove-Item -LiteralPath $backupFilePath -Force -ErrorAction SilentlyContinue
        throw "Backup file is empty (0 bytes): $backupFileName"
    }

    # Verify archive TOC readability immediately
    & $pgRestoreExe --list $backupFilePath | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Archive validation (pg_restore --list) failed with code $LASTEXITCODE."
    }

    $sizeKb = [Math]::Round($fileInfo.Length / 1024, 2)
    Write-Host "[Backup] Verified custom-format backup created: $backupFileName ($sizeKb KB)"

    if (-not $SkipRetention) {
        Invoke-RetentionCleanup -TargetDir $resolvedBackupDir -KeepDays $RetentionDays
    }
} catch {
    Write-Error "Backup failed: $($_.Exception.Message)"
    exit 1
} finally {
    $env:PGPASSFILE = $prevPgPass
    $env:PGSSLMODE = $prevSslMode
    if (Test-Path -LiteralPath $tempPgPass) {
        Remove-Item -LiteralPath $tempPgPass -Force -ErrorAction SilentlyContinue
    }
}

exit 0
