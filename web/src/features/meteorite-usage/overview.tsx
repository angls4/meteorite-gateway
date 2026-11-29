// meteorite: Overview of the Usage page (D-157): the total with the saving, a chart stacked by
// model, top models, each key's share and a 12-week activity heatmap.
import type { UseQueryResult } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { toIntlLocale } from '@/i18n/languages'

import type { UsageSummary } from './api'
import { card, label, modelBars, OTHER_COLOR, type Fmt, type Metric } from './lib'
import { Segmented, ShareBar, StackedBars, UsageState } from './parts'

export function Overview(props: { query: UseQueryResult<UsageSummary>; fmt: Fmt }) {
  const { t } = useTranslation()
  const [metric, setMetric] = useState<Metric>('cost')
  const { fmt } = props
  return (
    <UsageState query={props.query}>
      {(d) => {
        const chart = modelBars(d, fmt, metric, t('Other'))
        const big = {
          cost: fmt.usd(d.totals.cost_usd),
          tokens: fmt.compact(d.totals.input_tokens + d.totals.output_tokens),
          requests: fmt.num(d.totals.requests),
        }[metric]
        const topValue = d.models[0]?.value_usd ?? 0
        const keyTotal = d.keys.reduce((s, k) => s + k.value_usd, 0)
        return (
          <>
            <div className='grid grid-cols-[minmax(0,1fr)] gap-3 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]'>
              <section className={card} aria-labelledby='mt-usage-total'>
                <div className='flex flex-wrap items-start justify-between gap-2'>
                  <h2 id='mt-usage-total' className={label}>
                    {t('Usage')}
                  </h2>
                  <Segmented
                    size='sm'
                    label={t('Chart shows')}
                    value={metric}
                    onChange={setMetric}
                    options={[
                      { id: 'cost', label: t('Cost') },
                      { id: 'tokens', label: t('Tokens') },
                      { id: 'requests', label: t('Requests (usage)') },
                    ]}
                  />
                </div>
                <p className='mt-1 mb-0 font-mono text-[28px] leading-9 font-medium tabular-nums'>
                  {big}
                </p>
                {metric === 'cost' && (
                  <p className='text-muted-foreground mt-0.5 mb-3 flex flex-wrap gap-x-4 font-mono text-xs tabular-nums'>
                    <span>{t('paid from balance')}</span>
                    {d.totals.free_usd > 0 && (
                      <span>
                        {t('+ free tokens worth {{v}}', { v: fmt.usd(d.totals.free_usd) })}
                      </span>
                    )}
                    {d.totals.official_usd > 0 && (
                      <span className='text-pass'>
                        {t('saved {{v}} vs official price', { v: fmt.usd(d.totals.saved_usd) })}
                      </span>
                    )}
                  </p>
                )}
                {metric !== 'cost' && <div className='mb-3' />}
                <StackedBars
                  bars={chart.bars}
                  legend={chart.legend}
                  format={chart.format}
                  tableLabel={t('Usage per model')}
                />
                {metric === 'cost' && d.totals.free_usd > 0 && (
                  <p className='text-muted-foreground mt-2 mb-0 text-xs'>
                    {t('The chart includes free tokens at their price.')}
                  </p>
                )}
              </section>
              <section className={card} aria-labelledby='mt-usage-top'>
                <h2 id='mt-usage-top' className={label}>
                  {t('Top models by cost')}
                </h2>
                {d.models.length === 0 ? (
                  <p className='text-muted-foreground mt-3 mb-0'>
                    {t('No requests in this range.')}
                  </p>
                ) : (
                  <ol className='m-0 mt-3 grid list-none gap-3 p-0'>
                    {d.models.slice(0, 6).map((m, i) => (
                      <li key={m.name} className='grid gap-1.5'>
                        <div className='flex items-baseline justify-between gap-3 font-mono text-[13px]'>
                          <span className='truncate'>{m.name}</span>
                          <span className='tabular-nums'>{fmt.usd(m.value_usd)}</span>
                        </div>
                        <ShareBar
                          share={topValue > 0 ? m.value_usd / topValue : 0}
                          color={chart.legend[i]?.key === m.name ? chart.legend[i].color : OTHER_COLOR}
                        />
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            </div>

            <section className={card} aria-labelledby='mt-usage-keys'>
              <div className='flex items-baseline justify-between gap-3'>
                <h2 id='mt-usage-keys' className={label}>
                  {t('API keys')}
                </h2>
                <Link
                  to='/keys'
                  className='text-accent-text font-mono text-xs underline-offset-2 hover:underline'
                >
                  {t('Manage keys')}
                </Link>
              </div>
              {d.keys.length === 0 ? (
                <p className='text-muted-foreground mt-3 mb-0'>
                  {t('No requests in this range.')}
                </p>
              ) : (
                <ul className='m-0 mt-2 list-none p-0'>
                  {d.keys.map((k) => {
                    const share = keyTotal > 0 ? k.value_usd / keyTotal : 0
                    return (
                      <li
                        key={k.name}
                        className='border-border grid grid-cols-[minmax(0,1fr)_minmax(80px,2fr)_auto] items-center gap-4 border-t py-2.5 font-mono text-[13px] first:border-t-0 max-sm:grid-cols-[minmax(0,1fr)_auto]'
                      >
                        <span className='truncate'>{k.name}</span>
                        <span className='max-sm:hidden'>
                          <ShareBar share={share} color='var(--mt-pass)' />
                        </span>
                        <span className='text-muted-foreground tabular-nums'>
                          {fmt.pct(share)} ·{' '}
                          <b className='text-foreground font-medium'>{fmt.usd(k.value_usd)}</b>
                        </span>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            <Heatmap d={d} fmt={fmt} />
          </>
        )
      }}
    </UsageState>
  )
}

function Heatmap(props: { d: UsageSummary; fmt: Fmt }) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const { days, longest_streak, avg_day_usd, avg_week_usd } = props.d.heatmap
  const max = Math.max(...days.map((d) => d.value_usd), 0)
  const level = (v: number) => (v <= 0 || max <= 0 ? 0 : Math.ceil((v / max) * 4))
  const weeks: (typeof days)[] = []
  for (let i = 0; i < days.length; i += 7) weeks.push(days.slice(i, i + 7))
  const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' })
  const dayName = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
  const dayLong = new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  })
  const at = (day: string) => new Date(`${day}T00:00:00Z`)
  const fill = ['var(--muted)', '25%', '50%', '75%', '100%']
  return (
    <section className={card} aria-labelledby='mt-usage-activity'>
      <div className='flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1'>
        <h2 id='mt-usage-activity' className={label}>
          {t('Activity, last 12 weeks')}
        </h2>
        <p className='text-muted-foreground m-0 flex flex-wrap gap-x-4 font-mono text-xs tabular-nums'>
          <span>
            <b className='text-foreground font-medium'>
              {t('{{n}} days', { n: longest_streak })}
            </b>{' '}
            {t('longest run')}
          </span>
          <span>
            <b className='text-foreground font-medium'>{props.fmt.usd(avg_day_usd)}</b>{' '}
            {t('per day')}
          </span>
          <span>
            <b className='text-foreground font-medium'>{props.fmt.usd(avg_week_usd)}</b>{' '}
            {t('per week')}
          </span>
        </p>
      </div>
      <div className='mt-3 overflow-x-auto' tabIndex={0} aria-label={t('Activity, last 12 weeks')}>
        <div className='grid min-w-[420px] grid-cols-[32px_repeat(12,minmax(0,1fr))] gap-1'>
          <span />
          {weeks.map((w, i) => {
            const first = at(w[0].day)
            const prev = i > 0 ? at(weeks[i - 1][0].day) : null
            return (
              <span key={w[0].day} className='text-muted-foreground h-4 font-mono text-[11px]'>
                {!prev || prev.getUTCMonth() !== first.getUTCMonth() ? month.format(first) : ''}
              </span>
            )
          })}
          {[0, 1, 2, 3, 4, 5, 6].map((row) => (
            <div key={row} className='contents'>
              <span className='text-muted-foreground font-mono text-[11px] leading-5'>
                {row % 2 === 0 && weeks[0]?.[row] ? dayName.format(at(weeks[0][row].day)) : ''}
              </span>
              {weeks.map((w) => {
                const cell = w[row]
                if (!cell) return <span key={`${w[0].day}-${row}`} />
                const l = level(cell.value_usd)
                return (
                  <span
                    key={cell.day}
                    title={`${dayLong.format(at(cell.day))}: ${props.fmt.usd(cell.value_usd)}`}
                    className='border-border h-5 rounded-[3px] border'
                    style={{
                      background:
                        l === 0
                          ? fill[0]
                          : `color-mix(in srgb, var(--mt-pass) ${fill[l]}, transparent)`,
                    }}
                  />
                )
              })}
            </div>
          ))}
        </div>
      </div>
      <div className='text-muted-foreground mt-2 flex items-center justify-end gap-1 font-mono text-[11px]'>
        {t('Less')}
        {fill.map((f, i) => (
          <span
            key={f}
            className='border-border size-3 rounded-[2px] border'
            style={{
              background: i === 0 ? f : `color-mix(in srgb, var(--mt-pass) ${f}, transparent)`,
            }}
            aria-hidden='true'
          />
        ))}
        {t('More')}
      </div>
    </section>
  )
}
