import ctypes
import os
import re
import time
from pathlib import Path
import subprocess
from .process import child_environment
from .db import digest
from .contracts import Observation, Denied, Stale
from .vision import capture, regions

APPS = set(filter(None, os.getenv("DESKTOP_APPS", "").lower().split(",")))
LAUNCH = {"notepad.exe": "System32/notepad.exe", "calc.exe": "System32/calc.exe",
          "explorer.exe": "explorer.exe"}
KEYS = {"tab", "enter", "esc", "up", "down", "left", "right", "ctrl+a", "ctrl+c",
        "ctrl+v", "ctrl+x", "ctrl+z", "ctrl+s", "ctrl+n", "backspace", "delete",
        "shift+right", "alt+f", "home", "end"}
TYPE_LIMIT = 4000
# Process names of the AURA control center (dev Electron and the packaged app).
CONTROL_CENTER = {n.strip().lower() for n in os.getenv("CONTROL_CENTER", "electron.exe,aura-control.exe").split(",") if n.strip()}


def permitted(exe):
    """DESKTOP_APPS=* is the "allow all" mode: every app except AURA's own control center."""
    exe = exe.lower()
    return exe not in CONTROL_CENTER and ("*" in APPS or exe in APPS)


ALIASES = {"calculator": "calc.exe", "calculatorapp.exe": "calc.exe", "calc": "calc.exe",
           "notepad": "notepad.exe", "paint": "mspaint.exe", "mspaint": "mspaint.exe",
           "file explorer": "explorer.exe", "explorer": "explorer.exe"}


def app_name(target):
    """Models write "Calculator" or "calculator.exe" for calc.exe; map common names to the real exe."""
    name = target.strip().lower()
    name = ALIASES.get(name.removesuffix(".exe"), ALIASES.get(name, name))
    return name if name.endswith(".exe") else name + ".exe"


_start_apps = None


def start_apps():
    """Every app in the Start menu as {name: AppID}, read once (about a second). Covers Store apps too."""
    global _start_apps
    if _start_apps is None:
        import json
        try:
            out = subprocess.run(["powershell", "-NoProfile", "-Command",
                                  "Get-StartApps | Select-Object Name, AppID | ConvertTo-Json -Compress"],
                                 capture_output=True, text=True, timeout=20, creationflags=0x08000000).stdout
            rows = json.loads(out or "[]")
            _start_apps = {r["Name"].lower(): r["AppID"] for r in (rows if isinstance(rows, list) else [rows])}
        except (OSError, ValueError, subprocess.SubprocessError):
            _start_apps = {}
    return _start_apps


def app_path(exe):
    """Windows' own registry of installed programs (how Win+R finds chrome.exe, winword.exe...)."""
    import winreg
    for root in (winreg.HKEY_CURRENT_USER, winreg.HKEY_LOCAL_MACHINE):
        try:
            with winreg.OpenKey(root, r"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths" + "\\" + exe) as key:
                path = winreg.QueryValue(key, None).strip('"')
                if path and Path(path).exists():
                    return path
        except OSError:
            continue
    return None


def launcher(target):
    """The command that opens an app given as an exe name ("chrome.exe") or a Start menu name
    ("Google Chrome", "Spotify"). Returns None when nothing installed matches."""
    exe = app_name(target)
    if exe in LAUNCH:
        return [str(Path(os.environ["SystemRoot"]) / LAUNCH[exe])]
    if "*" not in APPS:
        return None
    import shutil
    found = shutil.which(exe) or app_path(exe)
    if found:
        return [found]
    # Start menu: exact name first, then the shortest name containing the words ("chrome" -> "Google Chrome").
    want = target.strip().lower().removesuffix(".exe")
    apps = start_apps()
    # Then the longest name inside the request ("windows settings" -> "Settings").
    name = want if want in apps else min((n for n in apps if want and want in n), key=len, default=None) or max(
        (n for n in apps if len(n) > 2 and re.search(r"\b" + re.escape(n) + r"\b", want)), key=len, default=None)
    if name:
        return ["explorer.exe", "shell:AppsFolder\\" + apps[name]]
    return None


def glide_click(x, y, clicks=1):
    """Moves the real pointer to (x, y) on an ease-out curve, then clicks, so the user sees it act.
    pyautogui's failsafe stays on: slam the mouse into a screen corner to abort."""
    import pyautogui as gui
    gui.moveTo(x, y, duration=.45, tween=gui.easeOutQuad)
    gui.click(x, y, clicks=clicks, interval=.08)


def keystrokes(text):
    """Literal text for pywinauto.send_keys: escape its control characters, keep line breaks."""
    out = []
    for ch in text.replace("\r\n", "\n"):
        if ch in "{}+^%~()[]":
            out.append("{" + ch + "}")
        elif ch == "\n":
            out.append("{ENTER}")
        elif ch == "\t":
            out.append("{TAB}")
        else:
            out.append(ch)
    return "".join(out)


class Desktop:
    def __init__(self, files):
        if os.name != "nt" or not APPS:
            raise Denied("desktop unavailable")
        import pythoncom
        pythoncom.CoInitialize()
        from pywinauto import Desktop as Windows
        self.windows = Windows(backend="uia")
        self.files = files
        self.external = 0
        self.seen = set()

    def foreground(self):
        """The foreground window of the environment. AURA's own control center is not part of the
        environment: clicking Approve there must not count as the user changing the desktop."""
        import psutil
        fg = ctypes.windll.user32.GetForegroundWindow()
        try:
            pid = ctypes.c_ulong()
            ctypes.windll.user32.GetWindowThreadProcessId(fg, ctypes.byref(pid))
            own = psutil.Process(pid.value).name().lower() in CONTROL_CENTER
        except (psutil.Error, OSError):
            own = False
        if own and self.external:
            return self.external
        if not own:
            self.external = fg
        return fg

    def bring_forward(self, w):
        user32 = ctypes.windll.user32
        if user32.GetForegroundWindow() != w.handle:
            # Windows refuses SetForegroundWindow from a background process unless it just sent
            # input; a lone Alt press/release is the standard way to unlock it.
            user32.keybd_event(0x12, 0, 0, 0)
            user32.keybd_event(0x12, 0, 2, 0)
            if user32.IsIconic(w.handle):
                user32.ShowWindow(w.handle, 9)
            user32.SetForegroundWindow(w.handle)
            time.sleep(.25)
        if user32.GetForegroundWindow() != w.handle:
            w.set_focus()
            time.sleep(.25)
        if ctypes.windll.user32.GetForegroundWindow() != w.handle:
            raise Stale()

    def observe(self, path=""):
        import psutil
        fg = self.foreground()
        windows = []
        self.controls = {}
        self.window = None
        state = dict(windows=windows, active=str(fg), elements=[], capabilities=["open", "focus"])
        for w in self.windows.windows():
            try:
                exe = psutil.Process(w.process_id()).name().lower()
                if not permitted(exe):
                    continue
                handle = str(w.handle)
                windows.append(dict(id=handle, app=exe, title=w.window_text()))
                if handle != (path or str(fg)):
                    continue
                self.window = w
                rect = w.rectangle()
                state.update(app=exe, title=w.window_text(), window=handle, pid=w.process_id(),
                             bounds=[rect.left, rect.top, rect.right, rect.bottom])
            except psutil.Error:
                continue
        # Controls only for windows AURA chose to look at (observed by id). Otherwise the bare desktop
        # view stays a window list: the user's own foreground app (an IDE, a browser) changes constantly,
        # would make every desktop observation stale, and would ship its contents to the planner.
        if path:
            self.seen.add(path)
        if self.window and str(self.window.handle) in self.seen:
            w = self.window
            state["capabilities"].extend(["key", "type", "scroll"])
            if os.getenv("ALLOW_SCREEN") == "1":
                state["capabilities"].append("screenshot")
            for i, node in enumerate(w.descendants()[:200]):
                if not node.is_visible() or not node.is_enabled() or node.element_info.element.CurrentIsPassword:
                    continue
                role = node.element_info.control_type
                rect = node.rectangle()
                label = node.window_text()[:500]
                value = node.get_value()[:1000] if role == "Edit" and hasattr(node, "get_value") else ""
                state["elements"].append(dict(id=str(i), role=role, name=label, value=value,
                    auto=node.element_info.automation_id, rect=[rect.left, rect.top, rect.right, rect.bottom]))
                self.controls[str(i)] = node
            if self.controls:
                state["capabilities"].append("click")
            if any(hasattr(n, "set_edit_text") for n in self.controls.values()):
                state["capabilities"].append("fill")
            if state["app"] == "explorer.exe":
                self.explorer_path(state)
        return Observation(adapter="desktop", state=state)

    def explorer_path(self, state):
        import win32com.client
        for win in win32com.client.Dispatch("Shell.Application").Windows():
            if str(win.HWND) == state["window"]:
                p = Path(win.Document.Folder.Self.Path)
                if p.is_relative_to(self.files.root):
                    name = str(p.relative_to(self.files.root))
                    self.files.resolve(name)
                    state["folder"] = name

    def execute(self, a, before):
        if a.op == "observe":
            return
        if a.op == "open":
            command = launcher(a.target) if permitted(app_name(a.target)) else None
            if not command:
                raise Denied(f"no installed app matches {a.target!r}")
            subprocess.Popen(command, env=child_environment())
            return
        if a.op == "focus":
            if a.target not in [x["id"] for x in before.state["windows"]]:
                raise Stale()
            self.windows.window(handle=int(a.target)).set_focus()
            return
        w = self.window
        if not w:
            raise Stale()
        # click/type/key bring the window forward themselves; the rest need it already in front.
        if a.op not in ("click", "type", "key") and str(w.handle) != before.state["active"]:
            raise Stale()
        if a.op == "screenshot":
            return capture(w)
        if a.op in ("click", "fill"):
            node = self.controls.get(a.target)
            if not node:
                raise Stale()
            if a.op == "fill":
                if node.element_info.control_type != "Edit":
                    raise Denied()
                node.set_edit_text(a.value)
                return
            # Real cursor: bring the window forward, glide to the control's centre and click it.
            # Off-screen or zero-size controls fall back to UI Automation's invoke().
            r = node.rectangle()
            x, y = (r.left + r.right) // 2, (r.top + r.bottom) // 2
            import pyautogui as gui
            if r.width() > 0 and r.height() > 0 and gui.onScreen(x, y):
                self.bring_forward(w)
                glide_click(x, y)
            elif hasattr(node, "invoke"):
                node.invoke()
            else:
                raise Denied("no invoke interface")
            return
        if a.op == "type":
            # Keyboard text entry into the approved window, for editors whose text area is not a
            # UIA Edit control (Windows 11 Notepad uses a Document control, which `fill` refuses).
            if len(a.value) > TYPE_LIMIT:
                raise Denied("text too long")
            self.bring_forward(w)
            from pywinauto.keyboard import send_keys
            send_keys(keystrokes(a.value), with_spaces=True, with_tabs=True, with_newlines=True, pause=0.005)
            return
        import pyautogui as gui
        if a.op == "key":
            if a.value not in KEYS:
                raise Denied()
            self.bring_forward(w)
            gui.hotkey(*a.value.split("+"))
        elif a.op == "scroll":
            r = w.rectangle()
            gui.scroll(int(a.value), x=(r.left+r.right)//2, y=(r.top+r.bottom)//2)
        elif a.op == "point":
            png = capture(w)
            if digest(png) != a.value:
                raise Stale()
            region = next((r for r in regions(png) if r["id"] == a.target), None)
            if not region or digest(capture(w)) != a.value:
                raise Stale()
            r = w.rectangle()
            x, y = r.left+region["x"], r.top+region["y"]
            if not gui.onScreen(x, y) or ctypes.windll.user32.GetForegroundWindow() != w.handle:
                raise Stale()
            glide_click(x, y)

    def close(self):
        import pythoncom
        pythoncom.CoUninitialize()
