# 从 desktop/icon-src/icon-1024.png 生成桌面版图标
#   pwsh tools/make-icon.ps1
# 产物：desktop/icon.png（512，给 electron-builder 用）、desktop/icon.ico（16/24/32/48/64/128/256 多尺寸）
param([string]$Src = 'C:\Apps\site-builder\desktop\icon-src\icon-1024.png')

Add-Type -AssemblyName System.Drawing
$root = 'C:\Apps\site-builder\desktop'
$srcImg = [System.Drawing.Image]::FromFile($Src)

function New-Resized([System.Drawing.Image]$img, [int]$size) {
  $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.DrawImage($img, 0, 0, $size, $size)
  $g.Dispose()
  return $bmp
}

# 512 的 PNG：electron-builder 会拿它生成各平台图标
$big = New-Resized $srcImg 512
$big.Save((Join-Path $root 'icon.png'), [System.Drawing.Imaging.ImageFormat]::Png)
$big.Dispose()

$sizes = 16, 24, 32, 48, 64, 128, 256
$blobs = @()
foreach ($s in $sizes) {
  $b = New-Resized $srcImg $s
  $ms = New-Object System.IO.MemoryStream
  $b.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
  $b.Dispose()
  $blobs += , @{ size = $s; data = $ms.ToArray() }
  $ms.Dispose()
}
$srcImg.Dispose()

# ICO 容器：6 字节头 + 每项 16 字节目录 + PNG 数据（Vista 起支持 PNG 压缩的图标项）
$out = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($out)
$bw.Write([UInt16]0); $bw.Write([UInt16]1); $bw.Write([UInt16]$blobs.Count)
$offset = 6 + 16 * $blobs.Count
foreach ($e in $blobs) {
  $dim = if ($e.size -ge 256) { 0 } else { $e.size }
  $bw.Write([byte]$dim); $bw.Write([byte]$dim)
  $bw.Write([byte]0); $bw.Write([byte]0)
  $bw.Write([UInt16]1); $bw.Write([UInt16]32)
  $bw.Write([UInt32]$e.data.Length)
  $bw.Write([UInt32]$offset)
  $offset += $e.data.Length
}
foreach ($e in $blobs) { $bw.Write($e.data) }
$bw.Flush()
[System.IO.File]::WriteAllBytes((Join-Path $root 'icon.ico'), $out.ToArray())
$bw.Dispose(); $out.Dispose()

'图标已生成：desktop/icon.png（512）、desktop/icon.ico（' + ($sizes -join '/') + '）'