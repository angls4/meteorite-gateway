// meteorite: the user's top-up history on the wallet page (D-160): every payment they started,
// newest first, with the method, the outcome, for crypto the coin and network it came in with, the
// order number to quote to support and a link to the provider's payment page.
import { useInfiniteQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { toIntlLocale } from '@/i18n/languages'
import { cn } from '@/lib/utils'

import {
  getTopupHistory,
  HISTORY_KEY,
  type TopupHistoryItem,
} from '../meteorite-qris-api'

const PAGE = 10

// ATLOS network codes, in the names people know them by.
const NETWORKS: Record<string, string> = {
  ETH: 'Ethereum',
  BASE: 'Base',
  SOL: 'Solana',
  BSC: 'BNB Smart Chain',
  TRX: 'Tron',
  TRON: 'Tron',
  ARB: 'Arbitrum',
  ARBITRUM: 'Arbitrum',
  MATIC: 'Polygon',
  POLYGON: 'Polygon',
  BTC: 'Bitcoin',
  LTC: 'Litecoin',
  DOGE: 'Dogecoin',
  XMR: 'Monero',
}

function usd(value: number): string {
  return Number.isInteger(value) ? `USD ${value}` : `USD ${value.toFixed(2)}`
}

export function TopupHistory() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const history = useInfiniteQuery({
    queryKey: HISTORY_KEY,
    queryFn: ({ pageParam }) => getTopupHistory(pageParam, PAGE),
    initialPageParam: 0,
    getNextPageParam: (last, pages) =>
      last.has_more ? pages.length * PAGE : undefined,
  })
  const items = history.data?.pages.flatMap((page) => page.items) ?? []
  const when = new Intl.DateTimeFormat(locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  const idr = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  })

  let body = null
  if (history.isPending) {
    body = <p className='text-muted-foreground m-0'>{t('Loading…')}</p>
  } else if (history.isError) {
    body = (
      <p role='alert' className='text-fail-text m-0'>
        {t('Could not load your top-ups. Try again in a moment.')}
      </p>
    )
  } else if (items.length === 0) {
    body = (
      <p className='text-muted-foreground m-0'>
        {t('No top-ups yet. Your payments show here once you start one.')}
      </p>
    )
  } else {
    body = (
      <ol className='m-0 grid list-none gap-0 p-0'>
        {items.map((item) => (
          <HistoryRow
            key={item.id}
            item={item}
            when={when.format(new Date(item.created_at))}
            paid={
              item.total_idr
                ? idr.format(item.total_idr)
                : usd(item.paid_usd ?? item.amount_usd)
            }
          />
        ))}
      </ol>
    )
  }

  return (
    <section
      aria-labelledby='topup-history-title'
      className='border-line grid gap-3 border-t pt-6'
    >
      <h2 id='topup-history-title' className='m-0 text-base font-semibold'>
        {t('Top-up history')}
      </h2>
      {body}
      {history.hasNextPage && (
        <Button
          type='button'
          variant='outline'
          className='justify-self-start'
          disabled={history.isFetchingNextPage}
          onClick={() => history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? t('Loading…') : t('Load more')}
        </Button>
      )}
    </section>
  )
}

function HistoryRow(props: {
  item: TopupHistoryItem
  when: string
  // What the user paid, in the currency they paid in
  paid: string
}) {
  const { t } = useTranslation()
  const { item } = props
  const [copied, setCopied] = useState(false)
  const order = item.id.slice(0, 8)

  const methodLabel: Record<TopupHistoryItem['method'], string> = {
    qris: 'QRIS',
    crypto: t('Crypto'),
    test: t('Test balance'),
    other: t('Other'),
  }
  const outcomeLabel: Record<TopupHistoryItem['outcome'], string> = {
    waiting: t('Waiting'),
    processing: t('Processing'),
    success: t('Paid'),
    short: t('Paid less'),
    cancelled: t('Cancelled'),
    expired: t('Expired'),
    failed: t('Failed'),
  }
  const outcomeTone: Record<TopupHistoryItem['outcome'], string> = {
    waiting: 'text-warning',
    processing: 'text-warning',
    success: 'text-pass',
    short: 'text-warning',
    cancelled: 'text-muted-foreground',
    expired: 'text-muted-foreground',
    failed: 'text-fail-text',
  }
  const coin = [
    item.asset,
    item.network ? (NETWORKS[item.network.toUpperCase()] ?? item.network) : null,
  ]
    .filter(Boolean)
    .join(' · ')

  // D-161: a row that added to the balance says what was paid and what went into the balance;
  // for crypto that is what ATLOS received, which can differ from the order.
  const settled =
    item.outcome === 'success' ||
    item.outcome === 'short' ||
    item.outcome === 'processing'
  const credited = usd(item.paid_usd ?? item.amount_usd)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(item.id)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  return (
    <li className='border-line grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-4 gap-y-1 border-b py-3 last:border-b-0'>
      <div className='grid min-w-0 gap-0.5'>
        <span className='font-mono font-medium tabular-nums'>
          {t('Order {{usd}}', { usd: usd(item.amount_usd) })}
        </span>
        {settled && (
          <dl
            className={cn(
              'm-0 flex flex-wrap gap-x-4 gap-y-0.5 text-[13px]',
              item.outcome === 'short' ? 'text-warning' : 'text-foreground'
            )}
          >
            {item.method !== 'test' && (
              <div className='flex gap-1.5'>
                <dt className='text-muted-foreground'>{t('Amount paid')}</dt>
                <dd className='m-0 font-mono font-medium tabular-nums'>
                  {props.paid}
                </dd>
              </div>
            )}
            <div className='flex gap-1.5'>
              <dt className='text-muted-foreground'>
                {item.outcome === 'processing'
                  ? t('Being added to balance')
                  : t('Added to balance')}
              </dt>
              <dd className='m-0 font-mono font-medium tabular-nums'>
                {credited}
              </dd>
            </div>
          </dl>
        )}
        <span className='text-muted-foreground text-[13px]'>
          {methodLabel[item.method]}
          {coin && ` · ${coin}`}
          {' · '}
          {props.when}
        </span>
        <span className='text-muted-foreground flex flex-wrap items-center gap-x-3 text-[13px]'>
          <span>
            {t('Order')}{' '}
            <span className='text-foreground font-mono'>{order}</span>
          </span>
          <button
            type='button'
            onClick={copy}
            aria-label={t('Copy the order number {{order}}', { order })}
            className='hover:text-foreground underline underline-offset-4'
          >
            {copied ? t('Copied') : t('Copy')}
          </button>
          {item.payment_url && (
            <a
              href={item.payment_url}
              target='_blank'
              rel='noopener noreferrer'
              className='hover:text-foreground underline underline-offset-4'
            >
              {t('Payment page')}
            </a>
          )}
        </span>
      </div>
      <span className={cn('text-[13px] font-semibold', outcomeTone[item.outcome])}>
        {outcomeLabel[item.outcome]}
      </span>
    </li>
  )
}
