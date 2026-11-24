// meteorite: price layers of a model (D-072). The adjustment is a signed percentage on the default
// price: negative is a discount, positive a markup, 0 charges the default price as it is.
export type Adjustment = {
  input: number
  output: number
  cache: number
  create_cache: number
}

export type AdjustKey = keyof Adjustment

export const ADJUST_KEYS: AdjustKey[] = [
  'input',
  'output',
  'cache',
  'create_cache',
]

export const ZERO_ADJUSTMENT: Adjustment = {
  input: 0,
  output: 0,
  cache: 0,
  create_cache: 0,
}

export type Price = {
  input: number
  output: number
  cache?: number
  create_cache?: number
}

export type ModelPrices = {
  model_name: string
  in_channel: boolean
  billing: 'token' | 'request' | 'tiered'
  source?: Price
  default?: Price
  request_price?: number
  adjustment: Adjustment
}

function round(value: number, digits: number): number {
  const scale = 10 ** digits
  return Math.round(value * scale) / scale
}

export function priceFromPercent(base: number, percent: number): number {
  return base * (1 + percent / 100)
}

// The percentage that turns the default price into the wanted price; null when it cannot be
// worked out (no default price) or the wanted price is negative.
export function percentFromPrice(base: number, price: number): number | null {
  if (!(base > 0) || !Number.isFinite(price) || price < 0) return null
  return round((price / base - 1) * 100, 4)
}

export function formatUsd(value: number | undefined): string {
  if (value === undefined) return '-'
  if (value === 0) return '$0'
  let digits = 6
  if (value >= 1) digits = 2
  else if (value >= 0.01) digits = 4
  return `$${Number(value.toFixed(digits))}`
}

export function isUniform(a: Adjustment): boolean {
  return (
    a.input === a.output && a.input === a.cache && a.input === a.create_cache
  )
}

// What goes into the option for one model: one number when every component moves the same, an
// object with the non-zero components otherwise, null when nothing moves.
export function toOptionValue(
  a: Adjustment
): number | Partial<Adjustment> | null {
  if (ADJUST_KEYS.every((key) => a[key] === 0)) return null
  if (isUniform(a)) return a.input
  const value: Partial<Adjustment> = {}
  for (const key of ADJUST_KEYS) {
    if (a[key] !== 0) value[key] = a[key]
  }
  return value
}

export function buildOption(
  models: ModelPrices[],
  name: string,
  next: Adjustment
): Record<string, number | Partial<Adjustment>> {
  const option: Record<string, number | Partial<Adjustment>> = {}
  for (const m of models) {
    const a = m.model_name === name ? next : m.adjustment
    const value = toOptionValue(a)
    if (value !== null) option[m.model_name] = value
  }
  if (!models.some((m) => m.model_name === name)) {
    const value = toOptionValue(next)
    if (value !== null) option[name] = value
  }
  return option
}

export function validAdjustment(a: Adjustment): boolean {
  return ADJUST_KEYS.every((key) => Number.isFinite(a[key]) && a[key] >= -100)
}
