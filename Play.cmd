@echo off
rem Starts the local Siegeworks server and opens the game.
cd /d "%~dp0"
start "" http://localhost:5178
node tools\serve.mjs 5178
