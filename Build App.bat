@echo off
title Build Invoice Extractor (Full App)
echo ========================================================
echo   Building Invoice Extractor (Backend & Frontend)
echo ========================================================
echo.

echo [1/3] Installing/updating Backend dependencies...
cd /d "%~dp0Backend"
call npm install
if errorlevel 1 (
    echo [ERROR] Backend dependency installation failed!
    pause
    exit /b 1
)

echo.
echo [2/3] Installing/updating Frontend dependencies...
cd /d "%~dp0Frontend"
call npm install
if errorlevel 1 (
    echo [ERROR] Frontend dependency installation failed!
    pause
    exit /b 1
)

echo.
echo [3/3] Building Frontend production assets...
call npm run build
if errorlevel 1 (
    echo [ERROR] Frontend build failed!
    pause
    exit /b 1
)

echo.
echo ========================================================
echo   [OK] Full App built successfully!
echo   You can now run "Start Invoice Extractor.bat"
echo ========================================================
echo.
pause
