# Storage

```mermaid
erDiagram
  tasks ||--o{ executions : contains
  executions ||--o{ steps : logs
  executions ||--o{ evidence : observes
  executions ||--o{ decisions : evaluates
  beliefs ||--o{ versions : owns
  beliefs ||--o{ evidence : identifies
  evidence ||--o| versions : supports
```

tasks holds the instruction digest. executions links an isolated execution ID to timestamps, state and checkpoint. steps records episodic events. beliefs holds the current version number and volatility counts. versions is append-only with a unique subject/number pair. evidence stores provenance, observed digest and context. decisions records assessment, reason, prior version and proof IDs. A first lookup can precede the creation of a belief, so its subject is a digest without a foreign key. Standalone AIMC tests may have null run IDs.

Run alembic upgrade head before serving. The initial migration uses frozen metadata in schema_v1. Add a new migration for future changes. Do not modify the released snapshot. A downgrade drops the tables and requires a backup. PostgreSQL is the application backend. The isolated native control test needs no database connection.
