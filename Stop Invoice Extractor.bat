@echo off
echo Stopping Invoice Extractor...
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":11440 " ^| findstr "LISTENING"') do (
    taskkill /F /PID %%a >nul 2>&1
)
echo Stopped successfully!
timeout /t 2 > nul
