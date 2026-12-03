@echo off
setlocal
title CiclistApp
pushd "%~dp0" || exit /b 1

if not exist ".venv\Scripts\python.exe" (
    echo No se encontro el entorno de Python. Revisa la seccion de instalacion del README.
    popd
    pause
    exit /b 1
)

".venv\Scripts\python.exe" -E -m backend.abrir
set "ciclistapp_exit=%errorlevel%"
popd
if not "%ciclistapp_exit%"=="0" pause
exit /b %ciclistapp_exit%
