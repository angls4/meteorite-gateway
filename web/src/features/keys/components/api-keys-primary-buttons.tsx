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
import { ChevronDown, Globe, Plus } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { CopyButton } from '@/components/copy-button'
import { LoadingState } from '@/components/loading-state'
import { Button } from '@/components/ui/button'
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle,
} from '@/components/ui/item'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import { useApiInfo } from '@/features/dashboard/hooks/use-status-data'
import { useStatus } from '@/hooks/use-status'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'
import { meteoriteSiteUrl } from '@/lib/meteorite-site'

import { useApiKeys } from './api-keys-provider'

export function ApiKeysPrimaryButtons() {
  const { t } = useTranslation()
  const { setOpen } = useApiKeys()
  const { status, loading } = useStatus()
  const { items } = useApiInfo()
  const isAdmin = useAuthStore((s) => (s.auth.user?.role ?? 0) >= ROLE.ADMIN)
  const serverAddress =
    (typeof status?.server_address === 'string' &&
      status.server_address.trim()) ||
    ''
  const addresses = items.length
    ? items
    : [
        {
          url: serverAddress || window.location.origin,
          route: serverAddress ? t('Default API address') : t('Current domain'),
          description: '',
        },
      ]

  return (
    <div className='flex flex-wrap gap-2'>
      <Popover>
        <PopoverTrigger render={<Button variant='outline' size='sm' />}>
          <Globe aria-hidden='true' />
          {t('API Addresses')}
          <ChevronDown aria-hidden='true' />
        </PopoverTrigger>
        <PopoverContent
          align='end'
          className='max-h-[min(28rem,var(--available-height))] w-96 max-w-[calc(100vw-2rem)] overflow-y-auto'
        >
          {!isAdmin ? (
            <MeteoriteBaseUrls
              urls={addresses.map((a) => a.url)}
              loading={loading}
            />
          ) : (
            <>
          <PopoverTitle>{t('API Addresses')}</PopoverTitle>
          {loading ? (
            <LoadingState inline size='sm' message={t('Loading...')} />
          ) : (
            <ItemGroup>
              {addresses.map((address) => (
                <Item
                  key={address.url}
                  role='listitem'
                  variant='muted'
                  size='xs'
                  className='flex-nowrap items-start'
                >
                  <ItemContent className='min-w-0 gap-1'>
                    <ItemTitle className='line-clamp-none break-all'>
                      {address.route}
                    </ItemTitle>
                    <code className='text-xs break-all select-text'>
                      {address.url}
                    </code>
                    {address.description && (
                      <ItemDescription className='line-clamp-none break-words'>
                        {address.description}
                      </ItemDescription>
                    )}
                  </ItemContent>
                  <ItemActions>
                    <CopyButton
                      value={address.url}
                      size='sm'
                      tooltip={t('Copy API URL')}
                      aria-label={`${t('Copy API URL')}: ${address.url}`}
                    />
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          )}
            </>
          )}
        </PopoverContent>
      </Popover>
      <Button size='sm' onClick={() => setOpen('create')}>
        <Plus className='h-4 w-4' />
        {t('Create API Key')}
      </Button>
    </div>
  )
}

// meteorite: for users the popover says what the address is for: the base URL their tool takes with
// the key, with /v1 for OpenAI-style clients and without it for Anthropic-style ones, as the
// quickstart on meteorite.run/docs shows per tool.
function MeteoriteBaseUrls(props: { urls: string[]; loading: boolean }) {
  const { t } = useTranslation()
  const rows = (url: string) => {
    const base = url.replace(/\/+$/, '')
    return [
      { label: t('Claude Code, Anthropic SDK'), value: base },
      { label: t('OpenAI SDK, curl'), value: `${base}/v1` },
    ]
  }
  return (
    <div className='grid gap-3 text-sm'>
      <div className='grid gap-1'>
        <PopoverTitle>{t('Address for your tool')}</PopoverTitle>
        <p className='text-muted-foreground m-0 text-[13px] leading-5'>
          {t('Put it in your tool as the base URL, together with your API key.')}
        </p>
      </div>
      {props.loading ? (
        <LoadingState inline size='sm' message={t('Loading...')} />
      ) : (
        props.urls.map((url) => (
          <dl key={url} className='m-0 grid gap-2'>
            {rows(url).map((row) => (
              <div
                key={row.value}
                className='border-border bg-muted/40 flex items-start justify-between gap-2 rounded-md border px-3 py-2'
              >
                <div className='grid min-w-0 gap-0.5'>
                  <dt className='text-muted-foreground font-mono text-xs'>
                    {row.label}
                  </dt>
                  <dd className='m-0 font-mono text-[13px] break-all select-text'>
                    {row.value}
                  </dd>
                </div>
                <CopyButton
                  value={row.value}
                  size='sm'
                  tooltip={t('Copy API URL')}
                  aria-label={`${t('Copy API URL')}: ${row.value}`}
                />
              </div>
            ))}
          </dl>
        ))
      )}
      <a
        href={meteoriteSiteUrl('/docs#quickstart')}
        target='_blank'
        rel='noreferrer'
        className='text-accent-text text-[13px] underline underline-offset-3'
      >
        {t('Setup for each tool in the docs')}
      </a>
    </div>
  )
}
