// meteorite: the top-up page of a user in the Observatory design system (TopUpScreen): amount
// chips with the tier each one unlocks, the payment method, the charge in words, the notice that
// balance is not refundable, and the balance beside the form. Admins keep the stock wallet.
import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { getUserQuotaDates } from '@/features/dashboard/api'
import { useMyRewards } from '@/features/meteorite-rewards/api'
import { toIntlLocale } from '@/i18n/languages'
import { formatQuotaWithCurrency } from '@/lib/currency'
import { formatNumber } from '@/lib/format'
import { requireServerSuccess } from '@/lib/server-error-message'
import { cn } from '@/lib/utils'

import type { UserWalletData } from '../types'
import { MeteoriteTopupLink } from './meteorite-topup-link'

type Method = 'qris' | 'crypto'

// Minimum top-up per method, in USD (QRIS from USD 2, crypto from USD 1).
const METHOD_MIN_USD: Record<Method, number> = { qris: 2, crypto: 1 }
const PRESET_USD = [5, 10, 25, 100]
const SEVEN_DAYS = 7 * 24 * 60 * 60

function usd(value: number): string {
  return Number.isInteger(value) ? `USD ${value}` : `USD ${value.toFixed(2)}`
}

export function MeteoriteTopupScreen(props: {
  user: UserWalletData | null
  loading?: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const rewards = useMyRewards()
  const [amount, setAmount] = useState<number | null>(5)
  const [custom, setCustom] = useState('')
  const [method, setMethod] = useState<Method>('qris')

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

  return (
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
                step='0.01'
                value={custom}
                onChange={(e) => setCustom(e.target.value)}
                className='h-10 max-w-48 font-mono tabular-nums'
              />
            </div>
          )}
        </fieldset>

        <fieldset className='m-0 grid min-w-0 gap-3 border-0 p-0'>
          <legend className='mb-2 text-sm font-semibold'>{t('Method')}</legend>
          <div className='grid grid-cols-1 gap-2 sm:grid-cols-2'>
            <MethodChip
              label='QRIS'
              detail={t('Pay in rupiah with any bank or e-wallet app')}
              minUsd={METHOD_MIN_USD.qris}
              selected={method === 'qris'}
              onSelect={() => setMethod('qris')}
            />
            <MethodChip
              label={t('Crypto')}
              detail={t('Pay from your wallet with ATLOS')}
              minUsd={METHOD_MIN_USD.crypto}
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
              <p className='m-0'>
                {t(
                  'The rupiah amount is shown when you start the payment. No extra fee.'
                )}
              </p>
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
            </>
          )}
          {belowMin && (
            <p role='alert' className='text-fail-text m-0'>
              {t('Minimum {{usd}} with this method.', {
                usd: usd(methodMin),
              })}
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
          {/* No payment provider is connected to this page yet, so the pay button stays off. */}
          <Button
            type='button'
            disabled
            aria-describedby='topup-pay-note'
            className='h-10 w-full justify-center sm:w-auto'
          >
            {method === 'qris' ? t('Pay with QRIS') : t('Pay with crypto')}
          </Button>
          <p
            id='topup-pay-note'
            className='text-muted-foreground m-0 text-[13px]'
          >
            {t('Payment is not available yet.')}
          </p>
        </div>

        {/* Test top-up for development only; shown while the service has it turned on. */}
        <MeteoriteTopupLink />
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
  )
}

function MethodChip(props: {
  label: string
  detail: string
  minUsd: number
  selected: boolean
  onSelect: () => void
}) {
  const { t } = useTranslation()
  return (
    <button
      type='button'
      aria-pressed={props.selected}
      onClick={props.onSelect}
      className={cn(
        'grid min-h-14 content-center gap-0.5 rounded-md border px-3 py-2 text-left shadow-[0_2px_0_var(--mt-line-strong)] active:translate-y-0.5 active:shadow-none',
        props.selected
          ? 'border-foreground bg-bg-raised shadow-[inset_0_0_0_1px_var(--foreground)]'
          : 'border-line-strong bg-bg-sunken'
      )}
    >
      <span className='font-medium'>{props.label}</span>
      <span className='text-muted-foreground text-xs'>
        {props.detail} · {t('from {{usd}}', { usd: usd(props.minUsd) })}
      </span>
    </button>
  )
}
