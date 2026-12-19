import os
import subprocess
import sys
import time
import pytest


@pytest.mark.skipif(sys.platform != "win32" or os.getenv("DESKTOP_APPS") != "python.exe",
                    reason="dedicated Windows test session only")
def test_native(tmp_path):
    from aura.files import Files
    from aura.desktop import Desktop
    from aura.contracts import Action
    fixture = """
import win32gui as gui, win32con as c
parent = gui.CreateWindow("Static", "AURA fixture", c.WS_VISIBLE | c.WS_OVERLAPPEDWINDOW,
                         50,50,400,300,0,0,0,None)
edit = gui.CreateWindow("Edit", "", c.WS_CHILD | c.WS_VISIBLE | c.WS_BORDER,
                       20,20,200,40,parent,42,0,None)
gui.PumpMessages()
"""
    d = Desktop(Files(tmp_path))
    child = subprocess.Popen([sys.executable, "-c", fixture])
    try:
        for _ in range(30):
            matches = [w for w in d.observe().state["windows"] if w["title"] == "AURA fixture"]
            if matches:
                break
            time.sleep(.25)
        handle = matches[0]["id"]
        d.execute(Action(adapter="desktop", op="focus", target=handle), d.observe())
        before = d.observe(handle)
        # A venv's python.exe is a launcher that starts the real interpreter as a child.
        import psutil
        family = {child.pid, *(p.pid for p in psutil.Process(child.pid).children(recursive=True))}
        assert before.state["pid"] in family
        target = next(e for e in before.state["elements"] if e["role"] == "Edit")
        d.execute(Action(adapter="desktop", op="fill", target=target["id"], value="AURA"), before)
        assert any(e["value"] == "AURA" for e in d.observe(handle).state["elements"])
    finally:
        child.terminate()
        child.wait()
        d.close()
