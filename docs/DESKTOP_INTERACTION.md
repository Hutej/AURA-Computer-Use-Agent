# Windows interaction

DESKTOP_APPS enables exact process basenames for inspection. Only notepad.exe, calc.exe and explorer.exe have launch mappings under SystemRoot. Some Windows versions open a different process after launch. Inspect window listings before targeting the new process.

Use observe with empty path for windows, focus with target equal to an allowed window ID, then observe with path equal to that ID. The controller reads UIA names, automation IDs, rectangles and supported edit values. Fill calls set_edit_text, click requires Invoke support. Use allowed key combinations for menus, selection, copy or paste. Some accelerator keys depend on locale. A dialog must be observable within the allowlist. Stop if permissions or focus are uncertain.

Approval can move focus. For input restore the original controlled window during the two-second delay. Changed layouts, foreground handles or controls invalidate the snapshot. Close any secrets before testing. Native applications are left open to protect unsaved work. The Windows CI fixture exercises a real Win32 edit control. It does not establish coverage of Office, Explorer, protected windows or OCR.
