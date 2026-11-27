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
// meteorite: the usage page of the Observatory design system (UsageScreen) for non-admin users:
// today's cost and saving, the balance with the days it lasts, filters, and one row per request
// with where it was paid from, its cost, the price applied and the saving against the official
// price (R-077). No channel, group, ratio or router field is shown (D-048).
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { getUserQuotaDates } from '@/features/dashboard/api'
import { getApiKeys } from '@/features/keys/api'
import { toIntlLocale } from '@/i18n/languages'
import {
  formatCurrencyFromUSD,
  formatQuotaWithCurrency,
  getCurrencyDisplay,
} from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import { getUserLogs } from '../api'
import type { UsageLog } from '../data/schema'

type Range = 'today' | '7d' | '30d'
const PAGE = 50

type Row = {
  log: UsageLog
  free: boolean
  chargedUSD: number
  officialUSD: number | null
  cacheTokens: number
  priceIn: number | null
  priceOut: number | null
}

function startOf(range: Range): number {
  const now = new Date()
  if (range === 'today') {
    now.setHours(0, 0, 0, 0)
    return Math.floor(now.getTime() / 1000)
  }
  const days = range === '7d' ? 7 : 30
  return Math.floor(Date.now() / 1000) - days * 24 * 60 * 60
}

function readRow(log: UsageLog, quotaPerUnit: number): Row {
  let other: Record<string, unknown> = {}
  try {
    other = log.other ? (JSON.parse(log.other) as Record<string, unknown>) : {}
  } catch {
    other = {}
  }
  const num = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? v : null
  const free = other.billing_source === 'free'
  const modelRatio = num(other.model_ratio)
  const groupRatio = num(other.group_ratio) ?? 1
  const completionRatio = num(other.completion_ratio) ?? 1
  const priceIn = modelRatio != null ? modelRatio * groupRatio * 2 : null
  return {
    log,
    free,
    chargedUSD: free ? 0 : log.quota / quotaPerUnit,
    officialUSD: num(other.meteorite_official_usd),
    cacheTokens: num(other.cache_tokens) ?? 0,
    priceIn,
    priceOut: priceIn != null ? priceIn * completionRatio : null,
  }
}

const control =
  'border-input bg-muted text-foreground focus-visible:outline-ring min-h-10 rounded-md border px-3 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 max-sm:min-h-11'

export function MeteoriteUsage() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const user = useAuthStore((s) => s.auth.user)
  const quotaPerUnit = getCurrencyDisplay().config.quotaPerUnit
  const [range, setRange] = useState<Range>('today')
  const [key, setKey] = useState('')
  const [model, setModel] = useState('')
  const [pages, setPages] = useState(1)

  const keysQuery = useQuery({
    queryKey: ['meteorite', 'usage', 'keys'],
    queryFn: async () =>
      (await getApiKeys({ p: 1, size: 100 })).data?.items ?? [],
    staleTime: 60 * 1000,
  })

  const logsQuery = useQuery({
    queryKey: ['meteorite', 'usage', 'logs', range, key, model, pages],
    queryFn: async () => {
      const res = await getUserLogs({
        p: 1,
        page_size: PAGE * pages,
        type: 2,
        start_timestamp: startOf(range),
        end_timestamp: Math.floor(Date.now() / 1000),
        token_name: key || undefined,
        model_name: model || undefined,
      })
      if (!res.success) throw new Error(res.message || 'Request failed')
      return {
        items: (res.data?.items ?? []) as UsageLog[],
        total: res.data?.total ?? 0,
      }
    },
  })

  const todayQuery = useQuery({
    queryKey: ['meteorite', 'usage', 'today'],
    queryFn: async () => {
      const res = await getUserLogs({
        p: 1,
        page_size: 1000,
        type: 2,
        start_timestamp: startOf('today'),
        end_timestamp: Math.floor(Date.now() / 1000),
      })
      if (!res.success) throw new Error(res.message || 'Request failed')
      return (res.data?.items ?? []) as UsageLog[]
    },
    staleTime: 60 * 1000,
  })

  const weekQuery = useQuery({
    queryKey: ['meteorite', 'usage', 'week'],
    queryFn: async () => {
      const end = Math.floor(Date.now() / 1000)
      return requireServerSuccess(
        await getUserQuotaDates({
          start_timestamp: end - 7 * 24 * 60 * 60,
          end_timestamp: end,
          default_time: 'day',
        })
      )
    },
    staleTime: 5 * 60 * 1000,
  })

  const rows = useMemo(
    () => (logsQuery.data?.items ?? []).map((l) => readRow(l, quotaPerUnit)),
    [logsQuery.data?.items, quotaPerUnit]
  )
  const models = useMemo(
    () =>
      [...new Set(rows.map((r) => r.log.model_name).filter(Boolean))].sort(),
    [rows]
  )

  const today = useMemo(() => {
    let spent = 0
    let saved = 0
    let hasSaving = false
    for (const log of todayQuery.data ?? []) {
      const r = readRow(log, quotaPerUnit)
      spent += r.chargedUSD
      if (r.officialUSD != null) {
        saved += Math.max(r.officialUSD - r.chargedUSD, 0)
        hasSaving = true
      }
    }
    return { spent, saved, hasSaving }
  }, [todayQuery.data, quotaPerUnit])

  const balanceUSD = Number(user?.quota ?? 0) / quotaPerUnit
  const weekUSD = useMemo(() => {
    let q = 0
    for (const row of weekQuery.data?.data ?? []) q += Number(row.quota ?? 0)
    return q / quotaPerUnit
  }, [weekQuery.data?.data, quotaPerUnit])
  const perDay = weekUSD / 7
  const daysLeft = perDay > 0 ? balanceUSD / perDay : null

  const time = (unix: number) =>
    new Intl.DateTimeFormat(locale, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(unix * 1000)
  const usd = (v: number | null) => (v == null ? '–' : formatCurrencyFromUSD(v))
  const saving = (r: Row) =>
    r.officialUSD == null ? '–' : usd(Math.max(r.officialUSD - r.chargedUSD, 0))
  const tokens = (r: Row) => (
    <span className='font-mono text-[13px] whitespace-nowrap tabular-nums'>
      {formatNumber(r.log.prompt_tokens, locale)}{' '}
      <span className='text-muted-foreground'>·</span>{' '}
      {formatNumber(r.log.completion_tokens, locale)}{' '}
      <span className='text-muted-foreground'>·</span>{' '}
      {formatNumber(r.cacheTokens, locale)}
    </span>
  )
  const paidFrom = (r: Row) => (
    <span className='font-mono text-[13px] whitespace-nowrap'>
      {r.free ? t('Free tokens') : t('Balance')}
    </span>
  )
  const price = (r: Row) =>
    r.priceIn == null ? '–' : `${usd(r.priceIn)} / ${usd(r.priceOut)}`

  const ranges: { id: Range; label: string }[] = [
    { id: 'today', label: t('Today') },
    { id: '7d', label: t('7 days') },
    { id: '30d', label: t('30 days') },
  ]
  const total = logsQuery.data?.total ?? 0

  return (
    <div className='mx-auto box-border w-full max-w-[1200px] overflow-y-auto px-8 pt-8 pb-12 text-sm max-lg:px-4 max-lg:pt-6'>
      <div className='mb-6'>
        <h1 className='text-2xl leading-8 font-semibold tracking-[-0.01em]'>
          {t('Usage')}
        </h1>
        <p className='text-muted-foreground mt-1 flex flex-wrap gap-x-6 gap-y-1 font-mono text-[13px] tabular-nums'>
          {!todayQuery.isError && (
            <span>
              {t('Today')}:{' '}
              <b className='text-foreground font-medium'>{usd(today.spent)}</b>{' '}
              {t('spent')}
              {today.hasSaving && (
                <>
                  {' · '}
                  {t('saved')}{' '}
                  <b className='text-foreground font-medium'>
                    {usd(today.saved)}
                  </b>{' '}
                  {t('vs official')}
                </>
              )}
            </span>
          )}
          <span>
            {t('Balance')}{' '}
            <b className='text-foreground font-medium'>
              {formatQuotaWithCurrency(user?.quota)}
            </b>
            {daysLeft != null && (
              <>
                {' · ≈ '}
                {t('{{days}} days left at your last 7 days of use', {
                  days: formatNumber(Math.floor(daysLeft), locale),
                })}
              </>
            )}
          </span>
        </p>
      </div>

      {daysLeft != null && daysLeft < 1 && (
        <div
          role='status'
          className='border-warn bg-card mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border px-4 py-3'
        >
          <p className='m-0 flex-[1_1_280px]'>
            <strong className='text-warn font-semibold'>
              {t('Your balance runs out in about {{hours}} h.', {
                hours: Math.max(Math.round(daysLeft * 24), 1),
              })}
            </strong>
          </p>
          <Link
            to='/wallet'
            className='bg-primary text-primary-foreground inline-flex min-h-8 items-center rounded-md px-3 text-[13px] font-semibold shadow-[var(--mt-edge-accent)]'
          >
            {t('Top-up')}
          </Link>
        </div>
      )}

      <div className='mb-4 flex flex-wrap items-center gap-3'>
        <span className='text-muted-foreground me-auto font-mono text-sm'>
          <b className='text-foreground font-medium'>
            {formatNumber(total, locale)}
          </b>{' '}
          {t('requests')}
        </span>
        <label className='sr-only' htmlFor='mt-usage-key'>
          {t('Key')}
        </label>
        <select
          id='mt-usage-key'
          className={control}
          value={key}
          onChange={(e) => {
            setKey(e.target.value)
            setPages(1)
          }}
        >
          <option value=''>{t('All keys')}</option>
          {(keysQuery.data ?? []).map((k) => (
            <option key={k.id} value={k.name}>
              {k.name}
            </option>
          ))}
        </select>
        <label className='sr-only' htmlFor='mt-usage-model'>
          {t('Model')}
        </label>
        <select
          id='mt-usage-model'
          className={control}
          value={model}
          onChange={(e) => {
            setModel(e.target.value)
            setPages(1)
          }}
        >
          <option value=''>{t('All models')}</option>
          {models.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <div
          role='group'
          aria-label={t('Time range')}
          className='border-input inline-flex gap-0.5 rounded-md border p-0.5'
        >
          {ranges.map((r) => (
            <button
              key={r.id}
              type='button'
              aria-pressed={range === r.id}
              onClick={() => {
                setRange(r.id)
                setPages(1)
              }}
              className={cn(
                'text-muted-foreground hover:text-foreground focus-visible:outline-ring min-h-9 rounded-sm px-3 text-[13px] font-semibold focus-visible:outline-2 max-sm:min-h-10',
                range === r.id &&
                  'bg-foreground text-background hover:text-background'
              )}
            >
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {logsQuery.isLoading && (
        <p className='border-border bg-card text-muted-foreground rounded-lg border p-6 text-[15px]'>
          {t('Loading usage…')}
        </p>
      )}
      {logsQuery.isError && (
        <div className='border-border bg-card grid gap-1 rounded-lg border p-6 text-[15px]'>
          <strong className='text-fail-text font-semibold'>
            {t('Error: usage could not load.')}
          </strong>
          <span className='text-muted-foreground'>
            {t('Reload the page in a few seconds.')}
          </span>
        </div>
      )}
      {!logsQuery.isLoading && !logsQuery.isError && rows.length === 0 && (
        <div className='border-border bg-card grid gap-1 rounded-lg border p-6 text-[15px]'>
          <strong className='font-semibold'>
            {t('No usage in this range yet.')}
          </strong>
          <span className='text-muted-foreground'>
            {t(
              'Requests from your tool show here a few seconds after they finish.'
            )}
          </span>
        </div>
      )}

      {rows.length > 0 && (
        <>
          <div
            className='border-border bg-card overflow-x-auto rounded-lg border max-sm:hidden'
            tabIndex={0}
            role='region'
            aria-label={t('Usage')}
          >
            <table className='w-full border-collapse text-sm'>
              <thead>
                <tr className='border-input border-b'>
                  {[
                    [t('Time'), false],
                    [t('Model'), false],
                    [t('Key'), false],
                    [t('Tokens (in · out · cache)'), false],
                    [t('Paid from'), false],
                    [t('Cost'), true],
                    [t('Price applied / 1M'), true],
                    [t('Saved'), true],
                  ].map(([h, right]) => (
                    <th
                      key={String(h)}
                      scope='col'
                      className={cn(
                        'text-muted-foreground px-3 py-3 align-bottom font-mono text-xs font-medium whitespace-nowrap',
                        right ? 'text-right' : 'text-left'
                      )}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr
                    key={r.log.id}
                    className='border-border border-b last:border-b-0'
                  >
                    <td className='text-muted-foreground h-12 px-3 font-mono text-xs whitespace-nowrap'>
                      {time(r.log.created_at)}
                    </td>
                    <th
                      scope='row'
                      className='px-3 text-left font-mono text-sm font-medium whitespace-nowrap'
                    >
                      {r.log.model_name}
                    </th>
                    <td className='px-3 font-mono text-[13px]'>
                      {r.log.token_name}
                    </td>
                    <td className='px-3'>{tokens(r)}</td>
                    <td className='px-3'>{paidFrom(r)}</td>
                    <td className='px-3 text-right font-mono tabular-nums'>
                      {usd(r.chargedUSD)}
                    </td>
                    <td className='text-muted-foreground px-3 text-right font-mono text-[13px] whitespace-nowrap tabular-nums'>
                      {price(r)}
                    </td>
                    <td className='px-3 text-right font-mono tabular-nums'>
                      {saving(r)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className='m-0 hidden list-none gap-3 p-0 max-sm:grid'>
            {rows.map((r) => (
              <li
                key={r.log.id}
                className='border-border bg-card grid gap-2 rounded-lg border p-4'
              >
                <div className='flex items-baseline justify-between gap-3'>
                  <p className='m-0 font-mono text-[15px] font-medium'>
                    {r.log.model_name}
                  </p>
                  <span className='text-muted-foreground font-mono text-xs'>
                    {time(r.log.created_at)}
                  </span>
                </div>
                <p className='text-muted-foreground m-0 flex flex-wrap gap-x-3 font-mono text-[13px]'>
                  <span>{r.log.token_name}</span>
                  {paidFrom(r)}
                </p>
                {tokens(r)}
                <dl className='m-0 grid grid-cols-2 gap-2'>
                  <div>
                    <dt className='text-muted-foreground font-mono text-xs'>
                      {t('Cost')}
                    </dt>
                    <dd className='m-0 font-mono tabular-nums'>
                      {usd(r.chargedUSD)}
                    </dd>
                  </div>
                  <div>
                    <dt className='text-muted-foreground font-mono text-xs'>
                      {t('Saved')}
                    </dt>
                    <dd className='m-0 font-mono tabular-nums'>{saving(r)}</dd>
                  </div>
                </dl>
              </li>
            ))}
          </ul>
          {rows.length < total && (
            <button
              type='button'
              onClick={() => setPages((p) => p + 1)}
              className='border-input bg-card text-foreground mt-4 inline-flex min-h-10 items-center rounded-md border px-4 text-[15px] font-semibold max-sm:min-h-11 max-sm:w-full max-sm:justify-center'
            >
              {t('Show more')}
            </button>
          )}
        </>
      )}
    </div>
  )
}
