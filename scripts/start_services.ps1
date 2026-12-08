# 现开模式:手动启动 autotest-platform 控制面 + worker
# 用法: powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start_services.ps1
$ErrorActionPreference = "Continue"
$root = Split-Path -Parent $PSScriptRoot

# 清残留旧进程
Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match 'uvicorn.*autotest_control' } | ForEach-Object {
    Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
}
Get-Process runner -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2

# 起控制面
New-Item -ItemType Directory -Force -Path "$root\var\logs" | Out-Null
Start-Process -FilePath "$root\.venv\Scripts\python.exe" -ArgumentList "-m","uvicorn","autotest_control.main:app","--host","127.0.0.1","--port","8910" -WorkingDirectory $root -RedirectStandardOutput "$root\var\logs\control-plane.log" -RedirectStandardError "$root\var\logs\control-plane.err.log" -WindowStyle Hidden
Start-Sleep -Seconds 8
try {
    Write-Output "control-plane: $((Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8910/healthz -TimeoutSec 10).Content)"
} catch {
    Write-Output "control-plane 启动失败: $($_.Exception.Message)"
    Get-Content "$root\var\logs\control-plane.err.log" -Tail 5 -ErrorAction SilentlyContinue
}

# 起 worker
Start-Process -FilePath "$root\.venv\Scripts\runner.exe" -ArgumentList "worker","--server","http://127.0.0.1:8910","--name","test-pc" -WorkingDirectory $root -RedirectStandardOutput "$root\var\logs\worker.log" -RedirectStandardError "$root\var\logs\worker.err.log" -WindowStyle Hidden
Start-Sleep -Seconds 10
try {
    $ws = (Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8910/api/v1/workers -TimeoutSec 10).Content | ConvertFrom-Json
    foreach ($w in $ws) { Write-Output "worker: $($w.name) online=$($w.online)" }
} catch {
    Write-Output "worker 查询失败: $($_.Exception.Message)"
}
Write-Output "控制台: http://127.0.0.1:8910"
