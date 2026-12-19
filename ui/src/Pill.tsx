import {useEffect, useState} from "react"
import {Maximize2, Square} from "lucide-react"
import {Logo} from "@/components/Logo"
import {Thinking} from "@/components/Thinking"
import {STATES} from "./Chat"

type Row = Record<string, any>

/** The floating control shown while AURA works on the desktop: what it is doing, Stop, and a way back. */
export function Pill() {
  const [live, setLive] = useState<Row>({})
  useEffect(() => {
    document.documentElement.style.background = "transparent"
    document.body.style.background = "transparent"
    let closed = false, timer = 0
    const tick = async () => {
      try { const l = await window.aura("/live"); if (!closed) setLive(l) } catch { /* backend restarting */ }
      if (!closed) timer = window.setTimeout(tick, 500)
    }
    tick()
    return () => { closed = true; clearTimeout(timer) }
  }, [])
  const label = live.executed && live.state === "EXECUTING" ? `${STATES.EXECUTING}: ${live.executed.op}` : STATES[live.state] ?? "Working"
  // Flush with the top of the screen: square top corners, rounded bottom, so it reads as a notch.
  return <div className="notch-in flex h-screen items-start justify-center px-1.5 pb-1.5 [-webkit-app-region:drag]">
    <div className="flex h-full w-full items-center gap-3 rounded-b-[24px] bg-slate-950 pl-3 pr-2.5 text-white shadow-[0_10px_28px_-10px_rgba(2,6,23,.8)] ring-1 ring-white/10 [clip-path:inset(0_-40px_-40px_-40px)]">
      <Logo size={32} className="shrink-0"/>
      <div className="min-w-0 flex-1 leading-tight">
        <Thinking label={label} className="text-[13px] font-medium [--think-base:#cbd5e1] [--think-highlight:#ffffff]"/>
        <p className="m-0 truncate text-[11px] text-slate-400">{live.instruction ?? "AURA is working"}</p>
      </div>
      <button type="button" aria-label="Open AURA" title="Open AURA" onClick={() => window.auraWindow("full")}
        className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-slate-300 transition-colors hover:bg-white/10 hover:text-white [-webkit-app-region:no-drag]">
        <Maximize2 className="size-4" aria-hidden="true"/></button>
      <button type="button" onClick={() => live.id && window.aura("/stop/" + live.id)}
        className="inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white px-3.5 text-sm font-medium text-slate-900 transition-[background-color,transform] hover:bg-slate-100 active:translate-y-px [-webkit-app-region:no-drag]">
        <Square className="size-3 fill-current" aria-hidden="true"/>Stop</button>
    </div>
  </div>
}
