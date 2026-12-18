@echo off
setlocal
echo Please close Fathom before updating. Data sources: Yahoo Finance and Cboe.
echo Updating the Windows desktop app and the offline HTML file...
python -X utf8 "%~dp0build_windows.py" --refresh
if errorlevel 1 (
  echo Refresh failed. Check the messages above. Python 3.10 or newer is needed.
  if /I not "%~1"=="--no-pause" pause
  exit /b 1
)
echo Refresh complete. Reopen the EXE or HTML file and choose a date range.
if /I not "%~1"=="--no-pause" pause
exit /b 0
