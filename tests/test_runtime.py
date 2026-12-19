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
    client.headers["Authorization"] = "Bearer "+"x"*40
    assert client.get("/live").json()["state"] == "IDLE"
    assert client.get("/memory").status_code == 200


def test_no_model(tmp_path, monkeypatch):
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    a = Agent("/inspect .")
    a.run()
    assert a.state == "COMPLETED"


@pytest.mark.skipif(not os.getenv("AURA_BROWSER_TEST"), reason="needs Chromium")
def test_browser_to_file(tmp_path, monkeypatch):
    from aura.browser import Browser
    from aura import runtime
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    monkeypatch.setattr(runtime, "HOSTS", {"example.org"})

    class Transfer(Scripted):
        def plan(self, raw):
            ctx = json.loads(raw)
            if self.calls == 0:
                self.calls += 1
                return Plan(objective="extract", constraints=[], steps=["read", "save"],
                            goals=[dict(adapter="files", path="note.txt", field="text", expected="ok")],
                            action=dict(adapter="browser", op="observe"))
            if self.calls == 1:
                self.value = [x["observation"]["state"]["text"] for x in ctx["history"]
                              if "observation" in x and x["observation"]["adapter"]=="browser"][-1]
                self.calls = 0
                return super().plan(raw)
            return super().plan(raw)

    class Steps(Transfer):
        def plan(self, raw):
            if hasattr(self, "value"):
                plan = Scripted.plan(self, raw)
                if plan.action:
                    plan.action.value = self.value
                return plan
            return super().plan(raw)

    a = Agent("transfer", Steps())
    browser = Browser()
    browser.page.set_content("<main>ok</main>")
    a.providers["browser"] = browser
    def approve():
        wait_approval(a)
        a.approved.set()
    with ThreadPoolExecutor(1) as pool:
        job = pool.submit(approve)
        a.run()
        job.result()
    assert a.state == "COMPLETED"
    assert (tmp_path/"note.txt").read_text() == "ok"


def test_stale_approval(tmp_path, monkeypatch):
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    a = Agent("note", Scripted())
    with ThreadPoolExecutor(1) as pool:
        job = pool.submit(a.run)
        wait_approval(a)
        (tmp_path/"note.txt").write_text("external")
        a.approved.set()
        job.result(timeout=10)
    assert a.state == "FAILED"
    assert (tmp_path/"note.txt").read_text() == "external"
    assert any(x.get("error") == "Stale" for x in a.history)


def test_denied_navigation(tmp_path, monkeypatch):
    from aura import browser
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    monkeypatch.setattr(browser, "HOSTS", set())
    agent = Agent("Open https://google.com")
    agent.run()
    assert agent.state == "FAILED"
    assert "BROWSER_HOSTS" in agent.live["detail"]["message"]


@pytest.mark.skipif(not os.getenv("AURA_BROWSER_TEST"), reason="needs Chromium")
def test_direct_navigation(tmp_path, monkeypatch):
    from aura import browser, runtime
    from aura.verify import verify
    from aura.contracts import Condition, Observation
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    hosts = {"google.com", "www.google.com"}
    monkeypatch.setattr(browser, "HOSTS", hosts)
    monkeypatch.setattr(runtime, "HOSTS", hosts)
    agent = Agent("Open https://google.com")
    provider = browser.Browser()
    agent.providers["browser"] = provider
    provider.page.route("**/*", lambda route: route.fulfill(
        content_type="text/html", body="<main>Fixture</main>"))
    approvals = []
    monkeypatch.setattr(agent, "approve", lambda action, before: approvals.append(action.value))
    agent.run()
    assert approvals == ["https://google.com"]
    assert agent.state == "COMPLETED", agent.live["detail"]
    goal = Condition(adapter="browser", field="url", expected="https://google.com")
    for url in ("https://www.google.com/other", "https://google.com.evil.example/"):
        assert not verify(goal, Observation(adapter="browser", state={"url": url}))
    assert verify(goal, Observation(adapter="browser", state={"url": "https://www.google.com/"}))
    hosts.remove("www.google.com")
    assert not verify(goal, Observation(adapter="browser", state={"url": "https://www.google.com/"}))


@pytest.mark.parametrize("change_during_review", [False, True])
def test_browser_navigation_observation_binding(tmp_path, monkeypatch, change_during_review):
    from aura import browser, runtime
    from aura.contracts import Observation
    from aura.planner import Plan
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    monkeypatch.setattr(runtime, "RETRIES", 0)
    hosts = {"example.org"}
    monkeypatch.setattr(browser, "HOSTS", hosts)
    monkeypatch.setattr(runtime, "HOSTS", hosts)
    target = "https://example.org/"
    calls = []

    class Page:
        url = "about:blank"

        def observe(self, path=""):
            return Observation(adapter="browser", state={"url": self.url})

        def execute(self, action, before):
            calls.append(action.value)
            self.url = action.value

        def close(self):
            pass

    class Planner:
        def plan(self, context):
            return Plan(objective="open site", constraints=[], steps=[],
                        goals=[dict(adapter="browser", field="url", expected=target)],
                        observation_id="expired-session",
                        action=None if calls else dict(adapter="browser", op="navigate", value=target),
                        finish=bool(calls))

    agent = Agent("visit the site", Planner())
    page = Page()
    agent.providers["browser"] = page

    def review(action, before):
        assert agent.live["plan"]["observation_id"] == before.id
        if change_during_review:
            page.url = "https://example.org/changed"

    monkeypatch.setattr(agent, "approve", review)
    agent.run()
    if change_during_review:
        assert calls == []
        assert agent.live["detail"]["reason"] == "changed_during_approval"
    else:
        assert calls == [target]
        assert agent.state == "COMPLETED"


@pytest.mark.skipif(not os.getenv("AURA_BROWSER_TEST"), reason="needs Chromium")
@pytest.mark.parametrize("recover", [True, False])
def test_failed_navigation_retry(tmp_path, monkeypatch, recover):
    from aura import browser, runtime
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    hosts = {"example.org"}
    monkeypatch.setattr(browser, "HOSTS", hosts)
    monkeypatch.setattr(runtime, "HOSTS", hosts)
    launches = []
    approvals = []

    def launch():
        provider = browser.Browser()
        launches.append(provider)
        if recover and len(launches) == 2:
            provider.page.route("**/*", lambda route: route.fulfill(
                content_type="text/html", body="<main>Recovered</main>"))
        else:
            provider.page.route("**/*", lambda route: route.abort("connectionfailed"))
        return provider

    monkeypatch.setattr(runtime, "Browser", launch)
    agent = Agent("Open https://example.org/")
    monkeypatch.setattr(agent, "approve", lambda action, before: approvals.append(action.op))
    agent.run()
    assert approvals == ["navigate", "navigate"], agent.live["detail"]
    assert len(launches) == 2
    if recover:
        assert agent.state == "COMPLETED", agent.live["detail"]
    else:
        assert agent.state == "FAILED"
        assert agent.live["detail"]["category"] == "NavigationFailed"
        assert agent.live["detail"]["reason"] == "ERR_CONNECTION_FAILED"


@pytest.mark.skipif(not os.getenv("AURA_BROWSER_TEST"), reason="needs Chromium")
def test_routed_browser_navigation(monkeypatch):
    from types import SimpleNamespace
    from playwright.sync_api import Error, Route
    from aura import browser
    from aura.contracts import Action
    from aura.runtime import browser_failure
    monkeypatch.setattr(browser, "HOSTS", {"example.org", "www.example.org"})
    provider = browser.Browser()
    calls = []

    def fetch(route, **options):
        calls.append(route.request.url)
        if route.request.url == "https://example.org/":
            return SimpleNamespace(status=301, headers={"location": "https://www.example.org/"})
        raise Error("connect ENETUNREACH")

    monkeypatch.setattr(Route, "fetch", fetch)
    pending = []
    provider.page.route("**/slow.js", lambda route: pending.append(route))
    provider.page.route("https://www.example.org/", lambda route: route.fulfill(
        content_type="text/html", body='<body>Ready<script src="/slow.js"></script></body>'))
    try:
        action = Action(adapter="browser", op="navigate", value="https://example.org")
        provider.execute(action, provider.observe())
        observed = provider.observe()
        assert observed.state["url"] == "https://www.example.org/"
        assert "Ready" in observed.state["text"]
        assert pending
        pending.pop().abort()
        with pytest.raises(Error) as error:
            provider.execute(Action(adapter="browser", op="navigate",
                                    value="https://example.org/unreachable"), observed)
        assert browser_failure(error.value) == "ENETUNREACH"
        assert calls[0] == "https://example.org/"
    finally:
        provider.close()


@pytest.mark.skipif(os.getenv("AURA_VISIBLE_TEST") != "1", reason="requires visible Chrome")
def test_visible_chrome_survives_completion(tmp_path, monkeypatch):
    from aura import runtime, browser
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    hosts = {"example.org"}
    monkeypatch.setattr(browser, "HOSTS", hosts)
    monkeypatch.setattr(runtime, "HOSTS", hosts)
    agent = Agent("Open https://example.org/")
    agent.show_chrome = True
    monkeypatch.setattr(agent, "approve", lambda action, before: None)
    evidence = []

    class LocalChrome(browser.Browser):
        def __init__(self, *, visible_chrome):
            assert visible_chrome
            super().__init__(visible_chrome=visible_chrome)
            self.page.route("**/*", lambda route: route.fulfill(
                content_type="text/html", body="<title>Visible test</title><main>Ready</main>"))

        def keep_open(self, stop):
            self.page.wait_for_timeout(400)
            evidence.append((agent.state, self.page.title(),
                             self.page.evaluate("document.visibilityState")))
            timer = threading.Timer(.5, stop.set)
            timer.start()
            try:
                super().keep_open(stop)
                evidence.append(stop.is_set())
            finally:
                timer.cancel()

        def close(self):
            super().close()
            evidence.append(self.browser.is_connected())

    monkeypatch.setattr(runtime, "Browser", LocalChrome)
    agent.run()
    assert evidence == [("COMPLETED", "Visible test", "visible"), True, False], agent.live["detail"]
