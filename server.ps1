param(
  [int]$Port = 8899
)

$ErrorActionPreference = 'Stop'
$RootDir = (Resolve-Path $PSScriptRoot).Path

function Get-LanIP {
  try {
    $sock = New-Object System.Net.Sockets.Socket(
      [System.Net.Sockets.AddressFamily]::InterNetwork,
      [System.Net.Sockets.SocketType]::Dgram,
      [System.Net.Sockets.ProtocolType]::Udp
    )
    $sock.Connect('8.8.8.8', 80)
    $ip = $sock.LocalEndPoint.Address.ToString()
    $sock.Close()
    if ($ip) { return $ip }
  } catch {}
  try {
    $ips = [System.Net.Dns]::GetHostAddresses([System.Net.Dns]::GetHostName()) |
      Where-Object { $_.AddressFamily -eq [System.Net.Sockets.AddressFamily]::InterNetwork -and -not $_.IPAddressToString.StartsWith('127.') -and -not $_.IPAddressToString.StartsWith('169.254.') }
    if ($ips -and $ips.Count -gt 0) { return $ips[0].IPAddressToString }
  } catch {}
  return '127.0.0.1'
}

$MimeMap = @{
  '.html'        = 'text/html; charset=utf-8'
  '.htm'         = 'text/html; charset=utf-8'
  '.js'          = 'application/javascript; charset=utf-8'
  '.mjs'         = 'application/javascript; charset=utf-8'
  '.css'         = 'text/css; charset=utf-8'
  '.json'        = 'application/json; charset=utf-8'
  '.webmanifest' = 'application/manifest+json; charset=utf-8'
  '.svg'         = 'image/svg+xml'
  '.png'         = 'image/png'
  '.jpg'         = 'image/jpeg'
  '.jpeg'        = 'image/jpeg'
  '.gif'         = 'image/gif'
  '.webp'        = 'image/webp'
  '.ico'         = 'image/x-icon'
  '.txt'         = 'text/plain; charset=utf-8'
  '.md'          = 'text/markdown; charset=utf-8'
}

function Send-Response {
  param(
    [System.Net.Sockets.NetworkStream]$Stream,
    [int]$StatusCode,
    [string]$StatusText,
    [string]$ContentType,
    [byte[]]$Body,
    [bool]$IsHead = $false
  )
  $len = if ($Body) { $Body.Length } else { 0 }
  $header = "HTTP/1.1 $StatusCode $StatusText`r`n" +
            "Content-Type: $ContentType`r`n" +
            "Content-Length: $len`r`n" +
            "Cache-Control: no-store, no-cache, must-revalidate`r`n" +
            "Pragma: no-cache`r`n" +
            "Connection: close`r`n`r`n"
  $headerBytes = [System.Text.Encoding]::ASCII.GetBytes($header)
  $Stream.Write($headerBytes, 0, $headerBytes.Length)
  if (-not $IsHead -and $Body -and $Body.Length -gt 0) {
    $Stream.Write($Body, 0, $Body.Length)
  }
  $Stream.Flush()
}

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Any, $Port)
try {
  $listener.Start()
} catch {
  Write-Host "[!] 포트 $Port 가 이미 사용 중입니다. 기존 서버가 실행 중일 수 있습니다." -ForegroundColor Yellow
  exit 1
}

$lanIp = Get-LanIP
try { $host.UI.RawUI.WindowTitle = "백년야구: 단장의 시대 로컬 서버 (Port $Port)" } catch {}
Write-Host "============================================================" -ForegroundColor DarkYellow
Write-Host "  백년야구: 단장의 시대 - 로컬 서버 실행 중" -ForegroundColor Yellow
Write-Host "============================================================" -ForegroundColor DarkYellow
Write-Host "  [Windows 버전] http://localhost:${Port}/?mode=windows" -ForegroundColor Cyan
Write-Host "  [iPhone PC테스트] http://localhost:${Port}/?mode=iphone" -ForegroundColor Green
Write-Host "  [iPhone 실기기]   http://${lanIp}:${Port}/?mode=iphone" -ForegroundColor Green
Write-Host "    -> 같은 Wi-Fi의 iPhone Safari에서 위 주소로 접속 후" -ForegroundColor Gray
Write-Host "       '공유 -> 홈 화면에 추가'로 앱처럼 설치할 수 있습니다." -ForegroundColor Gray
Write-Host "------------------------------------------------------------" -ForegroundColor DarkGray
Write-Host "  * 이 창을 닫거나 Ctrl+C 를 누르면 서버가 종료됩니다." -ForegroundColor DarkGray
Write-Host "============================================================" -ForegroundColor DarkYellow

try {
  while ($true) {
    if (-not $listener.Pending()) {
      Start-Sleep -Milliseconds 15
      continue
    }
    $client = $listener.AcceptTcpClient()
    try {
      $client.ReceiveTimeout = 2000
      $client.SendTimeout = 5000
      $stream = $client.GetStream()
      $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
      $reqLine = $reader.ReadLine()
      if ([string]::IsNullOrWhiteSpace($reqLine)) {
        continue
      }
      # Drain remaining request headers quickly
      while ($true) {
        $line = $reader.ReadLine()
        if ($null -eq $line -or $line -eq '') { break }
      }

      $parts = $reqLine.Split(' ')
      if ($parts.Length -lt 2) {
        Send-Response -Stream $stream -StatusCode 400 -StatusText 'Bad Request' -ContentType 'text/plain; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes('Bad Request'))
        continue
      }

      $method = $parts[0].ToUpperInvariant()
      $rawTarget = $parts[1]
      $isHead = ($method -eq 'HEAD')

      if ($method -ne 'GET' -and $method -ne 'HEAD') {
        Send-Response -Stream $stream -StatusCode 405 -StatusText 'Method Not Allowed' -ContentType 'text/plain; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes('Method Not Allowed'))
        continue
      }

      $qIdx = $rawTarget.IndexOf('?')
      $urlPath = if ($qIdx -ge 0) { $rawTarget.Substring(0, $qIdx) } else { $rawTarget }
      $urlPath = [System.Uri]::UnescapeDataString($urlPath)

      if ($urlPath -eq '/api/host-info') {
        $curLan = Get-LanIP
        $json = "{`"lanIp`":`"$curLan`",`"port`":$Port,`"iphoneUrl`":`"http://${curLan}:${Port}/?mode=iphone`"}"
        Send-Response -Stream $stream -StatusCode 200 -StatusText 'OK' -ContentType 'application/json; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes($json)) -IsHead $isHead
        continue
      }

      if ($urlPath -eq '/' -or $urlPath -eq '') { $urlPath = '/index.html' }

      $relPath = $urlPath.TrimStart('/').Replace('/', '\')
      $fullPath = [System.IO.Path]::GetFullPath((Join-Path $RootDir $relPath))

      # Prevent path traversal outside project root
      if (-not $fullPath.StartsWith($RootDir, [System.StringComparison]::OrdinalIgnoreCase)) {
        Send-Response -Stream $stream -StatusCode 403 -StatusText 'Forbidden' -ContentType 'text/plain; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes('Forbidden'))
        continue
      }

      if (Test-Path -LiteralPath $fullPath -PathType Container) {
        $fullPath = Join-Path $fullPath 'index.html'
      }

      if (-not (Test-Path -LiteralPath $fullPath -PathType Leaf)) {
        Send-Response -Stream $stream -StatusCode 404 -StatusText 'Not Found' -ContentType 'text/plain; charset=utf-8' -Body ([System.Text.Encoding]::UTF8.GetBytes('Not Found')) -IsHead $isHead
        continue
      }

      $ext = [System.IO.Path]::GetExtension($fullPath).ToLowerInvariant()
      $mime = if ($MimeMap.ContainsKey($ext)) { $MimeMap[$ext] } else { 'application/octet-stream' }
      $bytes = [System.IO.File]::ReadAllBytes($fullPath)
      Send-Response -Stream $stream -StatusCode 200 -StatusText 'OK' -ContentType $mime -Body $bytes -IsHead $isHead
    } catch {
      # Ignore transient aborted client sockets
    } finally {
      try { $client.Close() } catch {}
    }
  }
} finally {
  try { $listener.Stop() } catch {}
}
