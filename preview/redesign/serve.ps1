# 本地预览：只监听 localhost，只提供本目录下的文件。按 Ctrl+C 停止。
param([int]$Port = 18931)
$root = [IO.Path]::GetFullPath($PSScriptRoot) + [IO.Path]::DirectorySeparatorChar
$types = @{ '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8'; '.png' = 'image/png'; '.svg' = 'image/svg+xml' }
$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Output "preview: http://localhost:$Port/"
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext(); $res = $ctx.Response
    try {
      $rel = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      if (-not $rel) { $rel = 'index.html' }
      $file = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $rel))
      $ext = [IO.Path]::GetExtension($file).ToLower()
      if ($file.StartsWith($root) -and $types.ContainsKey($ext) -and [IO.File]::Exists($file)) {
        $bytes = [IO.File]::ReadAllBytes($file)
        $res.ContentType = $types[$ext]; $res.Headers.Add('Cache-Control', 'no-store')
        $res.OutputStream.Write($bytes, 0, $bytes.Length)
      } else { $res.StatusCode = 404 }
    } catch { try { $res.StatusCode = 500 } catch {} } finally { try { $res.Close() } catch {} }
  }
} finally { $listener.Stop() }
