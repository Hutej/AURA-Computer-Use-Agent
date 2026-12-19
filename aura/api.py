import os
import secrets
import threading
from contextlib import asynccontextmanager
from concurrent.futures import ThreadPoolExecutor
from fastapi import FastAPI, HTTPException, Request, Response
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from pydantic import Field
from . import db, aimc
from .contracts import Strict
from .runtime import Agent, capabilities, LIMIT, SECONDS, RETRIES, HOSTS, APPS

token = os.environ["AURA_TOKEN"]
if len(token) < 32:
    raise RuntimeError("set a random AURA_TOKEN of at least 32 characters")
worker = ThreadPoolExecutor(max_workers=1)
lock = threading.Lock()
active = None
future = None


@asynccontextmanager
async def lifespan(app):
    yield
    if active:
        active.stop.set()
    worker.shutdown(wait=True)


app = FastAPI(lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost", "testserver"])


@app.middleware("http")
async def protect(request: Request, call_next):
    if "origin" in request.headers or not secrets.compare_digest(
            request.headers.get("authorization", "").encode(), ("Bearer " + token).encode()):
        return Response(status_code=403)
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    return response


class Start(Strict):
    instruction: str = Field(min_length=1, max_length=4000)
    resume: str | None = None


@app.post("/run")
def start(body: Start):
    global active, future
    with lock:
        if future and not future.done() and active.state != "COMPLETED":
            raise HTTPException(409, "busy")
        try:
            upcoming = Agent(body.instruction, resume=body.resume)
        except Exception:
            raise HTTPException(400, "check database or resume instruction") from None
        if active:
            active.stop.set()
        active = upcoming
        active.show_chrome = os.getenv("OPEN_IN_CHROME", "1" if os.name == "nt" else "0") == "1"
        future = worker.submit(active.run)
        return {"id": active.id}


@app.post("/stop/{run}")
def stop(run: str):
    with lock:
        if active and active.id == run:
            active.stop.set()


@app.post("/approve/{run}/{nonce}")
def approve(run: str, nonce: str):
    with lock:
        if (not active or active.id != run or active.state != "WAITING_FOR_APPROVAL"
                or active.live.get("approval", {}).get("id") != nonce):
            raise HTTPException(409, "expired approval")
        active.approved.set()


@app.get("/live")
def live():
    with lock:
        if not active:
            return {"state": "IDLE"}
        data = active.live.copy()
        image = data.pop("image", None)
        return dict(data, id=active.id, instruction=active.instruction, screen=bool(image))


@app.get("/screen")
def screen():
    image = active and active.live.get("image")
    if not image:
        raise HTTPException(404)
    return Response(image, media_type="image/png")


@app.get("/history")
def history():
    return db.recent(db.runs, db.runs.c.started)


@app.get("/steps/{run}")
def steps(run: str):
    return db.recent(db.events, db.events.c.id, db.events.c.run == run, 500)


@app.get("/memory")
def memory():
    rows = db.recent(db.decisions, db.decisions.c.at)
    for row in rows:
        row["transitions"] = aimc.Consistency.path(row["decision"])
    return dict(beliefs=db.recent(db.beliefs, db.beliefs.c.version), decisions=rows)


@app.get("/versions/{subject}")
def versions(subject: str):
    import time
    history = db.recent(db.versions, db.versions.c.number, db.versions.c.subject == subject, 500)
    proofs = db.recent(db.evidence, db.evidence.c.at, db.evidence.c.subject == subject, 500)
    for proof in proofs:
        proof["observed_at"] = time.strftime("%Y-%m-%d %H:%M:%S UTC", time.gmtime(proof["at"]))
        proof["age_seconds"] = round(time.time()-proof["at"], 2)
    return dict(versions=history, evidence=proofs)


@app.get("/settings")
def settings():
    from urllib.parse import urlsplit
    base = urlsplit(os.getenv("LLM_BASE_URL", "http://localhost:11434"))
    return dict(modelHost=base.hostname, openInChrome=os.getenv("OPEN_IN_CHROME", "1" if os.name == "nt" else "0") == "1", headless=os.getenv("HEADLESS","1") == "1",
                ocr=os.getenv("OCR") == "1", provider=os.getenv("LLM_PROVIDER", "ollama"), model=os.getenv("LLM_MODEL"),
                root=os.getenv("AURA_ROOT"), apps=sorted(APPS), hosts=sorted(HOSTS),
                capabilities=capabilities(), steps=LIMIT, seconds=SECONDS, retries=RETRIES,
                halfLives=aimc.HALF, screenshots=os.getenv("ALLOW_SCREEN") == "1")
