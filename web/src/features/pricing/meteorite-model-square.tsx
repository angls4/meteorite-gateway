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
// meteorite: the model list of the Observatory design system (ModelSquare, ModelTable) at
// /pricing: every model with what a user pays, the gap to the official price with its source and
// date, the latest check and whether free tokens cover it (R-056, R-059, R-041). A failed model
// stays listed. No group, ratio or router name is shown to users (D-048); an admin also gets the
// groups with their ratios, the billing type and the endpoints.
import { Link } from '@tanstack/react-router'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'
import { cn } from '@/lib/utils'
import { meteoriteSiteUrl } from '@/lib/meteorite-site'

import {
  pct,
  signedPercent,
  vendorName,
  type Verdict,
  useLatestReports,
  useModelPrices,
  usePublicPools,
  type Row,
  modelKey,
} from './lib/meteorite-data'
import type { PricingModel } from './types'

const choiceClass =
  'text-muted-foreground hover:bg-card hover:text-foreground flex min-h-9 cursor-pointer items-center justify-between gap-2 rounded-md px-2 text-sm has-[input:checked]:bg-card has-[input:checked]:text-foreground has-[input:checked]:font-semibold has-[input:focus-visible]:outline-2 has-[input:focus-visible]:outline-ring max-sm:min-h-11'

export type ModelSquareAdmin = {
  groupRatio: Record<string, number>
  groups: string[]
}

const ratioText = (ratio: number | undefined) =>
  ratio == null ? '' : `×${Number(ratio.toFixed(4))}`

export function MeteoriteModelSquare(props: {
  models: PricingModel[]
  isLoading: boolean
  admin?: ModelSquareAdmin
}) {
  const admin = props.admin
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const prices = useModelPrices()
  const reports = useLatestReports()
  const pools = usePublicPools()

  const [search, setSearch] = useState('')
  const [vendor, setVendor] = useState('')
  const [check, setCheck] = useState('')
  const [freeOnly, setFreeOnly] = useState('')
  const [group, setGroup] = useState('')
  const [billing, setBilling] = useState('')
  const [endpoint, setEndpoint] = useState('')
  const [sort, setSort] = useState<'name' | 'input' | 'output'>('name')
  const [unit, setUnit] = useState<'1m' | '1k'>('1m')
  const [view, setView] = useState<'table' | 'cards'>('table')
  const [filtersOpen, setFiltersOpen] = useState(false)

  const rows = useMemo<Row[]>(() => {
    const byModel = new Map(
      (reports.data ?? []).map((r) => [modelKey(r.model), r])
    )
    return props.models.map((m) => {
      const inPools = (pools.data ?? [])
        .filter((p) => (p.models ?? []).includes(m.model_name))
        .map((p) => p.name)
      return {
        name: m.model_name,
        vendor: m.vendor_name || '',
        description: m.description || '',
        price: prices.data?.[m.model_name] ?? null,
        report: byModel.get(modelKey(m.model_name)) ?? null,
        free: inPools.length > 0,
        pools: inPools,
        groups: m.enable_groups ?? [],
        perRequest: m.quota_type === 1,
        endpoints: m.supported_endpoint_types ?? [],
      }
    })
  }, [props.models, prices.data, reports.data, pools.data])

  const vendors = useMemo(
    () => [...new Set(rows.map((r) => r.vendor).filter(Boolean))].sort(),
    [rows]
  )
  const endpoints = useMemo(
    () => [...new Set(rows.flatMap((r) => r.endpoints))].sort(),
    [rows]
  )

  const shown = useMemo(() => {
    const q = search.trim().toLowerCase()
    const list = rows.filter((r) => {
      if (
        q &&
        !r.name.toLowerCase().includes(q) &&
        !r.vendor.toLowerCase().includes(q)
      ) {
        return false
      }
      if (vendor && r.vendor !== vendor) {
        return false
      }
      if (check) {
        const result = r.report?.identity?.result ?? 'none'
        if (result !== check) {
          return false
        }
      }
      if (freeOnly === 'yes' && !r.free) {
        return false
      }
      if (freeOnly === 'no' && r.free) {
        return false
      }
      if (group && !r.groups.includes(group)) {
        return false
      }
      if (billing && (billing === 'request') !== r.perRequest) {
        return false
      }
      if (endpoint && !r.endpoints.includes(endpoint)) {
        return false
      }
      return true
    })
    const value = (r: Row) =>
      (sort === 'input' ? r.price?.input : r.price?.output) ?? Infinity
    return [...list].sort((a, b) =>
      sort === 'name' ? a.name.localeCompare(b.name) : value(a) - value(b)
    )
  }, [rows, search, vendor, check, freeOnly, group, billing, endpoint, sort])

  const filtered = Boolean(
    search || vendor || check || freeOnly || group || billing || endpoint
  )
  const clear = () => {
    setSearch('')
    setVendor('')
    setCheck('')
    setFreeOnly('')
    setGroup('')
    setBilling('')
    setEndpoint('')
  }

  const money = (usdPer1m: number | undefined) => {
    if (usdPer1m == null) {
      return '–'
    }
    const v = unit === '1k' ? usdPer1m / 1000 : usdPer1m
    return `USD ${v.toLocaleString(locale, { maximumFractionDigits: unit === '1k' ? 6 : 4 })}`
  }
  const date = (iso: string | null | undefined) =>
    iso
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
          new Date(iso)
        )
      : ''
  const ago = (iso: string | null) => {
    if (!iso) {
      return ''
    }
    const minutes = Math.max(
      1,
      Math.round((Date.now() - new Date(iso).getTime()) / 60000)
    )
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    if (minutes < 60) {
      return rtf.format(-minutes, 'minute')
    }
    const hours = Math.round(minutes / 60)
    return hours < 48
      ? rtf.format(-hours, 'hour')
      : rtf.format(-Math.round(hours / 24), 'day')
  }

  const gap = (r: Row) => {
    const o = r.price?.official
    // R-059: a percentage only with the source and date of the official price
    if (!r.price || !o || !o.vendor || !o.as_of) {
      return <span className='text-muted-foreground'>–</span>
    }
    const a = pct(r.price.input, o.input)
    const b = pct(r.price.output, o.output)
    if (a == null) {
      return <span className='text-muted-foreground'>–</span>
    }
    const text =
      b != null && Math.abs(a - b) > 1
        ? `${signedPercent(a)} / ${signedPercent(b)}`
        : signedPercent(a)
    const tip = t('Official price on {{date}}, source: {{vendor}}', {
      date: date(o.as_of) || '–',
      vendor: vendorName(o.vendor),
    })
    return (
      <span className='group relative inline-flex'>
        <button
          type='button'
          className='border-input focus-visible:outline-ring cursor-help border-b border-dashed bg-transparent p-0 py-0.5 font-mono tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2'
          aria-label={`${text} ${t('vs official')}. ${tip}`}
        >
          {text}
        </button>
        <span
          role='tooltip'
          className='border-input bg-card text-foreground invisible absolute right-0 bottom-[calc(100%+8px)] z-10 w-max max-w-60 rounded-md border px-3 py-2 text-left text-[13px] leading-[18px] opacity-0 shadow-lg transition-opacity group-focus-within:visible group-focus-within:opacity-100 group-hover:visible group-hover:opacity-100'
        >
          {tip}
          {o.source_url && (
            <>
              {' · '}
              <a
                href={o.source_url}
                target='_blank'
                rel='noreferrer'
                className='text-accent-text underline underline-offset-3'
              >
                {t('price page')}
              </a>
            </>
          )}
        </span>
      </span>
    )
  }

  const verdict = (r: Row) => {
    if (reports.isError) {
      return null
    }
    const result = r.report?.identity?.result
    if (!r.report || !result) {
      return (
        <span className='text-muted-foreground font-mono text-xs'>
          {t('Not checked yet')}
        </span>
      )
    }
    const labels: Record<Verdict, string> = {
      pass: t('Pass'),
      fail: t('Fail'),
      insufficient: t('Insufficient'),
    }
    const label = labels[result]
    return (
      <span className='flex flex-wrap items-center gap-x-3 gap-y-1'>
        <a
          href={meteoriteSiteUrl(`/reports/${r.report.id}`)}
          className={cn(
            'inline-flex h-6 items-center gap-1.5 rounded-sm border px-2 font-mono text-xs whitespace-nowrap',
            result === 'pass' && 'text-pass border-current',
            result === 'fail' && 'bg-destructive border-destructive text-white',
            result === 'insufficient' &&
              'text-muted-foreground border-dashed border-current'
          )}
        >
          <span
            aria-hidden='true'
            className={cn(
              'size-2.5',
              result === 'pass' && 'rounded-full bg-current',
              result === 'fail' && 'rounded-[1px] bg-current',
              result === 'insufficient' &&
                'rounded-full border-[1.5px] border-dashed border-current'
            )}
          />
          {label}
        </a>
        <span className='text-muted-foreground font-mono text-xs whitespace-nowrap'>
          {t('checked {{ago}}', { ago: ago(r.report.checked_at) })}
        </span>
      </span>
    )
  }

  const groupList = (r: Row) =>
    r.groups.length
      ? r.groups
          .map((g) =>
            [g, admin ? ratioText(admin.groupRatio[g]) : '']
              .filter(Boolean)
              .join(' ')
          )
          .join(', ')
      : '–'

  // Admin only: the groups with their ratios and the billing type under the model name. Kept
  // inside the model cell so the table is as wide as a user's; the name opens new-api's admin page.
  const adminLine = (r: Row) => (
    <span className='text-muted-foreground mt-1 block font-mono text-xs font-normal whitespace-nowrap'>
      {groupList(r)} · {r.perRequest ? t('Per request') : t('Per token')}
    </span>
  )

  const filters = (
    <div className='grid gap-6'>
      <fieldset className='m-0 grid gap-0.5 border-0 p-0'>
        <legend className='mb-2 p-0 text-sm font-semibold'>
          {t('Vendor')}
        </legend>
        {['', ...vendors].map((v) => (
          <label key={v || 'all'} className={choiceClass}>
            <input
              type='radio'
              name='mt-vendor'
              className='sr-only'
              checked={vendor === v}
              onChange={() => setVendor(v)}
            />
            <span>{v || t('All')}</span>
            <span className='font-mono text-xs'>
              {v ? rows.filter((r) => r.vendor === v).length : rows.length}
            </span>
          </label>
        ))}
      </fieldset>
      {!reports.isError && (
        <fieldset className='m-0 grid gap-0.5 border-0 p-0'>
          <legend className='mb-2 p-0 text-sm font-semibold'>
            {t('Latest check')}
          </legend>
          {[
            ['', t('All')],
            ['pass', t('Pass')],
            ['insufficient', t('Insufficient')],
            ['fail', t('Fail')],
            ['none', t('Not checked yet')],
          ].map(([v, label]) => (
            <label key={v || 'all'} className={choiceClass}>
              <input
                type='radio'
                name='mt-check'
                className='sr-only'
                checked={check === v}
                onChange={() => setCheck(v)}
              />
              <span>{label}</span>
            </label>
          ))}
        </fieldset>
      )}
      <fieldset className='m-0 grid gap-0.5 border-0 p-0'>
        <legend className='mb-2 p-0 text-sm font-semibold'>
          {t('Free tokens')}
        </legend>
        {[
          ['', t('All')],
          ['yes', t('Covered')],
          ['no', t('Not covered')],
        ].map(([v, label]) => (
          <label key={v || 'all'} className={choiceClass}>
            <input
              type='radio'
              name='mt-free'
              className='sr-only'
              checked={freeOnly === v}
              onChange={() => setFreeOnly(v)}
            />
            <span>{label}</span>
          </label>
        ))}
      </fieldset>
      {admin && (
        <>
          <fieldset className='m-0 grid gap-0.5 border-0 p-0'>
            <legend className='mb-2 p-0 text-sm font-semibold'>
              {t('Groups')}
            </legend>
            {['', ...admin.groups].map((g) => (
              <label key={g || 'all'} className={choiceClass}>
                <input
                  type='radio'
                  name='mt-group'
                  className='sr-only'
                  checked={group === g}
                  onChange={() => setGroup(g)}
                />
                <span>{g || t('All')}</span>
                <span className='font-mono text-xs'>
                  {g ? ratioText(admin.groupRatio[g]) : rows.length}
                </span>
              </label>
            ))}
          </fieldset>
          <fieldset className='m-0 grid gap-0.5 border-0 p-0'>
            <legend className='mb-2 p-0 text-sm font-semibold'>
              {t('Billing')}
            </legend>
            {[
              ['', t('All')],
              ['token', t('Per token')],
              ['request', t('Per request')],
            ].map(([v, label]) => (
              <label key={v || 'all'} className={choiceClass}>
                <input
                  type='radio'
                  name='mt-billing'
                  className='sr-only'
                  checked={billing === v}
                  onChange={() => setBilling(v)}
                />
                <span>{label}</span>
                <span className='font-mono text-xs'>
                  {
                    rows.filter(
                      (r) => !v || (v === 'request') === r.perRequest
                    ).length
                  }
                </span>
              </label>
            ))}
          </fieldset>
          {endpoints.length > 1 && (
            <fieldset className='m-0 grid gap-0.5 border-0 p-0'>
              <legend className='mb-2 p-0 text-sm font-semibold'>
                {t('Endpoint')}
              </legend>
              {['', ...endpoints].map((e) => (
                <label key={e || 'all'} className={choiceClass}>
                  <input
                    type='radio'
                    name='mt-endpoint'
                    className='sr-only'
                    checked={endpoint === e}
                    onChange={() => setEndpoint(e)}
                  />
                  <span className={e ? 'font-mono' : undefined}>
                    {e || t('All')}
                  </span>
                  <span className='font-mono text-xs'>
                    {e
                      ? rows.filter((r) => r.endpoints.includes(e)).length
                      : rows.length}
                  </span>
                </label>
              ))}
            </fieldset>
          )}
        </>
      )}
    </div>
  )

  const seg = (active: boolean) =>
    cn(
      'text-muted-foreground hover:text-foreground focus-visible:outline-ring min-h-8 rounded-sm px-3 text-[13px] font-semibold focus-visible:outline-2 max-sm:min-h-10',
      active && 'bg-foreground text-background hover:text-background'
    )

  const state = (title: string, body: string, action?: React.ReactNode) => (
    <div className='border-border bg-card grid justify-items-start gap-1 rounded-lg border p-6 text-[15px]'>
      <strong className='font-semibold'>{title}</strong>
      <span className='text-muted-foreground'>{body}</span>
      {action}
    </div>
  )

  return (
    <div className='mx-auto box-border w-full max-w-[1320px] px-8 pt-12 pb-16 max-lg:px-4 max-lg:pt-8'>
      <div className='mb-8 grid max-w-[720px] gap-3'>
        <h1 className='m-0 text-[40px] leading-[44px] font-semibold tracking-[-0.015em] text-balance max-lg:text-[30px] max-lg:leading-[34px]'>
          {t('Models, prices and checks')}
        </h1>
        <p className='text-muted-foreground m-0 text-lg leading-7'>
          {t(
            '{{count}} models. Every price sits beside the official price it is compared with, and every model beside its latest check.',
            {
              count: rows.length,
            }
          )}
        </p>
        {admin && (
          <p className='text-muted-foreground m-0 font-mono text-xs'>
            {t(
              'Admin view: groups, ratios and endpoints are shown only to admins.'
            )}
          </p>
        )}
        <label htmlFor='mt-model-search' className='sr-only'>
          {t('Search models')}
        </label>
        <input
          id='mt-model-search'
          type='search'
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={t('Search a model or vendor')}
          className='border-input bg-muted text-foreground placeholder:text-muted-foreground focus-visible:outline-ring mt-2 min-h-10 w-full rounded-md border px-3 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 max-sm:min-h-11'
        />
      </div>

      <div className='grid items-start gap-8 lg:grid-cols-[240px_minmax(0,1fr)]'>
        <aside
          className='sticky top-20 max-lg:hidden'
          aria-label={t('Filters')}
        >
          <div className='mb-4 flex items-baseline justify-between'>
            <h2 className='m-0 text-base font-semibold'>{t('Filters')}</h2>
            {filtered && (
              <button
                type='button'
                onClick={clear}
                className='text-accent-text text-sm underline underline-offset-3'
              >
                {t('Clear filters')}
              </button>
            )}
          </div>
          {filters}
        </aside>

        <div className='grid min-w-0 gap-4'>
          <div className='flex flex-wrap items-center gap-3'>
            <span className='text-muted-foreground me-auto font-mono text-sm'>
              <b className='text-foreground font-medium'>{shown.length}</b>{' '}
              {t('models')}
            </span>
            <button
              type='button'
              aria-expanded={filtersOpen}
              onClick={() => setFiltersOpen((v) => !v)}
              className='border-input text-foreground hidden min-h-10 items-center rounded-md border px-3 text-[15px] font-semibold max-lg:inline-flex max-sm:min-h-11'
            >
              {t('Filter')}
            </button>
            <label className='sr-only' htmlFor='mt-sort'>
              {t('Sort')}
            </label>
            <select
              id='mt-sort'
              value={sort}
              onChange={(e) => setSort(e.target.value as typeof sort)}
              className='border-input bg-muted text-foreground min-h-10 rounded-md border px-3 text-[15px] max-sm:min-h-11'
            >
              <option value='name'>{t('Name')}</option>
              <option value='input'>{t('Input price')}</option>
              <option value='output'>{t('Output price')}</option>
            </select>
            <div
              role='group'
              aria-label={t('Price unit')}
              className='border-input inline-flex gap-0.5 rounded-md border p-0.5'
            >
              <button
                type='button'
                aria-pressed={unit === '1m'}
                className={seg(unit === '1m')}
                onClick={() => setUnit('1m')}
              >
                {t('Per 1M')}
              </button>
              <button
                type='button'
                aria-pressed={unit === '1k'}
                className={seg(unit === '1k')}
                onClick={() => setUnit('1k')}
              >
                {t('Per 1K')}
              </button>
            </div>
            <div
              role='group'
              aria-label={t('View')}
              className='border-input inline-flex gap-0.5 rounded-md border p-0.5 max-sm:hidden'
            >
              <button
                type='button'
                aria-pressed={view === 'table'}
                className={seg(view === 'table')}
                onClick={() => setView('table')}
              >
                {t('Table')}
              </button>
              <button
                type='button'
                aria-pressed={view === 'cards'}
                className={seg(view === 'cards')}
                onClick={() => setView('cards')}
              >
                {t('Cards')}
              </button>
            </div>
          </div>

          {filtersOpen && (
            <div className='border-border bg-card rounded-lg border p-4 lg:hidden'>
              {filters}
              {filtered && (
                <button
                  type='button'
                  onClick={clear}
                  className='text-accent-text mt-4 text-sm underline underline-offset-3'
                >
                  {t('Clear filters')}
                </button>
              )}
            </div>
          )}

          {props.isLoading &&
            state(t('Loading prices…'), t('The list appears in a moment.'))}
          {prices.isError &&
            state(
              t('Error: prices could not load.'),
              t(
                'This is a display problem, not a failed check. Reload the page.'
              )
            )}
          {!props.isLoading &&
            rows.length === 0 &&
            state(
              t('No models yet.'),
              t('A model appears here after it passes its first verification.')
            )}
          {!props.isLoading &&
            rows.length > 0 &&
            shown.length === 0 &&
            state(
              t('No model matches these filters.'),
              t('Change the search or the filters to see more.'),
              <button
                type='button'
                onClick={clear}
                className='text-accent-text mt-2 text-sm underline underline-offset-3'
              >
                {t('Clear filters')}
              </button>
            )}

          {shown.length > 0 && (
            <>
              <div
                className={cn(
                  'border-border bg-card overflow-x-auto rounded-lg border max-sm:hidden',
                  view === 'cards' && 'hidden'
                )}
                tabIndex={0}
                role='region'
                aria-label={t('Models, prices and checks')}
              >
                <table className='w-full border-collapse text-[15px]'>
                  <thead>
                    <tr className='border-input border-b'>
                      {[
                        [t('Model'), false],
                        [
                          unit === '1m'
                            ? t('Input / 1M tokens')
                            : t('Input / 1K tokens'),
                          true,
                        ],
                        [
                          unit === '1m'
                            ? t('Output / 1M tokens')
                            : t('Output / 1K tokens'),
                          true,
                        ],
                        [t('vs official'), true],
                        [t('Latest check'), false],
                        [t('Free tokens'), false],
                      ]
                        .filter(
                          ([h]) => !(reports.isError && h === t('Latest check'))
                        )
                        .map(([h, right]) => (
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
                    {shown.map((r) => (
                      <tr
                        key={r.name}
                        className={cn(
                          'border-border border-b last:border-b-0',
                          r.report?.identity?.result === 'fail' &&
                            'bg-destructive/5'
                        )}
                      >
                        <th
                          scope='row'
                          className='h-12 px-3 py-2 text-left font-mono text-sm font-medium whitespace-nowrap'
                        >
                          <Link
                            to='/pricing/$modelId'
                            params={{ modelId: r.name }}
                            className='hover:underline hover:underline-offset-3'
                          >
                            {r.name}
                          </Link>
                          {admin && adminLine(r)}
                        </th>
                        <td className='px-3 text-right font-mono whitespace-nowrap tabular-nums'>
                          {money(r.price?.input)}
                        </td>
                        <td className='px-3 text-right font-mono whitespace-nowrap tabular-nums'>
                          {money(r.price?.output)}
                        </td>
                        <td className='px-3 text-right'>{gap(r)}</td>
                        {!reports.isError && (
                          <td className='px-3 py-2'>{verdict(r)}</td>
                        )}
                        <td className='px-3'>{r.free ? t('Yes') : t('No')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                <p className='text-muted-foreground border-border m-0 border-t px-4 py-3 text-[13px]'>
                  {t(
                    'Prices follow router and official prices and change automatically; each request is charged at the price in effect when it is made.'
                  )}{' '}
                  <a
                    href={meteoriteSiteUrl('/how-we-check')}
                    className='text-accent-text underline underline-offset-3'
                  >
                    {t('How we check, and what checks cannot prove')}
                  </a>
                </p>
              </div>
              <ul
                className={cn(
                  'm-0 grid list-none grid-cols-[repeat(auto-fill,minmax(280px,1fr))] gap-4 p-0',
                  view === 'table' && 'sm:hidden'
                )}
              >
                {shown.map((r) => (
                  <li
                    key={r.name}
                    className={cn(
                      'border-border bg-card grid content-start gap-3 rounded-lg border p-6 max-sm:p-4',
                      r.report?.identity?.result === 'fail' &&
                        'border-fail-text'
                    )}
                  >
                    <div className='flex items-baseline justify-between gap-3'>
                      <p className='m-0 font-mono text-[15px] font-medium'>
                        {r.name}
                      </p>
                      <span className='text-muted-foreground font-mono text-xs whitespace-nowrap'>
                        {r.vendor}
                      </span>
                    </div>
                    {r.description && (
                      <p className='text-muted-foreground m-0 line-clamp-2 text-sm'>
                        {r.description}
                      </p>
                    )}
                    <dl className='m-0 grid grid-cols-3 gap-2'>
                      <div>
                        <dt className='text-muted-foreground font-mono text-xs'>
                          {t('Input')}
                        </dt>
                        <dd className='m-0 font-mono text-[15px] tabular-nums'>
                          {money(r.price?.input)}
                        </dd>
                      </div>
                      <div>
                        <dt className='text-muted-foreground font-mono text-xs'>
                          {t('Output')}
                        </dt>
                        <dd className='m-0 font-mono text-[15px] tabular-nums'>
                          {money(r.price?.output)}
                        </dd>
                      </div>
                      <div>
                        <dt className='text-muted-foreground font-mono text-xs'>
                          {t('vs official')}
                        </dt>
                        <dd className='m-0 text-[15px]'>{gap(r)}</dd>
                      </div>
                    </dl>
                    {verdict(r)}
                    <div className='border-border flex flex-wrap items-center justify-between gap-2 border-t pt-3'>
                      <span className='text-sm'>
                        {t('Free tokens')}: {r.free ? t('Yes') : t('No')}
                      </span>
                      {admin && adminLine(r)}
                      <Link
                        to='/pricing/$modelId'
                        params={{ modelId: r.name }}
                        className='text-accent-text text-sm underline underline-offset-3'
                      >
                        {t('See details')}
                      </Link>
                    </div>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
