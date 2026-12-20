import type {ReactNode} from "react"
import {
  AppWindow, ArrowRight, Check, CircleAlert, Clock, Cpu, Database, FileText, Folder, Gauge, Globe,
  History as HistoryIcon, Image as ImageIcon, KeyRound, Monitor, RotateCcw, ShieldCheck, Target, X,
} from "lucide-react"
import {Button} from "@/components/ui/button"
import {Disclosure} from "@/components/Disclosure"
import {STATES, TERMINAL} from "./Chat"

type Row = Record<string, any>
const time = (at?: number) => at ? new Date(at * 1000).toLocaleString() : "—"
const clock = (at?: number) => at ? new Date(at * 1000).toLocaleTimeString() : "—"
const ago = (at?: number) => {
  if (!at) return "—"
  const s = Math.max(0, Date.now() / 1000 - at)
  return s < 60 ? `${Math.round(s)}s ago` : s < 3600 ? `${Math.round(s / 60)}m ago` : s < 86400 ? `${Math.round(s / 3600)}h ago` : `${Math.round(s / 86400)}d ago`
}
const duration = (a?: number, b?: number) => {
  if (!a || !b) return "—"
  const s = b - a
  return s < 60 ? `${s.toFixed(1)} s` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`
}

/* ---------- shared building blocks ---------- */
export function Page({title, lead, children}: {title: string; lead: string; children: ReactNode}) {
  return <div className="scroll-thin h-full overflow-y-auto">
    {/* pt-16 starts the title below the cloud's dithered edge, on white. */}
    <div className="mx-auto w-full max-w-5xl px-8 pb-10 pt-16">
      <h1 className="m-0 text-[30px] font-bold tracking-[-0.025em] text-[var(--rain-ink)]">{title}</h1>
      <p className="mb-6 mt-1 max-w-2xl text-[15px] text-[#4a5270]">{lead}</p>
      <div className="flex flex-col gap-4">{children}</div>
    </div>
  </div>
}
function Section({icon: Icon, title, aside, children}: {icon: typeof Monitor; title: string; aside?: ReactNode; children: ReactNode}) {
  return <section className="panel p-5">
    <header className="mb-3 flex items-center gap-2.5">
      <span className="grid size-8 place-items-center rounded-lg bg-secondary text-primary"><Icon className="size-4" aria-hidden="true"/></span>
      <h2 className="m-0 mr-auto text-[15px] font-semibold">{title}</h2>{aside}
    </header>{children}
  </section>
}
function Empty({icon: Icon, title, children}: {icon: typeof Monitor; title: string; children?: ReactNode}) {
  return <div className="flex flex-col items-center rounded-xl border border-dashed border-border bg-muted/50 px-6 py-10 text-center">
    <Icon className="size-6 text-slate-400" aria-hidden="true"/>
    <p className="m-0 mt-3 font-medium">{title}</p>
    {children && <p className="m-0 mt-1 max-w-md text-sm text-muted-foreground">{children}</p>}
  </div>
}
function KV({rows}: {rows: [string, ReactNode][]}) {
  return <dl className="m-0 grid grid-cols-[160px_1fr] gap-x-4 gap-y-2 text-sm">
    {rows.map(([k, v]) => <div key={k} className="contents"><dt className="text-muted-foreground">{k}</dt><dd className="m-0 min-w-0 break-words">{v}</dd></div>)}
  </dl>
}
function Chip({children, tone = "neutral"}: {children: ReactNode; tone?: "neutral" | "good" | "bad" | "info" | "warn"}) {
  const c = {neutral: "bg-muted text-slate-700", good: "bg-emerald-50 text-emerald-800", bad: "bg-red-50 text-red-700", info: "bg-secondary text-secondary-foreground", warn: "bg-amber-50 text-amber-900"}[tone]
  return <span className={"inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium " + c}>{children}</span>
}
export function StateChip({state}: {state?: string}) {
  const s = state ?? "IDLE"
  const tone = s === "COMPLETED" ? "good" : s === "FAILED" ? "bad" : s === "WAITING_FOR_APPROVAL" ? "warn" : TERMINAL.includes(s) || s === "IDLE" ? "neutral" : "info"
  return <Chip tone={tone}>{STATES[s] ?? s}</Chip>
}
function Checks({results}: {results?: Row[]}) {
  if (!results?.length) return <span className="text-muted-foreground">—</span>
  return <span className="flex flex-wrap gap-1.5">{results.map((v, i) =>
    <Chip key={i} tone={v.passed ? "good" : "bad"}>{v.passed ? <Check className="size-3" aria-hidden="true"/> : <X className="size-3" aria-hidden="true"/>}{v.adapter} · {v.field}</Chip>)}</span>
}
function Action({a}: {a?: Row}) {
  if (!a) return <span className="text-muted-foreground">—</span>
  return <span className="inline-flex flex-wrap items-center gap-1.5">
    <Chip tone="info">{a.adapter} · {a.op}</Chip>
    {[a.path, a.target, a.value].filter(Boolean).map((v: string, i: number) => <code key={i} className="mono rounded bg-muted px-1.5 py-0.5">{String(v).slice(0, 120)}</code>)}
  </span>
}

/* ---------- Computer: what AURA currently sees ---------- */
function Observation({o}: {o: Row}) {
  const s: Row = o.state ?? {}
  if (o.adapter === "files") return <div className="flex flex-col gap-4">
    <KV rows={[
      ["Path", <code className="mono">{s.path || "(workspace root)"}</code>],
      ["Exists", s.exists ? <Chip tone="good">yes</Chip> : <Chip tone="bad">no</Chip>],
      ["Kind", s.directory ? "Folder" : s.exists ? "File" : "—"],
      ...(s.size !== undefined ? [["Size", `${s.size.toLocaleString()} bytes`] as [string, ReactNode]] : []),
    ]}/>
    {s.entries && <div><p className="m-0 mb-2 text-sm font-medium">Contents · {s.entries.length}</p>
      {s.entries.length ? <ul className="m-0 grid list-none grid-cols-2 gap-1.5 p-0 sm:grid-cols-3">{s.entries.map((e: string) =>
        <li key={e} className="flex items-center gap-2 rounded-lg bg-muted px-2.5 py-1.5 text-sm"><FileText className="size-3.5 shrink-0 text-slate-400" aria-hidden="true"/><span className="truncate">{e}</span></li>)}</ul>
        : <p className="m-0 text-sm text-muted-foreground">The folder is empty.</p>}</div>}
    {s.text !== undefined && <div><p className="m-0 mb-2 text-sm font-medium">Text</p><pre className="code">{s.text || "(empty file)"}</pre></div>}
  </div>
  if (o.adapter === "browser") return <div className="flex flex-col gap-4">
    <KV rows={[["Title", s.title || "—"], ["Address", <code className="mono">{s.url}</code>], ["Open tabs", String(s.tabs?.length ?? 1)], ["Interactive elements", String(s.elements?.length ?? 0)]]}/>
    {s.text && <Disclosure summary="Visible page text"><pre className="code mt-2">{s.text}</pre></Disclosure>}
  </div>
  return <div className="flex flex-col gap-4">
    <KV rows={[["Active window", s.title ? `${s.title} · ${s.app}` : "No allowed window has focus"], ["Allowed windows", String(s.windows?.length ?? 0)]]}/>
    {s.windows?.length > 0 && <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{s.windows.map((w: Row) =>
      <li key={w.id} className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm"><AppWindow className="size-4 text-slate-400" aria-hidden="true"/>
        <span className="truncate">{w.title || "(untitled)"}</span><span className="ml-auto text-xs text-muted-foreground">{w.app}</span></li>)}</ul>}
    {s.elements?.length > 0 && <Disclosure summary={`Controls in the active window · ${s.elements.length}`}>
      <div className="mt-2 max-h-72 overflow-auto rounded-lg border border-border"><table className="w-full text-left text-sm">
        <thead className="bg-muted text-xs text-muted-foreground"><tr><th className="px-3 py-2 font-medium">Role</th><th className="px-3 py-2 font-medium">Name</th><th className="px-3 py-2 font-medium">Value</th></tr></thead>
        <tbody>{s.elements.slice(0, 80).map((e: Row) => <tr key={e.id} className="border-t border-border"><td className="px-3 py-1.5">{e.role}</td><td className="px-3 py-1.5">{e.name || "—"}</td><td className="px-3 py-1.5">{e.value || "—"}</td></tr>)}</tbody>
      </table></div></Disclosure>}
  </div>
}
export function ComputerPage({live, image}: {live: Row; image?: string}) {
  const o = live.observation
  const Icon = o?.adapter === "browser" ? Globe : o?.adapter === "desktop" ? Monitor : Folder
  return <Page title="Computer" lead="What AURA last saw, what it planned to do next, and whether the result checked out.">
    {!o ? <section className="panel p-5"><Empty icon={Monitor} title="Nothing observed yet">Run a task from Agent and AURA's latest view of the computer appears here.</Empty></section> : <>
      <Section icon={Target} title="Current step" aside={<StateChip state={live.state}/>}>
        <KV rows={[["Planned action", <Action a={live.plan?.action}/>], ["Last executed", <Action a={live.executed}/>], ["Checks", <Checks results={live.verification}/>]]}/>
      </Section>
      <Section icon={Icon} title={`Latest observation · ${o.adapter}`} aside={<span className="text-xs text-muted-foreground">{ago(o.at)}</span>}><Observation o={o}/></Section>
      <Section icon={ImageIcon} title="Screen capture">
        {image ? <img src={image} alt="Last approved screen capture" className="w-full rounded-xl border border-border"/>
          : <Empty icon={ImageIcon} title="No capture">Captures appear when ALLOW_SCREEN=1 and an approved step takes a screenshot.</Empty>}
      </Section></>}
  </Page>
}

/* ---------- Activity: the live run as a timeline ---------- */
function summary(e: Row): {title: string; body?: ReactNode; tone?: "bad" | "good"} {
  const d: Row = e.detail ?? {}
  const label = STATES[e.state] ?? e.state
  if (d.category || d.message) return {title: label, body: <span className="text-red-700">{failure(d)}</span>, tone: "bad"}
  if (d.verification) return {title: d.verification.length ? "Checked the result" : label, body: d.verification.length ? <Checks results={d.verification}/> : undefined, tone: d.verification.every((v: Row) => v.passed) && d.verification.length ? "good" : undefined}
  if (d.dispatch) return {title: `Dispatched ${d.dispatch}`}
  if (d.observation) return {title: `Observed ${d.adapter}`, body: d.memory?.length ? <span className="flex flex-wrap gap-1.5">{d.memory.map((m: string[], i: number) => <Chip key={i} tone="info">{m[0]} → {m[1]}</Chip>)}</span> : undefined}
  if (d.op) return {title: `${label}: ${d.adapter} · ${d.op}`}
  if (d.verified !== undefined) return {title: `Completed · ${d.verified} goal${d.verified === 1 ? "" : "s"} verified`, tone: "good"}
  if (d.final) return {title: "Final verification"}
  return {title: label}
}
function failure(d: Row) { return d.message || [d.category, d.reason].filter(Boolean).join(": ") }
export function Timeline({steps}: {steps?: Row[]}) {
  if (!steps) return <p className="m-0 text-sm text-muted-foreground">Loading…</p>
  if (!steps.length) return <Empty icon={Clock} title="No steps recorded"/>
  const ordered = [...steps].sort((a, b) => a.id - b.id)
  return <ol className="m-0 list-none p-0">{ordered.map((e, i) => {
    const s = summary(e)
    return <li key={e.id} className="relative flex gap-3 pb-3 pl-1">
      {i < ordered.length - 1 && <span className="absolute left-[9px] top-5 h-full w-px bg-border" aria-hidden="true"/>}
      <span className={"relative mt-1.5 size-[11px] shrink-0 rounded-full ring-4 ring-white " + (s.tone === "bad" ? "bg-red-500" : s.tone === "good" ? "bg-emerald-500" : "bg-primary/70")} aria-hidden="true"/>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline gap-2"><span className="text-sm font-medium">{s.title}</span><span className="ml-auto shrink-0 text-xs tabular-nums text-muted-foreground">{clock(e.at)}</span></div>
        {s.body && <div className="mt-1 text-sm">{s.body}</div>}
      </div>
    </li>
  })}</ol>
}
export function ActivityPage({live, steps}: {live: Row; steps?: Row[]}) {
  return <Page title="Activity" lead="Every state change of the current run, with the goals AURA has to prove before it can finish.">
    {!live.id ? <section className="panel p-5"><Empty icon={Clock} title="No run yet">Start a task from Agent to follow it step by step.</Empty></section> : <>
      <Section icon={Target} title="Goals to prove" aside={<StateChip state={live.state}/>}>
        <p className="m-0 mb-3 text-sm text-muted-foreground">“{live.instruction}”</p>
        {live.goals?.length ? <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{live.goals.map((g: Row, i: number) =>
          <li key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
            <Chip tone="info">{g.adapter} · {g.field}</Chip>{g.path && <code className="mono">{g.path}</code>}
            {g.expected && <><ArrowRight className="size-3.5 text-slate-400" aria-hidden="true"/><code className="mono truncate">{String(g.expected).slice(0, 80)}</code></>}</li>)}</ul>
          : <p className="m-0 text-sm text-muted-foreground">The planner has not set goals yet.</p>}
      </Section>
      <Section icon={Clock} title={`Timeline · step ${live.step ?? 0}`}><Timeline steps={steps}/></Section></>}
  </Page>
}

/* ---------- AIMC: versioned beliefs and consistency decisions ---------- */
const DECISION_TONE: Record<string, "good" | "bad" | "info" | "warn" | "neutral"> = {
  USE_MEMORY: "good", CONFIRM: "good", VERIFY_MEMORY: "info", UPDATE_MEMORY: "warn", CONFLICT: "bad", REJECT: "bad",
}
export function MemoryPage({memory, versions, selected, select}: {memory?: Row; versions?: Row; selected: string; select: (id: string) => void}) {
  const beliefs: Row[] = memory?.beliefs ?? []
  const decisions: Row[] = memory?.decisions ?? []
  return <Page title="Adaptive memory" lead="What AURA believes about the computer, how stable each belief has been, and every decision about whether to trust it.">
    <Section icon={Database} title={`Beliefs · ${beliefs.length}`}>
      {!beliefs.length ? <Empty icon={Database} title="No beliefs yet">AURA records a belief the first time it observes a file, window or page.</Empty> :
        <div className="overflow-hidden rounded-xl border border-border"><table className="w-full text-left text-sm">
          <thead className="bg-muted text-xs text-muted-foreground"><tr><th className="px-3 py-2 font-medium">Subject</th><th className="px-3 py-2 font-medium">Version</th><th className="px-3 py-2 font-medium">Stability</th><th className="px-3 py-2"/></tr></thead>
          <tbody>{beliefs.map(b => {
            const total = (b.hits ?? 0) + (b.misses ?? 0)
            const pct = total ? Math.round(((b.hits ?? 0) / total) * 100) : 0
            return <tr key={b.id} className={"border-t border-border " + (selected === b.id ? "bg-accent/60" : "")}>
              <td className="px-3 py-2"><span className="font-medium">{b.attribute}</span> <span className="mono text-muted-foreground">{b.id.slice(0, 10)}</span></td>
              <td className="px-3 py-2 tabular-nums">v{b.version}</td>
              <td className="px-3 py-2"><div className="flex items-center gap-2"><div className="h-1.5 w-24 overflow-hidden rounded-full bg-muted"><div className="h-full rounded-full bg-primary" style={{width: pct + "%"}}/></div>
                <span className="text-xs tabular-nums text-muted-foreground">{total ? `${b.hits ?? 0} stable · ${b.misses ?? 0} changed` : "not re-checked yet"}</span></div></td>
              <td className="px-3 py-2 text-right"><Button size="sm" variant={selected === b.id ? "secondary" : "ghost"} onClick={() => select(selected === b.id ? "" : b.id)}>{selected === b.id ? "Hide" : "Evidence"}</Button></td>
            </tr>})}</tbody>
        </table></div>}
    </Section>
    {selected && <Section icon={ShieldCheck} title="Versions and evidence">
      {!versions ? <p className="m-0 text-sm text-muted-foreground">Loading…</p> : <div className="grid gap-4 md:grid-cols-2">
        <div><p className="m-0 mb-2 text-sm font-medium">Versions</p><ul className="m-0 flex list-none flex-col gap-1.5 p-0">{(versions.versions ?? []).map((v: Row) =>
          <li key={v.id} className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm"><span className="font-medium tabular-nums">v{v.number}</span>
            <Chip tone={v.valid ? "good" : "bad"}>{v.valid ? "valid" : "invalid"}</Chip><span className="ml-auto text-xs text-muted-foreground">risk {Number(v.risk).toFixed(2)} · half-life {v.half_life}s</span></li>)}</ul></div>
        <div><p className="m-0 mb-2 text-sm font-medium">Evidence</p><ul className="m-0 flex list-none flex-col gap-1.5 p-0">{(versions.evidence ?? []).map((p: Row) =>
          <li key={p.id} className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm"><span>{p.source}</span>
            <span className="ml-auto text-xs text-muted-foreground">{p.age_seconds}s old · confidence {Number(p.confidence ?? 0).toFixed(2)}</span></li>)}</ul></div>
      </div>}
    </Section>}
    <Section icon={Gauge} title={`Consistency decisions · ${decisions.length}`}>
      {!decisions.length ? <Empty icon={Gauge} title="No decisions yet"/> :
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">{decisions.slice(0, 40).map(d =>
          <li key={d.id} className="flex flex-wrap items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
            <Chip tone={DECISION_TONE[d.decision] ?? "neutral"}>{d.decision}</Chip>
            <span className="text-slate-700">{d.reason}</span>
            <span className="ml-auto text-xs tabular-nums text-muted-foreground">score {Number(d.score).toFixed(3)} · {clock(d.at)}</span></li>)}</ul>}
    </Section>
  </Page>
}

/* ---------- History: past runs ---------- */
export function HistoryPage({runs, steps, selected, select, busy, resume}: {
  runs?: Row[]; steps?: Row[]; selected: string; select: (id: string) => void; busy: boolean; resume: (id: string) => void
}) {
  const run = runs?.find(r => r.id === selected)
  return <Page title="Runs" lead="Every run AURA has made on this machine. Open one to replay its steps, or resume an unfinished run.">
    <Section icon={HistoryIcon} title={`Runs · ${runs?.length ?? 0}`}>
      {!runs ? <p className="m-0 text-sm text-muted-foreground">Loading…</p> : !runs.length ? <Empty icon={HistoryIcon} title="No runs yet"/> :
        <ul className="m-0 flex list-none flex-col gap-1 p-0">{runs.map(r =>
          <li key={r.id}><div className={"flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors " + (selected === r.id ? "bg-accent" : "hover:bg-muted")}>
            <button type="button" className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 text-left" onClick={() => select(selected === r.id ? "" : r.id)}>
              <StateChip state={r.state}/><span className="tabular-nums">{time(r.started)}</span>
              <span className="mono text-muted-foreground">{r.id.slice(0, 8)}</span>
              <span className="ml-auto text-xs tabular-nums text-muted-foreground">{duration(r.started, r.ended)}</span></button>
            {r.state !== "COMPLETED" && !busy && <Button size="sm" variant="outline" onClick={() => resume(r.id)}><RotateCcw aria-hidden="true"/>Resume</Button>}
          </div></li>)}</ul>}
    </Section>
    {run && <Section icon={Clock} title="Steps of the selected run" aside={<span className="mono text-xs text-muted-foreground">{run.id}</span>}><Timeline steps={steps}/></Section>}
  </Page>
}

/* ---------- Settings: the backend's configuration, read only ---------- */
function Flag({on}: {on?: boolean}) { return on ? <Chip tone="good">on</Chip> : <Chip>off</Chip> }
export function SettingsPage({s}: {s?: Row}) {
  if (!s) return <Page title="Settings" lead="Loading the backend configuration…"><section className="panel p-5"><p className="m-0 text-sm text-muted-foreground">Loading…</p></section></Page>
  const list = (xs?: string[]) => xs?.length ? <span className="flex flex-wrap gap-1.5">{xs.map(x => <Chip key={x}>{x}</Chip>)}</span> : <span className="text-muted-foreground">none</span>
  return <Page title="Configuration" lead="Read from .env when the backend starts. Edit .env and restart the backend to change any of these.">
    <Section icon={Cpu} title="Model"><KV rows={[["Provider", s.provider], ["Model", s.model ? <code className="mono">{s.model}</code> : <span className="text-red-700">not set</span>], ["Host", s.modelHost]]}/></Section>
    <Section icon={KeyRound} title="Permissions"><KV rows={[
      ["Workspace folder", <code className="mono">{s.root}</code>], ["Desktop apps", list(s.apps)], ["Web hosts", list(s.hosts)],
      ["Screenshots", <Flag on={s.screenshots}/>], ["OCR", <Flag on={s.ocr}/>], ["Visible Chrome", <Flag on={s.openInChrome}/>], ["Headless browser", <Flag on={s.headless}/>],
    ]}/></Section>
    <Section icon={ShieldCheck} title="What each adapter may do">
      <KV rows={Object.entries(s.capabilities ?? {}).map(([k, v]) => [k, list(String(v).split(" "))] as [string, ReactNode])}/>
    </Section>
    <Section icon={Gauge} title="Limits and memory"><KV rows={[
      ["Steps per run", String(s.steps)], ["Time per run", `${s.seconds} s`], ["Retries", String(s.retries)],
      ...Object.entries(s.halfLives ?? {}).map(([k, v]) => [`Memory half-life · ${k}`, `${v} s`] as [string, ReactNode]),
    ]}/></Section>
    {!s.model && <p className="m-0 flex items-center gap-2 text-sm text-white"><CircleAlert className="size-4" aria-hidden="true"/>Set LLM_MODEL in .env for free-form tasks.</p>}
  </Page>
}
