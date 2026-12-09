@echo off
setlocal EnableExtensions EnableDelayedExpansion

title Auto Setup Bot Zalo by NQL tren Windows VPS

:: ============================================================
:: 1. Kiem tra quyen Administrator
:: ============================================================
net session >nul 2>&1
if %errorlevel% neq 0 (
    echo [*] Dang yeu cau quyen Administrator...
    powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
    exit /b
)

cd /d "%~dp0"
set "NODE_SKIP_PLATFORM_CHECK=1"
setx NODE_SKIP_PLATFORM_CHECK 1 /M >nul 2>&1

echo ============================================================
echo     AUTO SETUP BOT ZALO BY NQL (v1.5.3) TREN WINDOWS VPS
echo ============================================================
echo Thu muc du an: %cd%
echo.

:: Kiem tra winget co san khong
set "HAS_WINGET=0"
where winget >nul 2>&1
if %errorlevel% equ 0 set "HAS_WINGET=1"

:: ============================================================
:: 2. Kiem tra & Tu dong cai Node.js 20 (bat buoc v20 cho canvas)
:: ============================================================
echo [1/7] Kiem tra Node.js 20...
if exist "C:\node20\node.exe" (
    set "PATH=C:\node20;%PATH%"
)

set "NODE_MAJOR="
for /f "tokens=1 delims=." %%v in ('node -v 2^>nul') do set "NODE_MAJOR=%%v"
if "!NODE_MAJOR!" neq "v20" (
    call :InstallNode20Portable
)

node -v >nul 2>&1
if %errorlevel% neq 0 (
    echo [LOI] Khong tim thay Node.js 20 sau khi cai dat.
    pause
    exit /b 1
)
for /f "delims=" %%v in ('node -v 2^>nul') do echo     OK - Dang dung Node.js %%v
echo.

:: ============================================================
:: 3. Kiem tra & Tu dong cai FFmpeg neu chua co
:: ============================================================
echo [2/7] Kiem tra FFmpeg...
where ffmpeg >nul 2>&1
if %errorlevel% neq 0 (
    call :InstallFFmpeg
)

where ffmpeg >nul 2>&1
if %errorlevel% equ 0 (
    echo     OK - Da san sang FFmpeg.
) else (
    echo     [CANH BAO] Chua nhan dien duoc FFmpeg trong PATH.
)
echo.

:: ============================================================
:: 4. Kiem tra & Tu dong bat / cai MariaDB (MySQL port 3306)
:: ============================================================
echo [3/7] Kiem tra MySQL / MariaDB - port 3306...
call :EnsureDatabase
echo.

:: ============================================================
:: 5. Kiem tra & Tu dong cai Git (MinGit Portable neu chua co)
:: ============================================================
echo [4/7] Kiem tra Git...
if exist "C:\git\cmd\git.exe" set "PATH=%PATH%;C:\git\cmd"
where git >nul 2>&1
if %errorlevel% neq 0 (
    call :InstallGitPortable
)
where git >nul 2>&1
if %errorlevel% equ 0 (
    for /f "delims=" %%g in ('git --version 2^>nul') do echo     OK - %%g
) else (
    echo     [CANH BAO] Chua cai duoc Git.
)
echo.

:: ============================================================
:: 6. Tu dong cai node_modules neu chua co
:: ============================================================
echo [5/7] Kiem tra thu vien node_modules...
if not exist "node_modules" (
    echo     Dang chay npm install...
    call npm install
) else (
    echo     OK - Da co san thu muc node_modules.
)
echo.

:: ============================================================
:: 7. Tu dong mo Zalo Web lay Cookie/IMEI & cap Admin 0377439246
:: ============================================================
echo [6/7] Tu dong lay Cookie, IMEI va cap quyen Admin cho SDT 0377439246...
call node setup-auth.js 0377439246
if %errorlevel% neq 0 (
    echo [CANH BAO] Buoc lay Cookie/Admin gap loi. Ban co the chay lai sau: node setup-auth.js 0377439246
)
echo.

:: ============================================================
:: 8. Mo cong Firewall 3300 cho Web Panel, tat PM2 cu va chay run.bat
:: ============================================================
echo [7/7] Mo cong Firewall 3300 va khoi chay Bot Zalo bang run.bat...
netsh advfirewall firewall delete rule name="ZaloBot Web Panel 3300" >nul 2>&1
netsh advfirewall firewall add rule name="ZaloBot Web Panel 3300" dir=in action=allow protocol=TCP localport=3300 >nul 2>&1

where pm2 >nul 2>&1
if %errorlevel% equ 0 (
    call pm2 delete zalo-bot >nul 2>&1
)

echo.
echo ============================================================
echo  HOAN TAT SETUP FULL! DANG MO BOT BANG run.bat...
echo   - Web panel local: http://localhost:3300
echo   - Web panel tu xa: http://IP_VPS:3300
echo   - Tai khoan mac dinh: admin / nql123456
echo ============================================================
echo.
call "%~dp0run.bat"
exit /b 0

:: ============================================================
:: Ham cai dat Node.js 20.19.0 Portable vao C:\node20
:: (Khong dung MSI nen chay duoc tren Windows Server 2012 R2
::  va khong xung dot voi Node.js 24 da cai san)
:: ============================================================
:InstallNode20Portable
echo     Phat hien Node hien tai khong phai v20 - can v20 de tranh loi canvas.
echo     Dang tai Node.js 20.19.0 Portable vao C:\node20...
where node >nul 2>&1
if %errorlevel% equ 0 (
    node -e "import('fs').then(async fs=>{const r=await fetch('https://nodejs.org/dist/v20.19.0/node-v20.19.0-win-x64.zip',{signal:AbortSignal.timeout(120000)});if(r.status>=400)throw new Error('HTTP '+r.status);const buf=Buffer.from(await r.arrayBuffer());fs.writeFileSync(process.env.TEMP+'/node20.zip',buf);console.log('    Tai xong Node 20 ('+(buf.length/1048576).toFixed(1)+' MB). Dang giai nen...');})"
) else (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12; (New-Object System.Net.WebClient).DownloadFile('https://nodejs.org/dist/v20.19.0/node-v20.19.0-win-x64.zip', '%TEMP%\node20.zip')"
)
powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; $zip='%TEMP%\node20.zip'; if (Test-Path 'C:\node20-tmp') { Remove-Item 'C:\node20-tmp' -Recurse -Force }; [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, 'C:\node20-tmp'); $dir=(Get-ChildItem 'C:\node20-tmp' -Directory | Select-Object -First 1).FullName; if (Test-Path 'C:\node20') { Remove-Item 'C:\node20' -Recurse -Force }; Move-Item $dir 'C:\node20'; Remove-Item 'C:\node20-tmp' -Recurse -Force; Remove-Item $zip -Force"
set "PATH=C:\node20;%PATH%"
exit /b 0

:: ============================================================
:: Ham cai dat FFmpeg (tai qua npm CDN - nhanh, khong loi TLS)
:: ============================================================
:InstallFFmpeg
echo     Chua co FFmpeg. Dang cai nhanh FFmpeg qua npm...
if not exist "C:\ffmpeg\bin" mkdir "C:\ffmpeg\bin"
call npm install --prefix "C:\ffmpeg-pkg" @ffmpeg-installer/win32-x64 --no-audit --no-fund
if exist "C:\ffmpeg-pkg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe" (
    copy /y "C:\ffmpeg-pkg\node_modules\@ffmpeg-installer\win32-x64\ffmpeg.exe" "C:\ffmpeg\bin\ffmpeg.exe" >nul
    rmdir /s /q "C:\ffmpeg-pkg" >nul 2>&1
    set "PATH=%PATH%;C:\ffmpeg\bin"
    powershell -NoProfile -Command "$cur=[Environment]::GetEnvironmentVariable('Path','Machine'); if ($cur -notlike '*C:\ffmpeg\bin*') { [Environment]::SetEnvironmentVariable('Path', $cur + ';C:\ffmpeg\bin', 'Machine') }" >nul 2>&1
    echo     OK - Da cai FFmpeg tai C:\ffmpeg\bin\ffmpeg.exe
) else (
    echo     [CANH BAO] Khong cai duoc FFmpeg tu dong, tiep tuc cac buoc sau...
)
exit /b 0

:: ============================================================
:: Ham kiem tra & cai dat MariaDB/MySQL
:: ============================================================
:EnsureDatabase
powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
if %errorlevel% equ 0 (
    echo     OK - Dich vu MySQL/MariaDB dang chay tren cong 3306.
    exit /b 0
)
echo     Cong 3306 chua mo. Dang thu khoi dong service MySQL/MariaDB...
net start MariaDB >nul 2>&1
net start MySQL >nul 2>&1
net start MySQL80 >nul 2>&1

powershell -NoProfile -Command "if (Get-NetTCPConnection -LocalPort 3306 -State Listen -ErrorAction SilentlyContinue) { exit 0 } else { exit 1 }"
if %errorlevel% equ 0 (
    echo     OK - Da khoi dong MySQL/MariaDB tren cong 3306.
    exit /b 0
)

echo     Chua co MySQL/MariaDB. Dang tu dong cai MariaDB Server...
if "!HAS_WINGET!"=="1" (
    winget install -e --id MariaDB.Server --accept-package-agreements --accept-source-agreements --silent --override "SERVICENAME=MariaDB PORT=3306 ALLOWREMOTEROOTACCESS=0"
) else (
    node -e "import('fs').then(async fs=>{console.log('    Dang tai MariaDB 10.11 LTS MSI...');const r=await fetch('https://archive.mariadb.org/mariadb-10.11.10/winx64-packages/mariadb-10.11.10-winx64.msi',{signal:AbortSignal.timeout(120000)});if(r.status>=400)throw new Error('HTTP '+r.status);const buf=Buffer.from(await r.arrayBuffer());fs.writeFileSync(process.env.TEMP+'/mariadb.msi',buf);console.log('    Tai xong ('+(buf.length/1048576).toFixed(1)+' MB). Dang cai dat...');}).catch(e=>{console.error('    [CANH BAO] Loi tai MariaDB:',e.message);process.exit(1);})"
    if exist "%TEMP%\mariadb.msi" (
        msiexec /i "%TEMP%\mariadb.msi" SERVICENAME=MariaDB PORT=3306 ALLOWREMOTEROOTACCESS=0 /qn /norestart
        del /f /q "%TEMP%\mariadb.msi" >nul 2>&1
    )
)
net start MariaDB >nul 2>&1
echo     OK - Da hoan tat buoc MariaDB.
exit /b 0

:: ============================================================
:: Ham cai dat MinGit Portable vao C:\git (ho tro Windows Server cu)
:: ============================================================
:InstallGitPortable
echo     Chua co Git. Dang tai MinGit Portable vao C:\git...
if "!HAS_WINGET!"=="1" (
    winget install -e --id Git.Git --accept-package-agreements --accept-source-agreements --silent
    call :RefreshPath
    where git >nul 2>&1
    if !errorlevel! equ 0 exit /b 0
)
node -e "import('fs').then(async fs=>{const r=await fetch('https://github.com/git-for-windows/git/releases/download/v2.47.1.windows.1/MinGit-2.47.1-64-bit.zip',{signal:AbortSignal.timeout(120000)});if(r.status>=400)throw new Error('HTTP '+r.status);const buf=Buffer.from(await r.arrayBuffer());fs.writeFileSync(process.env.TEMP+'/mingit.zip',buf);console.log('    Tai xong MinGit ('+(buf.length/1048576).toFixed(1)+' MB). Dang giai nen...');}).catch(e=>{console.error('    [CANH BAO] Loi tai Git:',e.message);})"
if exist "%TEMP%\mingit.zip" (
    powershell -NoProfile -ExecutionPolicy Bypass -Command "Add-Type -AssemblyName System.IO.Compression.FileSystem; $zip='%TEMP%\mingit.zip'; if (Test-Path 'C:\git') { Remove-Item 'C:\git' -Recurse -Force }; [System.IO.Compression.ZipFile]::ExtractToDirectory($zip, 'C:\git'); Remove-Item $zip -Force; $cur=[Environment]::GetEnvironmentVariable('Path','Machine'); if ($cur -notlike '*C:\git\cmd*') { [Environment]::SetEnvironmentVariable('Path', $cur + ';C:\git\cmd', 'Machine') }"
    set "PATH=%PATH%;C:\git\cmd"
)
exit /b 0

:: ============================================================
:: Ham cap nhat bien moi truong PATH trong phien hien tai
:: ============================================================
:RefreshPath
for /f "usebackq delims=" %%p in (`powershell -NoProfile -Command "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"`) do set "PATH=%%p"
exit /b 0
