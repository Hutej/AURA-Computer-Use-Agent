import type React from "react"
import {useEffect, useRef, useState} from "react"
import {createPortal} from "react-dom"
import {Activity, Database, History, MessageSquare, Monitor, Settings2, SlidersHorizontal, SquarePen, Trash2} from "lucide-react"
import {Logo} from "@/components/Logo"
import {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupContent, SidebarGroupLabel, SidebarHeader, SidebarMenu,
  SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar,
} from "@/components/ui/sidebar"

/** The pages that live behind the Settings menu. The chat itself is the "Agent" page. */
export const PAGES = [
  {id: "Computer", label: "Computer", icon: Monitor, hint: "What AURA sees now"},
  {id: "Activity", label: "Activity", icon: Activity, hint: "The current run, step by step"},
  {id: "AIMC", label: "Memory", icon: Database, hint: "Beliefs and consistency decisions"},
  {id: "History", label: "Runs", icon: History, hint: "Every run on this machine"},
  {id: "Settings", label: "Configuration", icon: SlidersHorizontal, hint: "Model, permissions, limits"},
] as const

export type ChatSummary = {id: string; title: string; updated: number; running: boolean}

const ago = (t: number) => {
  const s = (Date.now() - t) / 1000
  return s < 60 ? "now" : s < 3600 ? `${Math.floor(s / 60)}m` : s < 86400 ? `${Math.floor(s / 3600)}h` : `${Math.floor(s / 86400)}d`
}

/** Settings: an origin-aware dropdown (transitions.dev "Menu dropdown") holding the data pages. */
function SettingsMenu({tab, go, online}: {tab: string; go: (t: string) => void; online: boolean}) {
  const {state: rail} = useSidebar()
  const collapsed = rail === "collapsed"
  const [state, setState] = useState<"closed" | "open" | "closing">("closed")
  const [pos, setPos] = useState<React.CSSProperties>({})
  const root = useRef<HTMLDivElement>(null)
  const menu = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const open = state === "open"
  const inPage = PAGES.some(p => p.id === tab)

  // Fixed position from the trigger, so the sidebar's own overflow never cuts the menu.
  function place() {
    const r = trigger.current?.getBoundingClientRect()
    if (!r) return
    setPos(collapsed ? {left: r.right + 14, bottom: window.innerHeight - r.bottom, width: 264}
      : {left: r.left, bottom: window.innerHeight - r.top + 8, width: Math.max(r.width, 232)})
  }
  function close() {
    if (state !== "open") return
    setState("closing")
    window.setTimeout(() => setState(s => s === "closing" ? "closed" : s), 150)
  }
  useEffect(() => {
    if (!open) return
    first.current?.focus()
    const onDown = (e: PointerEvent) => { const t = e.target as Node; if (!root.current?.contains(t) && !menu.current?.contains(t)) close() }
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close() }
    window.addEventListener("pointerdown", onDown)
    window.addEventListener("keydown", onKey)
    return () => { window.removeEventListener("pointerdown", onDown); window.removeEventListener("keydown", onKey) }
  })
  useEffect(() => { if (open) close() }, [collapsed]) // eslint-disable-line react-hooks/exhaustive-deps

  // Portalled: the glass panel's backdrop-filter would otherwise become the containing block for `fixed`.
  return <div ref={root}>
    {createPortal(<div ref={menu} role="menu" aria-label="Settings" data-origin="bottom-left" data-sidebar-keep style={pos}
      className={"t-dropdown panel fixed z-50 p-1.5" + (open ? " is-open" : state === "closing" ? " is-closing" : "")}>
      {PAGES.map((p, i) => <button key={p.id} ref={i === 0 ? first : undefined} type="button" role="menuitem" tabIndex={open ? 0 : -1}
        onClick={() => { go(p.id); close() }}
        className={"group/item flex w-full cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors " + (tab === p.id ? "bg-secondary text-primary" : "text-slate-700 hover:bg-muted")}>
        <p.icon className="size-4 shrink-0 transition-transform duration-150 group-hover/item:translate-x-0.5" aria-hidden="true"/>
        <span className="min-w-0"><span className="block text-sm font-medium">{p.label}</span><span className="block truncate text-xs text-muted-foreground">{p.hint}</span></span>
      </button>)}
      <p className="m-0 mt-1 flex items-center gap-2 border-t border-border px-2.5 pb-1 pt-2 text-xs text-muted-foreground">
        <span className={"size-2 rounded-full " + (online ? "bg-emerald-500" : "bg-red-500")} aria-hidden="true"/>{online ? "Backend connected" : "Backend disconnected"}</p>
    </div>, document.body)}
    <SidebarMenu><SidebarMenuItem>
      <SidebarMenuButton ref={trigger} isActive={open || inPage} tooltip="Settings" aria-haspopup="menu" aria-expanded={open}
        onClick={() => { if (open) close(); else { place(); setState("open") } }}>
        <Settings2 aria-hidden="true"/><span>Settings</span>
      </SidebarMenuButton>
      {!online && <SidebarMenuBadge><span className="size-2 rounded-full bg-red-500" aria-label="Backend disconnected"/></SidebarMenuBadge>}
    </SidebarMenuItem></SidebarMenu>
  </div>
}

export function AppSidebar({tab, go, online, waiting, chats, current, openChat, newChat, deleteChat, busy}: {
  tab: string; go: (t: string) => void; online: boolean; waiting: boolean
  chats: ChatSummary[]; current: string; openChat: (id: string) => void; newChat: () => void; deleteChat: (id: string) => void; busy: boolean
}) {
  return <Sidebar collapsible="icon" variant="floating" hoverExpand>
    <SidebarHeader className="pt-3">
      <div className="flex items-center gap-2.5 px-0.5">
        <Logo size={34} className="shrink-0"/>
        <div className="min-w-0 flex-1 whitespace-nowrap leading-tight transition-opacity duration-200 group-data-[collapsible=icon]:opacity-0">
          <p className="m-0 text-[16px] font-semibold tracking-wide">AURA</p>
          <p className="m-0 text-xs text-muted-foreground">Computer agent</p>
        </div>
      </div>
      <SidebarMenu className="mt-3">
        <SidebarMenuItem>
          <SidebarMenuButton variant="outline" tooltip="New chat" onClick={newChat} disabled={busy} title={busy ? "Wait for the current task to finish" : undefined}>
            <SquarePen aria-hidden="true"/><span>New chat</span>
          </SidebarMenuButton>
        </SidebarMenuItem>
      </SidebarMenu>
    </SidebarHeader>

    <SidebarContent>
      <SidebarGroup>
        <SidebarGroupLabel>Chats</SidebarGroupLabel>
        <SidebarGroupContent>
          {chats.length === 0
            ? <p className="m-0 px-2 text-sm text-muted-foreground group-data-[collapsible=icon]:hidden">Your conversations with AURA appear here.</p>
            : <SidebarMenu>{chats.map(c => {
                const active = tab === "Agent" && c.id === current
                return <SidebarMenuItem key={c.id}>
                  <SidebarMenuButton isActive={active} tooltip={c.title} onClick={() => openChat(c.id)} aria-current={active ? "page" : undefined}>
                    {c.running
                      ? <span className={"ml-1 mr-1 size-2 shrink-0 rounded-full " + (waiting && c.id === current ? "bg-amber-500" : "bg-primary")} aria-label="Running"/>
                      : <MessageSquare aria-hidden="true"/>}
                    <span>{c.title}</span>
                  </SidebarMenuButton>
                  {c.running ? <SidebarMenuBadge>live</SidebarMenuBadge> : <>
                    <SidebarMenuBadge>{ago(c.updated)}</SidebarMenuBadge>
                    <SidebarMenuAction showOnHover onClick={() => deleteChat(c.id)} aria-label={`Delete chat: ${c.title}`}>
                      <Trash2 aria-hidden="true"/></SidebarMenuAction>
                  </>}
                </SidebarMenuItem>
              })}</SidebarMenu>}
        </SidebarGroupContent>
      </SidebarGroup>
    </SidebarContent>

    <SidebarFooter className="pb-3"><SettingsMenu tab={tab} go={go} online={online}/></SidebarFooter>
  </Sidebar>
}
