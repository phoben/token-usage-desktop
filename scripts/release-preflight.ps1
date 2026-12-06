param(
  [Parameter(Mandatory = $true)]
  [string]$Version
)

$ErrorActionPreference = 'Stop'
Set-Location (Resolve-Path (Join-Path $PSScriptRoot '..'))

if ($Version -notmatch '^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$') {
  throw "Version must be X.Y.Z without a pre-release suffix. Got: $Version"
}
if ($Version -eq '0.0.0') {
  throw '0.0.0 cannot be published to stable.'
}

& node scripts/release-manifest.mjs assert-version --version $Version 2>$null
if ($LASTEXITCODE -ne 0) {
  throw "package.json version must equal $Version"
}

& node scripts/release-notes.mjs assert --version $Version 2>$null
if ($LASTEXITCODE -ne 0) {
  throw "release-notes/$Version.json is missing or invalid. Add short and full notes before tagging."
}

$branch = (git rev-parse --abbrev-ref HEAD).Trim()
if ($branch -ne 'main') {
  throw "Release only from main. Current branch: $branch"
}

$dirty = git status --porcelain --untracked-files=no
if ($dirty) {
  throw "Tracked files have uncommitted changes. Commit or restore them before tagging.`n$dirty"
}

git fetch origin main --tags --quiet
$local = (git rev-parse HEAD).Trim()
$remote = (git rev-parse origin/main).Trim()
if ($local -ne $remote) {
  throw "main is not the same commit as origin/main. Push or pull before tagging.`nlocal  $local`norigin $remote"
}

$tag = "v$Version"
$existing = git ls-remote --tags origin "refs/tags/$tag"
if ($existing) {
  throw "Tag $tag already exists on origin. Publish the next version, or republish this version only after an explicit request to clear that COS prefix."
}

$repo = gh repo view --json nameWithOwner --jq .nameWithOwner
if ($LASTEXITCODE -ne 0 -or -not $repo) {
  throw 'gh repo view failed. Check gh auth.'
}
$runsJson = gh run list --repo $repo --workflow check.yml --commit $local --limit 1 --json databaseId,status,conclusion,url
if ($LASTEXITCODE -ne 0) {
  throw 'Unable to read the check workflow for this commit.'
}
$runs = @($runsJson | ConvertFrom-Json)
if ($runs.Count -eq 0) {
  Write-Output "WAIT: no check workflow run for $local"
  exit 2
}
$run = $runs[0]
if ($run.status -ne 'completed') {
  Write-Output "WAIT: check workflow is $($run.status) ($($run.url))"
  exit 2
}
if ($run.conclusion -ne 'success') {
  throw "check workflow conclusion is $($run.conclusion). Fix it before tagging. $($run.url)"
}

Write-Output "READY $tag at $local"
Write-Output "check: $($run.url)"
exit 0
