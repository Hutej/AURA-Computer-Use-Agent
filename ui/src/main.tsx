import {useState, useEffect, useMemo, useRef} from "react"
import {createRoot} from "react-dom/client"
import {flushSync} from "react-dom"
import {RotateCw} from "lucide-react"
import {Button} from "@/components/ui/button"
import {AppSidebar, PAGES} from "@/components/Sidebar"
import {SidebarInset, SidebarProvider} from "@/components/ui/sidebar"
import {Chat, TERMINAL, type Message} from "./Chat"
import {ActivityPage, ComputerPage, HistoryPage, MemoryPage, SettingsPage, StateChip} from "./Pages"
import {Pill} from "./Pill"
import {AgentCursor} from "./AgentCursor"
import {RainField} from "@/components/RainField"
import "./style.css"

type Row = Record<string, any>
type Thread = {id: string; title: string; created: number; updated: number; messages: Message[]}
declare global {
  interface Window { aura: (route:string, body?:Row)=>Promise<any>; auraWindow: (mode:"pill"|"full")=>Promise<void> }
}
const api = window.aura
const uid = () => Math.random().toString(36).slice(2)
const CHATS = "aura.chats", CURRENT = "aura.chat"

function loadChats(): Thread[] {
  try {
    const saved = localStorage.getItem(CHATS)
    if (saved) return JSON.parse(saved)
    // One-time migration of the single session thread used before chats existed.
    const old = JSON.parse(sessionStorage.getItem("aura.thread") || "[]") as Message[]
    const first = old.find(m => m.kind === "user") as Extract<Message,{kind:"user"}> | undefined
    return first ? [{id: uid(), title: first.text.slice(0, 60), created: Date.now(), updated: Date.now(), messages: old}] : []
  } catch { return [] }
}
const titleOf = (text: string) => { const t = text.replace(/\s+/g, " ").trim(); return t.length > 48 ? t.slice(0, 47) + "…" : t }

function App() {
  const [tab,show] = useState("Agent")
  const [live,set] = useState<Row>({})
  const [data,display] = useState<Row>({})
  const [selected,select] = useState("")
  const [resume,restore] = useState("")
  const [error,report] = useState("")
  const [online,connect] = useState(false)
  const [chats,setChats] = useState<Thread[]>(loadChats)
  const [current,setCurrent] = useState(() => localStorage.getItem(CURRENT) ?? "")

  useEffect(()=>{ localStorage.setItem(CHATS, JSON.stringify(chats)) },[chats])
  useEffect(()=>{ localStorage.setItem(CURRENT, current) },[current])

  useEffect(()=>{
    let closed=false
    let timer:number
    async function refresh(){
      try {
        const l=await api("/live")
        const d:Row={}
        if(tab==="History") d.runs=await api("/history")
        if(tab==="Activity" && l.id) d.steps=await api("/steps/"+l.id)
        if(tab==="History" && selected) d.steps=await api("/steps/"+selected)
        if(tab==="Computer" && l.screen) d.image=await api("/screen")
        if(tab==="Settings") d.settings=await api("/settings")
        if(tab==="AIMC"){
          d.memory=await api("/memory")
          if(selected) d.versions=await api("/versions/"+selected)
        }
        if(!closed){set(l);display(d);connect(true)}
      } catch { if(!closed) connect(false) }
      if(!closed) timer=window.setTimeout(refresh,850)
    }
    refresh()
    return ()=>{closed=true;clearTimeout(timer)}
  },[tab,selected])

  // Freeze the final state of a finished run into its chat message, in whichever chat holds it.
  useEffect(()=>{
    if(!live.id || !TERMINAL.includes(live.state)) return
    const snap = {state:live.state,answer:live.answer,detail:live.detail,steps:live.plan?.steps,verification:live.verification,step:live.step}
    setChats(cs=>cs.some(c=>c.messages.some(m=>m.kind==="agent" && m.runId===live.id && !m.snapshot))
      ? cs.map(c=>({...c, messages:c.messages.map(m=>m.kind==="agent" && m.runId===live.id && !m.snapshot ? {...m,snapshot:snap} : m)}))
      : cs)
  },[live.id,live.state])

  async function send(route:string,body?:Row){
    report("")
    try{ await api(route,body) }
    catch(e){report(String(e))}
  }
  const thread = chats.find(c=>c.id===current)
  const messages = thread?.messages ?? []

  async function submit(instruction:string){
    report("")
    try{
      const r=await api("/run",{instruction,resume:resume||null})
      restore("")
      const added:Message[] = [{id:uid(),kind:"user",text:instruction},{id:uid(),kind:"agent",runId:r.id,instruction}]
      const add = () => {
        const now = Date.now()
        if(thread){
          setChats(cs=>cs.map(c=>c.id===thread.id ? {...c, updated:now, messages:[...c.messages,...added]} : c))
        } else {
          const id = uid()
          setChats(cs=>[{id, title:titleOf(instruction), created:now, updated:now, messages:added}, ...cs])
          setCurrent(id)
        }
      }
      // First message of a chat: the composer glides from the centre to the bottom.
      const vt = (document as any).startViewTransition
      if(messages.length===0 && vt && !matchMedia("(prefers-reduced-motion: reduce)").matches)
        vt.call(document, ()=>flushSync(add))
      else add()
    }catch(e){ report(String(e)); throw e }
  }
  function go(t:string,id=""){show(t);select(id);display({})}
  const busy = online && !["IDLE","COMPLETED","FAILED","CANCELLED"].includes(live.state)
  const waiting = live.state==="WAITING_FOR_APPROVAL" && !!live.approval
  const summaries = useMemo(()=>[...chats].sort((a,b)=>b.updated-a.updated).map(c=>({
    id:c.id, title:c.title, updated:c.updated,
    running: busy && c.messages.some(m=>m.kind==="agent" && m.runId===live.id),
  })),[chats,busy,live.id])
  // While a run is active (and not waiting on the user), hand the screen to AURA: the control center
  // hides behind the floating pill and comes back when the run ends or needs a decision.
  const mode = useRef<"pill"|"full">("full")
  useEffect(()=>{
    const next = online && busy && !waiting ? "pill" : "full"
    if(next !== mode.current){ mode.current = next; void window.auraWindow?.(next) }
  },[online,busy,waiting])
  const title = tab==="Agent" ? (thread?.title ?? "New chat") : PAGES.find(p=>p.id===tab)?.label ?? tab

  return <SidebarProvider defaultOpen={false} className="ground h-svh overflow-hidden">
    <RainField deep={tab==="Agent"}/>
    <AppSidebar tab={tab} go={t=>go(t)} online={online} waiting={waiting}
      chats={summaries} current={current} busy={busy}
      openChat={id=>{setCurrent(id);go("Agent")}}
      newChat={()=>{setCurrent("");restore("");go("Agent")}}
      deleteChat={id=>{setChats(cs=>cs.filter(c=>c.id!==id)); if(id===current) setCurrent("")}}/>
    <SidebarInset className="h-full min-h-0">
      <header className="flex h-16 shrink-0 items-center gap-2 px-6">
        <span className="mr-auto min-w-0 truncate text-sm font-semibold text-white [text-shadow:0_1px_2px_rgba(16,24,51,.45)]">{title}</span>
        {online ? <StateChip state={live.state}/> : <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-700">Backend disconnected</span>}
        {busy && tab!=="Agent" && <Button size="sm" variant="outline" className="rounded-full" onClick={()=>send("/stop/"+live.id)}>Stop</Button>}
        <Button size="icon" variant="ghost" aria-label="Reload interface" title="Reload interface"
          className="size-9 rounded-full bg-[var(--storm)]/35 text-white hover:bg-[var(--storm)]/55 hover:text-white" onClick={()=>window.location.reload()}><RotateCw aria-hidden="true"/></Button>
      </header>
      {error && <p role="alert" className="mx-6 mb-2 mt-0 rounded-xl bg-red-50 px-4 py-2 text-sm text-red-700">{error}</p>}
      {waiting && tab!=="Agent" && <div className="mx-6 mb-2 flex items-center gap-3 rounded-xl bg-amber-50 px-4 py-2 text-sm text-amber-950">
        AURA is waiting for your approval.<Button size="sm" className="ml-auto" onClick={()=>go("Agent")}>Review</Button></div>}
      <div className="min-h-0 flex-1">
        {tab==="Agent" && <Chat key={current || "draft"} messages={messages} live={live} online={online} busy={busy} resume={resume} intro={0}
            onSend={submit} onStop={()=>send("/stop/"+live.id)} onAct={r=>void send(r)} onClearResume={()=>restore("")}/>}
        {tab==="Computer" && <ComputerPage live={live} image={data.image}/>}
        {tab==="Activity" && <ActivityPage live={live} steps={data.steps}/>}
        {tab==="AIMC" && <MemoryPage memory={data.memory} versions={data.versions} selected={selected} select={select}/>}
        {tab==="History" && <HistoryPage runs={data.runs} steps={data.steps} selected={selected} select={select} busy={busy}
            resume={id=>{restore(id);go("Agent")}}/>}
        {tab==="Settings" && <SettingsPage s={data.settings}/>}
      </div>
    </SidebarInset>
  </SidebarProvider>
}
const query = new URLSearchParams(location.search)
createRoot(document.getElementById("root")!).render(query.has("pill") ? <Pill/> : query.has("cursor") ? <AgentCursor/> : <App/>)
