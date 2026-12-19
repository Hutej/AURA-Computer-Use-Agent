import json
import re
import os
import threading
import time
from pathlib import Path
from collections import Counter
from pydantic import ValidationError
from .contracts import Action, Condition
from .planner import Plan
from . import aimc
from .browser import Browser, HOSTS, allowed
from .contracts import OPS, Denied, Stale
from .db import digest, record, uid, engine, runs, tasks
from .desktop import Desktop, APPS, permitted
from .files import Files
from .planner import Model, ModelUnavailable
from .verify import required, verify
from .vision import regions


def plan_feedback(error):
    fields = set(Plan.model_fields) | set(Action.model_fields) | set(Condition.model_fields)
    hints = {
        "json_invalid": "Return one complete JSON object without Markdown.",
        "extra_forbidden": "Remove fields outside the supplied schema.",
        "missing": "Include this required field.",
        "string_type": "Use a string.",
        "list_type": "Use a JSON array.",
        "literal_error": "Choose an allowed schema value.",
    }
    issues = []
    for item in error.errors(include_input=False, include_url=False)[:6]:
        path = ".".join(str(part) if isinstance(part, int) or part in fields else "unknown"
                        for part in item["loc"]) or "plan"
        kind = item["type"]
        hint = hints.get(kind, "Follow the supplied schema.")
        if kind == "value_error":
            # Custom validators can include raw model text in conversion errors.
            reason = str(item.get("ctx", {}).get("error", ""))
            if reason == "need action xor finish and stable goals":
                hint = ("Return one action object or action=null for completion. "
                        "Use stable goals and reserve changed for action checks.")
            elif reason.startswith("invalid literal for int"):
                hint = "Use a signed integer string for scroll."
            elif reason in {"filesystem condition required", "missing comparison", "missing control",
                            "unsupported capability", "target required", "value required",
                            "path required", "no browser path", "scroll out of bounds",
                            "expected result required", "check the affected adapter"}:
                hint = reason
        issues.append(dict(field=path, code=kind, correction=hint))
    return issues


class Cancelled(Exception):
    pass


def browser_failure(error):
    # Keep request URLs, headers and page content out of the persistent log.
    code = re.search(r"net::(ERR_[A-Z0-9_]+)", str(error))
    if code:
        return code.group(1)
    for name in ("ENETUNREACH", "ENOTFOUND", "ECONNREFUSED", "ECONNRESET", "ETIMEDOUT",
                 "CERT_HAS_EXPIRED", "UNABLE_TO_VERIFY_LEAF_SIGNATURE", "SELF_SIGNED_CERT_IN_CHAIN"):
        if name in str(error):
            return name
    if type(error).__name__ == "TimeoutError":
        return "browser_timeout"
    return "browser_request_failed"


class Limit(Exception):
    pass


class VerificationFailed(Exception):
    pass


class ChromeUnavailable(Exception):
    pass


class NavigationGoal:
    pattern = re.compile(
        r"(?:(?:please\s+)?(?:open|visit|browse(?:\s+to)?|go\s+to|navigate\s+to)\s+)?"
        r"(?P<url>(?:https?://)?(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?)"
        r"(?:\s+in\s+(?:the\s+)?(?:browser|chrome|chromium))?", re.I)

    def __init__(self, url):
        self.url = url if "://" in url else "https://" + url
        self.goal = Condition(adapter="browser", field="url", expected=self.url)

    def plan(self, context):
        history = json.loads(context)["history"]
        current = next((entry["observation"] for entry in reversed(history)
                        if entry.get("observation", {}).get("adapter") == "browser"), None)
        action = None
        if current is None:
            action = Action(adapter="browser", op="observe")
        elif current["state"]["url"] == "about:blank":
            action = Action(adapter="browser", op="navigate", value=self.url)
        return Plan(objective="Open and verify a web address", constraints=["Allowed HTTPS hosts"],
                    steps=["Inspect browser", "Navigate", "Verify destination"], goals=[self.goal],
                    observation_id=current["id"] if current else "", action=action,
                    finish=action is None, answer="Verified browser destination." if not action else "")


class ExactFileGoal:
    """Resolve explicit literal text requests from measured file state."""

    pattern = re.compile(
        r'(?:please\s+)?create\s+(?:a\s+)?(?:text\s+)?file\s+(?:named|called)\s+'
        r'(?P<path>[\w./-]+\.(?:txt|md|csv|json))\s+containing\s+exactly\s+'
        r'(?:"(?P<quoted>[^"\r\n]*)"|(?P<literal>[\w -]+?))'
        r'\s+and\s+verify\s+(?:its|the)\s+contents[.!]?', re.IGNORECASE)

    def __init__(self, match):
        self.path = match["path"]
        self.value = match["literal"] if match["quoted"] is None else match["quoted"]
        self.goal = Condition(adapter="files", path=self.path, field="digest",
                              expected=digest(self.value))

    def plan(self, context):
        history = json.loads(context)["history"]
        observed = next((item["observation"] for item in reversed(history)
                         if item.get("observation", {}).get("adapter") == "files"
                         and item["observation"]["state"]["path"] == self.path), None)
        action = None
        if observed is None:
            action = Action(adapter="files", op="observe", path=self.path)
        elif not observed["state"]["exists"]:
            action = Action(adapter="files", op="write", path=self.path, value=self.value)
        elif observed["state"].get("digest") != self.goal.expected:
            raise FileExistsError()
        return Plan(objective="Create and verify exact UTF-8 file content",
                    constraints=["Preserve existing files"], goals=[self.goal],
                    steps=["Check file state", "Create if absent", "Verify exact bytes"],
                    observation_id=observed["id"] if observed else "",
                    action=action, finish=action is None,
                    answer=f"Verified the exact contents of {self.path}." if not action else "")


class NotepadGoal:
    """Open Notepad, and optionally type text into a fresh tab, without a language model."""

    pattern = re.compile(
        r"(?:please\s+)?open\s+(?:the\s+)?notepad"
        r"(?:\s+and\s+(?:type|write)\s+(?P<text>.+?))?\s*[.!]?", re.I | re.S)

    def __init__(self, match):
        text = (match["text"] or "").strip()
        if len(text) >= 2 and text[0] == text[-1] and text[0] in "\"'":
            text = text[1:-1]
        self.text = text
        self.goal = Condition(adapter="desktop", field="contains", expected="Notepad")
        self.step = "open"
        self.issued = None
        self.window = None

    # Each step advances only once the runtime has executed its action, so a step that was
    # rejected as stale is issued again instead of being skipped.
    OP = {"open": "open", "find": "observe", "new-tab": "key", "type": "type"}
    NEXT = {"open": "find", "find": "new-tab", "new-tab": "type", "type": "done"}

    def plan(self, context):
        history = json.loads(context)["history"]
        seen = next((e["observation"] for e in reversed(history)
                     if e.get("observation", {}).get("adapter") == "desktop"), None)
        executed = next((e["executed"] for e in reversed(history) if "executed" in e), None)
        if self.issued == self.step and executed == self.OP.get(self.step) and (self.step != "find" or self.window):
            self.step = self.NEXT[self.step] if self.text or self.step != "open" else "done"
            self.issued = None
        if not self.text and self.step == "find":
            self.step = "done"
        changed = [Condition(adapter="desktop", field="changed")]
        action, bound = None, ""
        if seen is None:
            action = Action(adapter="desktop", op="observe")
        elif self.step == "open":
            action, bound = Action(adapter="desktop", op="open", target="notepad.exe", checks=changed), seen["id"]
        elif self.step == "find":
            s = seen["state"]
            self.window = s.get("window") if s.get("app") == "notepad.exe" else next(
                (w["id"] for w in reversed(s.get("windows", [])) if w["app"] == "notepad.exe"), None)
            # Observe exactly that window so the input below is bound to its own state.
            action = Action(adapter="desktop", op="observe", path=self.window or "")
        elif self.step == "new-tab":
            # A new tab first, so a restored document is never typed into.
            action, bound = Action(adapter="desktop", op="key", path=self.window, value="ctrl+n",
                                   checks=[Condition(adapter="desktop", path=self.window, field="changed")]), seen["id"]
        elif self.step == "type":
            action, bound = Action(adapter="desktop", op="type", path=self.window, value=self.text), seen["id"]
        if action is not None and self.step != "done" and seen is not None:
            self.issued = self.step
        steps = ["Inspect the desktop", "Open Notepad"] + (["Open a new tab", "Type the text"] if self.text else [])
        return Plan(objective="Open Notepad" + (" and type the requested text" if self.text else ""),
                    constraints=["Only Notepad", "New tab before typing"], steps=steps, goals=[self.goal],
                    observation_id=bound, action=action, finish=action is None,
                    answer=("Opened Notepad and typed the text into a new tab." if self.text
                            else "Opened Notepad.") if action is None else "")


class OpenAppGoal:
    """'open chrome', 'can you open google chrome for me': launch the app without a language model,
    then finish once a window whose title names it appears."""

    pattern = re.compile(
        r"(?:please\s+|hey\s+)?(?:can|could|would)?\s*(?:you\s+)?(?:please\s+)?(?:open|launch|start|run)\s+"
        r"(?:up\s+)?(?:the\s+|my\s+)?(?P<app>[\w .+&'-]+?)(?:\s+app(?:lication)?)?(?:\s+for\s+me)?(?:\s+please)?\s*[.!?]*", re.I)

    def __init__(self, app):
        self.app = app.strip()
        self.word = self.app.lower().removesuffix(".exe").split()[-1]
        self.goal = Condition(adapter="desktop", field="contains", expected=self.word)
        self.waits = 0

    @classmethod
    def match(cls, instruction):
        m = cls.pattern.fullmatch(instruction.strip())
        app = m and m["app"].strip()
        if not app or re.search(r"\b(and|then|type|write|search|click)\b|https?:|/", app, re.I):
            return None
        from .desktop import launcher
        return cls(app) if launcher(app) else None

    def plan(self, context):
        history = json.loads(context)["history"]
        seen = next((e["observation"] for e in reversed(history)
                     if (e.get("observation") or {}).get("adapter") == "desktop"), None)
        opened = any(e.get("executed") == "open" for e in history)
        done = seen is not None and opened and any(
            self.word in w.get("title", "").lower() for w in seen["state"].get("windows", []))
        action, bound = None, ""
        if seen is None:
            action = Action(adapter="desktop", op="observe")
        elif not opened:
            action, bound = Action(adapter="desktop", op="open", target=self.app,
                                   checks=[Condition(adapter="desktop", field="changed")]), seen["id"]
        elif not done and self.waits < 4:
            self.waits += 1          # apps like Word take a few seconds to show a window
            time.sleep(1.5)
            action = Action(adapter="desktop", op="observe")
        return Plan(objective=f"Open {self.app}", constraints=["Only launch the app"],
                    steps=["Inspect the desktop", f"Open {self.app}", "Wait for its window"], goals=[self.goal],
                    observation_id=bound, action=action, finish=action is None,
                    answer=f"Opened {self.app}." if action is None else "")


TRANSITIONS = {
    "IDLE": {"OBSERVING"},
    "OBSERVING": {"PLANNING", "VERIFYING"},
    "PLANNING": {"VALIDATING", "VERIFYING"},
    "VALIDATING": {"EXECUTING", "WAITING_FOR_APPROVAL"},
    "WAITING_FOR_APPROVAL": {"EXECUTING"},
    "EXECUTING": {"OBSERVING"},
    "VERIFYING": {"PLANNING", "COMPLETED"},
    "RECOVERING": {"OBSERVING"},
}

LIMIT = int(os.getenv("MAX_STEPS", "20"))
SECONDS = int(os.getenv("MAX_SECONDS", "300"))
RETRIES = int(os.getenv("MAX_RETRIES", "3"))


def compact(history):
    """Shrink the planner's view of recent history. A window seen several times is sent once (its
    newest observation); controls lose screen rectangles and automation ids, which the model never
    needs. Without this, a few Calculator clicks overflow an 8k-token local model."""
    newest, out = set(), []
    for entry in reversed(history):
        o = entry.get("observation")
        s = (o or {}).get("state") or {}
        if not o or o.get("adapter") != "desktop" or "elements" not in s:
            out.append(entry)
            continue
        key = s.get("window") or ""
        if key in newest:
            out.append(dict(observation=dict(id=o["id"], adapter="desktop",
                            state=dict(window=key, title=s.get("title"), note="older view, see newest"))))
            continue
        newest.add(key)
        state = dict(s, elements=[{k: v for k, v in e.items() if k in ("id", "role", "name") or (k == "value" and v)}
                                  for e in s["elements"]])
        out.append(dict(entry, observation=dict(o, state=state)))
    return out[::-1]


def capabilities():
    return {k: v for k, v in OPS.items() if k == "files" or
            (k == "browser" and HOSTS) or (k == "desktop" and APPS and os.name == "nt")}


class Agent:
    def __init__(self, instruction, model=None, resume=None):
        self.id = uid()
        self.task = uid()
        self.instruction = instruction
        self.model = model
        self.stop = threading.Event()
        self.approved = threading.Event()
        self.state = "IDLE"
        self.live = {}
        self.history = []
        self.providers = {}
        self.show_chrome = False
        self.last = {}
        self.goals = []
        self.attempts = Counter()
        self.retry_navigation = None
        self.last_browser_error = None
        self.sent = set()
        self.checkpoint = {}
        self.resume = resume
        self.deadline = time.monotonic() + SECONDS
        with engine.begin() as c:
            if resume:
                prior = c.execute(runs.select().where(runs.c.id == resume)).mappings().one()
                task = c.execute(tasks.select().where(tasks.c.id == prior.task)).mappings().one()
                if task.objective_hash != digest(instruction) or prior.state == "COMPLETED":
                    raise Denied()
                self.task = prior.task
                self.checkpoint = prior.checkpoint or {}
                self.sent = set(self.checkpoint.get("sent", []))
            else:
                c.execute(tasks.insert().values(id=self.task, objective_hash=digest(instruction)))
            c.execute(runs.insert().values(id=self.id, task=self.task, started=time.time(),
                      state=self.state, checkpoint=self.checkpoint))

    def guard(self):
        if self.stop.is_set():
            raise Cancelled()
        if time.monotonic() >= self.deadline:
            raise Limit()

    def transition(self, state, **detail):
        terminal = state in ("FAILED", "COMPLETED", "CANCELLED")
        if state not in TRANSITIONS.get(self.state, set()) and state not in (
                "FAILED", "CANCELLED", "RECOVERING"):
            raise RuntimeError("illegal transition")
        record(self.id, state, detail, self.checkpoint, terminal)
        self.state = state
        self.live.update(state=state, detail=detail)

    def provider(self, adapter):
        if adapter not in capabilities():
            raise Denied()
        if adapter not in self.providers:
            if adapter == "desktop":
                self.providers[adapter] = Desktop(self.provider("files"))
            elif adapter == "browser":
                if self.show_chrome and isinstance(self.model, NavigationGoal):
                    try:
                        self.providers[adapter] = Browser(visible_chrome=True)
                    except Exception as error:
                        raise ChromeUnavailable() from error
                else:
                    self.providers[adapter] = Browser()
            else:
                self.providers[adapter] = Files(os.environ["AURA_ROOT"])
        return self.providers[adapter]

    def remember(self, observation, path, risk):
        s = observation.state
        adapter = observation.adapter
        root = str(self.provider("files").root)
        scope = digest(root)
        context = digest(str((s.get("url"), s.get("window"), s.get("bounds"),
                              s.get("identity"), s.get("modified"))))
        entity = {"files": os.path.normcase(path or "."), "browser": s.get("url"),
                  "desktop": (s.get("app"), s.get("window"))}[adapter]
        facts = [aimc.Fact(scope, repr(entity), adapter, adapter, observation.fingerprint,
                           context, observation.at, observation.id, valid=s.get("exists", True), risk=risk)]
        if "identity" in s or "folder" in s:
            folder = s.get("folder", path)
            p = self.provider("files").resolve(folder)
            stat = p.stat()
            identity = f"{stat.st_dev}:{stat.st_ino}"
            facts.append(aimc.Fact(scope, identity, "location",
                         "files" if adapter == "files" else "explorer",
                         digest(os.path.normcase(str(p))), digest(identity), observation.at, uid()))
        results = []
        for fact in facts:
            decision = aimc.evaluate(self.id, fact)
            update = aimc.collect(self.id, fact, decision)
            results.append([decision["decision"], update["decision"], update["previous"]])
            if update["decision"] == "CONFLICT":
                raise Stale()
        return results

    def observe(self, adapter, path="", risk=.2, reuse=False):
        self.guard()
        provider = self.provider(adapter)
        old = self.last.get((adapter, path))
        if reuse and old and adapter == "files" and "digest" in old.state:
            p = provider.resolve(path)
            if p.is_file():
                st = p.stat()
                context = digest(str((None, None, None, f"{st.st_dev}:{st.st_ino}", st.st_mtime_ns)))
                fact = aimc.Fact(digest(str(provider.root)), repr(os.path.normcase(path)),
                                adapter, adapter, old.fingerprint, context, time.time(), uid())
                assessment = aimc.evaluate(self.id, fact)
                if assessment["decision"] == "USE_MEMORY" and assessment["proofs"] == [old.id]:
                    self.history.append(dict(reused=old.id))
                    return old
        o = provider.observe(path)
        memory = self.remember(o, path, risk)
        self.last[adapter, path] = o
        self.history.append(dict(observation=o.model_dump(), memory=memory))
        if len(self.history) > 24:
            del self.history[:-24]
        self.live["observation"] = o.model_dump()
        record(self.id, self.state, dict(adapter=adapter, observation=o.id, memory=memory))
        return o

    def approve(self, a, before):
        if os.getenv("AUTO_APPROVE") == "1":
            # "Allow all" mode: the user granted standing permission. The stale-state checks
            # around this call still run; Stop in the UI and the mouse-to-corner failsafe stay live.
            record(self.id, self.state, dict(auto_approved=a.op, adapter=a.adapter))
            return
        self.approved.clear()
        self.live["approval"] = dict(id=uid(), action=a.model_dump(), state=before.state)
        self.transition("WAITING_FOR_APPROVAL", adapter=a.adapter, op=a.op)
        try:
            while not self.approved.wait(.15):
                self.guard()
            if a.adapter == "desktop":
                self.stop.wait(2)
            self.guard()
        finally:
            self.live.pop("approval", None)

    def check(self, checks, before=None):
        observed = {}
        results = []
        for c in checks:
            key = (c.adapter, c.path)
            if key not in observed:
                observed[key] = self.observe(*key, risk=.9)
            results.append(dict(field=c.field, adapter=c.adapter,
                                passed=verify(c, observed[key], before)))
        self.live["verification"] = results
        self.history.append(dict(results=results))
        record(self.id, self.state, dict(verification=results))
        if not all(r["passed"] for r in results):
            raise VerificationFailed()

    def goals_met(self):
        try:
            self.check(self.goals)
            return True
        except (VerificationFailed, Denied, Stale, PermissionError):
            return False

    def turn(self):
        self.guard()
        self.transition("PLANNING")
        context = dict(instruction=self.instruction, capabilities=capabilities(),
                       apps=sorted(APPS), hosts=sorted(HOSTS), resume=self.resume,
                       checkpoint=self.checkpoint, goals=[c.model_dump() for c in self.goals],
                       history=compact(self.history[-5:]))
        plan = self.model.plan(json.dumps(context))
        self.guard()
        targets = [*plan.goals]
        if plan.action:
            targets.extend([plan.action, *plan.action.checks])
        if any(item.adapter == "files" and "://" in item.path for item in targets):
            self.transition("FAILED", category="InvalidTarget",
                            message="The planner used a URL as a file path. Check BROWSER_HOSTS "
                                    "and use Open https:// followed by the hostname.")
            return True
        if not self.goals:
            self.goals = plan.goals
        self.live.update(plan=plan.model_dump(), goals=[c.model_dump() for c in self.goals])
        if plan.finish:
            self.transition("VERIFYING", final=True)
            self.check(self.goals)
            self.guard()
            if self.show_chrome and isinstance(self.model, NavigationGoal):
                self.providers["browser"].show_window()
                self.guard()
                self.live["answer"] = ("Opened and verified the page in Google Chrome. "
                                       "The window stays open until you close it, start another "
                                       "task or stop the backend.")
            else:
                self.live["answer"] = plan.answer
            self.transition("COMPLETED", verified=len(self.goals))
            return True
        a = plan.action
        self.transition("VALIDATING", adapter=a.adapter, op=a.op)
        key = (a.adapter, a.path)
        provider = self.provider(a.adapter)
        previous = self.last.get(key)
        if a.adapter == "files" and a.op in ("move", "copy"):
            provider.resolve(a.value)
        if a.op in ("screenshot", "point") and os.getenv("ALLOW_SCREEN") != "1":
            raise Denied("capture disabled")
        if a.adapter == "desktop" and a.op not in ("observe", "focus", "open") and not a.path:
            raise Denied("explicit window required")
        before = self.observe(*key, risk=.9 if a.consequential else .2, reuse=a.op == "read")
        launch = a.adapter == "desktop" and a.op == "open"
        if a.adapter == "browser" and a.op == "navigate":
            if not allowed(a.value):
                raise Denied("blocked origin")
            # Absolute navigation targets an approved URL. Bind it to the live
            # page presented for review, without asking a model to copy a UUID.
            if previous and previous.fingerprint != before.fingerprint:
                raise Stale("page_changed")
            plan.observation_id = before.id
            self.live["plan"] = plan.model_dump()
        elif launch:
            # Launching an app acts on no existing window, so unrelated desktop changes (another
            # window retitling, the user switching apps) can't make it stale. Bind it to the live view.
            plan.observation_id = before.id
        elif a.consequential:
            if a.adapter == "desktop":
                # Models copy observation UUIDs badly, and often act on a window they just opened
                # without observing it first. For a window, `before` is a fresh observation taken
                # just now and the fingerprint checks below still guard every later step.
                previous = previous or before
                plan.observation_id = previous.id
            if not previous or previous.id != plan.observation_id:
                raise Stale("observation_mismatch")
            if previous.fingerprint != before.fingerprint:
                raise Stale("state_changed")
        signature = digest(repr((key, a.op, a.target, a.value, before.fingerprint)))
        self.attempts[signature] += 1
        if signature in self.sent and signature != self.retry_navigation:
            raise Limit("already_dispatched")
        if self.attempts[signature] > 2:
            raise Limit("repeated_action")
        checks = required(a, before)
        if a.consequential:
            self.approve(a, before)
            fresh = self.observe(*key, risk=.9)
            if fresh.fingerprint != before.fingerprint and not launch:
                raise Stale("changed_during_approval")
        self.checkpoint = dict(sent=sorted(self.sent), last=a.op, adapter=a.adapter,
                               observation=before.id, verified=False)
        self.transition("EXECUTING", adapter=a.adapter, op=a.op)
        self.guard()
        if a.consequential:
            latest = provider.observe(a.path)
            if latest.fingerprint != before.fingerprint and not launch:
                self.remember(latest, a.path, .9)
                self.last[key] = latest
                self.history.append(dict(observation=latest.model_dump()))
                raise Stale("changed_before_dispatch")
            self.retry_navigation = None
            self.sent.add(signature)
            record(self.id, self.state, dict(dispatch=a.op), dict(self.checkpoint, sent=sorted(self.sent)))
            self.checkpoint["sent"] = sorted(self.sent)
        self.guard()
        try:
            result = provider.execute(a, before)
        except Exception as error:
            if (a.adapter == "browser" and a.op == "navigate"
                    and type(error).__module__.startswith("playwright.")):
                self.last_browser_error = browser_failure(error)
                if self.attempts[signature] >= 2:
                    self.transition("FAILED", category="NavigationFailed",
                                    reason=self.last_browser_error, attempts=self.attempts[signature])
                    return True
                # Only a failed explicit navigation gets a fresh approval opportunity.
                # Keep the persisted dispatch marker for crash/resume protection.
                self.retry_navigation = signature
            raise
        self.live["executed"] = a.model_dump()
        self.history.append(dict(executed=a.op))
        if isinstance(result, bytes):
            self.live["image"] = result
            self.history.append(dict(screen=digest(result), regions=regions(result)))
        elif result is not None:
            self.history.append(dict(result=result))
            self.live["result"] = result
        self.transition("OBSERVING")
        if a.adapter == "desktop" and a.consequential:
            self.stop.wait(.6)
        self.transition("VERIFYING")
        self.check(checks, before)
        self.checkpoint["verified"] = bool(checks)
        # After open only when opening is the whole task: "open X and click Y" would otherwise stop at
        # the open, while "can you open chrome" should stop there (small models re-open it in a loop).
        only_open = re.fullmatch(r"(?:please\s+|can you\s+|could you\s+)?(?:open|launch|start)\b(?:(?!\band\b|\bthen\b|[,;]).)*",
                                 self.instruction.strip().lower().rstrip(" .?!"))
        if (a.consequential and (a.op != "open" or only_open) and isinstance(self.model, Model)
                and self.goals and self.goals_met()):
            # Every original goal already holds on fresh observations: finish here instead of
            # asking the planner again (small models tend to repeat a write that already succeeded).
            self.live["answer"] = plan.answer or (
                f"Done: {a.op} {a.path or a.target or a.value[:60]}. All {len(self.goals)} goal(s) verified.")
            self.transition("COMPLETED", verified=len(self.goals))
            return True
        if a.op == "observe" and previous and previous.fingerprint == before.fingerprint:
            self.history.append(dict(progress="unchanged"))
        return False

    def run(self):
        retries = 0
        try:
            self.transition("OBSERVING")
            self.observe("files")
            if not self.model and self.instruction.startswith("/inspect "):
                from .planner import Inspect
                self.model = Inspect(self.instruction)
            if self.model is None:
                navigation = NavigationGoal.pattern.fullmatch(self.instruction.strip())
                if navigation:
                    goal = NavigationGoal(navigation["url"])
                    if not allowed(goal.url):
                        self.transition("FAILED", category="Denied",
                                        message="Use HTTPS and allow the destination hostname in "
                                                "BROWSER_HOSTS in .env, then restart the backend.")
                        return
                    self.model = goal
                match = ExactFileGoal.pattern.fullmatch(self.instruction.strip())
                if match:
                    self.model = ExactFileGoal(match)
                notepad = NotepadGoal.pattern.fullmatch(self.instruction.strip())
                if notepad and "desktop" in capabilities() and permitted("notepad.exe"):
                    self.model = NotepadGoal(notepad)
                elif self.model is None and "desktop" in capabilities() and "*" in APPS:
                    self.model = OpenAppGoal.match(self.instruction)
            if self.model is None:
                try:
                    self.model = Model()
                except (KeyError, ValueError):
                    if not os.getenv("LLM_MODEL", "").strip():
                        message = ("Set LLM_MODEL in .env to an installed model tag, then restart "
                                   "the backend. To test without a model, enter /inspect .")
                    else:
                        message = ("Check LLM_BASE_URL in .env. Use HTTP for localhost or HTTPS "
                                   "for a remote provider, then restart the backend.")
                    self.transition("FAILED", category="ModelConfiguration", message=message)
                    return
            for step in range(LIMIT):
                self.live["step"] = step+1
                try:
                    if self.turn():
                        return
                except ModelUnavailable as error:
                    # Retrying won't help (a daily quota, a context limit): say why, right away.
                    self.transition("FAILED", category="ModelUnavailable", message=str(error))
                    return
                except ChromeUnavailable:
                    self.transition("FAILED", category="ChromeUnavailable",
                                    message="AURA could not launch Google Chrome. Check that Chrome "
                                            "is installed and the backend runs in your desktop session.")
                    return
                except FileExistsError:
                    self.transition("FAILED", category="FileExistsError",
                                    message="Destination already exists. AURA preserved it. "
                                            "Check its contents or choose a new filename.")
                    return
                except (Denied, PermissionError, Cancelled, Limit):
                    raise
                except Exception as error:
                    retries += 1
                    if isinstance(error, ValidationError) and self.state == "PLANNING":
                        issues = plan_feedback(error)
                        detail = dict(category="ValidationError", issues=issues,
                                      message="The model returned an invalid plan.", attempt=retries)
                        if retries > RETRIES or step + 1 >= LIMIT:
                            self.transition("FAILED", **detail)
                            return
                        self.transition("RECOVERING", **detail)
                        self.history.append(dict(plan_errors=issues,
                                                 instruction="Correct these fields and return a complete plan."))
                        self.transition("OBSERVING")
                        continue
                    if retries > RETRIES:
                        raise
                    category = type(error).__name__
                    self.transition("RECOVERING", category=category, attempt=retries,
                                    browser_error=self.last_browser_error)
                    self.history.append(dict(error=category, instruction="reinspect and revise"))
                    if "playwright" in type(error).__module__ and "browser" in self.providers:
                        self.history = [entry for entry in self.history
                                        if entry.get("observation", {}).get("adapter") != "browser"]
                        self.providers.pop("browser").close()
                        self.last = {k:v for k,v in self.last.items() if k[0] != "browser"}
                    self.stop.wait(.3)
                    self.transition("OBSERVING")
            raise Limit()
        except Cancelled:
            self.transition("CANCELLED")
        except Exception as error:
            detail = {}
            if self.last_browser_error:
                detail["browser_error"] = self.last_browser_error
            if isinstance(error, Limit):
                detail["reason"] = str(error) or "execution_budget"
            if isinstance(error, Stale):
                detail["reason"] = str(error) or "target_or_evidence_changed"
            if isinstance(error, Denied) and str(error):
                detail["reason"] = str(error)
            if isinstance(error, VerificationFailed):
                detail["failed_checks"] = [check for check in self.live.get("verification", [])
                                           if not check["passed"]]
            self.transition("FAILED", category=type(error).__name__, **detail)
        finally:
            if self.show_chrome and self.state == "COMPLETED" and isinstance(self.model, NavigationGoal):
                try:
                    self.providers["browser"].keep_open(self.stop)
                except Exception as error:
                    record(self.id, self.state, dict(window_closed=type(error).__name__))
            for provider in self.providers.values():
                try:
                    provider.close()
                except Exception as error:
                    record(self.id, self.state, dict(cleanup=type(error).__name__))
            self.live.pop("image", None)
            self.providers.clear()
            self.last.clear()
