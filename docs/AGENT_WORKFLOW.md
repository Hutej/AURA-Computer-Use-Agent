# Task lifecycle

```mermaid
sequenceDiagram
  participant User
  participant Agent
  participant AIMC
  participant Model
  participant Adapter
  User->>Agent: Instruction
  Agent->>Adapter: Inspect root
  Agent->>AIMC: Assess and collect
  loop Until verified or bounded stop
    Agent->>Model: Objective, frozen goals, evidence, capabilities
    Model-->>Agent: Plan and one action or finish proposal
    Agent->>Adapter: Inspect target
    Agent->>AIMC: Compare with previous version
    opt Consequential action
      Agent->>User: Show operation and target
      User-->>Agent: Approve once
      Agent->>Adapter: Check fingerprint again
    end
    Agent->>Adapter: Execute permitted operation
    Agent->>Adapter: Read independent postconditions
    Agent->>AIMC: Persist observations
  end
```

The model chooses first-turn goals. Subsequent plan revisions cannot remove these goals. Final checks always obtain fresh observations. The verifier checks predicates, not whether the model chose a complete interpretation of a request. Review the goals in Activity.

A transfer can inspect a page, extract text, observe a missing destination, request approval for exact text, create the file, verify SHA-256 and finally compare its contents. Changing the destination during approval rejects the operation.

Recovery records exception classes, not raw exception strings. Denials, cancellation and limits stop execution. Other errors enter bounded replanning. A repeated identical operation on the same state is blocked after two attempts, and an already dispatched consequential action with the same signature is blocked immediately. A crashed Playwright session loses its tabs.

Resume from History with the exact original instruction. Checkpoints keep fingerprints, operation and dispatch markers. The new execution reobserves and replans. Unsaved editor contents and model context are not reconstructed.
