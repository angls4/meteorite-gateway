import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api'

export type PoolShapeName = 'sphere' | 'field' | 'hole'

export type RewardTier = {
  id: number
  name: string
  min_topup_usd: number
  daily_tokens: number
  rpm_limit?: number
  tpm_limit?: number
}

export type RewardPool = {
  id: number
  name: string
  shape: PoolShapeName
  size_tokens: number
  models: string[]
  tier_ids: number[]
  // meteorite: R-088. The pool gives tokens from started_at until ends_at and refills every
  // interval_days from started_at; no interval_days is a pool saved before schedules, which refills
  // every Monday at 00:01 UTC; 0 never refills.
  started_at?: number
  ends_at?: number
  interval_days?: number
  // meteorite: D-153, set when a pool ends; an ended pool gives no tokens
  ended_at?: number
  given_tokens?: number
  given_users?: number
}

export type FreeKey = {
  id: number
  name: string
  status: number
  masked: string
  continue: boolean
  rpm_limit?: number
  tpm_limit?: number
  legacy?: boolean
  pool_order?: string
}

export type MyRewards = {
  limits?: { rpm: number; tpm: number }
  email_verified: boolean
  balance_usd: number
  topup_total_usd: number
  tier: {
    id: number
    name: string
    min_topup_usd: number
    daily_tokens: number
    used_today: number
  } | null
  next_tier: {
    name: string
    min_topup_usd: number
    daily_tokens: number
  } | null
  pools: {
    id: number
    name: string
    shape: PoolShapeName
    size_tokens: number
    used_tokens: number
    models: string[] | null
    // meteorite: R-089, the pool's own schedule (RFC 3339, null when there is none)
    interval_days: number
    next_refill_at: string | null
    ends_at: string | null
  }[]
  free_key: FreeKey | null
  // meteorite: the whole tier ladder and the pools that open at a higher tier (RewardsScreen)
  tiers?: {
    id: number
    name: string
    min_topup_usd: number
    daily_tokens: number
  }[]
  locked_pools?: {
    id: number
    name: string
    shape: PoolShapeName
    size_tokens: number
    models: string[] | null
    opens_at_tier: string
    interval_days: number
    next_refill_at: string | null
    ends_at: string | null
  }[]
  // meteorite: R-089, pools scheduled to start later, soonest first
  upcoming_pools?: {
    id: number
    name: string
    shape: PoolShapeName
    size_tokens: number
    models: string[] | null
    tiers: string[]
    starts_at: string | null
    ends_at: string | null
    interval_days: number
  }[]
}

export type FreeUsageRow = {
  Id: number
  PoolId: number
  Tokens: number
  CreatedAt: number
}

type Reply<T> = { success: boolean; message?: string; data: T }

const ME_KEY = ['meteorite-me']

async function call<T>(
  method: 'get' | 'post',
  url: string,
  body?: unknown
): Promise<T> {
  const res =
    method === 'get'
      ? await api.get<Reply<T>>(url)
      : await api.post<Reply<T>>(url, body ?? {})
  if (!res.data.success) throw new Error(res.data.message ?? 'Request failed')
  return res.data.data
}

export function useMyRewards() {
  return useQuery({
    queryKey: ME_KEY,
    queryFn: () => call<MyRewards>('get', '/api/meteorite/me'),
    refetchOnWindowFocus: false,
  })
}

export function useFreeUsage() {
  return useQuery({
    queryKey: ['meteorite-free-usage'],
    queryFn: async () =>
      (await call<FreeUsageRow[] | null>('get', '/api/meteorite/me/usage')) ??
      [],
    refetchOnWindowFocus: false,
  })
}

function useKeyAction<T>(path: string) {
  const client = useQueryClient()
  return useMutation({
    mutationFn: (body?: unknown) => call<T>('post', path, body),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ME_KEY })
    },
  })
}

export const useClaimFreeKey = () =>
  useKeyAction<{ key: FreeKey; secret: string | null }>(
    '/api/meteorite/me/free_key'
  )
export const useRotateFreeKey = () =>
  useKeyAction<{ secret: string }>('/api/meteorite/me/free_key/rotate')
export const useRevokeFreeKey = () =>
  useKeyAction<{ revoked: boolean }>('/api/meteorite/me/free_key/revoke')
export const useAckFreeKey = () =>
  useKeyAction<{ ack: boolean }>('/api/meteorite/me/free_key/ack')
export const useSwitchFreeKey = () =>
  useKeyAction<{ continue: boolean }>('/api/meteorite/me/free_key/switch')
