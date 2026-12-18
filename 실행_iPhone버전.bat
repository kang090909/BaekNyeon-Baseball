@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

set "PORT=8899"
set "URL=http://localhost:%PORT%/?mode=iphone"

powershell -NoProfile -Command "try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', %PORT%); $c.Close(); exit 0 } catch { exit 1 }"
if errorlevel 1 (
  start "백년야구 iPhone 서버" powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0server.ps1" -Port %PORT%
  powershell -NoProfile -Command "for($i=0;$i -lt 25;$i++){ try { $c = New-Object System.Net.Sockets.TcpClient('127.0.0.1', %PORT%); $c.Close(); exit 0 } catch { Start-Sleep -Milliseconds 200 } }; exit 1"
) else (
  for /f "usebackq delims=" %%I in (`powershell -NoProfile -Command "try { $s = New-Object System.Net.Sockets.Socket([Net.Sockets.AddressFamily]::InterNetwork,[Net.Sockets.SocketType]::Dgram,[Net.Sockets.ProtocolType]::Udp); $s.Connect('8.8.8.8',80); $ip=$s.LocalEndPoint.Address.ToString(); $s.Close(); $ip } catch { '127.0.0.1' }"`) do set "LAN_IP=%%I"
  echo ============================================================
  echo   백년야구 iPhone 테스트 및 접속 안내 (서버 이미 실행 중)
  echo ============================================================
  echo   [PC 테스트]  http://localhost:%PORT%/?mode=iphone
  echo   [iPhone접속] http://%LAN_IP%:%PORT%/?mode=iphone
  echo ============================================================
)

set "BROWSER="
if exist "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe" set "BROWSER=%ProgramFiles%\Microsoft\Edge\Application\msedge.exe"
if not defined BROWSER if exist "%ProgramFiles%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles%\Google\Chrome\Application\chrome.exe"
if not defined BROWSER if exist "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" set "BROWSER=%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe"

if defined BROWSER (
  start "" "%BROWSER%" --app="%URL%" --window-size=560,960
) else (
  start "" "%URL%"
)
endlocal
