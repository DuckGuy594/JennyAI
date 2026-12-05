# Gera app/assets/icon.png e app/assets/icon.ico com vários tamanhos.
# Uso: powershell -NoProfile -ExecutionPolicy Bypass -File scripts/make-icon.ps1

$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing

$root = Split-Path -Parent $PSScriptRoot
$assets = Join-Path $root "app\assets"
New-Item -ItemType Directory -Force $assets | Out-Null

$sizes = @(16, 24, 32, 48, 64, 128, 256)

function New-IconPng {
  param([int]$Size)

  $scale = $Size / 256.0
  $bmp = New-Object System.Drawing.Bitmap($Size, $Size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $g = [System.Drawing.Graphics]::FromImage($bmp)
  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $g.Clear([System.Drawing.Color]::Transparent)

  # Fundo preto arredondado.
  $rect = New-Object System.Drawing.RectangleF((8 * $scale), (8 * $scale), (240 * $scale), (240 * $scale))
  $radius = 66 * $scale
  $diameter = $radius * 2
  $path = New-Object System.Drawing.Drawing2D.GraphicsPath
  $path.AddArc($rect.X, $rect.Y, $diameter, $diameter, 180, 90)
  $path.AddArc(($rect.Right - $diameter), $rect.Y, $diameter, $diameter, 270, 90)
  $path.AddArc(($rect.Right - $diameter), ($rect.Bottom - $diameter), $diameter, $diameter, 0, 90)
  $path.AddArc($rect.X, ($rect.Bottom - $diameter), $diameter, $diameter, 90, 90)
  $path.CloseFigure()

  $bgBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(7, 8, 10))
  $g.FillPath($bgBrush, $path)

  $borderPen = New-Object System.Drawing.Pen(
    [System.Drawing.Color]::FromArgb(37, 42, 48),
    [Math]::Max(1, 2 * $scale)
  )
  $g.DrawPath($borderPen, $path)

  # Órbita âmbar com abertura para o conector.
  $ringRect = New-Object System.Drawing.RectangleF((58 * $scale), (58 * $scale), (140 * $scale), (140 * $scale))
  $ringPen = New-Object System.Drawing.Pen(
    [System.Drawing.Color]::FromArgb(227, 181, 102),
    [Math]::Max(1, 18 * $scale)
  )
  $ringPen.StartCap = [System.Drawing.Drawing2D.LineCap]::Round
  $ringPen.EndCap = [System.Drawing.Drawing2D.LineCap]::Round
  $g.DrawEllipse($ringPen, $ringRect)

  # Nó e conector em creme.
  $nodeBrush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(245, 230, 200))
  $nodeSize = 20 * $scale
  $g.FillEllipse($nodeBrush, (174 * $scale), (58 * $scale), $nodeSize, $nodeSize)

  $stream = New-Object System.IO.MemoryStream
  $bmp.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
  $bytes = $stream.ToArray()

  $g.Dispose()
  $bmp.Dispose()
  $stream.Dispose()
  $path.Dispose()
  $bgBrush.Dispose()
  $borderPen.Dispose()
  $ringPen.Dispose()
  $nodeBrush.Dispose()

  return $bytes
}

$images = foreach ($size in $sizes) {
  [pscustomobject]@{
    Size = $size
    Data = New-IconPng -Size $size
  }
}

# PNG principal usado pela janela do Electron.
$pngPath = Join-Path $assets "icon.png"
$main = ($images | Where-Object { $_.Size -eq 256 }).Data
[System.IO.File]::WriteAllBytes($pngPath, $main)

# ICO com uma entrada PNG por tamanho (suportado pelo Windows Vista+).
$icoPath = Join-Path $assets "icon.ico"
$ms = New-Object System.IO.MemoryStream
$bw = New-Object System.IO.BinaryWriter($ms)
$bw.Write([UInt16]0)
$bw.Write([UInt16]1)
$bw.Write([UInt16]$images.Count)

$offset = 6 + (16 * $images.Count)
foreach ($image in $images) {
  $dimension = if ($image.Size -ge 256) { 0 } else { $image.Size }
  $bw.Write([Byte]$dimension)
  $bw.Write([Byte]$dimension)
  $bw.Write([Byte]0)
  $bw.Write([Byte]0)
  $bw.Write([UInt16]1)
  $bw.Write([UInt16]32)
  $bw.Write([UInt32]$image.Data.Length)
  $bw.Write([UInt32]$offset)
  $offset += $image.Data.Length
}

foreach ($image in $images) {
  $data = [byte[]]$image.Data
  $bw.Write($data, 0, $data.Length)
}

$bw.Flush()
[System.IO.File]::WriteAllBytes($icoPath, $ms.ToArray())
$bw.Dispose()
$ms.Dispose()

$pngInfo = Get-Item $pngPath
$icoInfo = Get-Item $icoPath
Write-Output "icon.png: $($pngInfo.Length) bytes"
Write-Output "icon.ico: $($icoInfo.Length) bytes ($($images.Count) tamanhos)"
