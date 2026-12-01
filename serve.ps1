# Minimal static file server (no Node/Python needed). Usage:  ./serve.ps1 [-Port 8080] [-Lan]
# -Lan listens on all interfaces so a phone on the same Wi-Fi can connect (needs an admin shell or URL ACL).
param([int]$Port = 8080, [switch]$Lan)
$root = $PSScriptRoot
$prefix = if ($Lan) { "http://+:$Port/" } else { "http://localhost:$Port/" }
$types = @{ '.html'='text/html; charset=utf-8'; '.js'='text/javascript; charset=utf-8'; '.css'='text/css; charset=utf-8';
            '.json'='application/json'; '.png'='image/png'; '.svg'='image/svg+xml'; '.ico'='image/x-icon' }
$l = [System.Net.HttpListener]::new(); $l.Prefixes.Add($prefix); $l.Start()
Write-Host "Serving $root at $prefix  (Ctrl+C to stop)"
try {
  while ($l.IsListening) {
    $ctx = $l.GetContext()
    try {
    $path = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath.TrimStart('/'))
    if ($path -eq '') { $path = 'index.html' }
    $file = [IO.Path]::GetFullPath((Join-Path $root $path))
    if ($file.StartsWith($root) -and (Test-Path $file -PathType Leaf)) {
      $bytes = [IO.File]::ReadAllBytes($file)
      $ext = [IO.Path]::GetExtension($file).ToLower()
      $ctx.Response.ContentType = if ($types[$ext]) { $types[$ext] } else { 'application/octet-stream' }
      $ctx.Response.Headers.Add('Cache-Control', 'no-cache')
      $ctx.Response.ContentLength64 = $bytes.LongLength
      $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
    } else { $ctx.Response.StatusCode = 404 }
    } catch { Write-Host "Request error: $_" }
    try { $ctx.Response.Close() } catch {}
  }
} finally { $l.Stop() }
