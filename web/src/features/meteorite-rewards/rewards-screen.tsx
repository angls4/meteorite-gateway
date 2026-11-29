// meteorite: the rewards page of a user in the Observatory design system (RewardsScreen): the
// free-token line, the tier table with the user's tier marked, the pools they can use drawn as
// PoolObject, and the free-token history. Admins keep the gateway's own rewards page. A panel on top
// answers the three questions a user brings here: can I use it now, how do I use it, have I used it.
import { useQuery } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Lock } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { toIntlLocale } from '@/i18n/languages'
import { formatNumber } from '@/lib/format'
import { cn } from '@/lib/utils'
import { getApiKeys } from '@/features/keys/api'
import { meteoriteSiteUrl } from '@/lib/meteorite-site'

import { useFreeUsage, useMyRewards, type MyRewards } from './api'
import { PoolObject } from './pool-object'

const card =
  'bg-card border-border grid content-start gap-4 rounded-lg border p-6 max-sm:p-4'
const primaryButton =
  'bg-primary text-primary-foreground inline-flex min-h-10 items-center rounded-md px-4 text-[15px] font-semibold whitespace-nowrap shadow-[var(--mt-edge-accent)] hover:bg-[var(--mt-accent-hover)] active:translate-y-0.5 active:shadow-none max-sm:min-h-11'
const secondaryButton =
  'border-input text-foreground hover:bg-muted inline-flex min-h-10 items-center rounded-md border px-4 text-[15px] font-semibold whitespace-nowrap max-sm:min-h-11'

/** The daily allowance resets at 00:00 UTC. */
function nextUtcMidnight(now: number): number {
  const d = new Date(now)
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + 1)
}

/** A pool time in the reader's zone; "(in N hours)" is added when it is under 24 hours away (R-089). */
function useWhen(locale: string | undefined, now: number) {
  const { t } = useTranslation()
  return (iso: string) => {
    const at = Date.parse(iso)
    const text = new Intl.DateTimeFormat(locale, {
      weekday: 'short',
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      timeZoneName: 'short',
    }).format(at)
    const hours = (at - now) / 3_600_000
    if (hours <= 0 || hours >= 24) return text
    return hours < 1
      ? `${text} ${t('(in less than an hour)')}`
      : `${text} ${t('(in {{n}} hours)', { n: Math.floor(hours) })}`
  }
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
  // the pool's schedule, already written in the reader's zone (R-089)
  refillAt: string | null
  endsAt: string | null
  startsAt?: string | null
  intervalDays?: number
  tiers?: string[]
  locale: string | undefined
  opensAt?: string
}) {
  const { t } = useTranslation()
  const left = Math.max(0, props.size - props.used)
  const share = props.size > 0 ? left / props.size : 0
  const usedUp = left <= 0
  const percent = Math.round(share * 100)
  const schedule = [
    props.refillAt && t('Refills {{when}}.', { when: props.refillAt }),
    props.endsAt && t('Ends {{when}}.', { when: props.endsAt }),
  ].filter(Boolean)
  const scheduleLine =
    schedule.length > 0 ? (
      <p className='text-muted-foreground m-0 text-sm'>{schedule.join(' ')}</p>
    ) : null
  let status = (
    <>
      <p className='m-0 text-sm font-semibold'>
        {t('{{percent}}% left', { percent })}
      </p>
      {scheduleLine}
    </>
  )
  if (props.startsAt !== undefined) {
    let repeat = t('Refills every {{n}} days.', { n: props.intervalDays })
    if (props.intervalDays === 0) repeat = t('Runs once.')
    if (props.intervalDays === 1) repeat = t('Refills every day.')
    status = (
      <>
        <p className='m-0 text-sm font-semibold'>
          {props.startsAt ? t('Starts {{when}}.', { when: props.startsAt }) : null}
        </p>
        <p className='text-muted-foreground m-0 text-sm'>
          {[repeat, props.endsAt && t('Ends {{when}}.', { when: props.endsAt })]
            .filter(Boolean)
            .join(' ')}
        </p>
        {props.tiers && props.tiers.length > 0 && (
          <p className='text-muted-foreground m-0 text-sm'>
            {t('For tiers: {{names}}', { names: props.tiers.join(', ') })}
          </p>
        )}
      </>
    )
  } else if (props.opensAt) {
    status = (
      <>
        <p className='m-0 flex items-center gap-1.5 text-sm font-semibold'>
          <Lock aria-hidden='true' className='size-3.5 shrink-0' />
          {t('Opens from the {{tier}} tier', { tier: props.opensAt })}
        </p>
        <p className='text-muted-foreground m-0 text-sm'>
          {[t('{{percent}}% left', { percent }), ...schedule].join(' · ')}
        </p>
      </>
    )
  } else if (usedUp) {
    status = (
      <>
        <p className='text-warn m-0 text-sm font-semibold'>
          {props.refillAt
            ? t('Used up. Paused until the refill on {{refill}}.', {
                refill: props.refillAt,
              })
            : t('Used up. This pool does not refill.')}
        </p>
        {props.endsAt && (
          <p className='text-muted-foreground m-0 text-sm'>
            {t('Ends {{when}}.', { when: props.endsAt })}
          </p>
        )}
      </>
    )
  }
  // A pool that opens at a higher tier keeps every figure an open pool shows; only the look says it
  // is locked: no fill, a dashed edge, the drawing dimmed and the figures in the muted ink.
  const upcoming = props.startsAt !== undefined
  const locked = Boolean(props.opensAt) || upcoming
  let poolLabel = t('{{name}}: {{percent}}% left', { name: props.name, percent })
  if (props.opensAt) {
    poolLabel = t('{{name}}: {{percent}}% left, opens from the {{tier}} tier', {
      name: props.name,
      percent,
      tier: props.opensAt,
    })
  }
  if (upcoming) poolLabel = t('{{name}}: not started yet', { name: props.name })
  return (
    <article
      className={cn(
        card,
        'gap-3 p-6 max-sm:p-4',
        locked && 'border-input border-dashed bg-transparent'
      )}
    >
      <div className={cn(locked && 'opacity-45 grayscale')}>
        <PoolObject
          shape={props.shape}
          size={props.size}
          left={share}
          label={poolLabel}
        />
      </div>
      <h3
        className={cn(
          'm-0 flex items-center gap-2 text-lg leading-6 font-semibold',
          locked && 'text-muted-foreground'
        )}
      >
        {props.name}
      </h3>
      {props.models && props.models.length > 0 && (
        <p className='text-muted-foreground m-0 font-mono text-[13px] leading-5'>
          {props.models.join(', ')}
        </p>
      )}
      <p className='m-0 flex flex-wrap items-baseline gap-x-2 gap-y-1'>
        <b
          className={cn(
            'font-mono text-[28px] leading-8 font-medium tabular-nums',
            locked && 'text-muted-foreground'
          )}
        >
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
  upcoming: MyRewards['upcoming_pools']
  locale: string | undefined
  now: number
}) {
  const { t } = useTranslation()
  const when = useWhen(props.locale, props.now)
  const opt = (iso: string | null | undefined) => (iso ? when(iso) : null)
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
          {t('Shared tokens. Each pool has its own schedule, shown on its card.')}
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
              refillAt={opt(pool.next_refill_at)}
              endsAt={opt(pool.ends_at)}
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
              refillAt={opt(pool.next_refill_at)}
              endsAt={opt(pool.ends_at)}
              locale={props.locale}
              opensAt={pool.opens_at_tier}
            />
          ))}
        </div>
      )}
      {(props.upcoming ?? []).length > 0 && (
        <>
          <div className='grid gap-1 pt-2'>
            <h2 id='rewards-upcoming' className='m-0 text-lg leading-6 font-semibold'>
              {t('Upcoming pools')}
            </h2>
            <p className='text-muted-foreground m-0 text-[13px]'>
              {t('Pools scheduled to open later, with the tiers that may use them.')}
            </p>
          </div>
          <div className='grid gap-6 sm:grid-cols-2 xl:grid-cols-3'>
            {(props.upcoming ?? []).map((pool) => (
              <PoolCard
                key={`upcoming-${pool.id}`}
                name={pool.name}
                shape={pool.shape}
                size={pool.size_tokens}
                used={0}
                models={pool.models}
                refillAt={null}
                endsAt={opt(pool.ends_at)}
                startsAt={opt(pool.starts_at)}
                intervalDays={pool.interval_days}
                tiers={pool.tiers}
                locale={props.locale}
              />
            ))}
          </div>
        </>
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

function useAgo(locale: string | undefined) {
  return (unixSeconds: number, now: number) => {
    const minutes = Math.max(1, Math.round((now - unixSeconds * 1000) / 60000))
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    if (minutes < 60) return rtf.format(-minutes, 'minute')
    const hours = Math.round(minutes / 60)
    if (hours < 48) return rtf.format(-hours, 'hour')
    return rtf.format(-Math.round(hours / 24), 'day')
  }
}

/** Can I use it now, how do I use it, have I used it: answered from the tier, the pools, the
 * user's keys and the free-token history. */
function UseFreeTokens(props: {
  me: MyRewards
  freeLeft: number
  resetClock: string
  models: string[]
  locale: string | undefined
  now: number
}) {
  const { t } = useTranslation()
  const ago = useAgo(props.locale)
  const usage = useFreeUsage()
  const keys = useQuery({
    queryKey: ['meteorite', 'keys', 'rewards'],
    queryFn: async () => {
      const res = await getApiKeys({ p: 1, size: 100 })
      if (!res.success) throw new Error(res.message || 'Request failed')
      return res.data?.items ?? []
    },
  })

  const { me } = props
  const poolLeft = me.pools.reduce(
    (sum, p) => sum + Math.max(0, p.size_tokens - p.used_tokens),
    0
  )
  const hasFree = Boolean(me.tier) || me.pools.length > 0
  const canUse = hasFree && (props.freeLeft > 0 || poolLeft > 0)
  const activeKeys = (keys.data ?? []).filter((k) => k.status === 1)
  const lastKeyUse = Math.max(0, ...activeKeys.map((k) => k.accessed_time))
  const lastFree = (usage.data ?? []).at(-1)
  const usedToday = me.tier?.used_today ?? 0

  let ready: React.ReactNode
  if (!hasFree) {
    ready = t('No free tokens for your account yet.')
  } else if (canUse) {
    ready = (
      <>
        {t('Yes, you can use them now.')}{' '}
        <span className='text-muted-foreground'>
          {props.freeLeft > 0
            ? t('{{tokens}} free tokens left today.', {
                tokens: formatNumber(props.freeLeft, props.locale),
              })
            : t('Today\'s allowance is used up; the pools still have tokens.')}
          {props.models.length > 0 &&
            ` ${t('For {{models}}.', { models: props.models.join(', ') })}`}
        </span>
      </>
    )
  } else {
    ready = (
      <>
        {t('Not right now: today\'s free tokens are used up.')}{' '}
        <span className='text-muted-foreground'>
          {t('They come back in {{clock}}.', { clock: props.resetClock })}
        </span>
      </>
    )
  }

  let used: React.ReactNode
  if (usedToday > 0 || lastFree) {
    used = (
      <>
        {t('Yes.')}{' '}
        <span className='text-muted-foreground'>
          {usedToday > 0 &&
            t('{{tokens}} free tokens used today.', {
              tokens: formatNumber(usedToday, props.locale),
            })}
          {lastFree &&
            ` ${t('Last free use {{ago}}.', { ago: ago(lastFree.CreatedAt, props.now) })}`}
        </span>
      </>
    )
  } else if (lastKeyUse > 0) {
    used = (
      <>
        {t('Not your free tokens yet.')}{' '}
        <span className='text-muted-foreground'>
          {t('A key of yours was last used {{ago}}.', {
            ago: ago(lastKeyUse, props.now),
          })}
        </span>
      </>
    )
  } else {
    used = (
      <>
        {t('Not yet.')}{' '}
        <span className='text-muted-foreground'>
          {t('After your first request, reload this page to see it here.')}
        </span>
      </>
    )
  }

  const row = (title: string, body: React.ReactNode) => (
    <div className='border-border grid gap-1 border-t pt-3 first:border-t-0 first:pt-0 sm:grid-cols-[200px_minmax(0,1fr)] sm:gap-4'>
      <dt className='text-muted-foreground font-mono text-xs leading-6'>
        {title}
      </dt>
      <dd className='m-0 text-[15px] leading-6'>{body}</dd>
    </div>
  )

  return (
    <section className={card} aria-labelledby='rewards-use'>
      <h2 id='rewards-use' className='m-0 text-lg leading-6 font-semibold'>
        {t('Use your free tokens')}
      </h2>
      <dl className='m-0 grid gap-3'>
        {row(t('Can I use them now?'), ready)}
        {row(
          t('How do I use them?'),
          <div className='grid gap-3'>
            <span>
              {activeKeys.length === 0
                ? t('Create an API key and put it in your tool. Every key uses your free tokens first.')
                : t('Every key you have uses your free tokens first. Try one in the Playground, or put it in your tool.')}
            </span>
            <span className='flex flex-wrap items-center gap-3'>
              {activeKeys.length === 0 ? (
                <Link to='/keys' search={{ create: true }} className={primaryButton}>
                  {t('Create API key')}
                </Link>
              ) : (
                // The Playground sends with a key the user picks (PlaygroundTokenAuth), so it draws
                // on free tokens first like any other request with that key.
                <>
                  <Link to='/playground' className={primaryButton}>
                    {t('Try it in the Playground')}
                  </Link>
                  <Link to='/keys' className={secondaryButton}>
                    {t('See your API keys')}
                  </Link>
                </>
              )}
              <a
                href={meteoriteSiteUrl('/docs#quickstart')}
                target='_blank'
                rel='noreferrer'
                className='text-accent-text text-sm underline underline-offset-3'
              >
                {t('Setup for each tool in the docs')}
              </a>
            </span>
          </div>
        )}
        {row(t('Have I used them yet?'), used)}
      </dl>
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
  const modelNames = [
    ...new Set(me.pools.flatMap((pool) => pool.models ?? [])),
  ].slice(0, 3)
  const poolNames = new Map(me.pools.map((pool) => [pool.id, pool.name]))

  return (
    // The dashboard's main hides overflow, so the page scrolls in this full-width wrapper.
    <div className='min-h-0 flex-1 overflow-y-auto'>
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

      <UseFreeTokens
        me={me}
        freeLeft={freeLeft}
        resetClock={clock(resetIn)}
        models={[...new Set(me.pools.flatMap((pool) => pool.models ?? []))]}
        locale={locale}
        now={now}
      />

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
        upcoming={me.upcoming_pools}
        locale={locale}
        now={now}
      />

      <UsageSection locale={locale} poolNames={poolNames} />
    </div>
    </div>
  )
}
