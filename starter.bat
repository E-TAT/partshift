@echo off
setlocal EnableExtensions

set "ROOT=%~dp0"
if "%ROOT:~-1%"=="\" set "ROOT=%ROOT:~0,-1%"

title PARTSHIFT Project Starter
echo ============================================================
echo   PARTSHIFT - Starting AI Service, Backend API, and Web App
echo ============================================================
echo Project root: "%ROOT%"
echo.

where node >nul 2>nul
if errorlevel 1 (
    echo [ERROR] Node.js was not found in PATH. Install Node.js 20+ and try again.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo [ERROR] npm was not found in PATH.
    pause
    exit /b 1
)

if not exist "%ROOT%\.env" (
    if exist "%ROOT%\.env.example" (
        echo [Setup] Creating .env from .env.example...
        copy /Y "%ROOT%\.env.example" "%ROOT%\.env" >nul
    )
)

if not exist "%ROOT%\backend\node_modules" (
    echo [Setup] Installing backend dependencies...
    pushd "%ROOT%\backend"
    call npm install
    if errorlevel 1 (
        popd
        echo [ERROR] Backend npm install failed.
        pause
        exit /b 1
    )
    popd
)

if not exist "%ROOT%\backend\node_modules\.prisma\client" (
    echo [Setup] Generating Prisma client...
    pushd "%ROOT%\backend"
    call npx prisma generate
    if errorlevel 1 (
        popd
        echo [ERROR] Prisma generate failed.
        pause
        exit /b 1
    )
    popd
)

if not exist "%ROOT%\backend\prisma\dev.db" (
    echo [Setup] Initializing local SQLite database and demo seed...
    pushd "%ROOT%\backend"
    call npx prisma db push
    call npm run seed
    popd
)

if not exist "%ROOT%\web\node_modules" (
    echo [Setup] Installing web dependencies...
    pushd "%ROOT%\web"
    call npm install
    if errorlevel 1 (
        popd
        echo [ERROR] Web npm install failed.
        pause
        exit /b 1
    )
    popd
)

echo.
echo [1/3] Checking AI Service on port 8000...
netstat -ano | findstr /R /C:":8000 .*LISTENING" >nul 2>nul
if errorlevel 1 (
    where python >nul 2>nul
    if not errorlevel 1 (
        python -c "import uvicorn, fastapi" >nul 2>nul
        if not errorlevel 1 (
            start "PartShift AI Service - 8000" cmd /k "cd /d ""%ROOT%\ai-service"" && python -m uvicorn app.main:app --host 127.0.0.1 --port 8000"
            echo       Started AI Service at http://127.0.0.1:8000
        ) else (
            echo       [Skip] Python uvicorn/fastapi not installed. Backend will use built-in fallback.
        )
    ) else (
        echo       [Skip] Python not found. Backend will use built-in fallback.
    )
) else (
    echo       Port 8000 is already listening; skipping AI Service launch.
)

echo [2/3] Checking Backend API on port 4000...
netstat -ano | findstr /R /C:":4000 .*LISTENING" >nul 2>nul
if errorlevel 1 (
    start "PartShift Backend API - 4000" cmd /k "cd /d ""%ROOT%\backend"" && npm run start:dev"
    echo       Started Backend API at http://localhost:4000/api/v1
) else (
    echo       Port 4000 is already listening; skipping Backend launch.
)

echo [3/3] Checking Web Frontend on port 3000...
netstat -ano | findstr /R /C:":3000 .*LISTENING" >nul 2>nul
if errorlevel 1 (
    start "PartShift Web App - 3000" cmd /k "cd /d ""%ROOT%\web"" && npm run dev"
    echo       Started Web App at http://localhost:3000
) else (
    echo       Port 3000 is already listening; skipping Web launch.
)

echo.
echo Waiting for Web server to become ready...
powershell -NoProfile -Command "for ($i=0; $i -lt 30; $i++) { try { $r = Invoke-WebRequest -Uri 'http://localhost:3000' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -ge 200) { break } } catch {}; Start-Sleep -Seconds 1 }" >nul 2>nul

echo Opening http://localhost:3000 in your browser...
start "" "http://localhost:3000"

echo.
echo ============================================================
echo   PARTSHIFT is running!
echo   - Web App     : http://localhost:3000
echo   - Backend API : http://localhost:4000/api/v1
echo   - AI Service  : http://127.0.0.1:8000
echo ============================================================
echo Close the spawned service windows to stop the servers.
echo.
pause
