# Windows 10/11 setup

Install Python 3.13 x64, Node 22.12 or later, PostgreSQL 17, Git and Ollama. Run as an ordinary interactive user. In psql as a local administrator create a restricted database owner. Set a unique password at the prompt.

```sql
CREATE ROLE aura LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
\password aura
CREATE DATABASE aura OWNER aura;
```

In PowerShell from the repository root:

```powershell
py -3.13 -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m playwright install chromium
New-Item -ItemType Directory workspace
Copy-Item .env.example .env
.\.venv\Scripts\python -c "import secrets; print(secrets.token_hex(32))"
ollama list
notepad .env
```

Set AURA_TOKEN to the generated random string. Replace CHANGE_ME with the URL-encoded role password. Set LLM_MODEL to a model tag listed locally. Start Ollama if needed. For a first run leave browser and desktop permissions empty. Enable only necessary executable names and exact hosts, comma separated without spaces. Example values are notepad.exe,explorer.exe and example.org. For screenshots set ALLOW_SCREEN=1. For OCR install Tesseract in PATH and pytesseract in the venv, then set ALLOW_SCREEN=1 and OCR=1.

```powershell
.\.venv\Scripts\python -m alembic upgrade head
.\.venv\Scripts\python -m uvicorn aura.api:app --host 127.0.0.1 --port 8765 --no-access-log
```

In a second PowerShell from the same root:

```powershell
$env:AURA_TOKEN = .\.venv\Scripts\python -c "from dotenv import dotenv_values; print(dotenv_values('.env')['AURA_TOKEN'])"
Set-Location ui
npm install
npm start
```

Run one backend worker. Closing Electron leaves the server running. Stop the task first and use Ctrl+C in the server terminal. To build the portable Windows control center use `npm run package` in ui. Launch the executable with the same token in its environment. The server, PostgreSQL, Playwright and model are installed separately.
