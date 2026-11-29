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
import { useNavigate, useSearch } from '@tanstack/react-router'
import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'

import { SectionPageLayout } from '@/components/layout'
import { MigrationBanner } from '@/features/meteorite-rewards/rewards-page'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import { ApiKeysDialogs } from './components/api-keys-dialogs'
import { ApiKeysPrimaryButtons } from './components/api-keys-primary-buttons'
import { ApiKeysProvider, useApiKeys } from './components/api-keys-provider'
import { ApiKeysTable } from './components/api-keys-table'
import { MeteoriteKeysList } from './components/meteorite-keys-list'

export function ApiKeys() {
  const { t } = useTranslation()
  const isAdmin = useAuthStore((s) => (s.auth.user?.role ?? 0) >= ROLE.ADMIN)

  // meteorite: users get the Observatory key list (ApiKeysScreen) in the same 1200px page as
  // Overview, Usage and Rewards; admins keep new-api's full-width table
  if (!isAdmin) {
    return (
      <ApiKeysProvider>
        <div className='mx-auto box-border w-full max-w-[1200px] overflow-y-auto px-8 pt-8 pb-12 text-sm max-lg:px-4 max-lg:pt-6'>
          <div className='mb-6 flex flex-wrap items-start justify-between gap-3'>
            <h1 className='text-2xl leading-8 font-semibold tracking-[-0.01em]'>
              {t('API Keys')}
            </h1>
            <ApiKeysPrimaryButtons />
          </div>
          <div className='grid gap-4'>
            <MigrationBanner />
            <MeteoriteKeysList />
          </div>
        </div>
        <ApiKeysDialogs />
        <OpenCreateFromSearch />
      </ApiKeysProvider>
    )
  }

  return (
    <ApiKeysProvider>
      <SectionPageLayout fixedContent>
        <SectionPageLayout.Title>{t('API Keys')}</SectionPageLayout.Title>
        <SectionPageLayout.Actions>
          <ApiKeysPrimaryButtons />
        </SectionPageLayout.Actions>
        <SectionPageLayout.Content>
          <MigrationBanner />
          <ApiKeysTable />
        </SectionPageLayout.Content>
      </SectionPageLayout>

      <ApiKeysDialogs />
    </ApiKeysProvider>
  )
}

// meteorite: /keys?create=true opens the create dialog once, then drops the flag from the address
function OpenCreateFromSearch() {
  const { create } = useSearch({ from: '/_authenticated/keys/' })
  const navigate = useNavigate({ from: '/keys/' })
  const { setOpen } = useApiKeys()
  useEffect(() => {
    if (!create) return
    setOpen('create')
    void navigate({
      search: (prev) => ({ ...prev, create: undefined }),
      replace: true,
    })
  }, [create, navigate, setOpen])
  return null
}
