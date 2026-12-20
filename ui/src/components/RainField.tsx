import {useEffect, useRef} from "react"

/**
 * The app ground: a blue pixel cloud along the top edge, pixel rain, a puddle row along the bottom and a
 * tiny umbrella that follows the pointer (click empty space to close or open it). After Drizzle's landing.
 * `deep` gives the cloud its full height throughout chat; otherwise it stays a slim band behind the header.
 * Elements marked data-rain-roof catch the rain; data-rain-halo="on" gets a dithered pixel halo.
 */

const PITCH = 10, U = 3
const BLUE = "#235ed7", DROP = "#254aaf", ORANGE = "#ff5a1f", INK = "#0b0f1f"
// Cell width and colour across the transition, sampled in five-pixel rows at 896 × 560.
const EDGE = [BLUE, BLUE, "#235bce", "#2456b9", "#2551ac", "#284fa1", "#2c519e", "#32569e", "#385a9f", "#395b9f", "#395b9f"]
const WIDTH = [.89, .86, .81, .77, .72, .67, .55, .44, .34, .22, .12]
const CANOPY = [".....ooooooooo.....", "...ooooooooooooo...", "..ooooooooooooooo..",
  ".ooooooooooooooooo.", "ooooooooooooooooooo", "ooo.ooo.ooo.ooo.ooo"]
const FIGURE = [".kkk.", "kkkkk", ".kkk.", ".kkkk", ".kkk.", ".kkk.", ".kkk.", ".k.k.", ".k.k."]
const CANOPY_TOP = [...CANOPY[0]].map((_, c) => CANOPY.findIndex(row => row[c] === "o"))

/** Stable pseudo-random number in [0, 1) for integer inputs. */
function hash(a: number, b: number, c = 0) {
  let h = Math.imul(a, 374761393) + Math.imul(b, 668265263) + Math.imul(c, 1442695041)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

type Drop = {x: number; y: number; v: number; len: number}
type Bit = {x: number; y: number; vx: number; vy: number; life: number}

const INTERACTIVE = "button,a,input,textarea,select,label,pre,code,[role],[data-slot=sidebar],[data-slot=sidebar-container],.panel,.msg-in"

export function RainField({deep}: {deep: boolean}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const deepRef = useRef(deep)
  const redraw = useRef<() => void>(() => {})
  deepRef.current = deep
  useEffect(() => redraw.current(), [deep])

  useEffect(() => {
    const canvas = ref.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !ctx) return
    const motion = matchMedia("(prefers-reduced-motion: reduce)")
    let w = 0, h = 0, raf = 0, last = performance.now(), t = 0, spawn = 0, halo = 0
    let pitch = 5, scale = 1, cloudTime = 0
    let depth = deepRef.current ? 1 : 0
    let drops: Drop[] = [], bits: Bit[] = [], puddle = new Float32Array(0)
    const um = {x: innerWidth / 2, target: innerWidth / 2, open: true}

    function size() {
      const dpr = Math.min(devicePixelRatio || 1, 2)
      w = innerWidth; h = innerHeight
      pitch = Math.min(12, Math.max(5, Math.round(w / 179)))
      scale = Math.min(1.25, Math.max(.49, h / 1080))
      canvas!.width = Math.round(w * dpr); canvas!.height = Math.round(h * dpr)
      ctx!.setTransform(dpr, 0, 0, dpr, 0, 0)
      puddle = new Float32Array(Math.ceil(w / PITCH) + 1)
    }
    const ground = () => h - 15
    // Three wave components fitted to the 1728 × 1080 reference. Keep a solid band under the title.
    const cloudBottom = (x: number) => {
      const u = x * 1728 / Math.max(700, w)
      const wave = 38 * Math.cos(.007305 * u + .2483 * cloudTime + 1.016)
        + 23.44 * Math.cos(.019788 * u - .408 * cloudTime - .768)
        + 19.44 * Math.cos(.003253 * u + .1001 * cloudTime - 1.796)
      return 80 + wave * .1 + depth * (Math.max(74, (227 + wave) * scale) - 80 - wave * .1)
    }
    const newDrop = (): Drop => {
      const x = Math.floor(Math.random() * w)
      return {x, y: cloudBottom(x), v: (750 + Math.random() * 60) * scale, len: Math.round((10 + Math.random() * 4) * scale)}
    }
    function splash(x: number, y: number) {
      const speed = 90 + 120 * Math.random()
      for (const side of [-1, 1]) {
        const vy = speed * (.65 + Math.random() * .5)
        bits.push({x, y, vx: side * (25 + Math.random() * 60), vy: -vy, life: 2 * vy / 850})
      }
    }
    const rect = (sel: string) => {
      const el = document.querySelector<HTMLElement>(sel)
      const r = el?.getBoundingClientRect()
      return r && r.width > 0 ? {el: el!, r} : null
    }

    function step(dt: number) {
      depth += ((deepRef.current ? 1 : 0) - depth) * Math.min(1, dt * 2.5)
      um.x += (um.target - um.x) * (1 - Math.exp(-dt * 12))
      spawn += dt * w / (pitch * .78 + (1 - depth) * 12)   // a lighter drizzle behind the chat and data pages
      while (spawn >= 1) { drops.push(newDrop()); spawn-- }
      const roof = rect("[data-rain-roof]")?.r
      const canopyTop = ground() - 22 * U, left = Math.round(um.x) - 9 * U
      let kept = 0
      for (const d of drops) {
        const prev = d.y
        d.y += d.v * dt
        if (roof && d.x > roof.left + 8 && d.x < roof.right - 8 && prev < roof.top && d.y >= roof.top) { splash(d.x, roof.top); continue }
        const col = Math.floor((d.x - left) / U)
        if (um.open && col >= 0 && col < 19 && d.y >= canopyTop + CANOPY_TOP[col] * U && prev < canopyTop + 6 * U) {
          splash(d.x, canopyTop + CANOPY_TOP[col] * U); continue
        }
        if (d.y >= ground()) { splash(d.x, ground()); const c = d.x / PITCH | 0; puddle[c] = Math.min(1, puddle[c] + .6); continue }
        drops[kept++] = d
      }
      drops.length = kept
      bits = bits.filter(b => (b.life -= dt) > 0)
      for (const b of bits) { b.x += b.vx * dt; b.y += (b.vy + 425 * dt) * dt; b.vy += 850 * dt }
      for (let i = 0; i < puddle.length; i++) puddle[i] = Math.max(0, puddle[i] - dt * 1.5)
      const target = document.querySelector('[data-rain-halo="on"]') ? 1 : 0
      halo = Math.min(1, Math.max(0, halo + (target ? dt : -dt) / .3)) // 300 ms, like Sail's halo
    }

    function drawCloud() {
      const rowHeight = (1 - depth) * 2 + depth * scale * 9.64
      // Carry the edge texture with the main wave, about 3.5 grid columns per second.
      const drift = cloudTime * 3.52
      const shift = Math.floor(drift)
      const mix = drift - shift
      for (let x = 0; x < w; x += pitch) {
        ctx!.fillStyle = BLUE
        const column = x / pitch + shift
        const bottom = cloudBottom(x + pitch / 2)
        for (let y = 0; y < bottom + 5 * rowHeight; y += pitch) {
          const row = (y + pitch / 2 - bottom) / rowHeight + 5.5
          // Keep the core uniform and scatter only the last few rows.
          if (row <= 0) {
            const pad = pitch * (1 - WIDTH[0]) / 2
            ctx!.fillRect(x + pad, y + pad, pitch * WIDTH[0], pitch * WIDTH[0])
            continue
          }
          const noise = hash(column, y) * (1 - mix) + hash(column + 1, y) * mix
          const level = row + (noise - .5) * Math.max(0, row - 2) * .54
          const i = Math.floor(level)
          if (i >= WIDTH.length) continue
          const side = pitch * (WIDTH[i] + ((WIDTH[i + 1] ?? 0) - WIDTH[i]) * (level - i))
          if (side < 1) continue
          const pad = (pitch - side) / 2
          ctx!.fillStyle = EDGE[i]
          ctx!.fillRect(x + pad, y + pad, side, side)
        }
      }

    }

    function drawHalo() {
      const hit = halo > 0 && rect("[data-rain-halo]")
      if (!hit) return
      // Sail's frosted halo, in rain pixels: fine dots hugging the card's rounded outline, densest at the edge.
      const {r} = hit, W = 14, P = 4, R = 22, p = new Path2D()
      const cx = (r.left + r.right) / 2, cy = (r.top + r.bottom) / 2, hw = r.width / 2 - R, hh = r.height / 2 - R
      for (let y = r.top - W; y <= r.bottom + W; y += P) for (let x = r.left - W; x <= r.right + W; x += P) {
        const qx = Math.max(Math.abs(x - cx) - hw, 0), qy = Math.max(Math.abs(y - cy) - hh, 0)
        const d = Math.hypot(qx, qy) - R          // distance outside the rounded rectangle
        if (d <= 1 || d > W) continue
        const ix = Math.round(x / P), iy = Math.round(y / P)
        if (hash(ix, iy, Math.floor(t * 4 + hash(iy, ix) * 4)) < (1 - d / W) ** 2.2 * halo * .7) p.rect(x - 1, y - 1, 2, 2)
      }
      ctx!.globalAlpha = .8; ctx!.fillStyle = BLUE; ctx!.fill(p); ctx!.globalAlpha = 1
    }

    function drawUmbrella() {
      const canopyTop = ground() - 22 * U, hx = Math.round(um.x), left = hx - 9 * U
      ctx!.fillStyle = ORANGE
      if (um.open) CANOPY.forEach((row, r) => [...row].forEach((ch, c) => ch === "o" && ctx!.fillRect(left + c * U, canopyTop + r * U, U, U)))
      else ctx!.fillRect(hx - U, canopyTop + 8 * U, 2 * U, 7 * U)    // folded, held upright
      ctx!.fillStyle = INK
      for (let r = um.open ? 6 : 15; r <= 16; r++) ctx!.fillRect(hx, canopyTop + r * U, U, U)
      if (!um.open) ctx!.fillRect(hx - U / 2, canopyTop + 7 * U, U, U)
      FIGURE.forEach((row, r) => [...row].forEach((ch, c) => ch === "k" && ctx!.fillRect(hx - 4 * U + c * U, canopyTop + (13 + r) * U, U, U)))
    }

    function draw() {
      ctx!.clearRect(0, 0, w, h)
      drawCloud()
      drawHalo()
      ctx!.fillStyle = DROP
      const title = deepRef.current && rect("[data-rain-title]")?.r
      for (const d of drops) {
        if (title) {
          const dx = Math.abs(d.x - (title.left + title.right) / 2) - title.width * .39
          const dy = Math.abs(d.y - (title.top + title.bottom - 32) / 2) - (title.height - 32) / 2
          ctx!.globalAlpha = Math.min(1, .08 + Math.max(0, dx, dy) / 36)
        }
        ctx!.fillRect(d.x, Math.round(d.y) - d.len, Math.max(1, pitch * .2), d.len)
      }
      ctx!.globalAlpha = 1
      for (const b of bits) {
        ctx!.globalAlpha = Math.min(1, b.life * 12)
        ctx!.fillRect(Math.round(b.x), Math.round(b.y), 3, 3)
      }
      ctx!.globalAlpha = 1
      // Solid waterline and three progressively smaller rows lifted by nearby impacts.
      ctx!.fillStyle = BLUE
      for (let c = 0; c * PITCH < w; c++) {
        const x = c * PITCH
        const lift = puddle[c] + .4 * ((puddle[c - 1] || 0) + (puddle[c + 1] || 0))
        const wave = .5 + .25 * Math.sin(c * .24 + t * 2) + .25 * Math.sin(c * .09 - t * 3)
        ctx!.fillRect(x, h - 5, 9, 5)
        ctx!.fillRect(x + 1, h - 15, 8, 8)
        if (wave + lift > .29) ctx!.fillRect(x + 2, h - 24, 6, 6)
        if (wave + lift > .76) ctx!.fillRect(x + 3, h - 33, 4, 4)
      }
      drawUmbrella()
    }

    function frame(now: number) {
      const elapsed = Math.max(0, (now - last) / 1000)
      // A slow render should not slow the waves. Only cap the particle physics step.
      cloudTime += elapsed
      const dt = Math.min(.05, elapsed)
      last = now; t += dt
      step(dt); draw()
      raf = requestAnimationFrame(frame)
    }

    const onMove = (e: PointerEvent) => { um.target = Math.min(Math.max(e.clientX, w >= 768 ? 98 : 40), w - 40) }
    const onClick = (e: MouseEvent) => {
      if (!(e.target as Element).closest?.(INTERACTIVE)) { um.open = !um.open; if (motion.matches) draw() }
    }
    function reset() {
      cancelAnimationFrame(raf)
      size()
      last = performance.now()
      um.x = um.target = Math.max(40, Math.min(w - 40, um.target))
      bits = []
      depth = deepRef.current ? 1 : 0
      drops = Array.from({length: Math.round(w / (depth ? pitch * .78 : 18))}, () => {
        const d = newDrop()
        d.y += Math.random() * Math.max(0, ground() - d.y)
        return d
      })
      draw()
      if (!motion.matches) raf = requestAnimationFrame(frame)
    }
    redraw.current = () => { if (motion.matches) reset() }
    reset()
    motion.addEventListener("change", reset)
    addEventListener("pointermove", onMove)
    addEventListener("click", onClick)
    addEventListener("resize", reset)
    return () => {
      cancelAnimationFrame(raf)
      motion.removeEventListener("change", reset)
      removeEventListener("pointermove", onMove); removeEventListener("click", onClick); removeEventListener("resize", reset)
    }
  }, [])

  return <canvas ref={ref} aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 h-full w-full"/>
}
