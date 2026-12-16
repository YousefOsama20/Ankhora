@echo off
setlocal EnableExtensions DisableDelayedExpansion
pushd "%~dp0" || exit /b 1
title GEM Quest
echo Starting GEM Quest...

rem Locate Conda without requiring "conda init" or modifying shell settings.
set "GQ_BASE="
if defined CONDA_EXE for %%F in ("%CONDA_EXE%") do if exist "%%~dpF..\condabin\conda.bat" set "GQ_BASE=%%~dpF.."
if defined GQ_BASE goto found
for /f "delims=" %%F in ('%SystemRoot%\System32\where.exe "$PATH:conda.exe" 2^>nul') do (
    if not defined GQ_BASE if exist "%%~dpF..\condabin\conda.bat" set "GQ_BASE=%%~dpF.."
)
if defined GQ_BASE goto found
for %%R in ("%USERPROFILE%" "%LOCALAPPDATA%" "%LOCALAPPDATA%\Programs" "%ProgramData%" "%ProgramFiles%" "%SystemDrive%\") do (
    for %%N in (miniconda3 miniforge3 anaconda3 mambaforge) do (
        if not defined GQ_BASE if exist "%%~R\%%N\condabin\conda.bat" set "GQ_BASE=%%~R\%%N"
    )
)
if defined GQ_BASE goto found
echo Conda could not be located. Install Miniconda or use an Anaconda Prompt.
goto failed

:found
for %%R in ("%GQ_BASE%") do set "GQ_BASE=%%~fR"
set "CONDA_EXE=%GQ_BASE%\Scripts\conda.exe"
if exist "%GQ_BASE%\envs\gem-quest\python.exe" goto activate
"%GQ_BASE%\python.exe" -I -X utf8 start.py --ensure-env
if errorlevel 1 goto failed

:activate
call "%GQ_BASE%\condabin\conda.bat" activate gem-quest
if errorlevel 1 goto failed
"%CONDA_PREFIX%\python.exe" -Es -X utf8 start.py %*
if errorlevel 1 goto failed
popd
exit /b 0

:failed
echo GEM Quest could not start. Review the message above.
popd
if /i not "%~1"=="--no-browser" pause
exit /b 1
