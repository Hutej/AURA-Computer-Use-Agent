# Reproducing checks

Use a disposable database after alembic upgrade head and run python -m pytest -q. Set AURA_BROWSER_TEST=1 after installing Chromium to include real headless tests. Set DESKTOP_APPS=python.exe only in a dedicated Windows test session for tests/test_windows.py. This launches a synthetic native Win32 window, sets an Edit value through UI Automation, verifies the value, then closes its own fixture. Remove this permission afterwards.

The integration suite uses PostgreSQL and an isolated temporary folder. Scripted plans exercise cancellation, resume, stale approvals, cross-adapter transfer and rejection of unsupported completion claims. Concurrency tests synchronize two writers at a barrier. The browser fixture uses set_content and local DOM controls. These checks do not measure live web search or model intelligence.

Run npm install and npm run build in ui. With an empty workspace, a test backend on port 8765 and its token exported, run node smoke.cjs in an isolated test VM. The CI smoke command starts a real Electron window and verifies a model-free inspection plus dashboard data. See Actions for per-commit execution outcomes.

## Manual acceptance

1. Start the configured local model. Run the opt-in model test using AURA_MODEL_TEST=1 and a dedicated synthetic database.
2. Ask AURA to save one exact sentence in a new text file. Verify the review prompt and compare the result using Get-Content. Repeat with an existing filename and confirm it remains unchanged.
3. Allow Notepad. Open a disposable window and ask AURA to observe and fill a blank edit area. Move the window during approval and check that the action is suspended. Repeat without movement.
4. Allow a controlled HTTPS site. Ask AURA to extract its page heading into a fresh file and verify the content. Record the live model tag, application versions, decisions and any failed checks.
5. In Explorer inspect the configured folder, rename a child directory in the sandbox and inspect it again. Compare location history and proof IDs.
