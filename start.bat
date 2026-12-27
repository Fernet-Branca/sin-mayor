@echo off
cd /d "%~dp0"
where pyw >nul 2>nul && (start "" pyw -3 launcher.py %* & exit /b 0)
where pythonw >nul 2>nul && (start "" pythonw launcher.py %* & exit /b 0)
echo Python 3 behovs: https://www.python.org/downloads/
pause
