# Reproducible policy replay

Run python -m aura.evaluate with the default half-lives. The results directory receives metrics.csv, metrics.json, comparison.md and accuracy.svg. The CI artifact is named aimc-replay. The evaluation imports the production scoring function. It simulates cache policies in memory with deterministic seed 42, 200 observations per scenario and 11 scenarios. The API and a live model are unnecessary.

The baselines are no cache, indefinite reuse, a 60-second TTL and always verify. Ablations remove decay, history, context compatibility, contradiction triggering, risk or adaptive decay speed individually. Each scenario uses a latent changing value, observable context hints and randomized gaps. The retry model performs a second successful read after a simulated failed read. Contradiction hints are provided in the conflict and concurrent traces. Actual database races are tested separately.

Each trial is a lookup. Success is equality with truth. Accuracy is measured after lookup for caching policies. Stale use counts stale results served without refresh. Contradictions measures refresh on flagged disagreement. Updates and invalidations measure correctness on changed and absent states. Unnecessary reads approximate refreshes when the cache was already correct. Violations counts incorrect outcomes. Retrieval and duration are local simulation nanoseconds. No LLM calls are made. Undefined ratios are null. The replay cannot estimate end-to-end task latency or live task success.

[CI run 50296392094](https://github.com/mohitgthb/AGENT-NEW/actions/runs/50296392094) reported these seeded lookup results.

|Policy|Correct|Reads per lookup|
|---|---:|---:|
|No cache|100%|1.018|
|Persistent|15.95%|0.020|
|Fixed TTL|62.68%|0.417|
|Always verify|100%|1.018|
|Adaptive|96.77%|0.813|

This workload favors context signals. The results show a read versus accuracy trade-off under the chosen assumptions. They do not validate production thresholds or imply improvements on real applications.
