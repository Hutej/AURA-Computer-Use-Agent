// STAND-IN for `npx shadcn@latest add @kobra/button`.
// Kobra's registry needs a paid-library token (401 without it). This file uses the same path and
// export names as the shadcn convention, so installing the real one with --overwrite replaces it
// without touching any call site.
import * as React from "react"
import {cva, type VariantProps} from "class-variance-authority"
import {cn} from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium " +
  "transition-[background-color,color,box-shadow,transform] duration-150 outline-none cursor-pointer " +
  "focus-visible:ring-[3px] focus-visible:ring-ring/50 active:translate-y-px " +
  "disabled:pointer-events-none disabled:opacity-45 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground shadow-sm hover:bg-primary/90",
        secondary: "bg-secondary text-secondary-foreground hover:bg-accent",
        outline: "border border-input bg-background text-foreground shadow-xs hover:bg-muted",
        ghost: "text-muted-foreground hover:bg-muted hover:text-foreground",
        destructive: "bg-destructive text-destructive-foreground shadow-sm hover:bg-destructive/90",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4",
        sm: "h-8 px-3 text-[13px]",
        lg: "h-11 px-6",
        icon: "size-10",
      },
    },
    defaultVariants: {variant: "default", size: "default"},
  }
)

function Button({className, variant, size, ...props}:
  React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button data-slot="button" className={cn(buttonVariants({variant, size}), className)} {...props}/>
}

export {Button, buttonVariants}
