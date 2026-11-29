// meteorite: Requests view of the Usage page (D-157): every request, failed request and top-up in
// the range, paged, with a detail panel. A failed request shows its status and error code only,
// never the upstream's message (D-048).
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { cn } from '@/lib/utils'

import {
  REQUESTS_PAGE_SIZE,
  type RequestKind,
  type UsageFilter,
  type UsageRequest,
  useUsageRequests,
} from './api'
import { card, type Fmt } from './lib'
import { Empty, Segmented } from './parts'

export function Requests(props: {
  start: number
  filter: UsageFilter
  kind: RequestKind
  page: number
  fmt: Fmt
  onKind: (k: RequestKind) => void
  onPage: (p: number) => void
}) {
  const { t } = useTranslation()
  const { fmt } = props
  const query = useUsageRequests(props.start, props.filter, props.kind, props.page)
  const [open, setOpen] = useState<UsageRequest | null>(null)
  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0
  const pages = Math.max(Math.ceil(total / REQUESTS_PAGE_SIZE), 1)

  const what = (r: UsageRequest) =>
    r.kind === 'topup' ? t('Top-up') : r.model || '–'
  const tokens = (r: UsageRequest) =>
    r.kind === 'ok'
      ? `${fmt.num(r.input_tokens)} · ${fmt.num(r.output_tokens)} · ${fmt.num(r.cache_tokens)}`
      : '–'
  const status = (r: UsageRequest) => {
    if (r.kind === 'failed') {
      return (
        <span className='text-fail-text'>
          {t('Failed')}
          {r.status ? ` · ${r.status}` : ''}
        </span>
      )
    }
    if (r.kind === 'topup') {
      return <span className='text-pass'>{t('Added to balance')}</span>
    }
    return r.paid_from === 'free' ? (
      <span className='text-pass'>{t('Free tokens')}</span>
    ) : (
      t('Balance')
    )
  }
  const cost = (r: UsageRequest) => {
    if (r.kind === 'topup') {
      return `+${fmt.usd(r.value_usd ?? 0)}`
    }
    return fmt.usd(r.kind === 'failed' ? 0 : (r.cost_usd ?? 0))
  }
  const saved = (r: UsageRequest) =>
    r.saved_usd != null ? fmt.usd(r.saved_usd) : '–'

  return (
    <div className='grid grid-cols-[minmax(0,1fr)] gap-3'>
      <div className='flex flex-wrap items-center gap-3'>
        <Segmented
          label={t('Show')}
          value={props.kind}
          onChange={props.onKind}
          options={[
            { id: 'all', label: t('All') },
            { id: 'ok', label: t('Succeeded') },
            { id: 'failed', label: t('Failed') },
            { id: 'topup', label: t('Top-ups') },
          ]}
        />
        <span className='text-muted-foreground ms-auto font-mono text-sm'>
          <b className='text-foreground font-medium'>{fmt.num(total)}</b>{' '}
          {t('rows')}
        </span>
      </div>

      {query.isError && (
        <Empty
          title={t('Usage could not load.')}
          body={t('Reload the page in a few seconds.')}
        />
      )}
      {query.isLoading && (
        <p className={cn(card, 'text-muted-foreground p-6 text-[15px]')}>
          {t('Loading usage…')}
        </p>
      )}
      {query.isSuccess && items.length === 0 && (
        <Empty
          title={t('No requests in this range yet.')}
          body={t('Requests from your tool show here a few seconds after they finish.')}
        />
      )}

      {items.length > 0 && (
        <>
          <div
            className={cn(
              'border-border bg-card overflow-x-auto rounded-lg border transition-opacity max-sm:hidden',
              query.isFetching && 'opacity-70'
            )}
            tabIndex={0}
            role='region'
            aria-label={t('Requests (usage)')}
          >
            <table className='w-full border-collapse text-sm'>
              <thead>
                <tr className='border-input border-b'>
                  {[
                    [t('Time'), false],
                    [t('Model'), false],
                    [t('Key'), false],
                    [t('Tokens (in · out · cache)'), true],
                    [t('Latency'), true],
                    [t('Paid from'), false],
                    [t('Cost'), true],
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
                {items.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => setOpen(r)}
                    className='border-border hover:bg-muted/60 cursor-pointer border-b last:border-b-0'
                  >
                    <td className='text-muted-foreground h-12 px-3 font-mono text-xs whitespace-nowrap'>
                      <button
                        type='button'
                        className='focus-visible:outline-ring rounded-sm text-left focus-visible:outline-2'
                        onClick={(e) => {
                          e.stopPropagation()
                          setOpen(r)
                        }}
                        aria-label={t('Details of the request at {{time}}', {
                          time: fmt.dateTime(r.created_at),
                        })}
                      >
                        {fmt.dateTime(r.created_at)}
                      </button>
                    </td>
                    <th scope='row' className='px-3 text-left font-mono text-sm font-medium whitespace-nowrap'>
                      {what(r)}
                    </th>
                    <td className='px-3 font-mono text-[13px]'>{r.key || '–'}</td>
                    <td className='px-3 text-right font-mono text-[13px] whitespace-nowrap tabular-nums'>
                      {tokens(r)}
                    </td>
                    <td className='px-3 text-right font-mono text-[13px] whitespace-nowrap tabular-nums'>
                      {r.kind === 'topup' ? '–' : fmt.secs(r.use_time)}
                    </td>
                    <td className='px-3 font-mono text-[13px] whitespace-nowrap'>{status(r)}</td>
                    <td className='px-3 text-right font-mono tabular-nums'>{cost(r)}</td>
                    <td className='px-3 text-right font-mono tabular-nums'>{saved(r)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ul className='m-0 hidden list-none gap-3 p-0 max-sm:grid'>
            {items.map((r) => (
              <li key={r.id}>
                <button
                  type='button'
                  onClick={() => setOpen(r)}
                  className='border-border bg-card grid w-full gap-2 rounded-lg border p-4 text-left'
                >
                  <span className='flex items-baseline justify-between gap-3'>
                    <span className='truncate font-mono text-[15px] font-medium'>{what(r)}</span>
                    <span className='text-muted-foreground shrink-0 font-mono text-xs'>
                      {fmt.dateTime(r.created_at)}
                    </span>
                  </span>
                  <span className='text-muted-foreground flex flex-wrap gap-x-3 font-mono text-[13px]'>
                    {r.key && <span>{r.key}</span>}
                    {status(r)}
                  </span>
                  {r.kind === 'ok' && (
                    <span className='font-mono text-[13px] tabular-nums'>{tokens(r)}</span>
                  )}
                  <span className='grid grid-cols-2 gap-2 font-mono text-[13px] tabular-nums'>
                    <span>
                      <span className='text-muted-foreground block text-xs'>{t('Cost')}</span>
                      {cost(r)}
                    </span>
                    <span>
                      <span className='text-muted-foreground block text-xs'>{t('Saved')}</span>
                      {saved(r)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <nav
            aria-label={t('Pages')}
            className='flex flex-wrap items-center justify-between gap-3'
          >
            <span className='text-muted-foreground font-mono text-xs'>
              {t('Page {{page}} of {{pages}}', { page: props.page, pages })}
            </span>
            <span className='flex gap-2 max-sm:w-full'>
              {[
                { label: t('Previous'), to: props.page - 1, off: props.page <= 1 },
                { label: t('Next'), to: props.page + 1, off: props.page >= pages },
              ].map((b) => (
                <button
                  key={b.label}
                  type='button'
                  disabled={b.off}
                  onClick={() => props.onPage(b.to)}
                  className='border-input bg-card text-foreground hover:bg-muted inline-flex min-h-10 items-center justify-center rounded-md border px-4 text-[13px] font-semibold disabled:opacity-50 max-sm:flex-1'
                >
                  {b.label}
                </button>
              ))}
            </span>
          </nav>
        </>
      )}

      <Sheet open={open != null} onOpenChange={(o) => !o && setOpen(null)}>
        <SheetContent className='w-full gap-0 sm:max-w-md'>
          {open && (
            <>
              <SheetHeader>
                <SheetTitle className='font-mono'>{what(open)}</SheetTitle>
                <SheetDescription>{fmt.dateTime(open.created_at)}</SheetDescription>
              </SheetHeader>
              <dl className='m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-6 gap-y-2.5 overflow-y-auto px-4 pb-6 font-mono text-[13px]'>
                {(
                  [
                    [t('Status'), status(open)],
                    open.kind === 'failed' && open.error_code
                      ? [t('Error code'), open.error_code]
                      : null,
                    open.key ? [t('Key'), open.key] : null,
                    open.kind === 'ok'
                      ? [t('Input tokens'), fmt.num(open.input_tokens)]
                      : null,
                    open.kind === 'ok'
                      ? [t('Output tokens'), fmt.num(open.output_tokens)]
                      : null,
                    open.kind === 'ok'
                      ? [t('Cache tokens'), fmt.num(open.cache_tokens)]
                      : null,
                    [t('Cost'), cost(open)],
                    open.kind === 'ok' && open.paid_from === 'free'
                      ? [t('Free tokens worth'), fmt.usd(open.value_usd ?? 0)]
                      : null,
                    open.official_usd != null
                      ? [t('Official price'), fmt.usd(open.official_usd)]
                      : null,
                    open.saved_usd != null ? [t('Saved'), fmt.usd(open.saved_usd)] : null,
                    open.kind !== 'topup' ? [t('Latency'), fmt.secs(open.use_time)] : null,
                    open.first_token_ms != null
                      ? [t('Time to first token'), fmt.secs(open.first_token_ms / 1000)]
                      : null,
                    open.kind !== 'topup'
                      ? [t('Stream'), open.stream ? t('Yes') : t('No')]
                      : null,
                    open.request_id ? [t('Request ID'), open.request_id] : null,
                    open.ip ? [t('IP'), open.ip] : null,
                  ].filter(Boolean) as [string, React.ReactNode][]
                ).map(([k, v]) => (
                  <div key={k} className='contents'>
                    <dt className='text-muted-foreground'>{k}</dt>
                    <dd className='m-0 break-all'>{v}</dd>
                  </div>
                ))}
              </dl>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  )
}
