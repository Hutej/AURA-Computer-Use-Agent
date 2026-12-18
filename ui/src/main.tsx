import {useState, useEffect} from "react"
import {createRoot} from "react-dom/client"
import "./style.css"

type Row = Record<string, any>
declare global {
  interface Window { aura: (route:string, body?:Row)=>Promise<any> }
}
const api = window.aura
const tabs = ["Agent","Computer","Activity","AIMC","History","Settings"]
const time = (at:number) => at ? new Date(at*1000).toLocaleString() : "—"
function Data({value}:{value:any}) {
  return <pre>{JSON.stringify(value,null,2)}</pre>
}

function App() {
  const [tab,show] = useState("Agent")
  const [instruction,edit] = useState("")
  const [live,set] = useState<Row>({})
  const [data,display] = useState<Row>({})
  const [selected,select] = useState("")
  const [resume,restore] = useState("")
  const [error,report] = useState("")
  const [online,connect] = useState(false)

  useEffect(()=>{
    let closed=false
    let timer:number
    async function refresh(){
      try {
        const l=await api("/live")
        const d:Row={}
        if(tab==="History" || tab==="Agent") d.runs=await api("/history")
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
  async function send(route:string,body?:Row){
    report("")
    try{ await api(route,body); restore("") }
    catch(e){report(String(e))}
  }
  function go(t:string,id=""){show(t);select(id);display({})}
  const busy = online && !["IDLE","COMPLETED","FAILED","CANCELLED"].includes(live.state)
  const pending=live.approval
  const history = data.runs?.map((r:Row)=><div className="row" key={r.id}>
    <button className="link" onClick={()=>go("History",r.id)}>{time(r.started)} · {r.id.slice(0,8)}</button>
    <small>{r.state}</small>
    {r.state!=="COMPLETED" && !busy && <button onClick={()=>{restore(r.id);go("Agent")}}>Resume</button>}
  </div>)
  return <main>
    <aside><h1>◈ AURA</h1><p>Computer agent</p>
      {tabs.map(t=><button key={t} className={tab===t?"active":""} onClick={()=>go(t)}>{t}</button>)}
    </aside>
    <section><header><h2>{tab}</h2><small>{online?live.state:"Backend disconnected"}</small>
      {busy && <button className="stop" onClick={()=>send("/stop/"+live.id)}>Stop</button>}</header>
    {error && <p role="alert">{error}</p>}
    {pending && <article className="approve"><h3>Review one action</h3>
      <p>Check the destination, content and side effects. For desktop input, return focus to the target within two seconds of approval.</p>
      <Data value={pending.action}/><details><summary>Target state</summary><Data value={pending.state}/></details>
      <button disabled={!online} className="primary" onClick={()=>send("/approve/"+live.id+"/"+pending.id)}>Approve once</button>
      <button onClick={()=>send("/stop/"+live.id)}>Decline and stop</button></article>}
    {tab==="Agent" && <>
      <article><h3>{resume?"Re-enter the original instruction":"What should AURA do?"}</h3>
        <textarea value={instruction} onChange={e=>edit(e.target.value)} placeholder="Describe a task and how to verify it…"/>
        <button className="primary" disabled={!online||busy||!instruction.trim()}
          onClick={()=>send("/run",{instruction,resume:resume||null})}>{resume?"Continue":"Run task"}</button>
        {resume && <button onClick={()=>restore("")}>Clear checkpoint</button>}
      </article>
      {live.id && <article><small>Step {live.step} · {live.id}</small>
        <h3>{live.instruction}</h3><p>{live.answer}</p>
        <ol>{live.plan?.steps.map((s:string,i:number)=><li key={i}>{s}</li>)}</ol>
        <Data value={live.detail}/></article>}
      <article><h3>Recent executions</h3>{history?.slice(0,6)}</article></>}
    {tab==="Computer" && <>
      {data.image && <img src={data.image} alt="Last approved capture"/>}
      <article><h3>Step {live.step} · {live.observation?.state.app||live.observation?.adapter}</h3>
        <Data value={{planned:live.plan?.action,executed:live.executed,verification:live.verification}}/></article>
      <article><h3>Latest observation</h3><Data value={live.observation}/></article></>}
    {tab==="Activity" && <article><h3>{live.plan?.objective}</h3><Data value={live.goals}/></article>}
    {tab==="History" && <article>{history}
      <Data value={data.runs?.find((r:Row)=>r.id===selected)}/></article>}
    {data.steps?.map((s:Row)=><article key={s.id}><small>{time(s.at)} · {s.state}</small><Data value={s.detail}/></article>)}
    {tab==="AIMC" && <>
      <article><h3>Versioned beliefs</h3>
      {data.memory?.beliefs.map((b:Row)=><div key={b.id} className="row">
        <button className="link" onClick={()=>select(b.id)}>{b.attribute} · {b.id.slice(0,12)}</button>
        <span>v{b.version} · {b.hits} stable · {b.misses} changed</span></div>)}</article>
      {selected && <article><h3>Evidence and versions</h3><Data value={data.versions}/></article>}
      <article><h3>Consistency decisions</h3>
      {data.memory?.decisions.map((d:Row)=><details key={d.id}><summary>{time(d.at)} · {d.decision} · {d.score.toFixed(3)}</summary>
        <Data value={d}/></details>)}</article></>}
    {tab==="Settings" && <article><h3>Local configuration</h3>
      <p>Edit .env and restart the backend to change permissions or limits.</p><Data value={data.settings}/></article>}
    </section>
  </main>
}
createRoot(document.getElementById("root")!).render(<App/>)
