// meteorite: small pieces shared by the three views of the Usage page (D-157).
import type { UseQueryResult } from '@tanstack/react-query'
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

import type { UsageSummary } from './api'
import { card, type Bar } from './lib'

export function Segmented<T extends string>(props: {
  label: string
  value: T
  options: { id: T; label: string }[]
  onChange: (v: T) => void
  size?: 'sm' | 'md'
}) {
  return (
    <div
      role='group'
      aria-label={props.label}
      className='border-input inline-flex max-w-full gap-0.5 rounded-md border p-0.5'
    >
      {props.options.map((o) => (
        <button
          key={o.id}
          type='button'
          aria-pressed={props.value === o.id}
          onClick={() => props.onChange(o.id)}
          className={cn(
            'text-muted-foreground hover:text-foreground focus-visible:outline-ring rounded-sm px-3 font-semibold whitespace-nowrap focus-visible:outline-2',
            props.size === 'sm'
              ? 'min-h-7 text-xs max-sm:min-h-9'
              : 'min-h-9 text-[13px] max-sm:min-h-10',
            props.value === o.id &&
              'bg-foreground text-background hover:text-background'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}

// A stacked bar chart drawn with plain boxes. Each bar carries its figures in its title, and the
// same figures can be read as a table under the chart.
export function StackedBars(props: {
  bars: Bar[]
  format: (v: number) => string
  legend: { key: string; label: string; color: string }[]
  tableLabel: string
  height?: number
}) {
  const { t } = useTranslation()
  const [table, setTable] = useState(false)
  const totals = props.bars.map((b) =>
    b.segments.reduce((s, x) => s + x.value, 0)
  )
  const max = Math.max(...totals, 0)
  const ticks = [0, Math.floor(props.bars.length / 2), props.bars.length - 1]
  return (
    <div>
      <div className='flex items-stretch gap-2'>
        <div className='text-muted-foreground flex w-14 shrink-0 flex-col justify-between text-right font-mono text-[11px] tabular-nums'>
          <span>{props.format(max)}</span>
          <span>{props.format(0)}</span>
        </div>
        <div
          className='border-border flex min-w-0 flex-1 items-end gap-[2px] border-b'
          style={{ height: props.height ?? 160 }}
          aria-hidden='true'
        >
          {props.bars.map((b) => (
            <div
              key={b.title}
              title={b.title}
              className='flex h-full min-w-0 flex-1 flex-col-reverse'
            >
              {max > 0 &&
                b.segments
                  .filter((s) => s.value > 0)
                  .map((s) => (
                    <div
                      key={s.key}
                      style={{
                        height: `${(s.value / max) * 100}%`,
                        background: s.color,
                      }}
                    />
                  ))}
            </div>
          ))}
        </div>
      </div>
      <div className='text-muted-foreground mt-1 ml-16 flex justify-between font-mono text-[11px]'>
        {[...new Set(ticks)].map((i) => (
          <span key={i}>{props.bars[i]?.label}</span>
        ))}
      </div>
      <div className='mt-3 flex flex-wrap items-center gap-x-4 gap-y-1'>
        {props.legend.map((l) => (
          <span
            key={l.key}
            className='text-muted-foreground inline-flex items-center gap-1.5 font-mono text-xs'
          >
            <span
              className='inline-block size-2.5 rounded-[2px]'
              style={{ background: l.color }}
              aria-hidden='true'
            />
            {l.label}
          </span>
        ))}
        <button
          type='button'
          aria-expanded={table}
          onClick={() => setTable((v) => !v)}
          className='text-muted-foreground hover:text-foreground ms-auto min-h-8 font-mono text-xs underline underline-offset-2'
        >
          {table ? t('Hide data table') : t('Show data table')}
        </button>
      </div>
      {table && (
        <div className='mt-3 max-h-64 overflow-auto' tabIndex={0}>
          <table className='w-full border-collapse font-mono text-xs'>
            <caption className='sr-only'>{props.tableLabel}</caption>
            <thead>
              <tr className='border-border border-b'>
                <th scope='col' className='py-1.5 pr-3 text-left font-medium'>
                  {t('Time')}
                </th>
                {props.legend.map((l) => (
                  <th
                    key={l.key}
                    scope='col'
                    className='py-1.5 pr-3 text-right font-medium'
                  >
                    {l.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {props.bars.map((b) => (
                <tr key={b.title} className='border-border border-b'>
                  <th scope='row' className='py-1.5 pr-3 text-left font-normal'>
                    {b.title.split('\n')[0]}
                  </th>
                  {props.legend.map((l) => (
                    <td key={l.key} className='py-1.5 pr-3 text-right tabular-nums'>
                      {props.format(
                        b.segments.find((s) => s.key === l.key)?.value ?? 0
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

export function ShareBar(props: { share: number; color?: string }) {
  return (
    <div className='bg-muted h-1 w-full overflow-hidden rounded-full'>
      <div
        className='h-full rounded-full'
        style={{
          width: `${Math.max(Math.min(props.share, 1), 0) * 100}%`,
          background: props.color ?? 'var(--chart-1)',
        }}
      />
    </div>
  )
}

export function Empty(props: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className={cn(card, 'grid gap-1 p-6 text-[15px]')}>
      <strong className='font-semibold'>{props.title}</strong>
      <span className='text-muted-foreground'>{props.body}</span>
      {props.children}
    </div>
  )
}

export function UsageState(props: {
  query: UseQueryResult<UsageSummary>
  children: (data: UsageSummary) => React.ReactNode
}) {
  const { t } = useTranslation()
  if (props.query.isError) {
    return (
      <Empty
        title={t('Usage could not load.')}
        body={t('Reload the page in a few seconds.')}
      />
    )
  }
  if (!props.query.data) {
    return (
      <p className={cn(card, 'text-muted-foreground p-6 text-[15px]')}>
        {t('Loading usage…')}
      </p>
    )
  }
  return (
    <div
      className={cn(
        'grid grid-cols-[minmax(0,1fr)] gap-3 transition-opacity',
        props.query.isFetching && 'opacity-70'
      )}
    >
      {props.children(props.query.data)}
    </div>
  )
}
