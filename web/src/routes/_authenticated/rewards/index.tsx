import { createFileRoute } from '@tanstack/react-router'

import { Rewards } from '@/features/meteorite-rewards/rewards-page'

export const Route = createFileRoute('/_authenticated/rewards/')({
  component: Rewards,
})
