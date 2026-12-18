import json
import os
import threading
import time
from concurrent.futures import ThreadPoolExecutor
import pytest
from aura.runtime import Agent
from aura.planner import Plan
from aura.aimc import Fact, evaluate, collect, uid


class Scripted:
    def __init__(self, write=True):
        self.write = write
        self.calls = 0

    def plan(self, raw):
        ctx = json.loads(raw)
        self.calls += 1
        params = dict(objective="create note", constraints=[], steps=["save"],
                      goals=[dict(adapter="files", path="note.txt", field="text", expected="ok")])
        if self.calls == 1 and self.write:
            return Plan(**params, action=dict(adapter="files", path="note.txt", op="observe"))
        if self.calls == 2 and self.write:
            last = [x["observation"] for x in ctx["history"] if "observation" in x][-1]
            return Plan(**params, observation_id=last["id"],
                        action=dict(adapter="files", path="note.txt", op="write", value="ok"))
        return Plan(**params, finish=True, answer="saved")


def wait_approval(agent):
    for _ in range(300):
        if agent.state == "WAITING_FOR_APPROVAL":
            return
        time.sleep(.02)
    pytest.fail(str(agent.live.get("detail")))


def test_controller(tmp_path, monkeypatch):
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    a = Agent("note", Scripted())
    with ThreadPoolExecutor(1) as pool:
        job = pool.submit(a.run)
        wait_approval(a)
        a.stop.set()
        job.result(timeout=5)
        assert a.state == "CANCELLED"
        b = Agent("note", Scripted(), a.id)
        job = pool.submit(b.run)
        wait_approval(b)
        b.approved.set()
        job.result(timeout=5)
        assert b.state == "COMPLETED"
        assert (tmp_path/"note.txt").read_text() == "ok"


def test_false_finish(tmp_path, monkeypatch):
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    a = Agent("note", Scripted(False))
    a.run()
    assert a.state == "FAILED"
    assert not a.live["verification"][0]["passed"]


def test_concurrent():
    subject = uid()
    barrier = threading.Barrier(2)

    def writer(value):
        f = Fact("test", subject, "files", "files", value, "ctx", time.time(), uid())
        d = evaluate(None, f)
        barrier.wait(timeout=3)
        return collect(None, f, d)["decision"]

    with ThreadPoolExecutor(2) as pool:
        assert sorted(pool.map(writer, ["first", "second"])) == ["CONFLICT", "UPDATE_MEMORY"]


def test_api(monkeypatch):
    monkeypatch.setenv("AURA_TOKEN", "x"*40)
    from aura.api import app
    from fastapi.testclient import TestClient
    client = TestClient(app)
    assert client.get("/live").status_code == 403
    client.headers.update(Authorization="Bearer "+"x"*40)
    assert client.get("/live").json()["state"] == "IDLE"
    assert client.get("/memory").status_code == 200
