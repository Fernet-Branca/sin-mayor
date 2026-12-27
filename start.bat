@echo off
cd /d "%~dp0"
where py >nul 2>nul && (py -3 launcher.py %* & goto :end)
where python >nul 2>nul && (python launcher.py %* & goto :end)
echo Python 3 behovs: https://www.python.org/downloads/
:end
if errorlevel 1 pause
