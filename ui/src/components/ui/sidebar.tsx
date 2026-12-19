// shadcn/ui sidebar (the structure you supplied), typed and mapped onto AURA's tokens:
// collapsible to an icon rail, hover rail to toggle, tooltips while collapsed, Ctrl+B.
import * as React from "react"
import {Slot} from "@radix-ui/react-slot"
import {cva, type VariantProps} from "class-variance-authority"
import {PanelLeftIcon} from "lucide-react"
import {useIsMobile} from "@/hooks/use-mobile"
import {Button} from "@/components/ui/button"
import {Input} from "@/components/ui/input"
import {Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle} from "@/components/ui/sheet"
import {Skeleton} from "@/components/ui/skeleton"
import {Tooltip, TooltipContent, TooltipProvider, TooltipTrigger} from "@/components/ui/tooltip"
import {cn} from "@/lib/utils"

const SIDEBAR_COOKIE_NAME = "sidebar_state"
const SIDEBAR_COOKIE_MAX_AGE = 60 * 60 * 24 * 7
const SIDEBAR_WIDTH = "16rem"
const SIDEBAR_WIDTH_MOBILE = "18rem"
const SIDEBAR_WIDTH_ICON = "3.25rem"
const SIDEBAR_KEYBOARD_SHORTCUT = "b"

type SidebarContextProps = {
  state: "expanded" | "collapsed"; open: boolean; setOpen: (open: boolean | ((o: boolean) => boolean)) => void
  openMobile: boolean; setOpenMobile: React.Dispatch<React.SetStateAction<boolean>>; isMobile: boolean; toggleSidebar: () => void
}
const SidebarContext = React.createContext<SidebarContextProps | null>(null)

function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) throw new Error("useSidebar must be used within a SidebarProvider.")
  return context
}

function SidebarProvider({defaultOpen = true, open: openProp, onOpenChange: setOpenProp, className, style, children, ...props}:
  React.ComponentProps<"div"> & {defaultOpen?: boolean; open?: boolean; onOpenChange?: (open: boolean) => void}) {
  const isMobile = useIsMobile()
  const [openMobile, setOpenMobile] = React.useState(false)
  const [_open, _setOpen] = React.useState(defaultOpen)
  const open = openProp ?? _open
  const setOpen = React.useCallback((value: boolean | ((o: boolean) => boolean)) => {
    const openState = typeof value === "function" ? value(open) : value
    if (setOpenProp) setOpenProp(openState)
    else _setOpen(openState)
    document.cookie = `${SIDEBAR_COOKIE_NAME}=${openState}; path=/; max-age=${SIDEBAR_COOKIE_MAX_AGE}`
  }, [setOpenProp, open])
  const toggleSidebar = React.useCallback(() => isMobile ? setOpenMobile(o => !o) : setOpen(o => !o), [isMobile, setOpen])

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() === SIDEBAR_KEYBOARD_SHORTCUT && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        toggleSidebar()
      }
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [toggleSidebar])

  const state = open ? "expanded" : "collapsed"
  const contextValue = React.useMemo<SidebarContextProps>(() => ({state, open, setOpen, isMobile, openMobile, setOpenMobile, toggleSidebar}),
    [state, open, setOpen, isMobile, openMobile, toggleSidebar])

  return <SidebarContext.Provider value={contextValue}>
    <TooltipProvider delayDuration={0}>
      <div data-slot="sidebar-wrapper"
        style={{"--sidebar-width": SIDEBAR_WIDTH, "--sidebar-width-icon": SIDEBAR_WIDTH_ICON, ...style} as React.CSSProperties}
        className={cn("group/sidebar-wrapper flex min-h-svh w-full", className)} {...props}>
        {children}
      </div>
    </TooltipProvider>
  </SidebarContext.Provider>
}

function Sidebar({side = "left", variant = "sidebar", collapsible = "offcanvas", hoverExpand = false, className, children, ...props}:
  React.ComponentProps<"div"> & {side?: "left" | "right"; variant?: "sidebar" | "floating" | "inset"; collapsible?: "offcanvas" | "icon" | "none"
    /** Always an icon rail; expands over the content while the pointer (or focus) is inside it. */
    hoverExpand?: boolean}) {
  const {isMobile, state, openMobile, setOpenMobile, setOpen} = useSidebar()
  const box = React.useRef<HTMLDivElement>(null)
  const over = React.useRef(false)
  const timer = React.useRef(0)
  // Inside = the sidebar, or a popup it owns (marked data-sidebar-keep and portalled to <body>).
  const keep = (el: EventTarget | null) => el instanceof Element && (!!box.current?.contains(el) || !!el.closest("[data-sidebar-keep]"))
  React.useEffect(() => {
    if (!hoverExpand || isMobile) return
    const set = (inside: boolean) => {
      if (inside === over.current) return
      over.current = inside
      clearTimeout(timer.current)
      if (inside) setOpen(true)
      // A short grace period so brushing past the edge doesn't snap it shut.
      else timer.current = window.setTimeout(() => setOpen(false), 140)
    }
    // Position, not pointerenter/leave: those flap while the panel's width animates under a still pointer.
    const move = (e: PointerEvent) => {
      const r = box.current?.getBoundingClientRect()
      set(keep(e.target) || (!!r && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom))
    }
    const out = (e: PointerEvent) => { if (!e.relatedTarget) set(false) } // left the window
    window.addEventListener("pointermove", move)
    document.addEventListener("pointerout", out)
    return () => { window.removeEventListener("pointermove", move); document.removeEventListener("pointerout", out) }
  }, [hoverExpand, isMobile, setOpen])
  const hover = hoverExpand ? {
    ref: box,
    onFocusCapture: () => { clearTimeout(timer.current); setOpen(true) },
    onBlurCapture: (e: React.FocusEvent) => { if (!keep(e.relatedTarget) && !over.current) setOpen(false) },
  } : {}

  if (collapsible === "none") {
    return <div data-slot="sidebar" className={cn("flex h-full w-(--sidebar-width) flex-col bg-white text-foreground", className)} {...props}>{children}</div>
  }
  if (isMobile) {
    return <Sheet open={openMobile} onOpenChange={setOpenMobile}>
      <SheetContent data-sidebar="sidebar" data-slot="sidebar" data-mobile="true" side={side}
        className="w-(--sidebar-width) p-0 text-foreground" style={{"--sidebar-width": SIDEBAR_WIDTH_MOBILE} as React.CSSProperties}>
        <SheetHeader className="sr-only"><SheetTitle>Sidebar</SheetTitle><SheetDescription>Displays the mobile sidebar.</SheetDescription></SheetHeader>
        <div className="flex h-full w-full flex-col">{children}</div>
      </SheetContent>
    </Sheet>
  }
  return <div className="group peer hidden text-foreground md:block" data-state={state}
    data-collapsible={state === "collapsed" ? collapsible : ""} data-variant={variant} data-side={side} data-slot="sidebar">
    {/* Reserves the sidebar's width in the layout on desktop. */}
    <div data-slot="sidebar-gap" className={cn(
      "sidebar-motion relative w-(--sidebar-width) bg-transparent transition-[width]",
      "group-data-[collapsible=offcanvas]:w-0 group-data-[side=right]:rotate-180",
      variant === "floating" || variant === "inset"
        ? "group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4)))]"
        : "group-data-[collapsible=icon]:w-(--sidebar-width-icon)",
      // Hover mode reserves only the rail, so expanding overlays the page instead of pushing it.
      hoverExpand && "w-[calc(var(--sidebar-width-icon)+(--spacing(4)))]!")}/>
    <div data-slot="sidebar-container" className={cn(
      "sidebar-motion fixed inset-y-0 z-10 hidden h-svh w-(--sidebar-width) transition-[left,right,width] md:flex",
      side === "left" ? "left-0 group-data-[collapsible=offcanvas]:left-[calc(var(--sidebar-width)*-1)]"
        : "right-0 group-data-[collapsible=offcanvas]:right-[calc(var(--sidebar-width)*-1)]",
      variant === "floating" || variant === "inset"
        ? "p-2 group-data-[collapsible=icon]:w-[calc(var(--sidebar-width-icon)+(--spacing(4))+2px)]"
        : "border-border group-data-[collapsible=icon]:w-(--sidebar-width-icon) group-data-[side=left]:border-r group-data-[side=right]:border-l",
      hoverExpand && "z-30",
      className)} {...hover} {...props}>
      <div data-sidebar="sidebar" data-slot="sidebar-inner"
        className="glass-panel flex h-full w-full flex-col group-data-[variant=floating]:rounded-[22px]">
        {children}
      </div>
    </div>
  </div>
}

function SidebarTrigger({className, onClick, ...props}: React.ComponentProps<typeof Button>) {
  const {toggleSidebar, state} = useSidebar()
  return <Button data-sidebar="trigger" data-slot="sidebar-trigger" variant="ghost" size="icon" className={cn("size-8", className)}
    aria-label={state === "expanded" ? "Collapse sidebar" : "Expand sidebar"}
    onClick={event => { onClick?.(event); toggleSidebar() }} {...props}>
    <PanelLeftIcon/>
  </Button>
}

/** The thin edge beside the sidebar: hover it to see the handle, click it to collapse or expand. */
function SidebarRail({className, ...props}: React.ComponentProps<"button">) {
  const {toggleSidebar} = useSidebar()
  return <button data-sidebar="rail" data-slot="sidebar-rail" aria-label="Toggle Sidebar" tabIndex={-1} onClick={toggleSidebar} title="Toggle sidebar (Ctrl+B)"
    className={cn(
      "absolute inset-y-4 z-20 hidden w-4 -translate-x-1/2 transition-all ease-linear group-data-[side=left]:-right-4 group-data-[side=right]:left-0 sm:flex",
      "after:absolute after:inset-y-0 after:left-1/2 after:w-[3px] after:rounded-full after:bg-transparent after:transition-colors hover:after:bg-white/70",
      "in-data-[side=left]:cursor-w-resize in-data-[side=right]:cursor-e-resize",
      "[[data-side=left][data-state=collapsed]_&]:cursor-e-resize [[data-side=right][data-state=collapsed]_&]:cursor-w-resize",
      "group-data-[collapsible=offcanvas]:translate-x-0 group-data-[collapsible=offcanvas]:after:left-full",
      "[[data-side=left][data-collapsible=offcanvas]_&]:-right-2 [[data-side=right][data-collapsible=offcanvas]_&]:-left-2",
      className)} {...props}/>
}

function SidebarInset({className, ...props}: React.ComponentProps<"main">) {
  return <main data-slot="sidebar-inset" className={cn("relative flex w-full min-w-0 flex-1 flex-col", className)} {...props}/>
}

function SidebarInput({className, ...props}: React.ComponentProps<typeof Input>) {
  return <Input data-slot="sidebar-input" data-sidebar="input" className={cn("h-8 w-full shadow-none", className)} {...props}/>
}

function SidebarHeader({className, ...props}: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-header" data-sidebar="header" className={cn("flex flex-col gap-2 p-2", className)} {...props}/>
}

function SidebarFooter({className, ...props}: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-footer" data-sidebar="footer" className={cn("flex flex-col gap-2 p-2", className)} {...props}/>
}

function SidebarContent({className, ...props}: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-content" data-sidebar="content"
    className={cn("scroll-thin flex min-h-0 flex-1 flex-col overflow-auto group-data-[collapsible=icon]:overflow-hidden", className)} {...props}/>
}

function SidebarGroup({className, ...props}: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-group" data-sidebar="group" className={cn("relative flex w-full min-w-0 flex-col p-2", className)} {...props}/>
}

function SidebarGroupLabel({className, asChild = false, ...props}: React.ComponentProps<"div"> & {asChild?: boolean}) {
  const Comp = asChild ? Slot : "div"
  return <Comp data-slot="sidebar-group-label" data-sidebar="group-label" className={cn(
    "sidebar-motion flex h-8 shrink-0 items-center rounded-[10px] px-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted-foreground outline-hidden transition-[margin,opacity] [&>svg]:size-4 [&>svg]:shrink-0",
    "group-data-[collapsible=icon]:-mt-8 group-data-[collapsible=icon]:opacity-0", className)} {...props}/>
}

function SidebarGroupAction({className, asChild = false, ...props}: React.ComponentProps<"button"> & {asChild?: boolean}) {
  const Comp = asChild ? Slot : "button"
  return <Comp data-slot="sidebar-group-action" data-sidebar="group-action" className={cn(
    "absolute right-3 top-3.5 flex aspect-square w-5 items-center justify-center rounded-md p-0 outline-hidden transition-transform hover:bg-muted [&>svg]:size-4 [&>svg]:shrink-0",
    "after:absolute after:-inset-2 md:after:hidden group-data-[collapsible=icon]:hidden", className)} {...props}/>
}

function SidebarGroupContent({className, ...props}: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-group-content" data-sidebar="group-content" className={cn("w-full text-sm", className)} {...props}/>
}

function SidebarMenu({className, ...props}: React.ComponentProps<"ul">) {
  return <ul data-slot="sidebar-menu" data-sidebar="menu" className={cn("m-0 flex w-full min-w-0 list-none flex-col gap-0.5 p-0", className)} {...props}/>
}

function SidebarMenuItem({className, ...props}: React.ComponentProps<"li">) {
  return <li data-slot="sidebar-menu-item" data-sidebar="menu-item" className={cn("group/menu-item relative", className)} {...props}/>
}

// Hover reaction: the row tints, its icon nudges right; the active row is blue.
const sidebarMenuButtonVariants = cva(
  "peer/menu-button flex w-full cursor-pointer items-center gap-2.5 overflow-hidden rounded-[10px] p-2 text-left text-sm text-slate-700 outline-hidden " +
  "transition-[width,height,padding,background-color,color] duration-150 hover:bg-white/75 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring " +
  "[&>svg]:transition-transform [&>svg]:duration-150 hover:[&>svg]:translate-x-0.5 " +
  "data-[active=true]:bg-secondary data-[active=true]:font-medium data-[active=true]:text-primary " +
  "disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 " +
  "group-has-data-[sidebar=menu-action]/menu-item:pr-8 group-data-[collapsible=icon]:size-9! group-data-[collapsible=icon]:p-2.5! " +
  "[&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0",
  {
    variants: {
      variant: {default: "", outline: "border border-white/70 bg-white/80 shadow-xs hover:bg-white"},
      size: {default: "h-9 text-sm", sm: "h-7 text-xs", lg: "h-12 text-sm group-data-[collapsible=icon]:p-0!"},
    },
    defaultVariants: {variant: "default", size: "default"},
  }
)

function SidebarMenuButton({asChild = false, isActive = false, variant = "default", size = "default", tooltip, className, ...props}:
  React.ComponentProps<"button"> & {asChild?: boolean; isActive?: boolean; tooltip?: string | React.ComponentProps<typeof TooltipContent>}
  & VariantProps<typeof sidebarMenuButtonVariants>) {
  const Comp = asChild ? Slot : "button"
  const {isMobile, state} = useSidebar()
  const button = <Comp data-slot="sidebar-menu-button" data-sidebar="menu-button" data-size={size} data-active={isActive}
    className={cn(sidebarMenuButtonVariants({variant, size}), className)} {...props}/>
  if (!tooltip) return button
  const content = typeof tooltip === "string" ? {children: tooltip} : tooltip
  return <Tooltip>
    <TooltipTrigger asChild>{button}</TooltipTrigger>
    <TooltipContent side="right" align="center" hidden={state !== "collapsed" || isMobile} {...content}/>
  </Tooltip>
}

function SidebarMenuAction({className, asChild = false, showOnHover = false, ...props}:
  React.ComponentProps<"button"> & {asChild?: boolean; showOnHover?: boolean}) {
  const Comp = asChild ? Slot : "button"
  return <Comp data-slot="sidebar-menu-action" data-sidebar="menu-action" className={cn(
    "absolute right-1 top-1.5 flex aspect-square w-6 cursor-pointer items-center justify-center rounded-md p-0 text-slate-400 outline-hidden transition-[opacity,color,background-color] hover:bg-white hover:text-red-600 focus-visible:ring-2 [&>svg]:size-3.5 [&>svg]:shrink-0",
    "after:absolute after:-inset-2 md:after:hidden",
    "peer-data-[size=sm]/menu-button:top-1 peer-data-[size=default]/menu-button:top-1.5 peer-data-[size=lg]/menu-button:top-3",
    "group-data-[collapsible=icon]:hidden",
    showOnHover && "md:opacity-0 group-focus-within/menu-item:opacity-100 group-hover/menu-item:opacity-100 data-[state=open]:opacity-100",
    className)} {...props}/>
}

function SidebarMenuBadge({className, ...props}: React.ComponentProps<"div">) {
  return <div data-slot="sidebar-menu-badge" data-sidebar="menu-badge" className={cn(
    "pointer-events-none absolute right-2 flex h-5 min-w-5 select-none items-center justify-center rounded-md px-1 text-[11px] tabular-nums text-muted-foreground",
    "peer-data-[size=sm]/menu-button:top-1 peer-data-[size=default]/menu-button:top-2 peer-data-[size=lg]/menu-button:top-3.5",
    "group-hover/menu-item:opacity-0 group-data-[collapsible=icon]:hidden", className)} {...props}/>
}

function SidebarMenuSkeleton({className, showIcon = false, ...props}: React.ComponentProps<"div"> & {showIcon?: boolean}) {
  const width = React.useMemo(() => `${Math.floor(Math.random() * 40) + 50}%`, [])
  return <div data-slot="sidebar-menu-skeleton" data-sidebar="menu-skeleton" className={cn("flex h-8 items-center gap-2 rounded-md px-2", className)} {...props}>
    {showIcon && <Skeleton className="size-4 rounded-md" data-sidebar="menu-skeleton-icon"/>}
    <Skeleton className="h-4 max-w-(--skeleton-width) flex-1" data-sidebar="menu-skeleton-text" style={{"--skeleton-width": width} as React.CSSProperties}/>
  </div>
}

function SidebarMenuSub({className, ...props}: React.ComponentProps<"ul">) {
  return <ul data-slot="sidebar-menu-sub" data-sidebar="menu-sub" className={cn(
    "mx-3.5 flex min-w-0 translate-x-px list-none flex-col gap-1 border-l border-border px-2.5 py-0.5 group-data-[collapsible=icon]:hidden", className)} {...props}/>
}

function SidebarMenuSubItem({className, ...props}: React.ComponentProps<"li">) {
  return <li data-slot="sidebar-menu-sub-item" data-sidebar="menu-sub-item" className={cn("group/menu-sub-item relative", className)} {...props}/>
}

function SidebarMenuSubButton({asChild = false, size = "md", isActive = false, className, ...props}:
  React.ComponentProps<"a"> & {asChild?: boolean; size?: "sm" | "md"; isActive?: boolean}) {
  const Comp = asChild ? Slot : "a"
  return <Comp data-slot="sidebar-menu-sub-button" data-sidebar="menu-sub-button" data-size={size} data-active={isActive} className={cn(
    "flex h-7 min-w-0 -translate-x-px items-center gap-2 overflow-hidden rounded-md px-2 text-slate-700 hover:bg-muted [&>span:last-child]:truncate [&>svg]:size-4 [&>svg]:shrink-0",
    "data-[active=true]:bg-secondary data-[active=true]:text-primary", size === "sm" ? "text-xs" : "text-sm",
    "group-data-[collapsible=icon]:hidden", className)} {...props}/>
}

export {
  Sidebar, SidebarContent, SidebarFooter, SidebarGroup, SidebarGroupAction, SidebarGroupContent, SidebarGroupLabel, SidebarHeader,
  SidebarInput, SidebarInset, SidebarMenu, SidebarMenuAction, SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarMenuSkeleton,
  SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, SidebarProvider, SidebarRail, SidebarTrigger, useSidebar,
}
