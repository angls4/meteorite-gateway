/*
Copyright (C) 2023-2026 QuantumNous

This program is free software: you can redistribute it and/or modify
it under the terms of the GNU Affero General Public License as
published by the Free Software Foundation, either version 3 of the
License, or (at your option) any later version.

This program is distributed in the hope that it will be useful,
but WITHOUT ANY WARRANTY; without even the implied warranty of
MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
GNU Affero General Public License for more details.

You should have received a copy of the GNU Affero General Public License
along with this program. If not, see <https://www.gnu.org/licenses/>.

For commercial licensing, please contact support@quantumnous.com
*/
import { useMemo } from 'react'

import { PublicLayout } from '@/components/layout'

import { EXCLUDED_GROUPS } from './constants'
import { usePricingData } from './hooks/use-pricing-data'
import { MeteoriteModelSquare } from './meteorite-model-square'

export function Pricing() {
  const {
    models,
    groupRatio,
    usableGroup,
    isLoading,
  } = usePricingData()

  const availableGroups = useMemo(
    () =>
      Object.keys(usableGroup || {}).filter(
        (g) => !EXCLUDED_GROUPS.includes(g)
      ),
    [usableGroup]
  )

  // meteorite: only admins reach /pricing (the route sends everyone else to meteorite.run/model,
  // D-148). They get the Observatory list under the admin header with the groups, their ratios,
  // the billing type and the endpoints; a model name opens new-api's admin model page
  return (
    <PublicLayout showMainContainer={false}>
      <main id='content' className='pt-16'>
        <MeteoriteModelSquare
          models={models || []}
          isLoading={isLoading}
          admin={{ groupRatio: groupRatio || {}, groups: availableGroups }}
        />
      </main>
    </PublicLayout>
  )
}
