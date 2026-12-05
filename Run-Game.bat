@echo off
setlocal
cd /d "%~dp0"

where py >nul 2>nul
if not errorlevel 1 (
    set "GAME_PYTHON=py"
    goto start_game
)
where python >nul 2>nul
if not errorlevel 1 (
    set "GAME_PYTHON=python"
    goto start_game
)
echo Python was not found. Install Python, then run this file again.
pause
exit /b 1

:start_game
rem Listen on every interface so another PC on the same network (or ZeroTier) can play.
echo Starting TRIGGER at http://127.0.0.1:8450
echo Another PC on the same network: http://THIS-PC-IP:8450
echo Keep this window open while playing. Press Ctrl+C to stop.
start "" powershell.exe -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Milliseconds 700; Start-Process 'http://127.0.0.1:8450'"
%GAME_PYTHON% -m http.server 8450 --bind 0.0.0.0
if errorlevel 1 (
    echo.
    echo The game server could not start. Port 8450 may already be in use.
    pause
)
