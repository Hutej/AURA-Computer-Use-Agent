import os


def child_environment():
    # Only pass platform variables needed by Chromium and approved native programs.
    allowed = {"PATH", "PATHEXT", "SYSTEMDRIVE", "SYSTEMROOT", "WINDIR", "HOME",
               "USERPROFILE", "APPDATA", "LOCALAPPDATA", "TEMP", "TMP", "LANG",
               "DISPLAY", "XAUTHORITY", "XDG_RUNTIME_DIR", "PROGRAMFILES", "PROGRAMFILES(X86)",
               "PROGRAMDATA", "COMSPEC", "PLAYWRIGHT_BROWSERS_PATH"}
    return {k: v for k, v in os.environ.items() if k.upper() in allowed}
