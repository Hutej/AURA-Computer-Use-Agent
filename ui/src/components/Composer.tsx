import {forwardRef, useEffect, useImperativeHandle, useRef, useState} from "react"
import {BorderBeam} from "border-beam"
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
        layers.push(`radial-gradient(ellipse ${Math.max(hw * rwm, 2).toFixed(1)}px ${rh}px at ${(((cx + dx) / w) * 100).toFixed(2)}% ${y}%, rgba(29,99,237,${a}), transparent)`)
      }
    }
    x += segW
  }
  return layers.join(", ")
}

export const Composer = forwardRef<ComposerHandle, {
  online: boolean; busy: boolean; onSend: (text: string) => Promise<void>; onStop: () => void; hint?: string
  /** Keep the beam running while idle (the empty start screen). */
  idleGlow?: boolean
}>(function Composer({online, busy, onSend, onStop, hint, idleGlow}, ref) {
  const [text, setText] = useState("")
  const [focused, setFocused] = useState(false)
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
  const placeholder = busy ? "AURA is working on a task…" : "Tell AURA what to do on this computer…"

  async function submit() {
    if (!can || !box.current) return
    const value = text
    setClearing({text: value, glow: streaks(value, box.current)})
    setText("")
    clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setClearing(null), 1050)
    try { await onSend(value) } catch { setClearing(null); setText(value) }
  }

  return <div className="w-full">
    <BorderBeam size="md" colorVariant="colorful" theme="light" strength={busy ? 1 : 0.7} brightness={1.6}
      active={busy || focused || !!idleGlow} duration={busy ? 2.2 : 3.2}>
      <div className="rounded-[22px] bg-white shadow-[0_24px_60px_-20px_rgba(2,6,23,.55),0_2px_6px_rgba(2,6,23,.12)]">
        <div className={"t-clear rounded-[22px]" + (clearing ? " is-clearing" : "")}>
          <textarea ref={box} rows={1} value={text} aria-label="Task for AURA" placeholder={placeholder}
            className="block max-h-[168px] min-h-[52px] w-full resize-none rounded-[22px] border-0 bg-transparent px-4 pb-1 pt-3.5 text-[15px] leading-6 text-foreground outline-none placeholder:text-slate-400"
            onFocus={() => setFocused(true)} onBlur={() => setFocused(false)}
            onChange={e => setText(e.target.value)}
            onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit() } }}/>
          {clearing && <>
            <div className="t-clear-mirror left-0 right-0 top-0 whitespace-pre-wrap break-words px-4 pt-3.5 text-[15px] leading-6 text-foreground" aria-hidden="true">{clearing.text}</div>
            <div className="t-clear-placeholder left-0 right-0 top-0 truncate px-4 pt-3.5 text-[15px] leading-6 text-slate-400" aria-hidden="true">{placeholder}</div>
            <div className="t-clear-glow" style={{background: clearing.glow}} aria-hidden="true"/>
          </>}
        </div>
        <div className="flex items-center justify-between gap-3 px-3 pb-3 pt-1">
          <span className="pl-1 text-xs text-slate-400">{hint}</span>
          {busy
            ? <Button size="sm" variant="outline" className="rounded-full" onClick={onStop}><Square className="size-3 fill-current" aria-hidden="true"/>Stop</Button>
            : <Button size="icon" aria-label="Send" disabled={!can} className="size-9 rounded-full" onClick={() => void submit()}>
                <ArrowUp aria-hidden="true"/></Button>}
        </div>
      </div>
    </BorderBeam>
  </div>
})
