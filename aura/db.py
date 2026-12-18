import hashlib
import os
import time
import uuid
from dotenv import load_dotenv
from sqlalchemy import create_engine, select
from .schema_v1 import metadata, tasks, runs, events, evidence, beliefs, decisions, versions

load_dotenv()
engine = create_engine(os.environ["DATABASE_URL"], pool_pre_ping=True)


def uid():
    return uuid.uuid4().hex


def digest(data):
    return hashlib.sha256(data if isinstance(data, bytes) else data.encode()).hexdigest()


def recent(table, order, where=True, limit=100):
    with engine.connect() as c:
        query = select(table).where(where).order_by(order.desc()).limit(limit)
        return [dict(row) for row in c.execute(query).mappings()]


def record(run, state, detail, checkpoint=None, done=False):
    values = {"state": state}
    if done:
        values["ended"] = time.time()
    if checkpoint is not None:
        values["checkpoint"] = checkpoint
    with engine.begin() as c:
        c.execute(runs.update().where(runs.c.id == run).values(**values))
        c.execute(events.insert().values(run=run, at=time.time(), state=state, detail=detail))
