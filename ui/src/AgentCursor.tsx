import {useEffect, useRef, useState} from "react"

type Row = Record<string, any>
declare global { interface Window { auraCursor?: (fn: (p: {x: number; y: number}) => void) => () => void } }

const VERB: Record<string, string> = {open: "Opening", click: "Clicking", type: "Typing", key: "Pressing keys",
  observe: "Looking", focus: "Switching window", scroll: "Scrolling", write: "Writing file", navigate: "Browsing"}

/** AURA's own pointer, drawn over the screen at the real pointer's position while a run is active.
 *  The window is click-through; this only shows where the agent is and what it is doing. */
export function AgentCursor() {
  const box = useRef<HTMLDivElement>(null)
  const [label, setLabel] = useState("Working")
  const [ripples, setRipples] = useState<number[]>([])

  useEffect(() => {
    document.documentElement.style.background = "transparent"
    document.body.style.background = "transparent"
    // Position straight onto the transform: 60 updates a second must not re-render React.
    return window.auraCursor?.(p => {
      const el = box.current
      if (!el) return
      el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0)`
      el.style.opacity = "1"
    })
  }, [])

  useEffect(() => {
    let closed = false, timer = 0, seen = ""
    const tick = async () => {
      try {
        const l: Row = await window.aura("/live")
        if (closed) return
        const op = l.plan?.action?.op
        setLabel(VERB[op] ?? (l.state === "PLANNING" ? "Thinking" : "Working"))
        // A new executed click: ripple at the tip. The backend sets `executed` right after the click lands.
        const key = l.executed ? `${l.step}:${l.executed.op}:${l.executed.target}` : ""
        if (key && key !== seen) {
          if (seen && l.executed.op === "click") setRipples(r => [...r.slice(-2), Date.now()])
          seen = key
        }
      } catch { /* backend restarting */ }
      if (!closed) timer = window.setTimeout(tick, 200)
    }
    tick()
    return () => { closed = true; clearTimeout(timer) }
  }, [])

  return <div ref={box} aria-hidden="true" className="agent-cursor pointer-events-none fixed left-0 top-0 opacity-0">
    {ripples.map(id => <span key={id} className="agent-ripple" onAnimationEnd={() => setRipples(r => r.filter(x => x !== id))}/>)}
    <svg width="28" height="30" viewBox="0 0 28 30" className="relative -left-[3px] -top-[2px] drop-shadow-[0_4px_10px_rgba(29,78,216,.45)]">
      <defs><linearGradient id="aura-cursor" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0" stopColor="#3b82f6"/><stop offset="1" stopColor="#1d4ed8"/></linearGradient></defs>
      <path d="M3.5 2.5 L24 13.2 L14.6 15.6 L10.4 25.5 Z" fill="url(#aura-cursor)" stroke="#fff" strokeWidth="2.2" strokeLinejoin="round"/>
    </svg>
    <span className="absolute left-[22px] top-[24px] whitespace-nowrap rounded-full bg-slate-950/90 px-2.5 py-1 text-[11.5px] font-medium leading-none text-white shadow-lg ring-1 ring-white/15">
      <span className="mr-1.5 inline-block size-1.5 -translate-y-px rounded-full bg-sky-400 align-middle"/>AURA · {label}
    </span>
  </div>
}
