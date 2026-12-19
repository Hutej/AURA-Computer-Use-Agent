from typing import Literal, Protocol
from pydantic import BaseModel, ConfigDict, Field, model_validator
import json
import time
from .db import uid, digest

Adapter = Literal["files", "browser", "desktop"]
OPS = {
    "files": "observe read search write mkdir copy move",
    "desktop": "observe open focus click fill type key scroll screenshot point",
    "browser": "observe navigate tab switch close click fill select scroll screenshot"
}


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True, str_max_length=12000)


class Condition(Strict):
    adapter: Adapter
    path: str = ""
    field: Literal["exists", "missing", "directory", "text", "contains", "title",
                   "url", "active", "element", "value", "changed", "tab", "digest"]
    target: str = ""
    expected: str = ""

    @model_validator(mode="after")
    def check(self):
        if self.field in ("exists", "missing", "directory") and self.adapter != "files":
            raise ValueError("filesystem condition required")
        if self.field not in ("exists", "missing", "directory", "changed", "text", "value") and not self.expected:
            raise ValueError("missing comparison")
        if self.field == "value" and not self.target:
            raise ValueError("missing control")
        return self


class Action(Strict):
    adapter: Adapter
    op: str
    path: str = ""
    target: str = ""
    value: str = ""
    checks: list[Condition] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def validate_action(self):
        if self.op not in OPS[self.adapter].split():
            raise ValueError("unsupported capability")
        if self.op in ("click", "fill", "select", "switch", "focus", "point", "open") and not self.target:
            raise ValueError("target required")
        if self.op in ("navigate", "move", "copy", "key", "scroll", "search", "type") and not self.value:
            raise ValueError("value required")
        if self.adapter == "files" and self.op not in ("observe", "search") and not self.path:
            raise ValueError("path required")
        if self.adapter == "browser" and self.path:
            raise ValueError("no browser path")
        if self.op in ("scroll",) and not 0 < abs(int(self.value)) <= 10:
            raise ValueError("scroll out of bounds")
        if self.op in ("click", "point", "key", "scroll", "close", "open", "tab") and not self.checks:
            raise ValueError("expected result required")
        if any(c.adapter != self.adapter for c in self.checks):
            raise ValueError("check the affected adapter")
        return self

    @property
    def consequential(self):
        return self.op not in ("observe", "read", "search")


class Observation(Strict):
    adapter: Adapter
    state: dict
    id: str = Field(default_factory=uid)
    at: float = Field(default_factory=time.time)

    @property
    def fingerprint(self):
        state = self.state
        if self.adapter == "desktop" and state.get("elements"):
            # Acting inside one window: only that window matters. Other apps retitling or the user
            # switching apps must not make it stale (bring_forward re-raises the window anyway).
            state = {k: v for k, v in state.items() if k not in ("windows", "active")}
        return digest(json.dumps(state, sort_keys=True, ensure_ascii=False))


class Provider(Protocol):
    def observe(self, path: str = "") -> Observation: ...
    def execute(self, action: Action, before: Observation) -> None: ...
    def close(self) -> None: ...


class Stale(Exception):
    pass


class Denied(Exception):
    pass
