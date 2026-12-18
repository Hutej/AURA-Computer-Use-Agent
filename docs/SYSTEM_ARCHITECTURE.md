# Repository audit and architecture

GitHub returned “This repository is empty” for the initial README and AGENTS lookups. There were zero baseline tests and no application modules. The first commit excluded local secrets and generated artifacts. Database migrations and AIMC came first, followed by adapters, planning, the runtime, the interface and evaluation.

```mermaid
flowchart TD
  UI[Electron renderer] --> IPC[Isolated main process]
  IPC --> API[FastAPI on loopback]
  API --> R[Single worker Agent]
  R --> P[Structured model]
  R --> M[AIMC]
  M --> DB[(PostgreSQL)]
  R --> A[Validated action and approval]
  A --> D[Windows UIA]
  A --> B[Chromium]
  A --> F[Files]
  D & B & F --> O[Observation]
  O --> M
  O --> V[Verifier]
  V --> R
```

The single worker keeps synchronous Playwright and COM objects thread-affine. HTTP requests remain available for stop and approval. The database also protects concurrent AIMC writes from separate sessions. Never run competing controllers on one interactive desktop. Native calls can block, so this deployment needs supervision.
