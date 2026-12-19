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
  return <div className="flex h-screen items-center justify-center p-1.5 [-webkit-app-region:drag]">
    <div className="flex h-full w-full items-center gap-3 rounded-full bg-slate-950/92 pl-2.5 pr-2 text-white shadow-[0_12px_32px_-8px_rgba(2,6,23,.7)] ring-1 ring-white/10">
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
