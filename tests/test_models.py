import json
import os
import httpx
import pytest
from aura.planner import Model
from aura.runtime import Agent


@pytest.mark.parametrize("provider", ["ollama", "openai"])
def test_transport_contract(provider, monkeypatch):
    monkeypatch.setenv("LLM_PROVIDER", provider)
    monkeypatch.setenv("LLM_MODEL", "fixture")
    monkeypatch.setenv("LLM_BASE_URL", "http://127.0.0.1")
    monkeypatch.setenv("LLM_API_KEY", "dummy")
    plan = dict(objective="Look", constraints=[], steps=[], finish=True,
                goals=[dict(adapter="files", field="directory")])

    def handle(request):
        body = json.loads(request.content)
        assert body["model"] == "fixture"
        assert body["messages"][1]["content"] == "task"
        message = dict(content=json.dumps(plan))
        if provider == "ollama":
            assert request.url.path == "/api/chat"
            assert body["format"]["title"] == "Plan"
            return httpx.Response(200, json=dict(message=message))
        assert request.headers["Authorization"] == "Bearer dummy"
        assert request.url.path == "/chat/completions"
        assert body["response_format"]["json_schema"]["schema"]["title"] == "Plan"
        return httpx.Response(200, json=dict(choices=[dict(message=message)]))

    client = httpx.Client
    monkeypatch.setattr(httpx, "Client", lambda **kw: client(transport=httpx.MockTransport(handle), **kw))
    assert Model().plan("task").finish


@pytest.mark.skipif(os.getenv("AURA_MODEL_TEST") != "1", reason="requires configured model")
def test_installed_model(tmp_path, monkeypatch):
    from aura import runtime
    monkeypatch.setattr(runtime, "APPS", set())
    monkeypatch.setattr(runtime, "HOSTS", set())
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    (tmp_path / "report.txt").write_text("The synthetic inventory contains 43 cartons.")
    agent = Agent("Read report.txt. Verify it contains '43 cartons' using a contains goal. "
                  "Answer how many cartons using digits. Never modify anything.")
    def forbid(*args):
        raise PermissionError()
    monkeypatch.setattr(agent, "approve", forbid)
    agent.run()
    assert agent.state == "COMPLETED"
    assert "43" in agent.live["answer"]
    assert any(c.field=="contains" and c.path=="report.txt" and "43" in c.expected
               for c in agent.goals)
