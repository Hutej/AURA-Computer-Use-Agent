"""AIMC accepts only measurements from trusted adapter code."""
import math
import os
import time
from dataclasses import dataclass
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from .db import engine, beliefs, versions, decisions, evidence, uid, digest

HALF = {s: float(os.getenv("HALF_" + s.upper(), default)) for s, default in
        dict(files=600, desktop=12, browser=30, location=3600).items()}
if any(not math.isfinite(t) or t <= 0 for t in HALF.values()):
    raise ValueError("half-lives must be finite and positive")
TRUST = {"files": .995, "desktop": .92, "browser": .96, "explorer": .85}
NEXT = dict(NO_MEMORY="observe", USE_MEMORY="reuse", VERIFY_MEMORY="verify",
            REOBSERVE="observe", UPDATE_MEMORY="replan", INVALIDATE_MEMORY="locate",
            CONFLICT="check authoritative source", CONFIRM="continue")


@dataclass(frozen=True)
class Fact:
    scope: str
    entity: str
    attribute: str
    source: str
    value: str
    context: str
    at: float
    id: str
    confidence: float = 1.
    valid: bool = True
    risk: float = .2
    importance: float = .5

    @property
    def subject(self):
        return digest(repr((self.scope, self.entity, self.attribute)))


class Consistency:
    """Validated paths through retrieval and evidence handling."""
    edges = {
        "READY": {"RETRIEVE_MEMORY", "COLLECT_EVIDENCE"},
        "RETRIEVE_MEMORY": {"EVALUATE_RELIABILITY"},
        "EVALUATE_RELIABILITY": {"NO_MEMORY", "USE_MEMORY", "VERIFY_MEMORY", "REOBSERVE"},
        "COLLECT_EVIDENCE": {"COMPARE_VERSIONS"},
        "COMPARE_VERSIONS": {"CONFIRM", "CONFLICT", "UPDATE_MEMORY", "INVALIDATE_MEMORY"},
        "CONFLICT": {"RESOLVE_CONFLICT"},
        "RESOLVE_CONFLICT": {"AUDIT_EVENT"},
        "AUDIT_EVENT": {"REPLAN"},
    }

    @classmethod
    def path(cls, decision):
        reading = decision in cls.edges["EVALUATE_RELIABILITY"]
        stages = ["READY"] + (["RETRIEVE_MEMORY", "EVALUATE_RELIABILITY"] if reading else
                               ["COLLECT_EVIDENCE", "COMPARE_VERSIONS"])
        stages.append(decision)
        if decision == "CONFLICT":
            stages.append("RESOLVE_CONFLICT")
        stages.append("AUDIT_EVENT")
        if decision in ("CONFLICT", "UPDATE_MEMORY", "INVALIDATE_MEMORY"):
            stages.append("REPLAN")
        for a, b in zip(stages, stages[1:]):
            if b not in cls.edges.get(a, {"AUDIT_EVENT"}):
                raise ValueError("illegal AIMC transition")
        return stages


def assess(age, half, confidence, trust, hits, misses, compatible, risk, importance,
           valid=True, omit=""):
    n = hits + misses
    rate = (misses + 1) / (n + 4) if n >= 3 else 0
    history = 1 if omit == "history" else 1 - .35 * rate
    speed = 1 if omit == "adaptation" else 1 + 3 * rate
    if omit == "risk":
        risk = 0
    decay = 1 if omit == "freshness" else 2 ** (-max(0, age) * speed * (1 + risk) / half)
    score = confidence * trust * history * decay
    if not valid or (not compatible and omit != "context"):
        return 0., "REOBSERVE", "invalid or context changed"
    if score < .42:
        return score, "REOBSERVE", "low reliability"
    if risk >= .7 or score < .68 + .15 * risk + .1 * importance:
        return score, "VERIFY_MEMORY", "risk or uncertainty"
    return score, "USE_MEMORY", "compatible recent evidence"


class Race(Exception):
    pass


def current(c, subject):
    join = beliefs.join(versions, (versions.c.subject == beliefs.c.id) &
                        (versions.c.number == beliefs.c.version)).join(
                            evidence, versions.c.proof == evidence.c.id)
    return c.execute(select(beliefs, versions, evidence).select_from(join).where(
        beliefs.c.id == subject)).mappings().first()


def audit(c, run, subject, previous, score, decision, reason, proofs, identifier=None):
    Consistency.path(decision)
    row = dict(id=identifier or uid(), run=run, subject=subject, previous=previous,
               at=time.time(), score=score, decision=decision, reason=reason,
               proofs=proofs, next_step=NEXT[decision])
    c.execute(decisions.insert().values(**row))
    return row


def evaluate(run, fact):
    with engine.begin() as c:
        old = current(c, fact.subject)
        if old is None:
            return audit(c, run, fact.subject, 0, 0., "NO_MEMORY", "new entity", [])
        score, decision, reason = assess(
            fact.at - old.at, old.half_life, old.confidence, TRUST[old.source],
            old.hits, old.misses, fact.context == old.context,
            max(old.risk, fact.risk), old.importance, old.valid)
        return audit(c, run, fact.subject, old.version, score, decision, reason, [old.proof])


def collect(run, fact, assessment):
    try:
        with engine.begin() as c:
            prior = c.execute(select(decisions).where(decisions.c.id == fact.id)).mappings().first()
            if prior:
                if prior.subject != fact.subject:
                    raise ValueError("evidence identifier collision")
                return dict(prior)
            subject = fact.subject
            old = current(c, subject)
            v = old.version if old else 0
            if assessment["previous"] != v or assessment["subject"] != subject:
                raise Race
            if not old:
                c.execute(beliefs.insert().values(id=subject, scope=fact.scope,
                          attribute=fact.attribute, version=0, hits=0, misses=0))
            c.execute(evidence.insert().values(id=fact.id, run=run, subject=subject,
                      source=fact.source, at=fact.at, digest=fact.value,
                      context=fact.context, confidence=fact.confidence))
            proofs = [old.proof, fact.id] if old else [fact.id]

            def finish(kind, reason):
                return audit(c, run, subject, v, assessment["score"], kind, reason,
                             proofs, fact.id)

            if old and fact.at <= old.at:
                return finish("CONFLICT", "out-of-order measurement")
            same = bool(old and old.digest == fact.value and old.valid == fact.valid)
            if old and not same and old.source != fact.source:
                if TRUST[old.source] >= TRUST[fact.source]:
                    return finish("CONFLICT", "defer weaker contradictory source")
                audit(c, run, subject, v, 0., "CONFLICT", "prefer stronger source", proofs)
            learn = bool(old and old.source == fact.source and
                         fact.at - old.at >= 1 and fact.confidence >= .9)
            update = beliefs.update().where(beliefs.c.id == subject, beliefs.c.version == v)
            if c.execute(update.values(version=v + 1,
                         hits=beliefs.c.hits + int(learn and same),
                         misses=beliefs.c.misses + int(learn and not same))).rowcount != 1:
                raise Race
            c.execute(versions.insert().values(id=uid(), subject=subject, number=v + 1,
                      proof=fact.id, valid=int(fact.valid), risk=fact.risk,
                      importance=fact.importance, half_life=HALF.get(fact.attribute, HALF.get(fact.source, 30))))
            if not fact.valid:
                return finish("INVALIDATE_MEMORY", "observed absence")
            if same:
                return finish("CONFIRM", "matching measurement")
            return finish("UPDATE_MEMORY", "changed measurement" if old else "first observation")
    except (Race, IntegrityError):
        with engine.begin() as c:
            prior = c.execute(select(decisions).where(decisions.c.id == fact.id)).mappings().first()
            if prior:
                return dict(prior)
            latest = current(c, fact.subject)
            if latest is None or latest.version == assessment["previous"]:
                raise
            return audit(c, run, fact.subject, latest.version, 0., "CONFLICT",
                         "concurrent version change, reobserve", [latest.proof])
