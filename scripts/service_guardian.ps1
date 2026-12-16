# autotest-platform 服务守护
# 开机自启 + 掉线自动拉起。由 Windows 计划任务(atp-control-plane / atp-worker)每 5 分钟触发。

$ErrorActionPreference = "SilentlyContinue"
Set-Location "D:\project\autotest-platform"

# ---- 控制面 ----
$controlAlive = $false
try {
    $resp = Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8910/healthz -TimeoutSec 5
    $controlAlive = ($resp.StatusCode -eq 200)
} catch {}

if (-not $controlAlive) {
    # 杀掉可能僵死的旧进程再拉起,避免端口占用
    Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
        Where-Object { $_.CommandLine -match 'uvicorn.*autotest_control' } |
        ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
    Start-Sleep -Seconds 2
    Start-Process -FilePath ".\.venv\Scripts\python.exe" `
        -ArgumentList "-m","uvicorn","autotest_control.main:app","--host","127.0.0.1","--port","8910" `
        -WorkingDirectory "D:\project\autotest-platform" `
        -RedirectStandardOutput "var\logs\control-plane.log" `
        -RedirectStandardError "var\logs\control-plane.err.log" `
        -WindowStyle Hidden
    Add-Content -Path "var\logs\guardian.log" -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') 控制面已拉起"
}

# ---- Worker ----
$workerAlive = $false
try {
    $resp = Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8910/api/v1/workers -TimeoutSec 5
    if ($resp.StatusCode -eq 200) {
        $workers = $resp.Content | ConvertFrom-Json
        $workerAlive = [bool]($workers | Where-Object { $_.online -and $_.labels -contains "headed" })
    }
} catch {}

if (-not $workerAlive) {
    Get-Process runner -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.Id -Force }
    Start-Sleep -Seconds 2
    # 等控制面就绪(刚被拉起的情况)
    for ($i = 0; $i -lt 12; $i++) {
        try {
            $r = Invoke-WebRequest -UseBasicParsing http://127.0.0.1:8910/healthz -TimeoutSec 5
            if ($r.StatusCode -eq 200) { break }
        } catch { Start-Sleep -Seconds 5 }
    }
    Start-Process -FilePath ".\.venv\Scripts\runner.exe" `
        -ArgumentList "worker","--server","http://127.0.0.1:8910","--name","test-pc" `
        -WorkingDirectory "D:\project\autotest-platform" `
        -RedirectStandardOutput "var\logs\worker.log" `
        -RedirectStandardError "var\logs\worker.err.log" `
        -WindowStyle Hidden
    Add-Content -Path "var\logs\guardian.log" -Value "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') worker 已拉起"
}
