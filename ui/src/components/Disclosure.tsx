import {useId, useState, type ReactNode} from "react"
import {ChevronRight} from "lucide-react"

/** Caret disclosure: chevron rotates, body opens with a grid-rows height transition. */
export function Disclosure({summary, children, defaultOpen = false, tone = "muted"}:
  {summary: ReactNode; children: ReactNode; defaultOpen?: boolean; tone?: "muted" | "warn"}) {
  const [open, setOpen] = useState(defaultOpen)
  const id = useId()
  const color = tone === "warn" ? "text-amber-900 hover:text-amber-950" : "text-muted-foreground hover:text-foreground"
  return <div>
    <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(o => !o)}
      className={"-ml-1 inline-flex cursor-pointer items-center gap-1 rounded-md px-1 py-0.5 text-[13px] font-medium transition-colors " + color}>
      <ChevronRight className="caret size-3.5" data-open={open} aria-hidden="true"/>{summary}
    </button>
    <div id={id} className="disclosure-body" data-open={open}><div>{children}</div></div>
  </div>
}
