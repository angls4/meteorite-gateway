// meteorite: the user's Usage page (R-077 v2, D-157)
import { createFileRoute } from '@tanstack/react-router'
import z from 'zod'

import { UsagePage } from '@/features/meteorite-usage/usage-page'

const usageSearchSchema = z.object({
  mode: z.enum(['overview', 'breakdown', 'requests']).optional().catch(undefined),
  range: z.enum(['24h', '7d', '30d']).optional().catch(undefined),
  model: z.string().optional().catch(undefined),
  key: z.string().optional().catch(undefined),
  paid: z.enum(['free', 'balance']).optional().catch(undefined),
  kind: z.enum(['all', 'ok', 'failed', 'topup']).optional().catch(undefined),
  p: z.number().int().min(1).optional().catch(undefined),
})

export const Route = createFileRoute('/_authenticated/usage/')({
  validateSearch: usageSearchSchema,
  component: UsagePage,
})
