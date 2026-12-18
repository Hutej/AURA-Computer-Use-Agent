import os
import re
from pathlib import Path
from .contracts import Observation, Denied
from .db import digest

TEXT = {".txt", ".md", ".csv", ".json"}
READ = TEXT | {".docx", ".pdf"}
LIMIT = 2_000_000


class Files:
    def __init__(self, root):
        self.root = Path(root).resolve(strict=True)
        if not self.root.is_dir() or self.root == self.root.parent:
            raise Denied("choose a dedicated folder")

    def resolve(self, name):
        p = self.root
        if name in ("", "."):
            return p
        for part in name.replace("\\", "/").split("/"):
            if (not re.fullmatch(r"[\w ()-][\w ().-]{0,150}", part)
                    or part.endswith((" ", ".")) or (os.name == "nt" and os.path.isreserved(part))):
                raise Denied("unsafe path")
            p = p / part
            if p.is_symlink() or p.is_junction() or not p.resolve().is_relative_to(self.root):
                raise Denied("unsafe link")
        if p.is_file() and p.stat().st_nlink > 1:
            raise Denied("hard link")
        return p

    def observe(self, path=""):
        p = self.resolve(path)
        state = dict(path=path, exists=p.exists(), directory=p.is_dir())
        if p.exists():
            s = p.stat()
            state.update(size=s.st_size, modified=s.st_mtime_ns, identity=f"{s.st_dev}:{s.st_ino}")
            if p.is_dir():
                from itertools import islice
                state["entries"] = sorted(x.name for x in islice(p.iterdir(), 300) if not x.name.startswith("."))
            elif p.is_file() and p.suffix.lower() in READ and s.st_size <= LIMIT:
                state["digest"] = digest(p.read_bytes())
                if p.suffix.lower() in TEXT:
                    state["text"] = p.read_text("utf8")[:16000]
                elif p.suffix.lower() == ".pdf":
                    from pypdf import PdfReader
                    state["text"] = "\n".join(page.extract_text() for page in PdfReader(p).pages[:8])[:16000]
                else:
                    from docx import Document
                    state["text"] = "\n".join(x.text for x in Document(p).paragraphs)[:16000]
        return Observation(adapter="files", state=state)

    def walk(self, directory):
        if not directory.is_dir():
            return
        for item in directory.iterdir():
            try:
                safe = self.resolve(str(item.relative_to(self.root)))
            except Denied:
                continue
            yield safe
            if safe.is_dir():
                yield from self.walk(safe)

    def execute(self, a, before):
        p = self.resolve(a.path)
        if a.op == "read" and "text" not in before.state:
            raise Denied("unreadable document")
        if a.op == "search":
            from itertools import islice
            matches = []
            for candidate in islice(self.walk(p), 1000):
                name = str(candidate.relative_to(self.root))
                if a.value.casefold() in name.casefold():
                    try:
                        self.resolve(name)
                        matches.append(name)
                    except Denied:
                        continue
            return matches[:100]
        if a.op == "mkdir":
            p.mkdir()
        if a.op == "write":
            if p.suffix.lower() not in TEXT:
                raise Denied("text only")
            with p.open("xb") as out:
                out.write(a.value.encode())
        if a.op in ("copy", "move"):
            dest = self.resolve(a.value)
            if "digest" not in before.state or dest.suffix.lower() != p.suffix.lower():
                raise Denied("unsupported transfer")
            data = p.read_bytes()
            if digest(data) != before.state["digest"]:
                raise Denied("source changed")
            if a.op == "move":
                if os.name != "nt":
                    raise Denied("move needs Windows no-replace rename")
                p.rename(dest)
            else:
                with dest.open("xb") as out:
                    out.write(data)

    def close(self):
        pass
