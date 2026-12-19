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


@pytest.mark.parametrize("repair", [True, False])
def test_invalid_plan_feedback(tmp_path, monkeypatch, repair):
    from aura.planner import Plan
    from aura import runtime
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    monkeypatch.setattr(runtime, "RETRIES", 1)
    calls = []

    class Planner:
        def plan(self, context):
            calls.append(json.loads(context))
            if len(calls) == 1 or not repair:
                return Plan.model_validate({"private_field": "private_value"})
            return Plan(objective="inspect", constraints=[], steps=[], finish=True,
                        goals=[dict(adapter="files", field="directory")])

    agent = Agent("inspect", Planner())
    agent.run()
    assert len(calls) == 2
    issues = calls[1]["history"][-1]["plan_errors"]
    assert any(issue["field"] == "objective" for issue in issues)
    assert "private_" not in json.dumps(issues)
    assert agent.state == ("COMPLETED" if repair else "FAILED")
    if not repair:
        assert agent.live["detail"]["issues"] == issues


def test_exact_file_plan(tmp_path, monkeypatch):
    from aura.planner import parse_response, response_schema
    schema = response_schema()
    assert "finish" not in schema["properties"]
    assert "action" in schema["required"]
    assert "changed" not in schema["$defs"]["Goal"]["properties"]["field"]["enum"]
    assert "changed" in schema["$defs"]["Condition"]["properties"]["field"]["enum"]
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    instruction = "Create a file named hello.txt containing exactly Hello and verify its contents."
    replies = iter([
        dict(adapter="files", op="observe", path="hello.txt"),
        dict(adapter="files", op="write", path="hello.txt", value="Hello"),
        None,
    ])

    class Provider:
        def plan(self, context):
            data = dict(objective=instruction, constraints=[], steps=[], action=next(replies),
                        goals=[dict(adapter="files", path="hello.txt", field="text", expected="Hello")])
            return parse_response(json.dumps(data), context)

    agent = Agent(instruction, Provider())
    approvals = []
    monkeypatch.setattr(agent, "approve", lambda action, before: approvals.append(action.op))
    agent.run()
    assert approvals == ["write"]
    assert agent.state == "COMPLETED"
    assert (tmp_path / "hello.txt").read_bytes() == b"Hello"
    assert agent.live["verification"] == [dict(adapter="files", field="text", passed=True)]


@pytest.mark.parametrize("initial", [None, b"Hello", b"Hello\n", b"Other"])
def test_exact_request_default_runtime(tmp_path, monkeypatch, initial):
    monkeypatch.setenv("AURA_ROOT", str(tmp_path))
    monkeypatch.delenv("LLM_MODEL", raising=False)
    target = tmp_path / "hello.txt"
    if initial is not None:
        target.write_bytes(initial)
    agent = Agent("Create a file named hello.txt containing exactly Hello and verify its contents.")
    approvals = []
    monkeypatch.setattr(agent, "approve", lambda action, before: approvals.append(action.op))
    agent.run()
    assert approvals == (["write"] if initial is None else [])
    assert target.read_bytes() == (initial if initial is not None else b"Hello")
    if initial in (None, b"Hello"):
        assert agent.state == "COMPLETED"
        assert agent.live["verification"] == [dict(adapter="files", field="digest", passed=True)]
    else:
        assert agent.live["detail"]["category"] == "FileExistsError"
        assert agent.state == "FAILED"
