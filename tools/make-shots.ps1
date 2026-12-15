#!/usr/bin/env pwsh
# 稿纸 · 用真浏览器给每套模板拍一张预览图（模板封面不再用手画的示意图）
# 用法：pwsh tools/make-shots.ps1 [-Force] [-Width 1200] [-Height 1600]
# 产物：templates/<模板id>/thumb.jpg（560 × 747，3:4，约 25 KB）
# 需要：本机装了 Edge 或 Chrome；dist/<模板id>/index.html 已经构建过

param(
  [switch]$Force,
  [int]$Width = 1200,
  [int]$Height = 1600
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$shotW = 560
$shotH = 747
$quality = 76

$exe = @(
  'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe',
  'C:\Program Files\Microsoft\Edge\Application\msedge.exe',
  'C:\Program Files\Google\Chrome\Application\chrome.exe',
  'C:\Program Files (x86)\Google\Chrome\Application\chrome.exe'
) | Where-Object { Test-Path $_ } | Select-Object -First 1

if (-not $exe) { throw '没找到 Edge 或 Chrome，无法截图' }
Write-Host "浏览器：$exe"

$enc = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' }
$profile = Join-Path $env:TEMP ('gaozhi-shot-' + [guid]::NewGuid().ToString('N').Substring(0, 8))

$ok = 0; $skip = 0; $fail = @()

Get-ChildItem (Join-Path $root 'templates') -Directory | ForEach-Object {
  $id = $_.Name
  $page = Join-Path $root "dist\$id\index.html"
  $out = Join-Path $_.FullName 'thumb.jpg'
  if (-not (Test-Path $page)) { Write-Host "跳过 $id：还没构建 dist"; $skip++; return }
  if ((Test-Path $out) -and -not $Force) { $skip++; return }

  $png = Join-Path $env:TEMP "gaozhi-$id.png"
  if (Test-Path $png) { Remove-Item $png -Force }
  $url = 'file:///' + ($page -replace '\\', '/')

  & $exe --headless=new --disable-gpu --no-first-run --no-default-browser-check `
    --disable-extensions --hide-scrollbars --mute-audio `
    --user-data-dir="$profile" `
    --window-size="$Width,$Height" --force-device-scale-factor=0.5 `
    --virtual-time-budget=3000 --screenshot="$png" $url 2>$null | Out-Null

  # headless 有时先返回、后落盘，等一小会儿
  $wait = 0
  while (-not (Test-Path $png) -and $wait -lt 20) { Start-Sleep -Milliseconds 150; $wait++ }
  if (-not (Test-Path $png)) { $fail += $id; return }

  try {
    $src = [System.Drawing.Image]::FromFile($png)
    $bmp = New-Object System.Drawing.Bitmap($shotW, $shotH)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.DrawImage($src, 0, 0, $shotW, $shotH)
    $g.Dispose(); $src.Dispose()
    $p = New-Object System.Drawing.Imaging.EncoderParameters(1)
    $p.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, $quality)
    $bmp.Save($out, $enc, $p)
    $bmp.Dispose()
    $kb = [math]::Round((Get-Item $out).Length / 1KB, 1)
    Write-Host ("{0,-20} {1,6} KB" -f $id, $kb)
    $ok++
  } catch {
    Write-Host "失败 $id：$($_.Exception.Message)"
    $fail += $id
  } finally {
    if (Test-Path $png) { Remove-Item $png -Force }
  }
}

if (Test-Path $profile) { Remove-Item $profile -Recurse -Force -ErrorAction SilentlyContinue }

Write-Host ("拍了 {0} 张，跳过 {1} 张，失败 {2} 张" -f $ok, $skip, $fail.Count)
if ($fail.Count) { Write-Host ('失败：' + ($fail -join '、')) }

$total = (Get-ChildItem (Join-Path $root 'templates') -Directory | ForEach-Object {
  $f = Join-Path $_.FullName 'thumb.jpg'
  if (Test-Path $f) { (Get-Item $f).Length } else { 0 }
} | Measure-Object -Sum).Sum
Write-Host ("thumb.jpg 合计 {0} KB（内联进单文件后约 {1} KB）" -f [math]::Round($total / 1KB), [math]::Round($total / 1KB * 1.37))