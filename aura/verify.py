from urllib.parse import urlsplit
from .browser import allowed
from .contracts import Condition
from .db import digest


def required(a, before):
    checks = list(a.checks)

    def add(field, expected="", path=None):
        checks.append(Condition(adapter=a.adapter, path=a.path if path is None else path,
                                target=a.target, field=field, expected=expected))

    if a.op == "write":
        add("digest", digest(a.value))
    elif a.op == "mkdir":
        add("directory")
    elif a.op in ("copy", "move"):
        add("digest", before.state["digest"], a.value)
        if a.op == "move":
            add("missing")
    elif a.op == "navigate":
        add("url", a.value)
    elif a.op in ("select", "fill"):
        add("value", a.value)
    elif a.op == "switch":
        add("tab", a.target)
    elif a.op == "focus":
        add("active", a.target, "")
    elif a.op in ("click", "point", "key", "scroll", "close", "open", "tab"):
        add("changed")
    return checks


def verify(condition, observation, before=None):
    s = observation.state
    f, expected = condition.field, condition.expected
    if condition.adapter != observation.adapter:
        return False
    if f == "url":
        actual = s.get("url", "")
        if actual == expected:
            return True
        if not allowed(expected) or not allowed(actual):
            return False
        source, destination = urlsplit(expected), urlsplit(actual)
        return (destination.hostname in (source.hostname, "www." + source.hostname)
                and (source.path or "/") == (destination.path or "/")
                and source.query == destination.query and source.fragment == destination.fragment)
    if f == "changed":
        return before is not None and observation.fingerprint != before.fingerprint
    if f == "missing":
        return s.get("exists") is False
    if f in ("exists", "directory"):
        return s.get(f) is True
    if f == "contains":
        return expected in s.get("text", "") or any(
            expected in e["name"] for e in s.get("elements", []))
    if f == "element":
        return any(e["name"] == expected for e in s.get("elements", []))
    if f == "value":
        return any(e["id"] == condition.target and e["value"] == expected
                   for e in s.get("elements", []))
    return s.get(f) == expected
