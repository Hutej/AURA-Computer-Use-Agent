import * as React from "react"
import {cn} from "@/lib/utils"

function Input({className, type, ...props}: React.ComponentProps<"input">) {
  return <input type={type} data-slot="input"
    className={cn("h-9 w-full min-w-0 rounded-lg border border-input bg-white px-3 text-sm outline-none transition-[box-shadow,border-color] placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/30", className)}
    {...props}/>
}

export {Input}
