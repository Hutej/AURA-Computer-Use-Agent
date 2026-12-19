import {useEffect, useLayoutEffect, useRef, useState} from "react"
import {generate} from "@/lib/generation/ui-generation.js"
import "@/lib/generation/ui-generation.css"
import "@/lib/generation/text-image-generation.css"
import {Check, CircleCheck, CircleSlash, CircleX, FolderSearch, FilePlus2, Globe, X} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Logo} from "@/components/Logo"
import {Thinking} from "@/components/Thinking"
import {Disclosure} from "@/components/Disclosure"
import {Composer, type ComposerHandle} from "@/components/Composer"

type Row = Record<string, any>
export type Message =
  | {id: string; kind: "user"; text: string}
  | {id: string; kind: "agent"; runId: string; instruction: string; snapshot?: Row}

export const STATES: Record<string, string> = {
  IDLE: "Ready",
  OBSERVING: "Looking at the current state",
  PLANNING: "Planning the next step",
  VALIDATING: "Checking the action is safe",
  WAITING_FOR_APPROVAL: "Waiting for your approval",
  EXECUTING: "Carrying out the action",
  VERIFYING: "Verifying the result",
  RECOVERING: "Recovering and retrying",
  COMPLETED: "Completed",
  FAILED: "Failed",
  CANCELLED: "Stopped",
}
export const TERMINAL = ["COMPLETED", "FAILED", "CANCELLED"]
let generatedThisLoad = false

const SUGGESTIONS = [
  {icon: FolderSearch, label: "Inspect the workspace", text: "/inspect ."},
  {icon: FilePlus2, label: "Create a verified file", text: "Create a file named note.txt containing exactly Hello and verify its contents."},
  {icon: Globe, label: "Open example.org", text: "example.org"},
]

function failure(detail: Row = {}) {
  return detail.message || [detail.category, detail.reason].filter(Boolean).join(": ") || "The task did not finish."
}

function Approval({live, online, onApprove, onDecline}: {live: Row; online: boolean; onApprove: () => void; onDecline: () => void}) {
  const {action, state} = live.approval
  const facts = Object.entries(action).filter(([k, v]) => v && !(Array.isArray(v) && !v.length) && k !== "checks")
  return <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/80 p-4" role="group" aria-label="Review one action">
    <p className="m-0 mb-2 text-sm font-medium text-amber-950">Review this action before it runs</p>
    <dl className="m-0 grid grid-cols-[88px_1fr] gap-x-3 gap-y-1 text-sm">
      {facts.map(([k, v]) => <div key={k} className="contents">
        <dt className="text-amber-800">{k}</dt>
        <dd className="m-0 break-words font-mono text-[13px] text-slate-800">{String(v)}</dd>
      </div>)}
    </dl>
    {action.adapter === "desktop" && <p className="mb-0 mt-2 text-[13px] text-amber-900">
      For desktop input, return focus to the target window within two seconds of approving.</p>}
    <div className="mt-2"><Disclosure summary="Target state" tone="warn"><pre className="code mt-2">{JSON.stringify(state, null, 2)}</pre></Disclosure></div>
    <div className="mt-3 flex gap-2">
      <Button size="sm" disabled={!online} onClick={onApprove}><Check aria-hidden="true"/>Approve once</Button>
      <Button size="sm" variant="outline" onClick={onDecline}><X aria-hidden="true"/>Decline and stop</Button>
    </div>
  </div>
}

function AgentMessage({m, live, online, act}: {m: Extract<Message, {kind: "agent"}>; live: Row; online: boolean; act: (route: string) => void}) {
  const current = live.id === m.runId
  const view: Row = current ? live : (m.snapshot ?? {state: "CANCELLED"})
  const state: string = view.state ?? "PLANNING"
  const done = TERMINAL.includes(state)
  const steps: string[] = view.plan?.steps ?? view.steps ?? []
  const End = state === "COMPLETED" ? CircleCheck : state === "FAILED" ? CircleX : CircleSlash
  const endColor = state === "COMPLETED" ? "text-emerald-700" : state === "FAILED" ? "text-destructive" : "text-muted-foreground"
  return <div className="msg-in flex items-start gap-3">
    <Logo size={30} className="mt-1 shrink-0 drop-shadow-sm"/>
    <div className="min-w-0 max-w-[85%] rounded-2xl rounded-tl-md bg-white px-4 py-3 shadow-[0_10px_30px_-14px_rgba(2,6,23,.45)]">
      <div className="flex items-center gap-2 text-sm">
        {done
          ? <span className={"inline-flex items-center gap-1.5 font-medium " + endColor}><End className="size-4" aria-hidden="true"/>{STATES[state]}</span>
          : <><Thinking label={STATES[state] ?? state} shimmer={state !== "WAITING_FOR_APPROVAL"} className="font-medium"/>
              <span className="text-xs text-muted-foreground tabular-nums">step {view.step ?? 1}</span></>}
      </div>
      {done && state === "COMPLETED" && <p className="m-0 mt-1.5">{view.answer || "Done."}</p>}
      {done && state !== "COMPLETED" && <p className="m-0 mt-1.5 text-[15px]">{state === "CANCELLED" ? "The task was stopped before it finished." : failure(view.detail)}</p>}
      {!done && view.plan?.objective && <p className="m-0 mt-1 text-sm text-muted-foreground">{view.plan.objective}</p>}
      {current && state === "WAITING_FOR_APPROVAL" && live.approval &&
        <Approval live={live} online={online}
          onApprove={() => act("/approve/" + live.id + "/" + live.approval.id)} onDecline={() => act("/stop/" + live.id)}/>}
      {(steps.length > 0 || view.verification?.length > 0) && <div className="mt-2.5 flex flex-col gap-1.5 border-t border-border pt-2">
        {view.verification?.length > 0 && <span className="flex flex-wrap items-center gap-1.5">
          <span className="text-xs text-muted-foreground">Checks</span>
          {view.verification.map((v: Row, i: number) => <span key={i}
            className={"inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium " + (v.passed ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700")}>
            {v.passed ? <Check className="size-3" aria-hidden="true"/> : <X className="size-3" aria-hidden="true"/>}{v.field}</span>)}
        </span>}
        {steps.length > 0 && <Disclosure summary={`Plan · ${steps.length} steps`}>
          <ol className="m-0 mb-1 mt-1.5 pl-5 text-sm text-slate-700">{steps.map((s, i) => <li key={i} className="py-0.5">{s}</li>)}</ol></Disclosure>}
      </div>}
    </div>
  </div>
}

export function Chat({messages, live, online, busy, resume, intro, onSend, onStop, onAct, onClearResume}: {
  messages: Message[]; live: Row; online: boolean; busy: boolean; resume: string; intro: number
  onSend: (text: string) => Promise<void>; onStop: () => void; onAct: (route: string) => void; onClearResume: () => void
}) {
  const end = useRef<HTMLDivElement>(null)
  const composer = useRef<ComposerHandle>(null)
  const box = useRef<HTMLDivElement>(null)
  const [shown, setShown] = useState(false)
  const empty = messages.length === 0

  // Replay the entrance whenever `intro` changes (mount, reload button).
  useEffect(() => {
    setShown(false)
    const r = requestAnimationFrame(() => requestAnimationFrame(() => setShown(true)))
    return () => cancelAnimationFrame(r)
  }, [intro])

  // transitions.dev UI generation: the chatbox is drawn as a dotted wireframe, then revealed.
  // Plays on every mount, so the header's reload button replays it.
  useLayoutEffect(() => {
    const el = box.current
    if (!el || generatedThisLoad) return // once per page load, not on every tab switch
    generatedThisLoad = true
    let run: ReturnType<typeof generate> | undefined
    let cancelled = false
    el.style.opacity = "0" // hold it until the runtime takes over, so it never flashes in first
    document.fonts.ready.then(() => {
      if (cancelled) return
      el.style.opacity = ""
      run = generate(el, {variant: "ui", mode: "skeleton", duration: 2000, delay: empty ? 220 : 0, keys: 3})
    })
    return () => { cancelled = true; run?.cancel(); el.style.opacity = "" }
  }, [intro])
  useEffect(() => { end.current?.scrollIntoView({block: "end", behavior: "smooth"}) }, [messages.length, live.state, live.step, live.approval?.id])

  const hint = online ? "Enter to send · Shift+Enter for a new line" : "Backend disconnected"
  return <div className={"t-stagger flex h-full min-h-0 flex-col " + (empty ? "justify-center" : "") + (shown ? " is-shown" : "")}>
    {empty
      ? <div className="mx-auto w-full max-w-2xl px-6 pb-8 text-center">
          <h1 className="t-stagger-line m-0 text-[44px] font-semibold leading-[1.08] tracking-[-0.02em] text-white">Tell AURA what to do.</h1>
          <p className="t-stagger-line t-stagger-line--2 mx-auto mb-0 mt-4 max-w-lg text-[17px] leading-relaxed text-blue-100/85">
            It plans each step on this computer, asks before it changes anything, and checks the result.</p>
        </div>
      : <div className="scroll-thin min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-6 pb-6 pt-8">
            {messages.map(m => m.kind === "user"
              ? <div key={m.id} className="msg-in flex justify-end">
                  <div className="max-w-[80%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-[#0a2a8f]/85 px-4 py-2.5 text-white shadow-sm ring-1 ring-white/15 backdrop-blur">{m.text}</div>
                </div>
              : <AgentMessage key={m.id} m={m} live={live} online={online} act={onAct}/>)}
            <div ref={end}/>
          </div>
        </div>}
    <div className={"shrink-0 px-6 " + (empty ? "" : "pb-5 pt-2")}>
      <div ref={box} className="composer-vt mx-auto w-full max-w-2xl">
        {resume && <div className="mb-2 flex items-center gap-2 rounded-xl bg-white/90 px-3 py-1.5 text-sm text-accent-foreground backdrop-blur">
          Resuming a checkpoint: re-enter the original instruction to continue.
          <Button variant="link" size="sm" className="ml-auto h-auto p-0" onClick={onClearResume}>Clear</Button></div>}
        <Composer ref={composer} online={online} busy={busy} hint={hint} onSend={onSend} onStop={onStop} idleGlow={empty}/>
      </div>
    </div>
    {empty && <div className="t-stagger-line t-stagger-line--4 mx-auto mt-6 flex w-full max-w-2xl flex-wrap justify-center gap-3 px-6">
      {SUGGESTIONS.map(s => <button key={s.text} type="button" onClick={() => composer.current?.fill(s.text)}
        className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full border border-white/25 bg-white/10 px-4 text-sm text-white backdrop-blur transition-[background-color,transform] duration-150 hover:-translate-y-px hover:bg-white/20 active:translate-y-0">
        <s.icon className="size-4 opacity-80" aria-hidden="true"/>{s.label}</button>)}
    </div>}
  </div>
}
