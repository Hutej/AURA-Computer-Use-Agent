"""Seeded policy replay. No model or external application is contacted."""
import csv
import json
import random
from pathlib import Path
from statistics import mean
from time import perf_counter_ns
from .aimc import HALF, TRUST, assess

MODES = ["none", "persistent", "ttl", "always", "adaptive"] + [
    "without_" + name for name in ("freshness", "history", "contradiction",
                                   "risk", "context", "adaptation")]
SCENARIOS = {
    "window title": "desktop", "dialog changed": "desktop",
    "stale element": "browser", "dynamic page": "browser",
    "moved file": "files", "content change": "files", "repeat": "files",
    "conflict": "multi", "interrupted": "multi", "concurrent": "multi",
    "failed read": "multi"
}


def trace(name, seed, count):
    rng = random.Random(seed)
    clock = value = context = 0
    for i in range(count):
        clock += rng.choice([1, 3, 10, 30, 90, 300])
        changed = name != "repeat" and rng.random() < .28
        if changed:
            value += 1
            if name != "content change" and rng.random() < .8:
                context += 1
        absent = name == "moved file" and value % 3 == 1
        conflict = changed and name in ("conflict", "concurrent")
        yield (clock, None if absent else value, context, conflict,
               rng.choice([.1, .2, .8]), name == "failed read" and i % 5 == 1,
               name == "interrupted" and i % 6 == 0)


def replay(name, mode, seed=42, count=200):
    env = SCENARIOS[name]
    source = env if env != "multi" else "files"
    cache = None
    hits = misses = 0
    rows = []
    omit = mode.removeprefix("without_")
    for now, truth, ctx, conflict, risk, failure, restart in trace(name, seed, count):
        started = perf_counter_ns()
        if restart or mode == "none":
            cache = None
        stale = bool(cache and cache[0] != truth)
        refresh = True
        if cache:
            value, timestamp, previous = cache
            if mode == "persistent":
                refresh = False
            elif mode == "ttl":
                refresh = now - timestamp >= 60
            elif mode not in ("none", "always"):
                _, decision, _ = assess(now-timestamp, HALF[source], 1., TRUST[source],
                                        hits, misses, ctx == previous, risk, .5,
                                        value is not None, omit)
                refresh = decision != "USE_MEMORY" or (conflict and omit != "contradiction")
        latency = perf_counter_ns()-started
        observations = int(refresh)
        recovery = refresh and failure
        if recovery:
            observations += 1
        if refresh:
            if cache:
                hits += int(not stale)
                misses += int(stale)
            cache = truth, now, ctx
        correct = cache[0] == truth
        rows.append(dict(success=int(correct), accuracy=int(correct) if mode != "none" else None,
            stale_use=int(stale and not refresh), contradictions=int(refresh) if conflict and mode != "none" else None,
            updates=int(correct) if stale else None, invalidations=int(correct) if truth is None and mode != "none" else None,
            unnecessary=int(refresh and not stale) if len(rows) and mode != "none" else None,
            observations=observations, recovery=int(correct) if recovery else None,
            violations=int(not correct), llm_calls=0, retrieval_ns=latency,
            duration_ns=perf_counter_ns()-started))
    summary = dict(scenario=name, environment=env, policy=mode, trials=count)
    for k in rows[0]:
        values = [r[k] for r in rows if r[k] is not None]
        summary[k] = (sum(values) if k == "violations" else mean(values)) if values else None
    return summary


def main():
    output = Path("results")
    output.mkdir(exist_ok=True)
    rows = [replay(name, policy) for name in SCENARIOS for policy in MODES]
    (output/"metrics.json").write_text(json.dumps(rows, indent=2), encoding="utf8")
    with (output/"metrics.csv").open("w", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0])
        writer.writeheader()
        writer.writerows(rows)
    table = ["# Policy replay", "", "|Policy|Correct lookup|Reads per lookup|",
             "|---|---:|---:|"]
    svg = ['<svg xmlns="http://www.w3.org/2000/svg" width="780" height="430">',
           '<rect width="100%" height="100%" fill="white"/>',
           '<text x="10" y="22">Simulated lookup accuracy</text>']
    for i, mode in enumerate(MODES):
        group = [r for r in rows if r["policy"] == mode]
        accuracy = mean(r["success"] for r in group)
        reads = mean(r["observations"] for r in group)
        table.append(f"|{mode}|{accuracy:.2%}|{reads:.3f}|")
        y = 55+i*33
        svg.append(f'<text x="10" y="{y}">{mode}</text>'
                   f'<rect x="200" y="{y-15}" width="{accuracy*480}" height="18" fill="#167770"/>'
                   f'<text x="695" y="{y}">{accuracy:.1%}</text>')
    (output/"accuracy.svg").write_text("".join(svg)+"</svg>")
    (output/"comparison.md").write_text("\n".join(table))
    print("\n".join(table))


if __name__ == "__main__":
    main()
