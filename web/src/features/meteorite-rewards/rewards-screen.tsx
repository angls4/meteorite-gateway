// meteorite: the rewards page of a user in the Observatory design system (RewardsScreen): the
// free-token line, the tier table with the user's tier marked, the pools they can use drawn as
// PoolObject, and the free-token history. Admins keep the gateway's own rewards page.
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'

import { useFreeUsage, useMyRewards, type MyRewards } from './api'
import { PoolObject } from './pool-object'

const card =
  'bg-card border-border grid content-start gap-4 rounded-lg border p-6 max-sm:p-4'

/** The daily allowance resets at 00:00 UTC. */
function nextUtcMidnight(now: number): number {
  const d = new Date(now)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
}

/** Pools refill on Monday at 00:01 UTC. */
function nextMondayUtc(now: number): number {
  const d = new Date(now)
  const daysToMonday = (8 - d.getUTCDay()) % 7 || 7
  return Date.UTC(
    d.getUTCFullYear(),
    d.getUTCMonth(),
    d.getUTCDate() + daysToMonday,
    0,
    1
  )
}

function useNow(stepMs: number): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), stepMs)
    return () => window.clearInterval(id)
  }, [stepMs])
  return now
}

function usd(value: number): string {
  return Number.isInteger(value) ? `USD ${value}` : `USD ${value.toFixed(2)}`
}

function clock(ms: number): string {
  const left = Math.max(ms, 0)
  const hours = String(Math.floor(left / 3600000)).padStart(2, '0')
  const minutes = String(Math.floor((left % 3600000) / 60000)).padStart(2, '0')
  return `${hours}:${minutes}`
}

type Tier = NonNullable<MyRewards['tier']>
type NextTier = NonNullable<MyRewards['next_tier']>

function TierTable(props: {
  tier: Tier | null
  next: NextTier | null
  ladder: MyRewards['tiers']
  total: number
  locale: string | undefined
}) {
  const { t } = useTranslation()
  const { tier, next } = props
  if (!tier && !next) {
    return (
      <p className='text-muted-foreground m-0 text-sm'>
        {t('No free tokens are set up yet.')}
      </p>
    )
  }
  const remaining = next ? Math.max(0, next.min_topup_usd - props.total) : 0
  return (
    <div className='border-border overflow-x-auto rounded-md border'>
      <table className='w-full border-collapse text-[15px]'>
        <caption className='sr-only'>{t('Tier')}</caption>
        <thead>
          <tr className='text-muted-foreground border-border border-b font-mono text-xs'>
            <th scope='col' className='px-3 py-3 text-left font-medium sm:px-4'>
              {t('Tier')}
            </th>
            <th
              scope='col'
              className='px-3 py-3 text-right font-medium sm:px-4'
            >
              {t('Top-up the last 30 days')}
            </th>
            <th
              scope='col'
              className='hidden px-3 py-3 text-right font-medium sm:table-cell sm:px-4'
            >
              {t('Free tokens')}
            </th>
          </tr>
        </thead>
        <tbody>
          {props.ladder && props.ladder.length > 0
            ? props.ladder.map((row) => (
                <TierRow
                  key={row.id}
                  name={row.name}
                  min={row.min_topup_usd}
                  daily={row.daily_tokens}
                  locale={props.locale}
                  current={tier?.id === row.id}
                />
              ))
            : null}
          {!props.ladder?.length && tier && (
            <TierRow
              name={tier.name}
              min={tier.min_topup_usd}
              daily={tier.daily_tokens}
              locale={props.locale}
              current
            />
          )}
          {!props.ladder?.length && next && (
            <TierRow
              name={next.name}
              min={next.min_topup_usd}
              daily={next.daily_tokens}
              locale={props.locale}
            />
          )}
        </tbody>
      </table>
      <p className='text-muted-foreground border-border m-0 border-t px-4 py-3 text-[13px]'>
        {next
          ? t(
              'Top up {{amount}} more in the next 30 days to reach {{tier}}: {{tokens}} tokens a day.',
              {
                amount: usd(Number(remaining.toFixed(2))),
                tier: next.name,
                tokens: formatNumber(next.daily_tokens, props.locale),
              }
            )
          : t('You are in the highest tier.')}
      </p>
    </div>
  )
}

function TierRow(props: {
  name: string
  min: number
  daily: number
  locale: string | undefined
  current?: boolean
}) {
  const { t } = useTranslation()
  return (
    <tr
      aria-current={props.current ? 'true' : undefined}
      className={cn(
        'border-border border-b last:border-b-0',
        props.current && 'bg-muted'
      )}
    >
      <th scope='row' className='px-3 py-3 text-left sm:px-4'>
        <span className='inline-flex items-center gap-2 text-[15px] font-semibold'>
          {props.name}
          {props.current && (
            <span className='bg-primary text-primary-foreground inline-flex h-[22px] items-center rounded-sm px-2 text-xs font-semibold whitespace-nowrap'>
              {t('You are here')}
            </span>
          )}
        </span>
        <span className='text-muted-foreground block font-mono text-xs whitespace-nowrap sm:hidden'>
          {t('{{tokens}} tokens a day', {
            tokens: formatNumber(props.daily, props.locale),
          })}
        </span>
      </th>
      <td className='px-3 py-3 text-right font-mono whitespace-nowrap tabular-nums sm:px-4'>
        {usd(props.min)}
      </td>
      <td className='hidden px-3 py-3 text-right font-mono whitespace-nowrap tabular-nums sm:table-cell sm:px-4'>
        {t('{{tokens}} tokens a day', {
          tokens: formatNumber(props.daily, props.locale),
        })}
      </td>
    </tr>
  )
}

function PoolCard(props: {
  name: string
  shape: MyRewards['pools'][number]['shape']
  size: number
  used: number
  models: string[] | null
  refillAt: string
  locale: string | undefined
  opensAt?: string
}) {
  const { t } = useTranslation()
  const left = Math.max(0, props.size - props.used)
  const share = props.size > 0 ? left / props.size : 0
  const usedUp = left <= 0
  const percent = Math.round(share * 100)
  let status = (
    <>
      <p className='m-0 text-sm font-semibold'>
        {t('{{percent}}% left', { percent })}
      </p>
      <p className='text-muted-foreground m-0 text-sm'>
        {t('Refills on {{refill}}.', { refill: props.refillAt })}
      </p>
    </>
  )
  if (props.opensAt) {
    status = (
      <p className='text-muted-foreground m-0 text-sm font-semibold'>
        {t('Opens from the {{tier}} tier', { tier: props.opensAt })}
      </p>
    )
  } else if (usedUp) {
    status = (
      <p className='text-warn m-0 text-sm font-semibold'>
        {t('Used up. Paused until the refill on {{refill}}.', {
          refill: props.refillAt,
        })}
      </p>
    )
  }
  return (
    <article className={cn(card, 'gap-3 p-6 max-sm:p-4')}>
      <PoolObject
        shape={props.shape}
        size={props.size}
        left={share}
        label={t('{{name}}: {{percent}}% left', {
          name: props.name,
          percent,
        })}
      />
      <h3 className='m-0 text-lg leading-6 font-semibold'>{props.name}</h3>
      {props.models && props.models.length > 0 && (
        <p className='text-muted-foreground m-0 font-mono text-[13px] leading-5'>
          {props.models.join(', ')}
        </p>
      )}
      <p className='m-0 flex flex-wrap items-baseline gap-x-2 gap-y-1'>
        <b className='font-mono text-[28px] leading-8 font-medium tabular-nums'>
          {formatNumber(left, props.locale)}
        </b>
        <span className='text-muted-foreground font-mono text-[13px] tabular-nums'>
          {t('of {{size}} tokens', {
            size: formatNumber(props.size, props.locale),
          })}
        </span>
      </p>
      {status}
    </article>
  )
}

function PoolsSection(props: {
  pools: MyRewards['pools']
  locked: MyRewards['locked_pools']
  refillAt: string
  locale: string | undefined
}) {
  const { t } = useTranslation()
  // Pools the user can use now come first, then the ones that are used up.
  const ordered = useMemo(
    () =>
      [...props.pools].sort((a, b) => {
        const aUp = a.used_tokens >= a.size_tokens ? 1 : 0
        const bUp = b.used_tokens >= b.size_tokens ? 1 : 0
        return aUp - bUp
      }),
    [props.pools]
  )
  return (
    <section className='grid gap-4' aria-labelledby='rewards-pools'>
      <div className='grid gap-1'>
        <h2 id='rewards-pools' className='m-0 text-lg leading-6 font-semibold'>
          {t('Pools for your tier')}
        </h2>
        <p className='text-muted-foreground m-0 text-[13px]'>
          {t('Shared tokens that refill every Monday at 00:01 UTC.')}
        </p>
      </div>
      {ordered.length === 0 && !props.locked?.length ? (
        <p className='text-muted-foreground m-0 text-sm'>
          {t('No pool is open to your tier yet.')}
        </p>
      ) : (
        <div className='grid gap-6 sm:grid-cols-2 xl:grid-cols-3'>
          {ordered.map((pool) => (
            <PoolCard
              key={pool.id}
              name={pool.name}
              shape={pool.shape}
              size={pool.size_tokens}
              used={pool.used_tokens}
              models={pool.models}
              refillAt={props.refillAt}
              locale={props.locale}
            />
          ))}
          {(props.locked ?? []).map((pool) => (
            <PoolCard
              key={`locked-${pool.id}`}
              name={pool.name}
              shape={pool.shape}
              size={pool.size_tokens}
              used={0}
              models={pool.models}
              refillAt={props.refillAt}
              locale={props.locale}
              opensAt={pool.opens_at_tier}
            />
          ))}
        </div>
      )}
    </section>
  )
}

function UsageSection(props: {
  locale: string | undefined
  poolNames: Map<number, string>
}) {
  const { t } = useTranslation()
  const usage = useFreeUsage()
  const rows = usage.data ?? []
  const dateFormat = new Intl.DateTimeFormat(props.locale, {
    dateStyle: 'medium',
    timeStyle: 'short',
  })
  return (
    <section className={card} aria-labelledby='rewards-usage'>
      <h2 id='rewards-usage' className='m-0 text-lg leading-6 font-semibold'>
        {t('Free token use')}
      </h2>
      {rows.length === 0 ? (
        <p className='text-muted-foreground m-0 text-sm'>
          {t('No free token use yet.')}
        </p>
      ) : (
        <div
          className='border-border overflow-x-auto rounded-md border'
          tabIndex={0}
          role='region'
          aria-label={t('Free token use')}
        >
          <table className='w-full border-collapse text-sm'>
            <thead>
              <tr className='text-muted-foreground border-border border-b font-mono text-xs'>
                <th
                  scope='col'
                  className='px-3 py-3 text-left font-medium sm:px-4'
                >
                  {t('Time')}
                </th>
                <th
                  scope='col'
                  className='px-3 py-3 text-left font-medium sm:px-4'
                >
                  {t('Pool')}
                </th>
                <th
                  scope='col'
                  className='px-3 py-3 text-right font-medium sm:px-4'
                >
                  {t('Tokens')}
                </th>
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((row) => (
                <tr
                  key={row.Id}
                  className='border-border border-b last:border-b-0'
                >
                  <td className='text-muted-foreground px-4 py-3 font-mono text-xs whitespace-nowrap'>
                    {dateFormat.format(new Date(row.CreatedAt * 1000))}
                  </td>
                  <td className='px-4 py-3'>
                    {props.poolNames.get(row.PoolId) ?? t('Pool')}
                  </td>
                  <td className='px-4 py-3 text-right font-mono whitespace-nowrap tabular-nums'>
                    {formatNumber(row.Tokens, props.locale)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {rows.length > 0 && (
        <p className='text-muted-foreground m-0 text-[13px]'>
          {t('Last 30 days, newest first.')}
        </p>
      )}
    </section>
  )
}

export function RewardsScreen() {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const query = useMyRewards()
  const now = useNow(30 * 1000)

  if (query.isError) {
    return (
      <div className='mx-auto w-full max-w-[1200px] px-8 pt-8 pb-12 max-lg:px-4 max-lg:pt-6'>
        <ErrorState
          description={query.error.message}
          onRetry={() => void query.refetch()}
        />
      </div>
    )
  }
  if (!query.data) {
    return (
      <div className='mx-auto w-full max-w-[1200px] px-8 pt-8 pb-12 max-lg:px-4 max-lg:pt-6'>
        <LoadingState />
      </div>
    )
  }

  const me = query.data
  const tier = me.tier
  const freeLeft = tier ? Math.max(tier.daily_tokens - tier.used_today, 0) : 0
  const resetIn = nextUtcMidnight(now) - now
  const resetLocal = new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(nextUtcMidnight(now))
  const refillAt = new Intl.DateTimeFormat(locale, {
    weekday: 'long',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(nextMondayUtc(now))
  const modelNames = [
    ...new Set(me.pools.flatMap((pool) => pool.models ?? [])),
  ].slice(0, 3)
  const poolNames = new Map(me.pools.map((pool) => [pool.id, pool.name]))

  return (
    <div className='mx-auto box-border grid w-full max-w-[1200px] gap-6 px-8 pt-8 pb-12 text-sm max-lg:px-4 max-lg:pt-6'>
      <div className='grid gap-2'>
        <h1 className='m-0 text-2xl leading-8 font-semibold tracking-[-0.01em]'>
          {t('Rewards')}
        </h1>
        {tier && (
          <p className='text-muted-foreground m-0 font-mono text-[13px] tabular-nums'>
            {t('Free today')}:{' '}
            <b className='text-foreground font-medium'>
              {formatNumber(freeLeft, locale)}
            </b>{' '}
            {t('of')}{' '}
            <b className='text-foreground font-medium'>
              {formatNumber(tier.daily_tokens, locale)}
            </b>{' '}
            {t('tokens')}
            {modelNames.length > 0 && <> · {modelNames.join(', ')}</>}
            {' · '}
            {t('resets in')}{' '}
            <b className='text-foreground font-medium'>{clock(resetIn)}</b> (
            {resetLocal})
          </p>
        )}
      </div>

      <section className={card} aria-labelledby='rewards-tier'>
        <h2 id='rewards-tier' className='m-0 text-lg leading-6 font-semibold'>
          {t('Your tier')}
        </h2>
        <TierTable
          tier={tier}
          next={me.next_tier}
          ladder={me.tiers}
          total={me.topup_total_usd}
          locale={locale}
        />
      </section>

      <PoolsSection
        pools={me.pools}
        locked={me.locked_pools}
        refillAt={refillAt}
        locale={locale}
      />

      <UsageSection locale={locale} poolNames={poolNames} />
    </div>
  )
}
