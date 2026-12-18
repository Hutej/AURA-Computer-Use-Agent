import ctypes
import os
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
        "ctrl+v", "shift+right", "alt+f", "home", "end"}


class Desktop:
    def __init__(self, files):
        if os.name != "nt" or not APPS:
            raise Denied("desktop unavailable")
        import pythoncom
        pythoncom.CoInitialize()
        from pywinauto import Desktop as Windows
        self.windows = Windows(backend="uia")
        self.files = files

    def observe(self, path=""):
        import psutil
        fg = ctypes.windll.user32.GetForegroundWindow()
        windows = []
        self.controls = {}
        self.window = None
        state = dict(windows=windows, active=str(fg), elements=[], capabilities=["open", "focus"])
        for w in self.windows.windows():
            try:
                exe = psutil.Process(w.process_id()).name().lower()
                if exe not in APPS:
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
        if self.window:
            w = self.window
            state["capabilities"].extend(["key", "scroll"])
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
            if a.target not in APPS or a.target not in LAUNCH:
                raise Denied()
            subprocess.Popen([str(Path(os.environ["SystemRoot"]) / LAUNCH[a.target])], env=child_environment())
            return
        if a.op == "focus":
            if a.target not in [x["id"] for x in before.state["windows"]]:
                raise Stale()
            self.windows.window(handle=int(a.target)).set_focus()
            return
        w = self.window
        if not w or str(w.handle) != before.state["active"]:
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
            elif hasattr(node, "invoke"):
                node.invoke()
            else:
                raise Denied("no invoke interface")
            return
        import pyautogui as gui
        if a.op == "key":
            if a.value not in KEYS:
                raise Denied()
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
            gui.click(x, y)

    def close(self):
        import pythoncom
        pythoncom.CoUninitialize()
