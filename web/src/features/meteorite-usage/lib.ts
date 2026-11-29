// meteorite: constants and helpers of the Usage page (D-157).
import type { UsageSummary } from './api'

export type Metric = 'cost' | 'tokens' | 'requests'

export type Fmt = {
  usd: (v: number) => string
  num: (v: number) => string
  compact: (v: number) => string
  pct: (v: number) => string
  secs: (v: number) => string
  bucket: (unix: number, hourly: boolean) => string
  bucketLong: (unix: number, hourly: boolean) => string
  dateTime: (unix: number) => string
}

export type BarSegment = { key: string; value: number; color: string }
export type Bar = { label: string; title: string; segments: BarSegment[] }

export const card = 'border-border bg-card rounded-lg border p-4 max-sm:p-3'
export const label =
  'text-muted-foreground font-mono text-xs font-medium tracking-[0.04em] uppercase'

// Colours for the models of a stacked chart, from the Observatory chart tokens; models past the
// fourth share the last one as "Other".
const MODEL_COLORS = [
  'var(--chart-1)',
  'var(--chart-2)',
  'var(--chart-5)',
  'var(--chart-3)',
]
export const OTHER_COLOR = 'var(--chart-4)'
export const FREE_COLOR = 'var(--mt-pass)'
export const BALANCE_COLOR = 'var(--chart-1)'

export function modelColors(names: string[]) {
  const map = new Map<string, string>()
  names.slice(0, MODEL_COLORS.length).forEach((n, i) => {
    map.set(n, MODEL_COLORS[i])
  })
  return map
}

export function modelBars(
  d: UsageSummary,
  fmt: Fmt,
  metric: Metric,
  otherLabel: string
) {
  const hourly = d.bucket === 'hour'
  const colors = modelColors(d.models.map((m) => m.name))
  const pick = (b: UsageSummary['buckets'][number]): Record<string, number> => {
    if (metric === 'cost') {
      return b.models
    }
    return metric === 'tokens' ? b.model_tokens : b.model_requests
  }
  const format = metric === 'cost' ? fmt.usd : fmt.compact
  const bars: Bar[] = d.buckets.map((b) => {
    const values = pick(b)
    const segs = new Map<string, number>()
    for (const [m, v] of Object.entries(values)) {
      const k = colors.has(m) ? m : 'other'
      segs.set(k, (segs.get(k) ?? 0) + v)
    }
    const segments = [...segs].map(([key, value]) => ({
      key,
      value,
      color: colors.get(key) ?? OTHER_COLOR,
    }))
    const lines = segments
      .filter((s) => s.value > 0)
      .map((s) => `${s.key === 'other' ? otherLabel : s.key}: ${format(s.value)}`)
    return {
      label: fmt.bucket(b.start, hourly),
      title: [fmt.bucketLong(b.start, hourly), ...lines].join('\n'),
      segments,
    }
  })
  const legend = [...colors].map(([key, color]) => ({ key, label: key, color }))
  if (d.models.length > colors.size) {
    legend.push({ key: 'other', label: otherLabel, color: OTHER_COLOR })
  }
  return { bars, legend, format }
}

