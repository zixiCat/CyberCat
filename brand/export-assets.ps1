# Windows PowerShell. Keeps the original avatar and packages the separate small-size icon.
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Copy-Item -LiteralPath (Join-Path $PSScriptRoot '../apps/web/src/assets/pets/bigfish/poster.png') -Destination (Join-Path $PSScriptRoot 'CyberFish.png')

# Multi-resolution PNG-backed ICO: browsers and the Windows installer use one asset.
$sizes = @(16, 24, 32, 48, 64, 128, 256)
$frames = @()
$avatar = [System.Drawing.Image]::FromFile((Join-Path $PSScriptRoot 'CyberFishIcon.png'))
try {
    foreach ($size in $sizes) {
        $bitmap = [System.Drawing.Bitmap]::new($size, $size)
        $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
        $stream = [System.IO.MemoryStream]::new()
        try {
            $graphics.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
            $graphics.DrawImage($avatar, 0, 0, $size, $size)
            $bitmap.Save($stream, [System.Drawing.Imaging.ImageFormat]::Png)
            $frames += ,$stream.ToArray()
        } finally {
            $stream.Dispose()
            $graphics.Dispose()
            $bitmap.Dispose()
        }
    }
} finally {
    $avatar.Dispose()
}

$iconStream = [System.IO.File]::Create((Join-Path $PSScriptRoot 'CyberFish.ico'))
$writer = [System.IO.BinaryWriter]::new($iconStream)
try {
    $writer.Write([uint16]0)
    $writer.Write([uint16]1)
    $writer.Write([uint16]$sizes.Count)
    $offset = 6 + 16 * $sizes.Count
    for ($index = 0; $index -lt $sizes.Count; $index++) {
        $dimension = if ($sizes[$index] -eq 256) { 0 } else { $sizes[$index] }
        $writer.Write([byte]$dimension)
        $writer.Write([byte]$dimension)
        $writer.Write([uint16]0)
        $writer.Write([uint16]1)
        $writer.Write([uint16]32)
        $writer.Write([uint32]$frames[$index].Length)
        $writer.Write([uint32]$offset)
        $offset += $frames[$index].Length
    }
    foreach ($frame in $frames) { $writer.Write([byte[]]$frame) }
} finally {
    $writer.Dispose()
}

Write-Output 'Exported original avatar and simplified seven-resolution CyberFish ICO.'
