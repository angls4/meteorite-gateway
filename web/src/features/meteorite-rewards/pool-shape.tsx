import { useId } from 'react'

import type { PoolShapeName } from './api'

const LOW = Math.log10(20e6)
const HIGH = 10

// One logarithmic scale for every pool, 20M to 10B tokens, so a bigger pool is always drawn
// bigger. A pool outside the scale is clamped at its ends (D-078).
function radiusOf(size: number): number {
  const scale = Math.min(
    1,
    Math.max(0, (Math.log10(Math.max(size, 1)) - LOW) / (HIGH - LOW))
  )
  return 40 + 40 * scale
}

// A fixed irregular outline for the energy field: the same pool always looks the same.
function blobPath(radius: number, level: number): string {
  const count = 12
  const k = 0.35 + 0.65 * level
  const points: [number, number][] = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * Math.PI * 2
    const r =
      radius * k * (0.78 + 0.22 * Math.sin(i * 2.3 + 1.1) * Math.cos(i * 0.7))
    return [100 + r * Math.cos(angle), 92 + r * Math.sin(angle)]
  })
  const at = (i: number): [number, number] => points[i % count] ?? [100, 92]
  const mid = (a: [number, number], b: [number, number]) =>
    `${(a[0] + b[0]) / 2} ${(a[1] + b[1]) / 2}`
  let d = `M ${mid(at(count - 1), at(0))}`
  for (let i = 0; i < count; i++) {
    d += ` Q ${at(i)[0]} ${at(i)[1]} ${mid(at(i), at(i + 1))}`
  }
  return `${d} Z`
}

// meteorite: a pool drawn as a glass sphere, an energy field or a black hole, in a state that
// follows the share of tokens left (R-032).
export function PoolShape(props: {
  shape: PoolShapeName
  share: number
  size: number
  label: string
}) {
  const uid = useId().replaceAll(':', '')
  const clamped = Math.min(100, Math.max(0, props.share))
  const level = clamped / 100
  const radius = radiusOf(props.size)
  const cy = 196 - radius - 4
  const liquidTop = cy + radius - 2 * radius * level
  const floatRadius = radius * (0.45 + 0.55 * level)

  return (
    <svg
      viewBox='0 0 200 210'
      role='img'
      aria-label={props.label}
      className='mx-auto block h-auto w-full max-w-[220px]'
      opacity={clamped <= 0 ? 0.75 : 1}
    >
      <defs>
        <radialGradient id={`${uid}-glass`} cx='35%' cy='30%' r='80%'>
          <stop offset='0' stopColor='#eee2de' stopOpacity='0.22' />
          <stop offset='1' stopColor='#8583ad' stopOpacity='0.08' />
        </radialGradient>
        <linearGradient id={`${uid}-liquid`} x1='0' y1='0' x2='0' y2='1'>
          <stop offset='0' stopColor='#8fd3c4' stopOpacity='0.95' />
          <stop offset='1' stopColor='#4a8f86' stopOpacity='0.95' />
        </linearGradient>
        <radialGradient id={`${uid}-field`} cx='50%' cy='50%' r='50%'>
          <stop offset='0' stopColor='#ea906c' stopOpacity={0.35 + 0.6 * level} />
          <stop offset='1' stopColor='#ca3e47' stopOpacity={0.08 + 0.3 * level} />
        </radialGradient>
        <radialGradient id={`${uid}-ring`} cx='50%' cy='50%' r='50%'>
          <stop offset='0.7' stopColor='#ea906c' stopOpacity='0' />
          <stop
            offset='0.85'
            stopColor='#ea906c'
            stopOpacity={0.25 + 0.75 * level}
          />
          <stop offset='1' stopColor='#ca3e47' stopOpacity='0' />
        </radialGradient>
        <clipPath id={`${uid}-clip`}>
          <circle cx='100' cy={cy} r={radius - 2} />
        </clipPath>
      </defs>

      {props.shape === 'sphere' && (
        <>
          <ellipse
            cx='100'
            cy='199'
            rx={radius * 0.9}
            ry='6'
            fill='#1a1933'
            opacity='0.7'
          />
          <circle
            cx='100'
            cy={cy}
            r={radius}
            fill={`url(#${uid}-glass)`}
            stroke='#8583ad'
            strokeWidth='1.5'
          />
          {clamped > 0 && (
            <g clipPath={`url(#${uid}-clip)`}>
              <rect
                x='0'
                y={liquidTop}
                width='200'
                height={cy + radius - liquidTop + 2}
                fill={`url(#${uid}-liquid)`}
              />
              <ellipse
                cx='100'
                cy={liquidTop}
                rx={radius}
                ry='4'
                fill='#bfeae0'
                opacity='0.7'
              />
            </g>
          )}
          <path
            d={`M ${100 - radius * 0.62} ${cy - radius * 0.35} A ${radius * 0.72} ${radius * 0.72} 0 0 1 ${100 - radius * 0.2} ${cy - radius * 0.68}`}
            stroke='#eee2de'
            strokeOpacity='0.55'
            strokeWidth='3'
            strokeLinecap='round'
            fill='none'
          />
        </>
      )}

      {props.shape === 'field' && (
        <>
          <ellipse
            cx='100'
            cy='200'
            rx={radius * 0.55 * (0.4 + 0.6 * level)}
            ry='4'
            fill='#1a1933'
            opacity={0.25 + 0.35 * level}
          />
          {clamped > 0 ? (
            <>
              <path
                d={blobPath(radius, level)}
                fill={`url(#${uid}-field)`}
                stroke='#ea906c'
                strokeOpacity={0.3 + 0.5 * level}
                strokeWidth='1.5'
              />
              <circle
                cx='100'
                cy='92'
                r={radius * 0.14 * (0.4 + 0.6 * level)}
                fill='#eee2de'
                opacity={0.4 + 0.5 * level}
              />
            </>
          ) : (
            <circle cx='100' cy='92' r='3' fill='#8583ad' opacity='0.6' />
          )}
        </>
      )}

      {props.shape === 'hole' && (
        <>
          <ellipse
            cx='100'
            cy='200'
            rx={radius * 0.5 * (0.4 + 0.6 * level)}
            ry='4'
            fill='#1a1933'
            opacity={0.25 + 0.35 * level}
          />
          <circle
            cx='100'
            cy='92'
            r={Math.min(98, floatRadius * 1.15)}
            fill={`url(#${uid}-ring)`}
          />
          <circle
            cx='100'
            cy='92'
            r={Math.max(radius * 0.3, 14)}
            fill='#0b0a1a'
            stroke='#4a4873'
            strokeWidth='1.5'
          />
        </>
      )}
    </svg>
  )
}
