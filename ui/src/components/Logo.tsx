import {useId} from "react"

/** AURA mark: a pointer inside two aura rings, on a blue gradient tile. Pure SVG, no external assets. */
export function Logo({size = 36, className}: {size?: number; className?: string}) {
  const id = useId().replace(/:/g, "")
  return <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label="AURA" className={className}>
    <defs>
      <linearGradient id={id + "bg"} x1="8" y1="4" x2="56" y2="60" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#4f9bff"/>
        <stop offset="0.55" stopColor="#1d63ed"/>
        <stop offset="1" stopColor="#1239a8"/>
      </linearGradient>
      <radialGradient id={id + "glow"} cx="32" cy="32" r="30" gradientUnits="userSpaceOnUse">
        <stop offset="0" stopColor="#ffffff" stopOpacity="0.22"/>
        <stop offset="1" stopColor="#ffffff" stopOpacity="0"/>
      </radialGradient>
    </defs>
    <rect width="64" height="64" rx="16" fill={`url(#${id}bg)`}/>
    <rect width="64" height="64" rx="16" fill={`url(#${id}glow)`}/>
    <circle cx="32" cy="32" r="22" fill="none" stroke="#fff" strokeOpacity="0.28" strokeWidth="2.2"/>
    <circle cx="32" cy="32" r="14.5" fill="none" stroke="#fff" strokeOpacity="0.55" strokeWidth="2.2"/>
    <path d="M26.5 20.5v22.4l5.1-4.9 3.7 8.1 4.1-1.9-3.7-8 6.9-.3z" fill="#fff" stroke="#fff" strokeWidth="1.4" strokeLinejoin="round"/>
  </svg>
}
