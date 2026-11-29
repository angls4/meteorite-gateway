// meteorite: the data of the Usage page (R-077 v2, D-157), added up by the gateway from the
// signed-in user's own logs.
import { keepPreviousData, useQuery } from '@tanstack/react-query'

import { api } from '@/lib/api'

export type UsageRange = '24h' | '7d' | '30d'
export type UsageMode = 'overview' | 'breakdown' | 'requests'
export type PaidFrom = '' | 'free' | 'balance'
export type RequestKind = 'all' | 'ok' | 'failed' | 'topup'

export type UsageFilter = { model: string; key: string; paid: PaidFrom }

export type UsageGroup = {
  name: string
  requests: number
  errors: number
  input_tokens: number
  output_tokens: number
  cache_tokens: number
  value_usd: number
  cost_usd: number
}

export type UsageBucket = {
  start: number
  requests: number
  tokens: number
  value_usd: number
  free_usd: number
  balance_usd: number
  models: Record<string, number>
  model_tokens: Record<string, number>
  model_requests: Record<string, number>
}

export type UsageSummary = {
  range: UsageRange
  bucket: 'hour' | 'day'
  start: number
  end: number
  timezone: string
  totals: {
    requests: number
    errors: number
    error_rate: number
    input_tokens: number
    output_tokens: number
    cache_tokens: number
    cache_hit_rate: number
    value_usd: number
    cost_usd: number
    free_usd: number
    official_usd: number
    saved_usd: number
    latency_p50: number
    latency_p95: number
  }
  buckets: UsageBucket[]
  models: UsageGroup[]
  keys: UsageGroup[]
  heatmap: {
    days: { day: string; value_usd: number }[]
    longest_streak: number
    avg_day_usd: number
    avg_week_usd: number
  }
}

export type UsageRequest = {
  id: number
  created_at: number
  kind: 'ok' | 'failed' | 'topup'
  model: string
  key: string
  input_tokens: number
  output_tokens: number
  cache_tokens: number
  use_time: number
  stream: boolean
  request_id: string
  ip: string
  first_token_ms?: number
  status?: number
  error_code?: string
  paid_from?: 'free' | 'balance'
  value_usd?: number
  cost_usd?: number
  official_usd?: number
  saved_usd?: number
}

type Reply<T> = { success: boolean; message?: string; data: T }

async function get<T>(url: string, params: Record<string, unknown>) {
  const clean = Object.fromEntries(
    Object.entries(params).filter(([, v]) => v !== '' && v != null)
  )
  const res = await api.get<Reply<T>>(url, { params: clean })
  if (!res.data.success) throw new Error(res.data.message ?? 'Request failed')
  return res.data.data
}

export function useUsageSummary(range: UsageRange, filter: UsageFilter) {
  return useQuery({
    queryKey: ['meteorite-usage-summary', range, filter],
    queryFn: () =>
      get<UsageSummary>('/api/meteorite/me/usage_summary', {
        range,
        ...filter,
      }),
    placeholderData: keepPreviousData,
    staleTime: 30 * 1000,
  })
}

export const REQUESTS_PAGE_SIZE = 50

export function useUsageRequests(
  start: number,
  filter: UsageFilter,
  kind: RequestKind,
  page: number
) {
  return useQuery({
    queryKey: ['meteorite-usage-requests', start, filter, kind, page],
    queryFn: () =>
      get<{ items: UsageRequest[]; total: number }>(
        '/api/meteorite/me/requests',
        { ...filter, kind, start, p: page, size: REQUESTS_PAGE_SIZE }
      ),
    placeholderData: keepPreviousData,
    staleTime: 15 * 1000,
    enabled: start > 0,
  })
}
