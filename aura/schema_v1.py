from sqlalchemy import (
    MetaData, Table, Column as C, String, Float, Integer, ForeignKey as FK,
    UniqueConstraint, JSON, Index
)
from sqlalchemy.dialects.postgresql import JSONB

metadata = MetaData()
payload = JSON().with_variant(JSONB(), "postgresql")


def key():
    return C("id", String, primary_key=True)


tasks = Table("tasks", metadata, key(), C("objective_hash", String, nullable=False))
runs = Table("executions", metadata, key(), C("task", FK("tasks.id"), nullable=False),
             C("started", Float), C("ended", Float), C("state", String),
             C("checkpoint", payload))
events = Table("steps", metadata, C("id", Integer, primary_key=True),
               C("run", FK("executions.id"), index=True), C("at", Float),
               C("state", String), C("detail", payload))
beliefs = Table("beliefs", metadata, key(), C("scope", String), C("attribute", String),
                C("version", Integer, nullable=False), C("hits", Integer), C("misses", Integer))
evidence = Table("evidence", metadata, key(), C("run", FK("executions.id")),
                 C("subject", FK("beliefs.id"), index=True), C("source", String),
                 C("at", Float), C("digest", String), C("context", String),
                 C("confidence", Float))
versions = Table("versions", metadata, key(), C("subject", FK("beliefs.id")),
                 C("number", Integer), C("proof", FK("evidence.id")),
                 C("valid", Integer), C("risk", Float), C("importance", Float),
                 C("half_life", Float), UniqueConstraint("subject", "number"))
decisions = Table("decisions", metadata, key(), C("run", FK("executions.id")),
                  C("subject", String, index=True), C("previous", Integer),
                  C("at", Float), C("score", Float), C("decision", String),
                  C("reason", String), C("proofs", payload), C("next_step", String))
Index("recent_decisions", decisions.c.at)
Index("recent_runs", runs.c.started)
