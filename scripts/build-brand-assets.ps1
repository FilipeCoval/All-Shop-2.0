param(
  [string]$Source = (Join-Path $PSScriptRoot '..\public\brand\all-shop-logo.png')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$root = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$publicBrand = Join-Path $root 'public\brand'
$adminBrand = Join-Path $root 'admin-app\public\brand'
New-Item -ItemType Directory -Force -Path $publicBrand, $adminBrand | Out-Null

$sourcePath = (Resolve-Path $Source).Path
$master = [System.Drawing.Bitmap]::new($sourcePath)

function New-Canvas([int]$width, [int]$height, [System.Drawing.Color]$background) {
  $bitmap = [System.Drawing.Bitmap]::new($width, $height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
  $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
  $graphics.Clear($background)
  $graphics.CompositingMode = [System.Drawing.Drawing2D.CompositingMode]::SourceOver
  $graphics.CompositingQuality = [System.Drawing.Drawing2D.CompositingQuality]::HighQuality
  $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
  $graphics.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
  $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
  return @{ Bitmap = $bitmap; Graphics = $graphics }
}

function Save-Png([System.Drawing.Bitmap]$bitmap, [string]$name) {
  $path = Join-Path $publicBrand $name
  $bitmap.Save($path, [System.Drawing.Imaging.ImageFormat]::Png)
  Copy-Item -LiteralPath $path -Destination (Join-Path $adminBrand $name) -Force
}

function Draw-Contained(
  [System.Drawing.Graphics]$graphics,
  [System.Drawing.Image]$image,
  [System.Drawing.Rectangle]$sourceRectangle,
  [System.Drawing.Rectangle]$targetRectangle
) {
  $scale = [Math]::Min($targetRectangle.Width / $sourceRectangle.Width, $targetRectangle.Height / $sourceRectangle.Height)
  $width = [int][Math]::Round($sourceRectangle.Width * $scale)
  $height = [int][Math]::Round($sourceRectangle.Height * $scale)
  $x = $targetRectangle.X + [int](($targetRectangle.Width - $width) / 2)
  $y = $targetRectangle.Y + [int](($targetRectangle.Height - $height) / 2)
  $destination = [System.Drawing.Rectangle]::new($x, $y, $width, $height)
  $graphics.DrawImage($image, $destination, $sourceRectangle, [System.Drawing.GraphicsUnit]::Pixel)
}

# Dark-mode master: preserve the orange artwork and alpha, replacing only the
# navy artwork with a neutral near-white that remains legible on dark navy UI.
$dark = [System.Drawing.Bitmap]::new($master.Width, $master.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
for ($y = 0; $y -lt $master.Height; $y++) {
  for ($x = 0; $x -lt $master.Width; $x++) {
    $pixel = $master.GetPixel($x, $y)
    if ($pixel.A -eq 0) {
      $dark.SetPixel($x, $y, [System.Drawing.Color]::Transparent)
      continue
    }
    $isOrange = $pixel.R -ge 120 -and $pixel.R -gt ($pixel.B * 1.35)
    $replacement = if ($isOrange) { $pixel } else { [System.Drawing.Color]::FromArgb($pixel.A, 248, 250, 252) }
    $dark.SetPixel($x, $y, $replacement)
  }
}
Save-Png $dark 'all-shop-logo-dark.png'
$dark.Dispose()

# Isolate the AS/cart mark from the upper portion of the official logo.
$markLimit = [int][Math]::Floor($master.Height * 0.68)
$minX = $master.Width
$minY = $markLimit
$maxX = 0
$maxY = 0
for ($y = 0; $y -lt $markLimit; $y++) {
  for ($x = 0; $x -lt $master.Width; $x++) {
    if ($master.GetPixel($x, $y).A -gt 12) {
      if ($x -lt $minX) { $minX = $x }
      if ($x -gt $maxX) { $maxX = $x }
      if ($y -lt $minY) { $minY = $y }
      if ($y -gt $maxY) { $maxY = $y }
    }
  }
}
$markLeft = [Math]::Max(0, $minX - 18)
$markTop = [Math]::Max(0, $minY - 18)
$markRight = [Math]::Min($master.Width, $maxX + 19)
# The wordmark starts immediately below the cart. Keep only a tiny lower
# breathing room so no letters leak into the square app icons.
$markBottom = [Math]::Min($master.Height, $maxY + 4)
$markSource = [System.Drawing.Rectangle]::new(
  $markLeft,
  $markTop,
  $markRight - $markLeft,
  $markBottom - $markTop
)

function New-BrandIcon([int]$size, [int]$padding, [string]$name) {
  $canvas = New-Canvas $size $size ([System.Drawing.Color]::FromArgb(255, 255, 253, 249))
  $target = [System.Drawing.Rectangle]::new($padding, $padding, $size - (2 * $padding), $size - (2 * $padding))
  Draw-Contained $canvas.Graphics $master $markSource $target
  $canvas.Graphics.Dispose()
  Save-Png $canvas.Bitmap $name
  $canvas.Bitmap.Dispose()
}

function New-BrandFavicon([int]$size, [int]$padding, [string]$name) {
  # Browser tabs render favicons at only 16 px. Use a transparent canvas and
  # the tight artwork bounds so the mark stays large and has no white tile.
  $canvas = New-Canvas $size $size ([System.Drawing.Color]::Transparent)
  $source = [System.Drawing.Rectangle]::new($minX, $minY, ($maxX - $minX + 1), ($maxY - $minY + 1))
  $target = [System.Drawing.Rectangle]::new($padding, $padding, $size - (2 * $padding), $size - (2 * $padding))
  Draw-Contained $canvas.Graphics $master $source $target
  $canvas.Graphics.Dispose()
  Save-Png $canvas.Bitmap $name
  $canvas.Bitmap.Dispose()
}

New-BrandIcon 512 54 'all-shop-icon-512.png'
New-BrandIcon 512 92 'all-shop-icon-maskable-512.png'
New-BrandIcon 192 20 'all-shop-icon-192.png'
New-BrandIcon 180 19 'all-shop-apple-touch-icon-180.png'
New-BrandFavicon 48 1 'all-shop-favicon-48.png'
New-BrandFavicon 32 0 'all-shop-favicon-32.png'

# Monochrome notification badge for Android.
$badgeSource = [System.Drawing.Bitmap]::new($markSource.Width, $markSource.Height, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
for ($y = 0; $y -lt $markSource.Height; $y++) {
  for ($x = 0; $x -lt $markSource.Width; $x++) {
    $pixel = $master.GetPixel($markSource.X + $x, $markSource.Y + $y)
    $badgeSource.SetPixel($x, $y, [System.Drawing.Color]::FromArgb($pixel.A, 255, 255, 255))
  }
}
$badge = New-Canvas 96 96 ([System.Drawing.Color]::Transparent)
Draw-Contained $badge.Graphics $badgeSource ([System.Drawing.Rectangle]::new(0, 0, $badgeSource.Width, $badgeSource.Height)) ([System.Drawing.Rectangle]::new(11, 11, 74, 74))
$badge.Graphics.Dispose()
Save-Png $badge.Bitmap 'all-shop-badge-96.png'
$badge.Bitmap.Dispose()
$badgeSource.Dispose()

# Branded social/Telegram preview with the exact 1200 × 630 Open Graph ratio.
$share = New-Canvas 1200 630 ([System.Drawing.Color]::White)
Draw-Contained $share.Graphics $master ([System.Drawing.Rectangle]::new(0, 0, $master.Width, $master.Height)) ([System.Drawing.Rectangle]::new(130, 70, 940, 490))
$share.Graphics.Dispose()
Save-Png $share.Bitmap 'all-shop-share-1200x630.png'
$share.Bitmap.Dispose()

# Keep the master itself available in the standalone admin build.
Copy-Item -LiteralPath $sourcePath -Destination (Join-Path $adminBrand 'all-shop-logo.png') -Force
$master.Dispose()

Get-ChildItem -LiteralPath $publicBrand -File | Sort-Object Name | Select-Object Name, Length
