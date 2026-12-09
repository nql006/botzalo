@echo off
cd /d "%~dp0"
set "MSG=%~1"
if "%MSG%"=="" set "MSG=update %date% %time%"
git add .
git commit -m "%MSG%"
git push origin main
echo.
pause
