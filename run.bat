@echo off
setlocal EnableExtensions

cd /d "%~dp0"
title Bot Zalo NQL - v1.5.3

:: Bo qua kiem tra phien ban Windows (ho tro Windows Server 2012 R2 / 2016+)
set "NODE_SKIP_PLATFORM_CHECK=1"

:: Uu tien dung Node.js 20 portable neu da cai o C:\node20 (tranh loi canvas ERR_DLOPEN_FAILED voi Node 24)
if exist "C:\node20\node.exe" (
    set "PATH=C:\node20;%PATH%"
)

:: Them FFmpeg, FFprobe va Git vao PATH neu co
if exist "C:\ffmpeg\bin\ffmpeg.exe" (
    set "PATH=%PATH%;C:\ffmpeg\bin"
)
if exist "%~dp0node_modules\@ffprobe-installer\win32-x64\ffprobe.exe" (
    set "PATH=%PATH%;%~dp0node_modules\@ffprobe-installer\win32-x64"
)
if exist "C:\git\cmd\git.exe" (
    set "PATH=%PATH%;C:\git\cmd"
)

if not exist "node_modules" (
    echo [*] Chua co node_modules, dang cai dat...
    call npm install
)

for /f "delims=" %%v in ('node -v 2^>nul') do echo [*] Dang chay Bot Zalo bang Node.js %%v
echo [*] Web quan ly: http://localhost:3300
echo [*] Nhan Ctrl+C de dung bot.
echo.

:loop
node src/index.js
echo.
echo [!] Bot vua dung (ma thoat: %errorlevel%). Tu dong khoi dong lai sau 3 giay...
timeout /t 3 /nobreak >nul
goto loop
