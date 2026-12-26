#Requires -Version 5.1
[CmdletBinding()]
param(
    [Alias('n')][switch]$NonInteractive
)

Set-StrictMode -Version Latest
$ErrorActionPreference = 'Stop'
if ($env:TRACE -eq '1') { Set-PSDebug -Trace 1 }

$Dotfiles = $PSScriptRoot

# Prompt about conflicting files unless -NonInteractive / DOTFILES_NONINTERACTIVE=1
# is set or input is redirected; then conflicts fail the install.
$Interactive = -not ($NonInteractive -or $env:DOTFILES_NONINTERACTIVE -eq '1' -or [Console]::IsInputRedirected)

function Fail([string]$Message) {
    Write-Host "❌  $Message" -ForegroundColor Red
    exit 1
}

# Runs a native command, merging stderr into the returned text without tripping
# $ErrorActionPreference, and reports its exit code.
function Invoke-Captured([string]$Exe, [string[]]$Arguments) {
    $prev = $ErrorActionPreference
    $ErrorActionPreference = 'Continue'
    try {
        $lines = & $Exe @Arguments 2>&1 | ForEach-Object { "$_" }
        $code = $LASTEXITCODE
    } finally {
        $ErrorActionPreference = $prev
    }
    [pscustomobject]@{ Output = ($lines -join "`n"); ExitCode = $code }
}

function Update-SessionPath {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$machine;$user"
}

foreach ($cmd in 'winget', 'git') {
    if (-not (Get-Command $cmd -ErrorAction SilentlyContinue)) {
        Fail "$cmd is required but not installed."
    }
}

# File symlinks need Developer Mode or an elevated shell. Without either, mise
# copies files instead (directories are junctions either way), so rerun the
# install after editing the repo to refresh the copies.
$devMode = Get-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\AppModelUnlock' `
    -Name AllowDevelopmentWithoutDevLicense -ErrorAction SilentlyContinue
$isAdmin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).
    IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
if ($isAdmin -or ($devMode -and $devMode.AllowDevelopmentWithoutDevLicense -eq 1)) {
    $env:MISE_DOTFILES_WINDOWS_SYMLINKS = '1'
} else {
    Write-Host '⚠️   Symlinks unavailable; files will be copied. Rerun this script after changing the repo.' -ForegroundColor Yellow
}

# Bootstrap Mise through winget when missing.
$miseCmd = Get-Command mise -ErrorAction SilentlyContinue
if (-not $miseCmd) {
    Write-Host '🛠   Installing Mise...'
    winget install --id jdx.mise --exact --source winget --silent `
        --accept-package-agreements --accept-source-agreements
    if ($LASTEXITCODE -ne 0) { Fail 'winget failed to install mise.' }

    # winget updates PATH for new sessions only.
    Update-SessionPath
    $miseCmd = Get-Command mise -ErrorAction SilentlyContinue
    if (-not $miseCmd) {
        $link = Join-Path $env:LOCALAPPDATA 'Microsoft\WinGet\Links\mise.exe'
        if (Test-Path $link) { $miseCmd = Get-Command $link }
    }
    if (-not $miseCmd) { Fail 'mise was installed but could not be found on PATH; open a new shell and rerun.' }
}
$Mise = $miseCmd.Source

& $Mise trust --quiet (Join-Path $Dotfiles 'mise.toml')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

# Link dotfiles, including the global Mise configuration, without forcing conflicts.
Write-Host ''
Write-Host '🛠   Creating symlinks...'
$apply = @('--cd', $Dotfiles, 'dot', 'apply', '--yes')
$result = Invoke-Captured $Mise $apply
if ($result.ExitCode -ne 0) {
    Write-Host $result.Output
    if (-not $Interactive) { exit 1 }

    # Existing files mise refused to overwrite are listed as indented paths.
    $conflicts = @($result.Output -split "`n" |
        Where-Object { $_ -match '^  ((~[\\/]|[A-Za-z]:[\\/]|/).*)$' } |
        ForEach-Object { $Matches[1].TrimEnd("`r") })
    if ($conflicts.Count -eq 0) { exit 1 }

    $skipped = $false
    Write-Host ''
    foreach ($file in $conflicts) {
        $path = $file -replace '^~', $HOME
        while ($true) {
            $choice = Read-Host "$file exists: [b]ackup, [r]eplace, [s]kip, [q]uit?"
            switch -Regex ($choice) {
                '^[bB]$' {
                    Move-Item -LiteralPath $path -Destination "$path.bak.$(Get-Date -Format yyyyMMddHHmmss)"
                    Write-Host '    backed up'
                    break
                }
                '^[rR]$' {
                    Remove-Item -LiteralPath $path -Recurse -Force
                    Write-Host '    removed'
                    break
                }
                '^[sS]$' { $skipped = $true; break }
                '^[qQ]$' { Write-Host 'Aborted.'; exit 1 }
            }
            if ($choice -match '^[bBrRsS]$') { break }
        }
    }

    # Skipped files still conflict, so a failed retry is only a warning then.
    & $Mise @apply
    if ($LASTEXITCODE -ne 0) {
        if (-not $skipped) { exit 1 }
        Write-Host '⚠️   Skipped files were not linked; continuing.' -ForegroundColor Yellow
    }
} elseif ($result.Output) {
    Write-Host $result.Output
}
Write-Host '🛠   Creating symlinks... done.'

# Run after linking so the global config's [bootstrap.packages] and [tools] are loaded.
# Reconcile declared state without upgrades, repo updates, or local project builds.
Write-Host ''
Write-Host '🛠   Applying Mise setup...'
& $Mise plugins link --force vscode (Join-Path $Dotfiles 'mise-plugins/vscode')
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
& $Mise --cd $Dotfiles bootstrap --yes --skip-dirty --only 'packages,repos,tools'
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Write-Host '🛠   Applying Mise setup... done.'
