# AIMC design

The controller operates without model calls. A subject is a SHA-256 digest over root scope, entity and attribute. Measured values are digests of adapter state or normalized paths. Raw content remains in the executing process. Each evidence record links to the observing execution. Memory measures consistency of these values. It cannot recover a document from a digest.

For same-source observations at least one second apart with confidence at least 0.9, count matches h and changes m. Set r to zero until three comparisons exist and then use (m+1)/(h+m+4). A change is evidence of volatility, not necessarily a sensor error.

```
H = 1 - 0.35 r
F = 2 ^ (-age_seconds * (1 + 3 r) * (1 + risk) / half_life)
R = confidence * source_weight * H * F
```

Invalid or incompatible context forces reobservation. Scores below 0.42 do likewise. Risk at least 0.7 or R below 0.68 + 0.15 risk + 0.1 importance requests verification. Otherwise the decision permits reuse. The files, desktop, browser and location half-lives default to 600, 12, 30 and 3600 seconds and can be configured. Positive numbers are required. Source weights in aura/aimc.py are design priors awaiting calibration. Evidence confidence defaults to one for direct measurements. OCR certainty is used separately for click eligibility.

Only low-risk repeated file reads can reuse raw observations in the same execution. The controller checks current metadata and that the cached observation is still the latest proof. Other paths collect fresh measurements and feed the decisions and new state into planning. Historical volatility and versions persist between tasks.
