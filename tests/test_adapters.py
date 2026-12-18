import os
import pytest
from aura.contracts import Action, Denied
from aura.files import Files
from aura.browser import Browser


def test_files(tmp_path):
    f = Files(tmp_path)
    for bad in ["../secret", "x/../y", "C:/system", "/etc", ".env", "x:stream"]:
        with pytest.raises(Denied):
            f.resolve(bad)
    a = Action(adapter="files", op="write", path="note.txt", value="hello")
    f.execute(a, f.observe(a.path))
    assert f.observe(a.path).state["text"] == "hello"
    with pytest.raises(FileExistsError):
        f.execute(a, f.observe(a.path))


@pytest.mark.skipif(not os.getenv("AURA_BROWSER_TEST"), reason="needs Chromium")
def test_browser():
    b = Browser()
    try:
        b.page.set_content('<label>City<input></label><button>OK</button>')
        o = b.observe()
        assert o.state["elements"][0]["name"] == "City"
        a = Action(adapter="browser", op="fill", target="0", value="Pune")
        b.execute(a, o)
        assert b.observe().state["elements"][0]["value"] == "Pune"
        with pytest.raises(Denied):
            b.execute(Action(adapter="browser", op="navigate", value="file:///etc/hosts"), o)
    finally:
        b.close()
