
@echo off
title NEXUS Camera System
color 0A

echo ========================================
echo       NEXUS CAMERA SYSTEM
echo ========================================

where ffmpeg >nul 2>&1
if errorlevel 1 (
    echo ERROR: FFmpeg not found.
    pause
    exit /b 1
)

echo Starting MediaMTX...

start "NEXUS MediaMTX" /D "C:\Users\91932\Downloads\mediamtx_v1.21.2_windows_amd64" mediamtx.exe

timeout /t 5 /nobreak >nul

title NEXUS FFmpeg - Auto Reconnect

:restart

echo.
echo [%date% %time%] Waiting for CCTV...

ffmpeg -hide_banner -loglevel debug -listen 1 -i "rtmp://0.0.0.0:1936/nexus_camera" -map 0:v:0 -c:v copy -an -f flv "rtmp://127.0.0.1:1935/nexus_camera"
echo.
echo Stream disconnected.
echo Reconnecting in 3 seconds...

timeout /t 3 /nobreak >nul

goto restart
