#Requires -Version 5.1
[CmdletBinding()]
param(
    [ValidateNotNullOrEmpty()][string]$BackupDir,
    [ValidateRange(1, 3650)][int]$KeepDays = 14
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
if (!$PSBoundParameters.ContainsKey('BackupDir')) { $BackupDir = Join-Path $root 'backups\postgres' }
$docker = (Get-Command docker.exe -CommandType Application -ErrorAction Stop | Select-Object -First 1).Path
$directory = [IO.Directory]::CreateDirectory($ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($BackupDir)).FullName
$log = Join-Path $directory 'backup.log'
$lock = Join-Path $directory '.backup.lock'
$stamp = [DateTime]::UtcNow.AddHours(7)
$partial = Join-Path $directory ('.' + [guid]::NewGuid().ToString('N') + '.partial')

function Write-Log([string]$Message) {
    $line = [DateTime]::UtcNow.ToString('u') + ' ' + $Message
    [IO.File]::AppendAllText($log, $line + [Environment]::NewLine)
    Write-Output $line
}

function Invoke-Postgres([string]$Command, [bool]$ReadArchive) {
    # PowerShell 5.1 text redirection corrupts binary archives.
    $start = New-Object System.Diagnostics.ProcessStartInfo
    $start.FileName = $docker
    $start.WorkingDirectory = $root
    $start.Arguments = 'compose -f docker-compose.yml exec -T db ' + $Command
    $start.UseShellExecute = $false
    $start.RedirectStandardOutput = !$ReadArchive
    $start.RedirectStandardInput = $ReadArchive
    $start.RedirectStandardError = $true
    $process = [Diagnostics.Process]::Start($start)
    try {
        $stderr = $process.StandardError.ReadToEndAsync()
        if ($ReadArchive) {
            $stream = [IO.File]::OpenRead($partial)
            try { $stream.CopyTo($process.StandardInput.BaseStream) }
            finally {
                $stream.Dispose()
                $process.StandardInput.Close()
            }
        } else {
            $stream = [IO.File]::Open($partial, 'CreateNew', 'Write', 'None')
            try {
                $process.StandardOutput.BaseStream.CopyTo($stream)
                $stream.Flush($true)
            } finally { $stream.Dispose() }
        }
        $process.WaitForExit()
        $detail = $stderr.GetAwaiter().GetResult().Trim()
        if ($process.ExitCode -ne 0) { throw "$Command failed ($($process.ExitCode)): $detail" }
        if ($detail) { Write-Log "WARN $detail" }
    } finally {
        if (!$process.HasExited) { $process.Kill() }
        $process.Dispose()
    }
}

$owned = $false
try {
    if (Test-Path -LiteralPath $lock) { throw "Backup lock exists: $lock" }
    New-Item -Path $lock -ItemType Directory -ErrorAction Stop | Out-Null
    $owned = $true
    Invoke-Postgres 'pg_dump -U postgres -d seafood -w -Fc -Z 6 --lock-wait-timeout=60s' $false
    Invoke-Postgres 'pg_restore --exit-on-error --file=/dev/null' $true
    $sha = (Get-FileHash -LiteralPath $partial -Algorithm SHA256).Hash.ToLowerInvariant()
    $name = 'seafood-' + $stamp.ToString('yyyyMMdd-HHmmss', [Globalization.CultureInfo]::InvariantCulture) + "-$sha.dump"
    [IO.File]::Move($partial, (Join-Path $directory $name))
    $size = (Get-Item -LiteralPath (Join-Path $directory $name)).Length
    Write-Log "OK $name ($size bytes)"

    $cutoff = $stamp.Date.AddDays(1 - $KeepDays)
    foreach ($file in Get-ChildItem -LiteralPath $directory -File -Filter 'seafood-*.dump') {
        if ($file.Attributes -band [IO.FileAttributes]::ReparsePoint) { continue }
        if ($file.Name -cnotmatch '^seafood-([0-9]{8}-[0-9]{6})-[a-f0-9]{64}\.dump$') { continue }
        $created = [datetime]::MinValue
        if ([datetime]::TryParseExact($Matches[1], 'yyyyMMdd-HHmmss', [Globalization.CultureInfo]::InvariantCulture, [Globalization.DateTimeStyles]::None, [ref]$created) -and $created -lt $cutoff) {
            Remove-Item -LiteralPath $file.FullName
            Write-Log "EXPIRED $($file.Name)"
        }
    }
} catch {
    Write-Log "ERROR $($_.Exception.Message)"
    throw
} finally {
    if ([IO.File]::Exists($partial)) { [IO.File]::Delete($partial) }
    if ($owned) { [IO.Directory]::Delete($lock) }
}
