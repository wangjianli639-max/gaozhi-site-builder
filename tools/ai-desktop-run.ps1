param([string]$Port = '9350', [switch]$Shot, [switch]$UseExe)
# 真机桌面版自测：启动 Electron 或打好的 稿纸网页.exe（带调试端口）+ 假模型服务，跑同一套助手用例
Set-Location C:\Apps\site-builder
$mock = Start-Process node -ArgumentList 'tools\ai-mock.js' -PassThru -WindowStyle Hidden
Start-Sleep -Seconds 2
$appDir = 'C:\Apps\site-builder\release\desktop\app'
$exePath = Join-Path $appDir 'node_modules\electron\dist\electron.exe'
$exeArgs = @('.', "--remote-debugging-port=$Port", '--disable-gpu')
if ($UseExe) {
  $appDir = 'C:\Apps\site-builder\release\desktop\installer\win-unpacked'
  $exePath = Join-Path $appDir '稿纸网页.exe'
  $exeArgs = @("--remote-debugging-port=$Port", '--disable-gpu')
}
$proc = Start-Process $exePath -ArgumentList $exeArgs -WorkingDirectory $appDir -PassThru
Start-Sleep -Seconds 6
$env:CDP_PORT = $Port
$env:FAKE_DESKTOP = '0'
$env:NO_NAV = '1'
node tools\ai-selftest.js
$code = $LASTEXITCODE
if ($Shot) { node tools\ai-desktop-shot.js "docs\preview\桌面版助手.png" }
Stop-Process -Id $mock.Id -Force -ErrorAction SilentlyContinue
Get-Process electron, '稿纸网页' -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
exit $code