import json
import pytest
from pydantic import ValidationError
from aura.contracts import Action
from aura.planner import Plan
from aura.browser import allowed
from aura.process import child_environment
from aura.aimc import Consistency, NEXT


def test_permissions(monkeypatch):
    monkeypatch.setenv("LLM_API_KEY", "private")
    monkeypatch.setenv("AURA_TOKEN", "private")
    assert not {"AURA_TOKEN","LLM_API_KEY"}.intersection(child_environment())
    for op in ["delete", "shell", "navigate", "click"]:
        with pytest.raises(ValidationError):
            Action(adapter="files", op=op, path="a.txt")
    for url in ["javascript:alert(1)", "file:///a", "http://localhost", "https://a:b@localhost"]:
        assert not allowed(url)


def test_paths():
    for decision in NEXT:
        assert decision in Consistency.path(decision)
    with pytest.raises(ValueError):
        Consistency.path("IMAGINE")


def test_bad_planner():
    with pytest.raises(ValidationError):
        Plan.model_validate_json(json.dumps({"finish":True,"goals":[]}))
