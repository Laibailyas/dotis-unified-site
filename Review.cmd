@echo off
cd /d "%~dp0"
set "VITE_DOTIS_API_ORIGIN=http://127.0.0.1:18788"
call npm ci || goto done
call npm run build || goto done
node backend/review.mjs
:done
pause
