// meteorite: the top-up page of a user in the Observatory design system (TopUpScreen): amount
// chips with the tier each one unlocks, the payment method, the charge in words, the notice that
// balance is not refundable, and the balance beside the form. QRIS (D-156) and crypto through ATLOS
// (D-106) start a payment through the verification backend. Admins keep the stock wallet.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { AxiosError } from 'axios'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { useMyRewards } from '@/features/meteorite-rewards/api'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import {
  cancelCrypto,
  getQrisPending,
  HISTORY_KEY,
  type QrisPending,
  startCrypto,
  startQris,
} from '../meteorite-qris-api'
import type { UserWalletData } from '../types'
import { MeteoriteTopupLink } from './meteorite-topup-link'
import { TopupHistory } from './meteorite-topup-history'

type Method = 'qris' | 'crypto'

// meteorite: QRIS is for Indonesia only, so people on Indonesian time zones start on QRIS and everyone
// else starts on crypto. The time zone is a guess from the browser, and the user can switch.
const INDONESIAN_TIME_ZONES = new Set([
  'Asia/Jakarta',
  'Asia/Pontianak',
  'Asia/Makassar',
  'Asia/Jayapura',
])
function defaultMethod(): Method {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return INDONESIAN_TIME_ZONES.has(zone) ? 'qris' : 'crypto'
  } catch {
    return 'crypto'
  }
}

// Minimum top-up per method, in USD (QRIS from USD 2, crypto from USD 1).
const METHOD_MIN_USD: Record<Method, number> = { qris: 2, crypto: 1 }
// The fee the user pays on a QRIS charge, on top of the rupiah amount (D-156). The backend uses the
// same percentage and rounds up to a whole rupiah.
const QRIS_FEE_PERCENT = 5
const PRESET_USD = [5, 10, 25, 100]
const SEVEN_DAYS = 7 * 24 * 60 * 60
const PENDING_KEY = ['meteorite', 'qris', 'pending']

type PayRequest = { value: number; tab: Window | null }

// An empty tab for the payment page, without a handle back to this page. Null when the browser
// refuses it; the payment page then opens in this tab instead.
function openPaymentTab(): Window | null {
  const tab = window.open('', '_blank')
  if (tab) tab.opener = null
  return tab
}

function usd(value: number): string {
  return Number.isInteger(value) ? `USD ${value}` : `USD ${value.toFixed(2)}`
}

// The message the backend or the gateway sent, or the fallback when there is none.
function errorText(err: unknown, fallback: string): string {
  const data = (err as AxiosError<{ detail?: unknown; message?: unknown }>)
    .response?.data
  if (typeof data?.detail === 'string') return data.detail
  if (typeof data?.message === 'string') return data.message
  return fallback
}

export function MeteoriteTopupScreen(props: {
  user: UserWalletData | null
  loading?: boolean
  // Reads the balance again after a waiting payment leaves the list.
  onBalanceChange?: () => void
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const rewards = useMyRewards()
  const [amount, setAmount] = useState<number | null>(5)
  const [custom, setCustom] = useState('')
  const [picked, setMethod] = useState<Method>(defaultMethod)
  // The fixed rupiah rate the admin set; QRIS shows the rupiah amount only once it is known.
  const { status } = useStatus()
  const qrisRate = Number(status?.qris_idr_per_usd) || 0
  // meteorite: the methods the backend has set up. Unknown (backend unreachable) keeps both, and the
  // pay call then says what went wrong. A method that is not set up is shown but cannot be chosen.
  const methods = status?.meteorite_topup_methods as
    | { qris?: boolean; crypto?: boolean }
    | null
    | undefined
  const available = (m: Method) => !methods || methods[m] === true
  const otherMethod: Method = picked === 'qris' ? 'crypto' : 'qris'
  const method: Method =
    available(picked) || !available(otherMethod) ? picked : otherMethod
  const methodReady = available(method)
  const formatIdr = (value: number) =>
    new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'IDR',
      maximumFractionDigits: 0,
    }).format(value)

  // Payments still waiting, so the user can continue one later. The payment page opens in another
  // tab and ATLOS does not send the user back, so while one is waiting the list is checked again
  // every few seconds and when the user returns to this tab.
  const queryClient = useQueryClient()
  const pending = useQuery({
    queryKey: PENDING_KEY,
    queryFn: getQrisPending,
    staleTime: 5 * 1000,
    refetchOnWindowFocus: true,
    refetchInterval: (query) =>
      query.state.data?.pending.length ? 10 * 1000 : false,
  })
  const pendingList = pending.data?.pending ?? []
  // A row that leaves the list was paid, cancelled or expired: read the balance again.
  const pendingCount = pending.data?.pending.length
  const [lastCount, setLastCount] = useState(pendingCount)
  const { onBalanceChange } = props
  useEffect(() => {
    if (pendingCount === undefined) return
    if (lastCount !== undefined && pendingCount < lastCount) onBalanceChange?.()
    if (pendingCount !== lastCount) {
      setLastCount(pendingCount)
      queryClient.invalidateQueries({ queryKey: HISTORY_KEY })
    }
  }, [pendingCount, lastCount, onBalanceChange, queryClient])

  // The tab is opened on the click itself, so the browser does not block it as a pop-up, and gets
  // the payment page once the backend returns its address.
  const paymentOpened = {
    onSuccess: (data: { payment_url: string }, vars: PayRequest) => {
      if (vars.tab) {
        vars.tab.location.href = data.payment_url
      } else {
        window.location.assign(data.payment_url)
      }
      queryClient.invalidateQueries({ queryKey: PENDING_KEY })
    },
    onError: (_err: unknown, vars: PayRequest) => {
      vars.tab?.close()
    },
  }
  const start = useMutation({
    mutationFn: (vars: PayRequest) => startQris(vars.value),
    ...paymentOpened,
  })
  const cryptoStart = useMutation({
    mutationFn: (vars: PayRequest) => startCrypto(vars.value),
    ...paymentOpened,
  })
  const failedMessage = t('Could not start the payment. Try again in a moment.')
  let startError = ''
  if (method === 'qris' && start.isError) {
    startError = errorText(start.error, failedMessage)
  } else if (method === 'crypto' && cryptoStart.isError) {
    startError = errorText(cryptoStart.error, failedMessage)
  }

  // Average use of the last seven days, for the "about N days left" line.
  const usage = useQuery({
    queryKey: ['meteorite', 'topup', 'week'],
    queryFn: async () => {
      const end = Math.floor(Date.now() / 1000)
      const result = requireServerSuccess(
        await getUserQuotaDates({
          start_timestamp: end - SEVEN_DAYS,
          end_timestamp: end,
          default_time: 'day',
        })
      )
      return (result.data ?? []).reduce(
        (sum, row) => sum + Number(row.quota ?? 0),
        0
      )
    },
    staleTime: 60 * 1000,
  })

  const chosen = amount ?? (Number.parseFloat(custom) || 0)
  const methodMin = METHOD_MIN_USD[method]
  const belowMin = chosen > 0 && chosen < methodMin
  const wholeOnly = method === 'qris' && chosen > 0 && !Number.isInteger(chosen)

  // The charge in rupiah: the USD amount at the admin rate, plus the fee the user pays.
  const qrisReady = method === 'qris' && qrisRate > 0 && Number.isInteger(chosen)
  const baseIdr = qrisReady ? chosen * qrisRate : 0
  const feeIdr = Math.ceil((baseIdr * QRIS_FEE_PERCENT) / 100)
  const totalIdr = baseIdr + feeIdr

  const canPayQris =
    methodReady &&
    method === 'qris' &&
    qrisReady &&
    chosen >= methodMin &&
    !start.isPending
  const canPayCrypto =
    methodReady &&
    method === 'crypto' &&
    chosen >= methodMin &&
    !cryptoStart.isPending

  const quota = props.user?.quota ?? 0
  const weekUse = usage.data ?? 0
  const dailyUse = weekUse / 7
  const daysLeft = dailyUse > 0 ? Math.floor(quota / dailyUse) : null

  const nextTier = rewards.data?.next_tier ?? null
  const total = rewards.data?.topup_total_usd ?? 0

  // The tier an amount unlocks, counted with the top-ups of the last 30 days.
  const unlockLine = (value: number): string | null => {
    if (!nextTier) return null
    if (total >= nextTier.min_topup_usd) return null
    if (total + value < nextTier.min_topup_usd) return null
    return t('→ {{tier}} · {{tokens}} tokens a day', {
      tier: nextTier.name,
      tokens: formatNumber(nextTier.daily_tokens, locale),
    })
  }

  const customActive = amount === null

  let payLabel = t('Pay with QRIS')
  if (start.isPending || cryptoStart.isPending) {
    payLabel = t('Opening payment…')
  } else if (qrisReady) {
    payLabel = t('Pay {{idr}} with QRIS', { idr: formatIdr(totalIdr) })
  } else if (method === 'crypto') {
    payLabel = t('Pay {{usd}} with crypto', { usd: usd(chosen) })
  }

  let payNote = t('The payment page opens in a new tab.')
  if (!methodReady) {
    payNote = t('Top-up is not available yet.')
  } else if (method === 'qris' && qrisRate <= 0) {
    payNote = t('Payment is not available right now.')
  } else if (method === 'qris') {
    payNote = t('You pay the total shown above. The payment page opens in a new tab.')
  }

  return (
    // The dashboard's main hides overflow, so the page scrolls in this full-width wrapper.
    <div className='min-h-0 flex-1 overflow-y-auto'>
    <div className='mx-auto box-border grid w-full max-w-[1200px] gap-6 px-8 pt-8 pb-12 text-sm max-lg:px-4 max-lg:pt-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start'>
      <section
        className='bg-card border-border grid content-start gap-5 rounded-lg border p-6 max-sm:p-4'
        aria-labelledby='topup-title'
      >
        <div className='grid gap-1'>
          <h1
            id='topup-title'
            className='m-0 text-2xl leading-8 font-semibold tracking-[-0.01em]'
          >
            {t('Top up')}
          </h1>
          <p className='text-muted-foreground m-0 text-[13px]'>
            {t('Minimum USD 2 with QRIS · USD 1 with crypto')}
          </p>
        </div>

        {pendingList.length > 0 && (
          <div
            role='status'
            className='bg-bg-sunken grid gap-2 rounded-md px-4 py-3'
          >
            <p className='m-0 font-semibold'>{t('Waiting for payment')}</p>
            {pendingList.map((item) => (
              <PendingTopup
                key={item.id}
                item={item}
                label={
                  item.total_idr
                    ? `${usd(item.amount_usd)} · ${formatIdr(item.total_idr)}`
                    : `${usd(item.amount_usd)} · ${t('crypto')}`
                }
              />
            ))}
          </div>
        )}

        <fieldset className='m-0 grid min-w-0 gap-3 border-0 p-0'>
          <legend className='mb-2 text-sm font-semibold'>{t('Amount')}</legend>
          <div className='grid grid-cols-2 gap-2 sm:grid-cols-5'>
            {PRESET_USD.map((value) => {
              const line = unlockLine(value)
              const selected = amount === value
              return (
                <button
                  key={value}
                  type='button'
                  aria-pressed={selected}
                  onClick={() => setAmount(value)}
                  className={cn(
                    'grid min-h-14 content-center gap-0.5 rounded-md border px-3 py-2 text-left shadow-[0_2px_0_var(--mt-line-strong)] active:translate-y-0.5 active:shadow-none',
                    selected
                      ? 'border-foreground bg-bg-raised shadow-[inset_0_0_0_1px_var(--foreground)]'
                      : 'border-line-strong bg-bg-sunken'
                  )}
                >
                  <span className='font-mono text-base font-medium tabular-nums'>
                    {usd(value)}
                  </span>
                  {line && (
                    <span className='text-accent-text font-mono text-[11px] leading-4'>
                      {line}
                    </span>
                  )}
                </button>
              )
            })}
            <button
              type='button'
              aria-pressed={customActive}
              onClick={() => setAmount(null)}
              className={cn(
                'grid min-h-14 content-center rounded-md border px-3 py-2 text-left shadow-[0_2px_0_var(--mt-line-strong)] active:translate-y-0.5 active:shadow-none',
                customActive
                  ? 'border-foreground bg-bg-raised shadow-[inset_0_0_0_1px_var(--foreground)]'
                  : 'border-line-strong bg-bg-sunken'
              )}
            >
              <span className='font-medium'>{t('Other')}</span>
            </button>
          </div>
          {customActive && (
            <div className='grid gap-2'>
              <Label htmlFor='topup-custom'>{t('Amount in USD')}</Label>
              <Input
                id='topup-custom'
                type='number'
                inputMode='decimal'
                min={methodMin}
                step={method === 'qris' ? '1' : '0.01'}
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                className='h-10 max-w-48 font-mono tabular-nums'
              />
              <TierProgress
                total={total}
                amount={Number.parseFloat(custom) || 0}
                tiers={rewards.data?.tiers ?? []}
                locale={locale}
              />
            </div>
          )}
        </fieldset>

        <fieldset className='m-0 grid min-w-0 gap-3 border-0 p-0'>
          <legend className='mb-2 text-sm font-semibold'>{t('Method')}</legend>
          <div className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
            <MethodChip
              label='QRIS (Indonesia Only)'
              detail={t('Pay in rupiah with any bank or e-wallet app')}
              minUsd={METHOD_MIN_USD.qris}
              unavailable={!available('qris')}
              selected={method === 'qris'}
              onSelect={() => setMethod('qris')}
            />
            <MethodChip
              label='Crypto'
              detail={t('Pay from your wallet with ATLOS')}
              minUsd={METHOD_MIN_USD.crypto}
              unavailable={!available('crypto')}
              selected={method === 'crypto'}
              onSelect={() => setMethod('crypto')}
            />
          </div>
        </fieldset>

        <div className='border-border text-muted-foreground grid gap-1 border-t pt-4 text-sm'>
          {method === 'qris' ? (
            <>
              <p className='text-foreground m-0'>
                {t('Goes into your balance: {{usd}}', {
                  usd: usd(chosen),
                })}
              </p>
              {qrisRate > 0 ? (
                <dl className='m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 font-mono tabular-nums'>
                  <dt>{t('Rupiah at 1 USD = {{rate}}', { rate: formatIdr(qrisRate) })}</dt>
                  <dd className='m-0 text-right'>{qrisReady ? formatIdr(baseIdr) : '—'}</dd>
                  <dt>{t('Fee, {{percent}}%', { percent: QRIS_FEE_PERCENT })}</dt>
                  <dd className='m-0 text-right'>{qrisReady ? formatIdr(feeIdr) : '—'}</dd>
                  <dt className='text-foreground font-semibold'>{t('You pay')}</dt>
                  <dd className='text-foreground m-0 text-right font-semibold'>
                    {qrisReady ? formatIdr(totalIdr) : '—'}
                  </dd>
                </dl>
              ) : (
                <p className='m-0'>
                  {t('The rupiah amount shows once the rate is available.')}
                </p>
              )}
            </>
          ) : (
            <>
              <p className='text-foreground m-0'>
                {t('Pay {{usd}} from your wallet with ATLOS', {
                  usd: usd(chosen),
                })}
              </p>
              <p className='m-0'>
                {t('Your wallet shows the network fee before you confirm.')}
              </p>
              <p className='m-0'>
                {t(
                  'Send the full amount the payment page asks for. Your balance goes up by what ATLOS receives, so a smaller payment adds less.'
                )}
              </p>
            </>
          )}
          {belowMin && (
            <p role='alert' className='text-fail-text m-0'>
              {t('Minimum {{usd}} with this method.', {
                usd: usd(methodMin),
              })}
            </p>
          )}
          {wholeOnly && (
            <p role='alert' className='text-fail-text m-0'>
              {t('QRIS takes whole dollars.')}
            </p>
          )}
        </div>

        <div className='grid gap-3'>
          <p className='bg-bg-sunken m-0 rounded-md px-4 py-3 text-sm'>
            <strong className='font-semibold'>
              {t("Balance can't be withdrawn or refunded.")}
            </strong>{' '}
            {t('Top up only what you will use.')}
          </p>
          {method === 'qris' ? (
            <Button
              type='button'
              disabled={!canPayQris}
              aria-busy={start.isPending}
              aria-describedby='topup-pay-note'
              onClick={() => start.mutate({ value: chosen, tab: openPaymentTab() })}
              className='h-10 w-full justify-center sm:w-auto'
            >
              {payLabel}
            </Button>
          ) : (
            <Button
              type='button'
              disabled={!canPayCrypto}
              aria-busy={cryptoStart.isPending}
              aria-describedby='topup-pay-note'
              onClick={() => cryptoStart.mutate({ value: chosen, tab: openPaymentTab() })}
              className='h-10 w-full justify-center sm:w-auto'
            >
              {payLabel}
            </Button>
          )}
          <p
            id='topup-pay-note'
            className='text-muted-foreground m-0 text-[13px]'
          >
            {payNote}
          </p>
          {startError && (
            <p role='alert' className='text-fail-text m-0'>
              {startError}
            </p>
          )}
        </div>

        {/* Test top-up for development only; shown while the service has it turned on. */}
        <MeteoriteTopupLink />

        <TopupHistory />
      </section>

      <aside
        className='bg-card border-border grid content-start gap-3 rounded-lg border p-6 max-sm:p-4'
        aria-label={t('Balance')}
      >
        <h2 className='m-0 text-sm font-semibold'>{t('Balance')}</h2>
        <p className='m-0 font-mono text-[40px] leading-[44px] font-medium tracking-[-0.02em] tabular-nums'>
          {props.loading ? '…' : formatQuotaWithCurrency(quota)}
        </p>
        <p className='text-muted-foreground m-0 text-sm'>
          {daysLeft !== null
            ? t('About {{days}} days left at the use of the last 7 days.', {
                days: formatNumber(daysLeft, locale),
              })
            : t('No use in the last 7 days yet.')}
        </p>
      </aside>
    </div>
    </div>
  )
}

// One payment still waiting. A crypto invoice shows the minutes it has left and can be cancelled;
// Tako gives no expiry and no cancel for QRIS, so a QRIS row has neither.
function PendingTopup(props: { item: QrisPending; label: string }) {
  const { t } = useTranslation()
  const queryClient = useQueryClient()
  const { item } = props
  const expiresAt = item.expires_at ? Date.parse(item.expires_at) : null
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (expiresAt === null) return
    const timer = window.setInterval(() => setNow(Date.now()), 15 * 1000)
    return () => window.clearInterval(timer)
  }, [expiresAt])
  const cancel = useMutation({
    mutationFn: () => cancelCrypto(item.id),
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: PENDING_KEY })
      queryClient.invalidateQueries({ queryKey: HISTORY_KEY })
    },
  })
  const minutesLeft =
    expiresAt === null ? null : Math.ceil((expiresAt - now) / (60 * 1000))
  if (minutesLeft !== null && minutesLeft <= 0) {
    return null
  }
  return (
    <div className='m-0 flex flex-wrap items-center gap-x-3 gap-y-1'>
      <span className='font-mono tabular-nums'>{props.label}</span>
      {minutesLeft !== null && (
        <span className='text-muted-foreground text-[13px] tabular-nums'>
          {t('{{minutes}} min left', { minutes: minutesLeft })}
        </span>
      )}
      <a
        href={item.payment_url}
        target='_blank'
        rel='noopener noreferrer'
        className='text-foreground font-medium underline underline-offset-4'
      >
        {t('Continue to payment')}
      </a>
      {item.provider === 'atlos' && (
        <button
          type='button'
          disabled={cancel.isPending}
          onClick={() => cancel.mutate()}
          aria-label={t('Cancel this payment')}
          className='text-muted-foreground hover:text-foreground font-medium underline underline-offset-4 disabled:opacity-60'
        >
          {cancel.isPending ? t('Cancelling…') : t('Cancel')}
        </button>
      )}
      {cancel.isError && (
        <span role='alert' className='text-fail-text basis-full text-[13px]'>
          {errorText(cancel.error, t('Could not cancel. Try again in a moment.'))}
        </span>
      )}
    </div>
  )
}

type TierStep = { id: number; name: string; min_topup_usd: number; daily_tokens: number }

// The tier a custom amount reaches, with the top-ups of the last 30 days counted in. The bar runs
// from zero to the threshold that matters: the next tier's, or the highest tier's once the sum is
// past it, so it fills up instead of shrinking as the amount grows. Each tier threshold on the way
// is marked under the bar.
function TierProgress(props: {
  total: number
  amount: number
  tiers: TierStep[]
  locale: string | undefined
}) {
  const { t } = useTranslation()
  const { total, amount, locale } = props
  if (amount <= 0 || props.tiers.length === 0) return null
  const ladder = [...props.tiers].sort((a, b) => a.min_topup_usd - b.min_topup_usd)
  const top = ladder.at(-1) as TierStep
  const after = total + amount
  const highestAt = (sum: number) =>
    [...ladder].reverse().find((tier) => tier.min_topup_usd <= sum) ?? null
  const current = highestAt(total)
  const reached = highestAt(after)
  const next = ladder.find((tier) => tier.min_topup_usd > after) ?? null
  const scale = Math.max(next ? next.min_topup_usd : top.min_topup_usd, 0.01)
  const at = (value: number) => Math.min(100, (Math.max(value, 0) / scale) * 100)
  const unlocks = reached !== null && reached.id !== current?.id
  const marks = ladder.filter(
    (tier) => tier.min_topup_usd > 0 && tier.min_topup_usd <= scale
  )
  const money = (value: number) => `USD ${formatNumber(value, locale)}`

  let headline = ''
  if (unlocks) {
    headline = t('Unlocks {{tier}} · {{tokens}} tokens a day', {
      tier: reached.name,
      tokens: formatNumber(reached.daily_tokens, locale),
    })
  } else if (next) {
    headline = t('Not enough for {{tier}} yet', { tier: next.name })
  } else {
    headline = t('You are at the highest tier')
  }
  const rest = next
    ? t('USD {{usd}} more for {{tier}}', {
        usd: formatNumber(Math.ceil((next.min_topup_usd - after) * 100) / 100, locale),
        tier: next.name,
      })
    : t('Highest tier reached: {{tier}} from {{usd}}', {
        tier: top.name,
        usd: money(top.min_topup_usd),
      })

  return (
    <div className='grid max-w-md gap-1.5'>
      <p className={cn('m-0 font-medium', unlocks && 'text-pass')}>{headline}</p>
      <div
        className='bg-muted relative h-2 overflow-hidden rounded-sm'
        role='meter'
        aria-valuemin={0}
        aria-valuemax={scale}
        aria-valuenow={Math.min(after, scale)}
        aria-label={t('Top-ups of the last 30 days with this amount')}
        aria-valuetext={`${headline}. ${rest}`}
      >
        <div
          className={cn(
            'absolute inset-y-0 left-0',
            unlocks ? 'bg-pass' : 'bg-foreground'
          )}
          style={{ width: `${at(after)}%` }}
        />
        <div
          className='bg-foreground/45 absolute inset-y-0 left-0'
          style={{ width: `${at(total)}%` }}
        />
        {marks.map((tier) => (
          <div
            key={tier.id}
            className='bg-background absolute inset-y-0 w-0.5'
            style={{ left: `calc(${at(tier.min_topup_usd)}% - 1px)` }}
          />
        ))}
      </div>
      <div className='text-muted-foreground relative h-4 text-[12px] leading-4'>
        {marks.map((tier) => {
          const pos = at(tier.min_topup_usd)
          return (
            <span
              key={tier.id}
              className={cn(
                'absolute top-0 whitespace-nowrap tabular-nums',
                pos >= 99 ? 'right-0' : '-translate-x-1/2'
              )}
              style={pos >= 99 ? undefined : { left: `${pos}%` }}
            >
              {tier.name} · {money(tier.min_topup_usd)}
            </span>
          )
        })}
      </div>
      <p className='text-muted-foreground m-0 text-[13px]'>
        {t('USD {{total}} topped up in the last 30 days + USD {{amount}}', {
          total: formatNumber(total, locale),
          amount: formatNumber(amount, locale),
        })}
        {' · '}
        {rest}
      </p>
    </div>
  )
}

function MethodChip(props: {
  label: string
  detail: string
  minUsd: number
  selected: boolean
  unavailable?: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type='button'
      aria-pressed={props.selected}
      disabled={props.unavailable}
      onClick={props.onSelect}
      className={cn(
        'grid min-h-14 content-center gap-0.5 rounded-md border px-3 py-2 text-left shadow-[0_2px_0_var(--mt-line-strong)] active:translate-y-0.5 active:shadow-none',
        props.selected && !props.unavailable
          ? 'border-foreground bg-bg-raised shadow-[inset_0_0_0_1px_var(--foreground)]'
          : 'border-line-strong bg-bg-sunken',
        props.unavailable &&
          'cursor-not-allowed border-dashed shadow-none active:translate-y-0'
      )}
    >
      <span className='font-medium'>{props.label}</span>
      <span className='text-muted-foreground text-xs'>
        {props.unavailable
          ? t('Not available yet')
          : `${props.detail} · ${t('from {{usd}}', { usd: usd(props.minUsd) })}`}
      </span>
    </button>
  )
}
