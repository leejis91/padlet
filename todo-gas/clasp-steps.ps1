# 이 폴더에서 clasp 작업을 실행하는 도우미 스크립트 (터미널 패널은 ASCII 명령만 허용하므로 한글은 여기 안에서 처리)
# 사용: powershell -NoProfile -ExecutionPolicy Bypass -File .\clasp-steps.ps1 <create|create-standalone|push|deploy|redeploy|status|open>
#   create            : 새 구글 시트 + 연결된 스크립트 (시트를 데이터 저장소로 쓰는 앱)
#   create-standalone : 시트 없는 독립 스크립트
#   제목은 같은 폴더의 title.txt (UTF-8) 에서 읽는다.
param([Parameter(Mandatory = $true)][string]$Step)

$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
Set-Location -LiteralPath $PSScriptRoot
$clasp = 'C:\Users\user\AppData\Roaming\npm\clasp.cmd'
$titleFile = Join-Path $PSScriptRoot 'title.txt'
$title = if (Test-Path $titleFile) { (Get-Content $titleFile -Raw -Encoding UTF8).Trim() } else { Split-Path $PSScriptRoot -Leaf }

function Restore-Manifest([string]$manifest) {
  # clasp create 가 원격의 기본 매니페스트로 덮어쓰므로 내가 쓴 내용으로 되돌린다
  [System.IO.File]::WriteAllText((Join-Path $PSScriptRoot 'appsscript.json'), $manifest, (New-Object System.Text.UTF8Encoding($false)))
}

switch ($Step) {
  'create' {
    if (Test-Path .clasp.json) { Write-Host '.clasp.json already exists - skip create'; break }
    $m = Get-Content appsscript.json -Raw -Encoding UTF8
    & $clasp create --type sheets --title $title
    Restore-Manifest $m
    Get-Content .clasp.json
  }
  'create-standalone' {
    if (Test-Path .clasp.json) { Write-Host '.clasp.json already exists - skip create'; break }
    $m = Get-Content appsscript.json -Raw -Encoding UTF8
    & $clasp create --type standalone --title $title
    Restore-Manifest $m
    Get-Content .clasp.json
  }
  'push' { & $clasp push -f }
  'deploy' { & $clasp deploy -d 'v1'; & $clasp deployments }
  'redeploy' {
    $line = & $clasp deployments | Select-String -Pattern '- (AKfy\S+) @(\d+)' | Select-Object -Last 1
    if (-not $line) { Write-Host 'no versioned deployment found - run deploy first'; break }
    & $clasp redeploy $line.Matches[0].Groups[1].Value -d ('update ' + (Get-Date -Format 'yyyy-MM-dd HH:mm'))
    & $clasp deployments
  }
  'status' { & $clasp status; & $clasp deployments }
  'open' { & $clasp open-script }
  default { Write-Host "unknown step: $Step" }
}
