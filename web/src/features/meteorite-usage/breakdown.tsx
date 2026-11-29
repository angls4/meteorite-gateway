// meteorite: Breakdown of the Usage page (D-157): figures for the range, cost split by paid from or
// by model, and a table per model or key whose rows open Requests with that filter.
import type { UseQueryResult } from '@tanstack/react-query'
import { ChevronRight, Download } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { UsageGroup, UsageSummary } from './api'
import {
  BALANCE_COLOR,
  card,
  FREE_COLOR,
  label,
  modelBars,
  type Bar,
  type Fmt,
} from './lib'
import { Segmented, StackedBars, UsageState } from './parts'

type By = 'model' | 'key'

function csv(rows: UsageGroup[], by: By, fmtHeader: string[]) {
  const esc = (v: string | number) => `"${String(v).replaceAll('"', '""')}"`
  const lines = [fmtHeader.map(esc).join(',')]
  for (const r of rows) {
    lines.push(
      [
        r.name,
        r.requests,
        r.errors,
        r.input_tokens,
        r.output_tokens,
        r.cache_tokens,
        r.cost_usd.toFixed(6),
        r.value_usd.toFixed(6),
      ]
        .map(esc)
        .join(',')
    )
  }
  const blob = new Blob([lines.join('\n')], { type: 'text/csv' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = `meteorite-usage-by-${by}.csv`
  a.click()
  URL.revokeObjectURL(a.href)
}

export function Breakdown(props: {
  query: UseQueryResult<UsageSummary>
  fmt: Fmt
  onPick: (by: By, name: string) => void
}) {
  const { t } = useTranslation()
  const [split, setSplit] = useState<'paid' | 'model'>('paid')
  const [by, setBy] = useState<By>('model')
  const { fmt } = props
  return (
    <UsageState query={props.query}>
      {(d) => {
        const hourly = d.bucket === 'hour'
        const paidBars: Bar[] = d.buckets.map((b) => ({
          label: fmt.bucket(b.start, hourly),
          title: [
            fmt.bucketLong(b.start, hourly),
            `${t('Balance')}: ${fmt.usd(b.balance_usd)}`,
            `${t('Free tokens')}: ${fmt.usd(b.free_usd)}`,
          ].join('\n'),
          segments: [
            { key: 'balance', value: b.balance_usd, color: BALANCE_COLOR },
            { key: 'free', value: b.free_usd, color: FREE_COLOR },
          ],
        }))
        const chart =
          split === 'paid'
            ? {
                bars: paidBars,
                format: fmt.usd,
                legend: [
                  { key: 'balance', label: t('Balance'), color: BALANCE_COLOR },
                  { key: 'free', label: t('Free tokens, at their price'), color: FREE_COLOR },
                ],
              }
            : modelBars(d, fmt, 'cost', t('Other'))
        const rows = by === 'model' ? d.models : d.keys
        const tiles = [
          {
            k: t('Cost'),
            v: fmt.usd(d.totals.cost_usd),
            s: d.totals.free_usd > 0
              ? t('+ free tokens worth {{v}}', { v: fmt.usd(d.totals.free_usd) })
              : t('paid from balance'),
          },
          {
            k: t('Tokens'),
            v: fmt.compact(d.totals.input_tokens + d.totals.output_tokens),
            s: `${fmt.compact(d.totals.input_tokens)} ${t('in')} · ${fmt.compact(d.totals.output_tokens)} ${t('out')}`,
          },
          {
            k: t('Cache hit rate'),
            v: fmt.pct(d.totals.cache_hit_rate),
            s: `${fmt.compact(d.totals.cache_tokens)} ${t('cached input tokens')}`,
          },
          {
            k: t('Latency p50 / p95'),
            v: `${fmt.secs(d.totals.latency_p50)} / ${fmt.secs(d.totals.latency_p95)}`,
            s: `${t('Error rate')} ${fmt.pct(d.totals.error_rate)}`,
          },
        ]
        const header = [
          by === 'model' ? t('Model') : t('API key'),
          t('Requests (usage)'),
          t('Errors'),
          t('Input tokens'),
          t('Output tokens'),
          t('Cache tokens'),
          t('Cost (USD)'),
          t('Value incl. free tokens (USD)'),
        ]
        return (
          <>
            <div className='grid grid-cols-4 gap-3 max-lg:grid-cols-2 max-sm:grid-cols-1'>
              {tiles.map((x) => (
                <div key={x.k} className={card}>
                  <p className={cn(label, 'm-0')}>{x.k}</p>
                  <p className='m-0 mt-1 font-mono text-xl font-medium tabular-nums'>{x.v}</p>
                  <p className='text-muted-foreground m-0 mt-0.5 font-mono text-xs tabular-nums'>
                    {x.s}
                  </p>
                </div>
              ))}
            </div>

            <section className={card} aria-labelledby='mt-usage-split'>
              <div className='mb-3 flex flex-wrap items-start justify-between gap-2'>
                <h2 id='mt-usage-split' className={label}>
                  {hourly ? t('Cost per hour') : t('Cost per day')}
                </h2>
                <Segmented
                  size='sm'
                  label={t('Split by')}
                  value={split}
                  onChange={setSplit}
                  options={[
                    { id: 'paid', label: t('Paid from') },
                    { id: 'model', label: t('Model') },
                  ]}
                />
              </div>
              <StackedBars
                bars={chart.bars}
                legend={chart.legend}
                format={chart.format}
                tableLabel={hourly ? t('Cost per hour') : t('Cost per day')}
              />
            </section>

            <section className={cn(card, 'p-0 max-sm:p-0')} aria-label={t('Breakdown')}>
              <div className='flex flex-wrap items-center justify-between gap-2 p-3'>
                <Segmented
                  size='sm'
                  label={t('Group by')}
                  value={by}
                  onChange={setBy}
                  options={[
                    { id: 'model', label: t('Model') },
                    { id: 'key', label: t('API key') },
                  ]}
                />
                <button
                  type='button'
                  onClick={() => csv(rows, by, header)}
                  disabled={rows.length === 0}
                  className='border-input text-foreground hover:bg-muted inline-flex min-h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-semibold max-sm:min-h-10'
                >
                  <Download className='size-3.5' aria-hidden='true' />
                  CSV
                </button>
              </div>
              {rows.length === 0 ? (
                <p className='text-muted-foreground border-border m-0 border-t p-4'>
                  {t('No requests in this range.')}
                </p>
              ) : (
                <>
                  <div className='overflow-x-auto max-sm:hidden'>
                    <table className='w-full border-collapse text-sm'>
                      <thead>
                        <tr className='border-input border-y'>
                          {[
                            [header[0], false],
                            [t('Requests (usage)'), true],
                            [t('Error rate'), true],
                            [t('Cache hit'), true],
                            [t('Tokens in / out'), true],
                            [t('Cost'), true],
                          ].map(([h, right]) => (
                            <th
                              key={String(h)}
                              scope='col'
                              className={cn(
                                'text-muted-foreground px-3 py-2.5 font-mono text-xs font-medium whitespace-nowrap',
                                right ? 'text-right' : 'text-left'
                              )}
                            >
                              {h}
                            </th>
                          ))}
                          <th scope='col'>
                            <span className='sr-only'>{t('Open requests')}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((r) => (
                          <tr
                            key={r.name}
                            className='border-border hover:bg-muted/60 cursor-pointer border-b last:border-b-0'
                            onClick={() => props.onPick(by, r.name)}
                          >
                            <th scope='row' className='h-12 px-3 text-left font-mono text-sm font-medium'>
                              {r.name || '–'}
                            </th>
                            <td className='px-3 text-right font-mono tabular-nums'>{fmt.num(r.requests)}</td>
                            <td className={cn('px-3 text-right font-mono tabular-nums', r.errors > 0 && 'text-fail-text')}>
                              {fmt.pct(r.requests ? r.errors / r.requests : 0)}
                            </td>
                            <td className='px-3 text-right font-mono tabular-nums'>
                              {fmt.pct(r.input_tokens ? Math.min(r.cache_tokens / r.input_tokens, 1) : 0)}
                            </td>
                            <td className='px-3 text-right font-mono whitespace-nowrap tabular-nums'>
                              {fmt.compact(r.input_tokens)} / {fmt.compact(r.output_tokens)}
                            </td>
                            <td className='px-3 text-right font-mono tabular-nums'>
                              {fmt.usd(r.cost_usd)}
                              {r.value_usd > r.cost_usd && (
                                <span className='text-pass block text-[11px]'>
                                  {t('+{{v}} free', { v: fmt.usd(r.value_usd - r.cost_usd) })}
                                </span>
                              )}
                            </td>
                            <td className='w-10 px-2'>
                              <button
                                type='button'
                                className='text-muted-foreground hover:text-foreground focus-visible:outline-ring grid size-8 place-items-center rounded-md focus-visible:outline-2'
                                aria-label={t('Open requests for {{name}}', { name: r.name })}
                                onClick={(e) => {
                                  e.stopPropagation()
                                  props.onPick(by, r.name)
                                }}
                              >
                                <ChevronRight className='size-4' aria-hidden='true' />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <ul className='border-border m-0 hidden list-none border-t p-0 max-sm:block'>
                    {rows.map((r) => (
                      <li key={r.name} className='border-border border-b last:border-b-0'>
                        <button
                          type='button'
                          onClick={() => props.onPick(by, r.name)}
                          className='grid w-full gap-1.5 p-3 text-left'
                        >
                          <span className='flex items-baseline justify-between gap-3'>
                            <span className='truncate font-mono text-[15px] font-medium'>{r.name || '–'}</span>
                            <span className='font-mono tabular-nums'>{fmt.usd(r.cost_usd)}</span>
                          </span>
                          <span className='text-muted-foreground flex flex-wrap gap-x-3 font-mono text-xs tabular-nums'>
                            <span>{t('{{n}} requests (usage)', { n: fmt.num(r.requests) })}</span>
                            <span>{t('Error rate')} {fmt.pct(r.requests ? r.errors / r.requests : 0)}</span>
                            <span>
                              {fmt.compact(r.input_tokens)} / {fmt.compact(r.output_tokens)}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </section>
          </>
        )
      }}
    </UsageState>
  )
}
