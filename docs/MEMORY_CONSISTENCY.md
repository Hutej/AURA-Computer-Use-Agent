# Consistency and identity

```mermaid
flowchart LR
  READY --> RETRIEVE_MEMORY --> EVALUATE_RELIABILITY
  EVALUATE_RELIABILITY --> USE_MEMORY & REOBSERVE & NO_MEMORY & VERIFY_MEMORY
  READY --> COLLECT_EVIDENCE --> COMPARE_VERSIONS
  COMPARE_VERSIONS --> CONFIRM & UPDATE_MEMORY & INVALIDATE_MEMORY & CONFLICT
  CONFLICT --> RESOLVE_CONFLICT --> AUDIT_EVENT
  UPDATE_MEMORY & INVALIDATE_MEMORY --> AUDIT_EVENT --> REPLAN
```

Evaluation and collection are separate audited operations. The API reconstructs each validated path from its decision. A proof ID is an idempotency key. Compare-and-swap advances the head only if the evaluated version still matches. A competing insert or update rolls back, reads the new head and records a conflict. An older measurement never replaces a newer one. An observed missing path adds an invalid version.

A Windows Explorer folder exposed by Shell.Application is checked against the restricted root. Its device and inode form a location identity shared with the files adapter. A new files observation can supersede weaker Explorer evidence. A weaker contradictory observation is deferred. The location digest detects same-volume renames when stable file IDs are available. Reused inodes, cross-volume copies and unrelated document titles require more identity evidence. Browser observations are scoped by URL. Generic desktop observations use application and handle. These are intentionally separate domains.
