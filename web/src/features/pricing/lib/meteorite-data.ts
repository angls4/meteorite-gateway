// meteorite: the data of the Observatory model list and model page: what a user pays with the
// official price beside it (gateway), the latest published check per model (verification
// backend, same origin in production) and the public pools.
import { useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'

export type Official = {
  input: number
  output: number
  vendor: string
  source_url?: string
  as_of?: string
}
export type ModelPrice = { input: number; output: number; official?: Official }
export type Verdict = 'pass' | 'fail' | 'insufficient'
export type Report = {
  id: string
  model: string
  checked_at: string | null
  identity: { result: Verdict } | null
}
export type PublicPool = { name: string; models: string[] | null }

export type Row = {
  name: string
  vendor: string
  description: string
  price: ModelPrice | null
  report: Report | null
  free: boolean
  pools: string[]
  /** Admin view only: never rendered for users (D-048). */
  groups: string[]
  perRequest: boolean
  endpoints: string[]
}

export function useModelPrices() {
  return useQuery({
    queryKey: ['meteorite', 'model-prices'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean
        data: Record<string, ModelPrice>
      }>('/api/meteorite/public/model_prices')
      return res.data.data ?? {}
    },
    staleTime: 5 * 60 * 1000,
  })
}

export function useLatestReports() {
  return useQuery({
    queryKey: ['meteorite', 'latest-reports'],
    queryFn: async () => {
      const res = await fetch('/public/models', {
        headers: { accept: 'application/json' },
      })
      if (!res.ok) {
        throw new Error('reports unavailable')
      }
      const body = (await res.json()) as { models: Report[] }
      return body.models ?? []
    },
    staleTime: 60 * 1000,
    retry: 1,
    // a missing check list hides the column instead of showing an error toast
    meta: { errorToast: false },
  })
}

export function usePublicPools() {
  return useQuery({
    queryKey: ['meteorite', 'public-pools'],
    queryFn: async () => {
      const res = await api.get<{ pools: PublicPool[] }>(
        '/api/meteorite/public/pools'
      )
      return res.data.pools ?? []
    },
    staleTime: 60 * 1000,
  })
}

export function pct(charged: number, official: number): number | null {
  if (!(official > 0)) {
    return null
  }
  return Math.round(((charged - official) / official) * 100)
}

/** The recent published checks of one model, newest first (R-041). */
export function useModelReports(model: string) {
  return useQuery({
    queryKey: ['meteorite', 'model-reports', model],
    queryFn: async () => {
      const res = await fetch('/public/reports?limit=100', {
        headers: { accept: 'application/json' },
      })
      if (!res.ok) {
        throw new Error('reports unavailable')
      }
      const body = (await res.json()) as { reports: Report[] }
      return (body.reports ?? []).filter(
        (r) => modelKey(r.model) === modelKey(model)
      )
    },
    staleTime: 60 * 1000,
    retry: 1,
    // a missing check list hides the column instead of showing an error toast
    meta: { errorToast: false },
  })
}

/** A percentage with its sign, "−40%" or "+5%". */
export function signedPercent(n: number): string {
  if (n === 0) {
    return '0%'
  }
  return n < 0 ? `−${Math.abs(n)}%` : `+${n}%`
}

/** A report names the model by its display name ("Claude Opus 5.5"); the gateway by its id
 * (claude-opus-5.5). Both reduce to the same key, the backend's gateway_model_name rule. */
export function modelKey(name: string): string {
  return name.trim().toLowerCase().split(/\s+/).join('-')
}

const VENDOR_NAMES: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  'google-gemini': 'Google',
  xai: 'xAI',
  deepseek: 'DeepSeek',
  'mistral-ai': 'Mistral AI',
  'moonshot-ai': 'Moonshot AI',
  'zhipu-ai': 'Zhipu AI',
  'alibaba-qwen': 'Alibaba Cloud',
}

/** The maker's name for a catalog provider id, as the source of an official price. */
export function vendorName(id: string): string {
  return VENDOR_NAMES[id] ?? id
}
