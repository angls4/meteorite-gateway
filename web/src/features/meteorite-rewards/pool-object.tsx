import { useEffect, useId, useRef, useState } from 'react'

import type { PoolShapeName } from './api'

// meteorite: PoolObject of the Observatory design system. One free-token pool as a lit object: a
// glass sphere that drains, an irregular energy field that shrinks, or a black hole whose ring
// narrows. The size sets how big it is, the share left sets its state. Geometry follows the
// design system's Meteorite.pool() renderer on a 240 x 240 canvas.

const CX = 120
const MID = 120
const FLOOR = 222
const LOW = Math.log10(2e7)
const HIGH = 10
const TWEEN_MS = 600

const HEAT_1 = '#ffd2a8'
const HEAT_2 = '#f28c4e'
const HEAT_3 = '#b8462a'

const FIELD_JAG = [
  1, 0.7, 0.92, 0.64, 1, 0.76, 0.86, 0.6, 0.96, 0.7, 1, 0.72, 0.9, 0.62, 0.98,
  0.74, 0.88, 0.6, 1, 0.68,
]
// Shard positions: angle in degrees and half-size, as in the design system.
const FIELD_SPOTS: [number, number][] = [
  [-52, 9],
  [8, 7],
  [58, 10],
  [118, 8],
  [172, 9],
  [232, 7],
  [292, 10],
  [338, 8],
]
const FIELD_ROCK = [1, 0.94, 1, 0.9, 0.97, 1, 0.92, 1, 0.95, 0.9]

function clamp(v: number, lo: number, hi: number): number {
  if (v < lo) return lo
  if (v > hi) return hi
  return v
}

function r1(n: number): number {
  return Math.round(n * 10) / 10
}

function polar(r: number, deg: number): [number, number] {
  const rad = (deg * Math.PI) / 180
  return [CX + r * Math.cos(rad), MID + r * Math.sin(rad)]
}

function pts(list: [number, number][]): string {
  return list.map((q) => `${r1(q[0])},${r1(q[1])}`).join(' ')
}

function easeInOut(k: number): number {
  return k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2
}

// One logarithmic scale for every pool, 20M to 10B tokens, so a bigger pool is always drawn
// bigger, whatever its shape.
function radiusOf(size: number): number {
  const scale = clamp(
    (Math.log10(Math.max(size, 1)) - LOW) / (HIGH - LOW),
    0,
    1
  )
  return 30 + 52 * scale
}

// The state moves to a new level in 600 ms; under reduced motion it jumps.
function useTweened(target: number): number {
  const [value, setValue] = useState(target)
  const current = useRef(target)
  useEffect(() => {
    const reduce =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce || current.current === target) {
      current.current = target
      setValue(target)
      return
    }
    const from = current.current
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const k = Math.min(1, (now - start) / TWEEN_MS)
      const v = from + (target - from) * easeInOut(k)
      current.current = v
      setValue(v)
      if (k < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [target])
  return value
}

function fieldOutline(rc: number, rMax: number, turn: number, amount: number) {
  const r = rc * 1.08 + (rMax - rc * 1.08) * amount
  return pts(FIELD_JAG.map((m, i) => polar(r * m, i * 18 + turn)))
}

function SphereObject(props: { R: number; q: number; uid: string }) {
  const { R, q, uid } = props
  const cy = FLOOR - R - 2
  const level = cy + R - 2 * R * q
  const half = Math.sqrt(Math.max(0, R * R - (level - cy) * (level - cy)))
  const on = q > 0.004
  const fillHeight = on ? cy + R - level + 2 : 0
  const litX = CX - R * 0.3
  const litY = cy - R * 0.12
  return (
    <>
      <defs>
        <clipPath id={`${uid}-ball`}>
          <circle cx={CX} cy={cy} r={R} />
        </clipPath>
        <clipPath id={`${uid}-fill`}>
          <rect x={CX - R} y={level} width={2 * R} height={fillHeight} />
        </clipPath>
      </defs>
      <ellipse
        cx={CX}
        cy={FLOOR + 2}
        rx={R * 0.9}
        ry={R * 0.13}
        fill='var(--mt-pool-shadow)'
      />
      <circle cx={CX} cy={cy} r={R} fill='var(--mt-glass)' />
      <circle
        cx={litX}
        cy={litY}
        r={R}
        fill='var(--mt-glass-lit)'
        clipPath={`url(#${uid}-ball)`}
      />
      <g clipPath={`url(#${uid}-ball)`}>
        <rect
          x={CX - R}
          y={level}
          width={2 * R}
          height={fillHeight}
          fill={HEAT_3}
        />
        <circle
          cx={litX}
          cy={litY}
          r={R}
          fill={HEAT_2}
          clipPath={`url(#${uid}-fill)`}
        />
        <ellipse
          cx={CX}
          cy={level}
          rx={on ? half : 0}
          ry={on ? half * 0.24 : 0}
          fill={HEAT_1}
        />
      </g>
      <circle
        cx={CX}
        cy={cy}
        r={R}
        fill='none'
        stroke='var(--mt-line-strong)'
        strokeWidth={1.5}
      />
      <path
        d={`M${r1(CX - R * 0.66)} ${r1(cy - R * 0.3)} A${r1(R * 0.74)} ${r1(R * 0.74)} 0 0 1 ${r1(CX - R * 0.22)} ${r1(cy - R * 0.68)}`}
        fill='none'
        stroke='var(--mt-ink)'
        strokeOpacity={0.45}
        strokeWidth={3}
        strokeLinecap='round'
      />
    </>
  )
}

function FieldObject(props: { R: number; q: number }) {
  const { R, q } = props
  const rc = R * 0.32
  const on = q > 0.004
  const reach = rc * 1.08 + (R - rc * 1.08) * q
  const shardCount = Math.round(FIELD_SPOTS.length * clamp(q, 0, 1))
  const rock = FIELD_ROCK.map((m, i) => polar(rc * m, i * 36 + 18))
  const hub: [number, number] = [CX - rc * 0.25, MID - rc * 0.3]
  const shadowRx = r1((rc + (R - rc) * clamp(q, 0, 1)) * 0.6)
  return (
    <>
      <ellipse
        cx={CX}
        cy={FLOOR + 2}
        rx={shadowRx}
        ry={r1(R * 0.08)}
        fill='var(--mt-pool-shadow)'
        opacity={0.45 + 0.55 * clamp(q, 0, 1)}
      />
      <polygon
        points={fieldOutline(rc, R, 0, 1)}
        fill='none'
        stroke='var(--mt-line-strong)'
        strokeWidth={1.5}
        strokeDasharray='3 4'
        strokeLinejoin='round'
        opacity={q < 0.995 ? 1 : 0}
      />
      <polygon points={on ? fieldOutline(rc, R, 0, q) : ''} fill={HEAT_3} />
      <polygon
        points={on ? fieldOutline(rc, R * 0.76, 9, q) : ''}
        fill={HEAT_2}
      />
      <polygon
        points={on ? fieldOutline(rc, R * 0.53, 0, q) : ''}
        fill={HEAT_1}
      />
      {FIELD_SPOTS.map(([angle, size], i) => {
        if (i >= shardCount) return null
        const [x, y] = polar(reach * 1.08, angle)
        const d = (size * R) / 82
        return (
          <polygon
            key={angle}
            points={pts([
              [x, y - d],
              [x + d, y],
              [x, y + d],
              [x - d, y],
            ])}
            fill={i % 2 ? HEAT_2 : HEAT_1}
          />
        )
      })}
      {rock.map((v, i) => {
        const next = rock[(i + 1) % rock.length] ?? v
        const mid = (i * 36 + 36) % 360
        let fill = 'var(--mt-line)'
        if (mid >= 180 && mid < 300) fill = 'var(--mt-line-strong)'
        else if (mid >= 60 && mid < 180) fill = 'var(--mt-bg-sunken)'
        return (
          <polygon
            key={pts([v])}
            points={pts([v, next, hub])}
            fill={fill}
            stroke={fill === 'var(--mt-bg-sunken)' ? 'var(--mt-line)' : 'none'}
            strokeWidth={1}
          />
        )
      })}
    </>
  )
}

function halfEllipse(rx: number): string {
  return `M${r1(CX - rx)},${MID}A${r1(rx)},${r1(rx * 0.24)} 0 0 0 ${r1(CX + rx)},${MID}Z`
}

function HoleObject(props: { R: number; q: number }) {
  const { R, q } = props
  const rh = R * 0.36
  const tilt = 0.24
  const on = q > 0.004
  const reach = (full: number) => rh * 1.12 + (full - rh * 1.12) * q
  const rx3 = reach(R)
  const rx2 = reach(R * 0.82)
  const rx1 = reach(R * 0.6)
  const fade = r1(0.4 + 0.6 * clamp(q, 0, 1))
  const ringR = (k: number) => r1(rh + k * R * (0.25 + 0.75 * q))
  const ghostOpacity = q < 0.995 ? 1 : 0
  return (
    <>
      <ellipse
        cx={CX}
        cy={FLOOR + 2}
        rx={r1(rh + (R - rh) * clamp(q, 0, 1) * 0.7)}
        ry={r1(R * 0.08)}
        fill='var(--mt-pool-shadow)'
        opacity={0.45 + 0.55 * clamp(q, 0, 1)}
      />
      <g transform={`rotate(-6 ${CX} ${MID})`}>
        <ellipse
          cx={CX}
          cy={MID}
          rx={R}
          ry={R * tilt}
          fill='none'
          stroke='var(--mt-line-strong)'
          strokeWidth={1.5}
          strokeDasharray='3 4'
          opacity={ghostOpacity}
        />
        <circle
          cx={CX}
          cy={MID}
          r={rh + R * 0.18}
          fill='none'
          stroke='var(--mt-line-strong)'
          strokeWidth={1.5}
          strokeDasharray='3 4'
          opacity={ghostOpacity}
        />
        <g opacity={fade}>
          <ellipse
            cx={CX}
            cy={MID}
            rx={on ? r1(rx3) : 0}
            ry={on ? r1(rx3 * tilt) : 0}
            fill={HEAT_3}
          />
          <ellipse
            cx={CX}
            cy={MID}
            rx={on ? r1(rx2) : 0}
            ry={on ? r1(rx2 * tilt) : 0}
            fill={HEAT_2}
          />
          <ellipse
            cx={CX}
            cy={MID}
            rx={on ? r1(rx1) : 0}
            ry={on ? r1(rx1 * tilt) : 0}
            fill={HEAT_1}
          />
          <circle cx={CX} cy={MID} r={on ? ringR(0.18) : 0} fill={HEAT_3} />
          <circle cx={CX} cy={MID} r={on ? ringR(0.11) : 0} fill={HEAT_2} />
          <circle cx={CX} cy={MID} r={on ? ringR(0.05) : 0} fill={HEAT_1} />
        </g>
        <circle cx={CX} cy={MID} r={rh} fill='var(--mt-pool-void)' />
        <g opacity={fade}>
          <path d={on ? halfEllipse(rx3) : ''} fill={HEAT_3} />
          <path d={on ? halfEllipse(rx2) : ''} fill={HEAT_2} />
          <path d={on ? halfEllipse(rx1) : ''} fill={HEAT_1} />
        </g>
        <path d={on ? halfEllipse(rh * 0.98) : ''} fill='var(--mt-pool-void)' />
      </g>
    </>
  )
}

// meteorite: one free-token pool, drawn into a square SVG. The state moves in 600 ms; under
// reduced motion it jumps. The label is the figure in words, so it stays on screen as text too.
export function PoolObject(props: {
  shape: PoolShapeName
  size: number
  left: number
  label: string
}) {
  const uid = `pool-${useId().replaceAll(':', '')}`
  const level = useTweened(clamp(props.left, 0, 1))
  const R = radiusOf(props.size)
  return (
    <svg
      viewBox='0 0 240 240'
      role='img'
      aria-label={props.label}
      className='mx-auto block h-auto w-full max-w-[220px]'
    >
      {props.shape === 'field' && <FieldObject R={R} q={level} />}
      {props.shape === 'hole' && <HoleObject R={R} q={level} />}
      {props.shape === 'sphere' && <SphereObject R={R} q={level} uid={uid} />}
    </svg>
  )
}
