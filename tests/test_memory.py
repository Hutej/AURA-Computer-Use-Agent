from dataclasses import replace
from time import time
from aura.aimc import Fact, assess, evaluate, collect, uid, digest


def test_decay():
    for age, risk, context, expected in [(0, .1, True, "USE_MEMORY"),
                                         (0, .9, True, "VERIFY_MEMORY"),
                                         (100, .1, True, "REOBSERVE"),
                                         (0, .1, False, "REOBSERVE")]:
        assert assess(age, 10, 1, 1, 0, 0, context, risk, .5)[1] == expected


def test_history():
    f = Fact("test", uid(), "location", "files", digest("a"), "ctx", time(), uid())
    first = evaluate(None, f)
    assert first["decision"] == "NO_MEMORY"
    assert collect(None, f, first) == collect(None, f, first)
    g = replace(f, id=uid(), at=f.at+2, source="explorer", value=digest("b"))
    assert collect(None, g, evaluate(None, g))["decision"] == "CONFLICT"
    h = replace(g, id=uid(), source="files")
    assert collect(None, h, evaluate(None, h))["decision"] == "UPDATE_MEMORY"
    assert collect(None, replace(h, id=uid()), first)["decision"] == "CONFLICT"
    missing = replace(h, id=uid(), valid=False, at=h.at+1)
    assert collect(None, missing, evaluate(None, missing))["decision"] == "INVALIDATE_MEMORY"
    assert evaluate(None, missing)["previous"] == 3
