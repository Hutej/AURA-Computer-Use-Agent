import {forwardRef, useEffect, useImperativeHandle, useRef, useState} from "react"
import {ArrowUp, Square} from "lucide-react"
import {Button} from "@/components/ui/button"

export type ComposerHandle = {focus: () => void; fill: (text: string) => void}

const PAD_X = 16 // must match the textarea's horizontal padding (px-4)

/** Per-word streak under the first line of the sent text (the dissolve's glow layer). */
function streaks(text: string, el: HTMLTextAreaElement) {
  const ctx = document.createElement("canvas").getContext("2d")
  if (!ctx) return ""
  const cs = getComputedStyle(el)
  ctx.font = cs.font
  const w = el.clientWidth || 600
  const lineH = parseFloat(cs.lineHeight) || 24
  const top = parseFloat(cs.paddingTop) || 10
  const y = (((top + lineH) / (el.clientHeight || lineH + top * 2)) * 100).toFixed(1)
  const layers: string[] = []
  let x = 0
  for (const seg of text.split("\n")[0].split(/(\s+)/)) {
    const segW = ctx.measureText(seg).width
    if (x + segW > w - PAD_X * 2) break
    if (seg.trim()) {
      const cx = PAD_X + x + segW / 2
      const hw = Math.max(segW * 0.45, 8) * 1.5
      for (const [dx, rwm, rh, a] of [[0, .8, 7, .22], [hw * .45, .55, 8, .18], [-hw * .4, .65, 6, .16], [hw * .15, .9, 5, .14]]) {
        layers.push(`radial-gradient(ellipse ${Math.max(hw * rwm, 2).toFixed(1)}px ${rh}px at ${(((cx + dx) / w) * 100).toFixed(2)}% ${y}%, rgba(35,94,221,${a * 1.6}), transparent)`)
      }
    }
    x += segW
  }
  return layers.join(", ")
}

export const Composer = forwardRef<ComposerHandle, {
  online: boolean; busy: boolean; onSend: (text: string) => Promise<void>; onStop: () => void; hint?: string
}>(function Composer({online, busy, onSend, onStop, hint}, ref) {
  const [text, setText] = useState("")
  const [clearing, setClearing] = useState<{text: string; glow: string} | null>(null)
  const box = useRef<HTMLTextAreaElement>(null)
  const timer = useRef<number>(0)

  useImperativeHandle(ref, () => ({
    focus: () => box.current?.focus(),
    fill: (t: string) => { setText(t); requestAnimationFrame(() => box.current?.focus()) },
  }))

  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = "auto"
    el.style.height = Math.min(el.scrollHeight, 168) + "px"
  }, [text])
  useEffect(() => () => clearTimeout(timer.current), [])

  const can = online && !busy && text.trim().length > 0
  const placeholder = busy ? "AURA is working on a task…" : "Ask AURA to do something…"

  async function submit() {
    if (!can || !box.current) return
    const value = text
    setClearing({text: value, glow: streaks(value, box.current)})
    setText("")
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setClearing(null), 1050)
    try { await onSend(value) } catch { setClearing(null); setText(value) }
  }

  return <div className="chat-input rounded-[22px]">
    <div className="composer-body flex items-end gap-1 pr-2">
      <div className={"t-clear min-w-0 flex-1 overflow-hidden rounded-[22px]" + (clearing ? " is-clearing" : "")}>
        <textarea ref={box} rows={1} value={text} aria-label="Task for AURA" title={hint} aria-description={hint} placeholder={placeholder}
          className="block max-h-[168px] min-h-[52px] w-full resize-none rounded-[22px] border-0 bg-transparent px-4 py-3.5 text-[15px] leading-6 text-[var(--answer-ink)] caret-[var(--rain-umbrella)] outline-none placeholder:text-[var(--composer-muted)]"
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit() } }}/>
        {clearing && <>
          <div className="t-clear-mirror left-0 right-0 top-0 whitespace-pre-wrap break-words px-4 pt-3.5 text-[15px] leading-6 text-[var(--answer-ink)]" aria-hidden="true">{clearing.text}</div>
          <div className="t-clear-placeholder left-0 right-0 top-0 truncate px-4 pt-3.5 text-[15px] leading-6 text-[var(--composer-muted)]" aria-hidden="true">{placeholder}</div>
          <div className="t-clear-glow" style={{background: clearing.glow}} aria-hidden="true"/>
        </>}
      </div>
      <div className="flex h-[52px] shrink-0 items-center">
        {busy
          ? <Button size="sm" variant="outline" className="rounded-full border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-100 hover:text-rose-900" onClick={onStop}>
              <Square className="size-3 fill-current" aria-hidden="true"/>Stop</Button>
          : <Button size="icon" aria-label="Send" disabled={!can} onClick={() => void submit()}
              className="size-9 rounded-full bg-[#235edd] text-white hover:bg-[#1649bb] disabled:bg-[#e3ecff] disabled:text-[#4c679c] disabled:opacity-100">
              <ArrowUp aria-hidden="true"/></Button>}
      </div>
    </div>
  </div>
})
