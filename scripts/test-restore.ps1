#Requires -Version 5.1
[CmdletBinding()]
param([Parameter(Mandatory)][string]$Archive)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
$file = Get-Item -LiteralPath $Archive
if ($file.Name -cnotmatch '^seafood-[0-9]{8}-[0-9]{6}-([a-f0-9]{64})\.dump$') {
    throw 'Expected a seafood backup with SHA-256 in its filename'
}
$expected = $Matches[1]
if ((Get-FileHash -LiteralPath $file.FullName -Algorithm SHA256).Hash -ne $expected) {
    throw 'SHA-256 mismatch. Restore cancelled.'
}

# Only operate on the ID returned by this run, never the Compose database.
$container = docker.exe run -d --rm --network none --tmpfs /var/lib/postgresql/data -e POSTGRES_HOST_AUTH_METHOD=trust postgres:16-alpine
if ($LASTEXITCODE -ne 0 -or $container -notmatch '^[a-f0-9]{64}$') { throw 'Cannot start isolated PostgreSQL' }
try {
    for ($i = 0; $i -lt 45; $i++) {
        docker.exe exec $container pg_isready -h 127.0.0.1 -U postgres -q
        if ($LASTEXITCODE -eq 0) { break }
        Start-Sleep -Seconds 1
    }
    if ($LASTEXITCODE -ne 0) { throw 'Test PostgreSQL is not ready' }
    docker.exe cp $file.FullName "${container}:/tmp/source.dump"
    if ($LASTEXITCODE -ne 0) { throw 'Cannot copy archive' }
    $hash = docker.exe exec $container sha256sum /tmp/source.dump
    if ($LASTEXITCODE -ne 0 -or ($hash -split ' ')[0] -ne $expected) { throw 'Copy verification failed' }
    docker.exe exec $container createdb -U postgres -T template0 restore_test
    if ($LASTEXITCODE -ne 0) { throw 'Cannot create database' }
    docker.exe exec $container pg_restore --single-transaction --no-owner --no-acl -U postgres -d restore_test /tmp/source.dump
    if ($LASTEXITCODE -ne 0) { throw 'pg_restore failed' }
    @'
SELECT count(*) AS public_tables FROM pg_tables WHERE schemaname='public';
SELECT count(*) AS accounts FROM "User";
SELECT count(*) AS orders FROM "Order";
SELECT count(*) AS inventory_rows FROM "DailyInventory";
SELECT 'SELECT count(*) AS migrations FROM "_prisma_migrations" WHERE finished_at IS NOT NULL;'
WHERE to_regclass('public."_prisma_migrations"') IS NOT NULL
\gexec
SELECT 'SELECT count(*) AS photos, coalesce(sum(octet_length(bytes)),0) AS photo_bytes FROM "Photo";'
WHERE to_regclass('public."Photo"') IS NOT NULL
\gexec
'@ | docker.exe exec -i $container psql -X -v ON_ERROR_STOP=1 -U postgres -d restore_test
    if ($LASTEXITCODE -ne 0) { throw 'Schema check failed' }
    Write-Output "RESTORE OK: $($file.Name)"
} finally {
    docker.exe stop $container | Out-Null
    if ($LASTEXITCODE -ne 0) { throw "Check temporary container $container" }
}
