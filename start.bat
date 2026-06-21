@echo off
title ApplyPilot AI Launcher
color 0B
echo ======================================================================
echo             APPLYPILOT AI - AUTONOMOUS JOB APPLICATION AGENT
echo ======================================================================
echo.

:: Check Node
where node >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Node.js is not installed. Please download it from https://nodejs.org/
    pause
    exit /b
)

:: Check Python
where python >nul 2>nul
if %errorlevel% neq 0 (
    color 0C
    echo [ERROR] Python is not installed. Please install Python 3.10+ and add it to PATH.
    pause
    exit /b
)

echo [INFO] Environment check successful.
echo [INFO] Making sure dependencies are installed...

:: Ensure .venv exists
if not exist .venv (
    echo [INFO] Creating Python virtual environment...
    python -m venv .venv
)

:: Install python dependencies
echo [INFO] Installing Python packages...
call .venv\Scripts\pip install -r backend\requirements.txt

:: Install Playwright Chromium
echo [INFO] Ensuring Playwright browser is ready...
call .venv\Scripts\playwright install chromium

:: Install npm dependencies
if not exist node_modules (
    echo [INFO] Installing root Electron packages...
    call npm install
)

if not exist frontend\node_modules (
    echo [INFO] Installing React frontend packages...
    cd frontend
    call npm install
    cd ..
)

echo.
echo ======================================================================
echo  ApplyPilot AI is ready!
echo  IMPORTANT: Ensure Ollama is running and qwen3:8b is pulled.
echo  To pull: ollama pull qwen3:8b
echo ======================================================================
echo.
echo Starting Application Dashboard...
echo.

call npm run dev
