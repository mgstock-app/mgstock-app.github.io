@echo off
cd /d "%~dp0"
"%~dp0node.exe" "%~dp0local-setup.mjs"
if errorlevel 1 (pause & exit /b 1)
wscript.exe "%~dp0INICIAR-WAI-LOCAL.vbs"
pause
