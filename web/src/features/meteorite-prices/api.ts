import { useQuery, useQueryClient } from '@tanstack/react-query'

import { api } from '@/lib/api'

import type { ModelPrices } from './price-adjust'

const QUERY_KEY = ['meteorite-prices']

export function useMeteoritePrices(enabled = true) {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const res = await api.get<{
        success: boolean
        message: string
        data: ModelPrices[]
      }>('/api/option/meteorite_prices')
      if (!res.data.success) throw new Error(res.data.message)
      return Array.isArray(res.data.data) ? res.data.data : []
    },
    enabled,
    refetchOnWindowFocus: false,
  })
}

export function useRefreshMeteoritePrices() {
  const client = useQueryClient()
  return () => client.invalidateQueries({ queryKey: QUERY_KEY })
}
