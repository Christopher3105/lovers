@echo off
cd /d "%~dp0"
where py >nul 2>nul
if %errorlevel%==0 (
  start "Lovers Preview Server" /min py -m http.server 8765 --bind 127.0.0.1
  timeout /t 2 /nobreak >nul
  start "" http://127.0.0.1:8765
  echo Lovers preview is running at http://127.0.0.1:8765
  echo Close the minimized server window when you are finished.
  exit /b
)
where python >nul 2>nul
if %errorlevel%==0 (
  start "Lovers Preview Server" /min python -m http.server 8765 --bind 127.0.0.1
  timeout /t 2 /nobreak >nul
  start "" http://127.0.0.1:8765
  echo Lovers preview is running at http://127.0.0.1:8765
  echo Close the minimized server window when you are finished.
  exit /b
)
echo Python was not found. Open index.html directly in your browser.
start "" "%~dp0index.html"
