import * as React from "react"
import * as DialogPrimitive from "@radix-ui/react-dialog"
import {cn} from "@/lib/utils"

const Sheet = DialogPrimitive.Root
const SheetTitle = DialogPrimitive.Title
const SheetDescription = DialogPrimitive.Description

function SheetHeader({className, ...props}: React.ComponentProps<"div">) {
  return <div className={cn("flex flex-col gap-1.5 p-4", className)} {...props}/>
}

function SheetContent({className, side = "left", children, ...props}:
  React.ComponentProps<typeof DialogPrimitive.Content> & {side?: "left" | "right"}) {
  return <DialogPrimitive.Portal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-slate-950/40"/>
    <DialogPrimitive.Content
      className={cn("fixed inset-y-0 z-50 flex h-full flex-col bg-white shadow-xl", side === "left" ? "left-0" : "right-0", className)} {...props}>
      {children}
    </DialogPrimitive.Content>
  </DialogPrimitive.Portal>
}

export {Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle}
