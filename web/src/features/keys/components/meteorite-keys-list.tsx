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
// meteorite: the API keys page of the Observatory design system (ApiKeysScreen) for non-admin
// users: one list with the masked key in mono, the continue-from-balance state as a word and the
// actions in sight. It reuses new-api's create, edit and revoke dialogs through the provider.
import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { toIntlLocale } from '@/i18n/languages'
import { cn } from '@/lib/utils'

import { getApiKeys } from '../api'
import type { ApiKey } from '../types'
import { useApiKeys } from './api-keys-provider'

const actionClass =
  'border-input text-foreground hover:bg-muted focus-visible:outline-ring inline-flex min-h-8 items-center rounded-md border px-3 text-[13px] font-semibold whitespace-nowrap focus-visible:outline-2 focus-visible:outline-offset-2 max-sm:min-h-11'

function maskKey(key: string): string {
  const raw = key.replace(/^sk-/, '')
  return `sk-…${raw.slice(-4)}`
}

export function MeteoriteKeysList() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const {
    setOpen,
    setCurrentRow,
    refreshTrigger,
    resolveRealKey,
    markKeyCopied,
    copiedKeyId,
    loadingKeys,
  } = useApiKeys()

  const query = useQuery({
    queryKey: ['meteorite', 'keys', refreshTrigger],
    queryFn: async () => {
      const res = await getApiKeys({ p: 1, size: 100 })
      if (!res.success) throw new Error(res.message || 'Request failed')
      return res.data?.items ?? []
    },
  })

  const date = (unix: number) =>
    unix > 0
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: 'medium',
          timeStyle: 'short',
        }).format(unix * 1000)
      : '–'

  const copy = async (row: ApiKey) => {
    const full = await resolveRealKey(row.id)
    if (!full) return
    await navigator.clipboard.writeText(full)
    markKeyCopied(row.id)
    toast.success(t('Key copied'))
  }
  const edit = (row: ApiKey) => {
    setCurrentRow(row)
    setOpen('update')
  }
  const revoke = (row: ApiKey) => {
    setCurrentRow(row)
    setOpen('delete')
  }

  const state = (row: ApiKey) => (
    <span className='inline-flex items-center gap-1.5 font-mono text-[13px] whitespace-nowrap'>
      <span
        aria-hidden='true'
        className={cn(
          'size-2 rounded-full border-[1.5px]',
          row.meteorite_continue
            ? 'bg-foreground border-foreground'
            : 'border-muted-foreground'
        )}
      />
      {row.meteorite_continue ? t('On') : t('Off')}
    </span>
  )

  const statusWord = (row: ApiKey) => {
    const words: Record<number, string> = {
      1: t('Active'),
      2: t('Disabled'),
      3: t('Expired'),
      4: t('Used up'),
    }
    return (
      <span className='font-mono text-[13px] whitespace-nowrap'>
        {words[row.status] ?? '–'}
      </span>
    )
  }

  const actions = (row: ApiKey) => (
    <div className='flex flex-wrap gap-1'>
      <button
        type='button'
        className={actionClass}
        onClick={() => void copy(row)}
        disabled={loadingKeys[row.id]}
      >
        {copiedKeyId === row.id ? t('Copied') : t('Copy key')}
      </button>
      <button type='button' className={actionClass} onClick={() => edit(row)}>
        {t('Edit')}
      </button>
      <button
        type='button'
        className={cn(actionClass, 'text-fail-text')}
        onClick={() => revoke(row)}
      >
        {t('Revoke')}
      </button>
    </div>
  )

  if (query.isLoading) {
    return (
      <p className='text-muted-foreground border-border bg-card rounded-lg border p-6 text-[15px]'>
        {t('Loading keys…')}
      </p>
    )
  }
  if (query.isError) {
    return (
      <div className='border-border bg-card grid gap-1 rounded-lg border p-6 text-[15px]'>
        <strong className='text-fail-text font-semibold'>
          {t('Error: the keys could not load.')}
        </strong>
        <span className='text-muted-foreground'>
          {t('Reload the page. Your keys keep working.')}
        </span>
      </div>
    )
  }
  const keys = query.data ?? []
  if (keys.length === 0) {
    return (
      <div className='border-border bg-card grid justify-items-start gap-3 rounded-lg border p-6 text-[15px]'>
        <strong className='font-semibold'>{t('No keys yet.')}</strong>
        <span className='text-muted-foreground'>
          {t(
            'Create a key, then put it in your tool. It uses your free tokens first.'
          )}
        </span>
      </div>
    )
  }

  return (
    <div className='grid gap-3'>
      <p className='text-muted-foreground m-0 text-sm'>
        {t('Each key uses your free tokens first.')}
      </p>
      <div
        className='border-border bg-card overflow-x-auto rounded-lg border max-sm:hidden'
        tabIndex={0}
        role='region'
        aria-label={t('API Keys')}
      >
        <table className='w-full border-collapse text-sm'>
          <thead>
            <tr className='border-input border-b'>
              {[
                t('Name'),
                t('Key'),
                t('Status'),
                t('Continue from balance'),
                t('Created'),
                t('Last used'),
              ].map((h) => (
                <th
                  key={h}
                  scope='col'
                  className='text-muted-foreground px-4 py-3 text-left align-bottom font-mono text-xs font-medium whitespace-nowrap'
                >
                  {h}
                </th>
              ))}
              <th scope='col' className='px-4 py-3'>
                <span className='sr-only'>{t('Actions')}</span>
              </th>
            </tr>
          </thead>
          <tbody>
            {keys.map((row) => (
              <tr
                key={row.id}
                className='border-border border-b last:border-b-0'
              >
                <th
                  scope='row'
                  className='h-12 px-4 text-left font-mono text-sm font-medium'
                >
                  {row.name}
                </th>
                <td className='text-muted-foreground px-4 font-mono text-[13px]'>
                  {maskKey(row.key)}
                </td>
                <td className='px-4'>{statusWord(row)}</td>
                <td className='px-4'>{state(row)}</td>
                <td className='text-muted-foreground px-4 font-mono text-xs whitespace-nowrap'>
                  {date(row.created_time)}
                </td>
                <td className='text-muted-foreground px-4 font-mono text-xs whitespace-nowrap'>
                  {date(row.accessed_time)}
                </td>
                <td className='px-4 py-2'>{actions(row)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <ul className='m-0 hidden list-none gap-3 p-0 max-sm:grid'>
        {keys.map((row) => (
          <li
            key={row.id}
            className='border-border bg-card grid gap-2 rounded-lg border p-4'
          >
            <div className='flex items-baseline justify-between gap-3'>
              <p className='m-0 font-mono text-[15px] font-medium'>
                {row.name}
              </p>
              <span className='text-muted-foreground font-mono text-[13px]'>
                {maskKey(row.key)}
              </span>
            </div>
            <p className='text-muted-foreground m-0 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm'>
              {statusWord(row)}
              <span className='flex items-center gap-2'>
                {t('Continue from balance')}: {state(row)}
              </span>
            </p>
            {actions(row)}
          </li>
        ))}
      </ul>
    </div>
  )
}
