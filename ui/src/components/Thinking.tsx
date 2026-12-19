import {useEffect, useRef, useState} from "react"

/**
 * Thinking states (transitions.dev): the status line shimmers while a state holds,
 * then swaps to the next one with a short rise-and-blur. The label is driven by the
 * agent's real state, so it changes only when AURA moves on.
 */
export function Thinking({label, shimmer = true, className}: {label: string; shimmer?: boolean; className?: string}) {
  const [lines, setLines] = useState([{key: 0, text: label, phase: "live" as "live" | "enter" | "exit"}])
  const shown = useRef(label)
  const keyRef = useRef(0)

  useEffect(() => {
    if (label === shown.current) return
    shown.current = label
    const key = ++keyRef.current
    // Outgoing copy exits while the incoming copy starts below; both animate together.
    setLines(ls => [...ls.filter(l => l.phase !== "exit").map(l => ({...l, phase: "exit" as const})), {key, text: label, phase: "enter"}])
    const release = window.setTimeout(() => {
      setLines(ls => ls.map(l => l.key === key ? {...l, phase: "live"} : l))
    }, 50)
    const cleanup = window.setTimeout(() => setLines(ls => ls.filter(l => l.phase !== "exit")), 220)
    return () => { clearTimeout(release); clearTimeout(cleanup) }
  }, [label])

  const longest = lines.reduce((a, l) => l.text.length > a.length ? l.text : a, "")
  return <span className={"t-think " + (className ?? "")} data-shimmer={shimmer} role="status" aria-live="polite">
    <span className="t-think-sizer" aria-hidden="true">{longest}</span>
    {lines.map(l => <span key={l.key} data-text={l.text}
      className={"t-think-text" + (l.phase === "exit" ? " is-exit" : l.phase === "enter" ? " is-enter-start" : "")}
      aria-hidden={l.phase === "exit" || undefined}>{l.text}</span>)}
  </span>
}
