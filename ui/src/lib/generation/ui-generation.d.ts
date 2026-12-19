// Types for the transitions.dev UI generation runtime (ui-generation.js ships as plain JS).
export type GenerateOptions = {
  variant?: "ui" | "text" | "small-text" | "image" | "auto" | "generation" | "transform" | "scan" | "analyze"
  mode?: "skeleton" | "skeleton-texts"
  duration?: number
  delay?: number
  steps?: string[]
  done?: string
  title?: string
  maxParts?: number
  keys?: number
  onDone?: (el: Element) => void
}
export type GenerationRun = {finished: Promise<void>; cancel: () => void; element: Element}
export function generate(el: Element, options?: GenerateOptions): GenerationRun
