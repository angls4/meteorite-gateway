// meteorite: the Usage page of the Observatory design system (R-077 v2, D-157): one range, one
// filter and three views, Overview, Breakdown and Requests, after the owner's reference (I-010).
// No channel, group, ratio or router field is shown (D-048).
import { useQuery } from '@tanstack/react-query'
import { getRouteApi, Link, useNavigate } from '@tanstack/react-router'
import { X } from 'lucide-react'
import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatCurrencyFromUSD, formatQuotaWithCurrency, getCurrencyDisplay } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import {
  type PaidFrom,
  type UsageFilter,
  type UsageMode,
  type UsageRange,
  useUsageSummary,
} from './api'
import { Breakdown } from './breakdown'
import type { Fmt } from './lib'
import { Overview } from './overview'
import { Segmented } from './parts'
import { Requests } from './requests'

const route = getRouteApi('/_authenticated/usage/')

const control =
  'border-input bg-muted text-foreground focus-visible:outline-ring min-h-10 w-full rounded-md border px-3 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2'

export function UsagePage() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const search = route.useSearch()
  const navigate = useNavigate({ from: '/usage/' })
  const user = useAuthStore((s) => s.auth.user)
  const quotaPerUnit = getCurrencyDisplay().config.quotaPerUnit

  const mode: UsageMode = search.mode ?? 'overview'
  const range: UsageRange = search.range ?? '7d'
  const filter: UsageFilter = {
    model: search.model ?? '',
    key: search.key ?? '',
    paid: (search.paid ?? '') as PaidFrom,
  }
  const summary = useUsageSummary(range, filter)
  // The model and key lists of the filter come from the range without a filter.
  const unfiltered = useUsageSummary(range, { model: '', key: '', paid: '' })

  const set = (patch: Record<string, string | number | undefined>) =>
    void navigate({
      search: (prev) => {
        const next: Record<string, unknown> = { ...prev, ...patch }
        if (!('p' in patch)) delete next.p
        for (const k of Object.keys(next)) if (next[k] === '') delete next[k]
        return next
      },
      replace: true,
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
  const balanceUSD = Number(user?.quota ?? 0) / quotaPerUnit
  const weekUSD = useMemo(() => {
    let q = 0
    for (const row of weekQuery.data?.data ?? []) q += Number(row.quota ?? 0)
    return q / quotaPerUnit
  }, [weekQuery.data?.data, quotaPerUnit])
  const daysLeft = weekUSD > 0 ? balanceUSD / (weekUSD / 7) : null

  const zone = summary.data?.timezone
  const fmt: Fmt = useMemo(() => {
    const compact = new Intl.NumberFormat(locale, {
      notation: 'compact',
      maximumFractionDigits: 1,
    })
    const pct = new Intl.NumberFormat(locale, {
      style: 'percent',
      maximumFractionDigits: 1,
    })
    const secs = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 })
    const opts = (o: Intl.DateTimeFormatOptions) =>
      new Intl.DateTimeFormat(locale, { ...o, timeZone: zone })
    const day = opts({ day: 'numeric', month: 'short' })
    const hour = opts({ hour: '2-digit', minute: '2-digit' })
    const dayLong = opts({ weekday: 'short', day: 'numeric', month: 'short' })
    const hourLong = opts({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
    const dateTime = opts({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', second: '2-digit' })
    return {
      usd: (v) =>
        v > 0 && v < 0.01 ? `<${formatCurrencyFromUSD(0.01)}` : formatCurrencyFromUSD(v),
      num: (v) => formatNumber(v, locale),
      compact: (v) => compact.format(v),
      pct: (v) => pct.format(v),
      secs: (v) => `${secs.format(v)} ${t('sec (usage)')}`,
      bucket: (u, h) => (h ? hour : day).format(u * 1000),
      bucketLong: (u, h) => (h ? hourLong : dayLong).format(u * 1000),
      dateTime: (u) => dateTime.format(u * 1000),
    }
  }, [locale, zone, t])

  const modes: { id: UsageMode; label: string }[] = [
    { id: 'overview', label: t('Overview') },
    { id: 'breakdown', label: t('Breakdown') },
    { id: 'requests', label: t('Requests (usage)') },
  ]
  const ranges: { id: UsageRange; label: string }[] = [
    { id: '24h', label: t('24 hours') },
    { id: '7d', label: t('7 days') },
    { id: '30d', label: t('30 days') },
  ]
  const paidLabel = (p: PaidFrom) =>
    ({ free: t('Free tokens'), balance: t('Balance'), '': t('Any') })[p]
  const chips = [
    filter.model && { k: 'model', text: `${t('Model')}: ${filter.model}` },
    filter.key && { k: 'key', text: `${t('Key')}: ${filter.key}` },
    filter.paid && { k: 'paid', text: `${t('Paid from')}: ${paidLabel(filter.paid)}` },
  ].filter(Boolean) as { k: string; text: string }[]
  const modelNames = unfiltered.data?.models.map((m) => m.name) ?? []
  const keyNames = unfiltered.data?.keys.map((k) => k.name) ?? []

  return (
    // The dashboard's main hides overflow, so the page scrolls in this full-width wrapper.
    <div className='min-h-0 flex-1 overflow-y-auto'>
    <div className='mx-auto box-border w-full max-w-[1200px] px-8 pt-8 pb-12 text-sm max-lg:px-4 max-lg:pt-6'>
      <div className='mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-2'>
        <h1 className='text-2xl leading-8 font-semibold tracking-[-0.01em]'>
          {t('Usage')}
        </h1>
        <p className='text-muted-foreground m-0 font-mono text-[13px] tabular-nums'>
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

      <div className='mb-4 flex flex-wrap items-center gap-2'>
        <Segmented
          label={t('Time range')}
          value={range}
          options={ranges}
          onChange={(v) => set({ range: v })}
        />
        <Segmented
          label={t('Usage view')}
          value={mode}
          options={modes}
          onChange={(v) => set({ mode: v })}
        />
        <Popover>
          <PopoverTrigger
            className={cn(
              'border-input text-foreground hover:bg-muted focus-visible:outline-ring inline-flex min-h-10 items-center gap-2 rounded-md border px-3 text-[13px] font-semibold focus-visible:outline-2',
              chips.length > 0 && 'border-foreground'
            )}
          >
            {t('Filter')}
            {chips.length > 0 && (
              <span className='bg-foreground text-background rounded-sm px-1.5 font-mono text-xs'>
                {chips.length}
              </span>
            )}
          </PopoverTrigger>
          <PopoverContent align='start' className='grid w-72 gap-3'>
            <label className='grid gap-1'>
              <span className='text-muted-foreground font-mono text-xs'>{t('Model')}</span>
              <select
                className={control}
                value={filter.model}
                onChange={(e) => set({ model: e.target.value })}
              >
                <option value=''>{t('All models')}</option>
                {[...new Set([...modelNames, filter.model].filter(Boolean))].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </label>
            <label className='grid gap-1'>
              <span className='text-muted-foreground font-mono text-xs'>{t('API key')}</span>
              <select
                className={control}
                value={filter.key}
                onChange={(e) => set({ key: e.target.value })}
              >
                <option value=''>{t('All keys')}</option>
                {[...new Set([...keyNames, filter.key].filter(Boolean))].map((k) => (
                  <option key={k} value={k}>
                    {k}
                  </option>
                ))}
              </select>
            </label>
            <label className='grid gap-1'>
              <span className='text-muted-foreground font-mono text-xs'>{t('Paid from')}</span>
              <select
                className={control}
                value={filter.paid}
                onChange={(e) => set({ paid: e.target.value })}
              >
                <option value=''>{t('Any')}</option>
                <option value='balance'>{t('Balance')}</option>
                <option value='free'>{t('Free tokens')}</option>
              </select>
            </label>
          </PopoverContent>
        </Popover>
        {chips.map((c) => (
          <button
            key={c.k}
            type='button'
            onClick={() => set({ [c.k]: '' })}
            className='border-input bg-muted hover:border-foreground inline-flex min-h-10 max-w-full items-center gap-1.5 rounded-md border px-3 font-mono text-[13px]'
            aria-label={t('Remove filter {{filter}}', { filter: c.text })}
          >
            <span className='truncate'>{c.text}</span>
            <X className='size-3.5 shrink-0' aria-hidden='true' />
          </button>
        ))}
      </div>

      {mode === 'overview' && <Overview query={summary} fmt={fmt} />}
      {mode === 'breakdown' && (
        <Breakdown
          query={summary}
          fmt={fmt}
          onPick={(by, name) => set({ [by]: name, mode: 'requests' })}
        />
      )}
      {mode === 'requests' && (
        <Requests
          start={summary.data?.start ?? 0}
          filter={filter}
          kind={search.kind ?? 'all'}
          page={search.p ?? 1}
          fmt={fmt}
          onKind={(k) => set({ kind: k === 'all' ? '' : k })}
          onPage={(p) => set({ p })}
        />
      )}
    </div>
    </div>
  )
}
