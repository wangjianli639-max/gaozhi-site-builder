param([string]$Port = '9340', [string]$Profile = 'gz-ai1', [string]$FakeDesktop = '0')
Set-Location C:\Apps\site-builder
$mock = Start-Process node -ArgumentList 'tools\ai-mock.js' -PassThru -WindowStyle Hidden
$srv = Start-Process python -ArgumentList '-m','http.server','8182','--bind','127.0.0.1','--directory','.' -PassThru -WindowStyle Hidden
$edge = Start-Process 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe' -ArgumentList '--headless=new','--disable-gpu','--no-first-run','--hide-scrollbars',"--remote-debugging-port=$Port","--user-data-dir=$env:TEMP\$Profile",'about:blank' -PassThru
Start-Sleep -Seconds 3
$env:CDP_PORT = $Port
$env:FAKE_DESKTOP = $FakeDesktop
node tools\ai-selftest.js
$code = $LASTEXITCODE
Stop-Process -Id $mock.Id, $srv.Id -Force -ErrorAction SilentlyContinue
Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -gt (Get-Date).AddMinutes(-4) } | Stop-Process -Force -ErrorAction SilentlyContinue
exit $code