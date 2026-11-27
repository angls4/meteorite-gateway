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
// meteorite: one model at /pricing/{model} in the Observatory design system: price beside the
// official price, verification, free tokens and setup, in that order (R-016). It never shows a
// router, provider, channel or group (D-048).
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'

import {
  MeteoritePublicHeader,
  MeteoriteUserHeader,
} from '@/components/layout/components/meteorite-user-header'
import { Quickstart } from '@/features/meteorite-overview/meteorite-overview'
import { useStatus } from '@/hooks/use-status'
import { toIntlLocale } from '@/i18n/languages'
import { cn } from '@/lib/utils'
import { useAuthStore } from '@/stores/auth-store'

import {
  pct,
  signedPercent,
  vendorName,
  useModelPrices,
  useModelReports,
  usePublicPools,
  type Verdict,
} from './lib/meteorite-data'
import type { PricingModel } from './types'

const card =
  'bg-card border-border grid content-start gap-4 rounded-lg border p-6 max-sm:p-4'

export function MeteoriteModelDetail(props: {
  modelId: string
  model: PricingModel | null
  isLoading: boolean
}) {
  const { t, i18n } = useTranslation()
  const locale = toIntlLocale(i18n.resolvedLanguage || i18n.language)
  const signedIn = useAuthStore((s) => Boolean(s.auth.user))
  const { status } = useStatus()
  const prices = useModelPrices()
  const reports = useModelReports(props.modelId)
  const pools = usePublicPools()

  const price = prices.data?.[props.modelId]
  // R-059: the official price is shown only with its source and date
  const official =
    price?.official?.vendor && price.official.as_of ? price.official : undefined
  const inPools = (pools.data ?? []).filter((p) =>
    (p.models ?? []).includes(props.modelId)
  )
  const baseUrl = String(
    status?.server_address || window.location.origin
  ).replace(/\/+$/, '')
  const latest = reports.data?.[0]

  const usd = (v: number | undefined) =>
    v == null
      ? '–'
      : `USD ${v.toLocaleString(locale, { maximumFractionDigits: 4 })}`
  const date = (iso: string | null | undefined) =>
    iso
      ? new Intl.DateTimeFormat(locale, { dateStyle: 'medium' }).format(
          new Date(iso)
        )
      : '–'
  const verdictLabel: Record<Verdict, string> = {
    pass: t('Pass'),
    fail: t('Fail'),
    insufficient: t('Insufficient'),
  }
  const opening = (v: Verdict) => {
    if (v === 'pass') {
      return t(
        '{{model}} passed: its answers match the real {{model}}, not another model.',
        {
          model: props.modelId,
        }
      )
    }
    if (v === 'fail') {
      return t(
        '{{model}} failed: its answers match another model better. This router is struck off.',
        {
          model: props.modelId,
        }
      )
    }
    return t(
      'Not enough evidence to decide yet. A larger confirmation check follows.'
    )
  }
  const badge = (v: Verdict) => (
    <span
      className={cn(
        'inline-flex h-6 items-center gap-1.5 rounded-sm border px-2 font-mono text-xs whitespace-nowrap',
        v === 'pass' && 'text-pass border-current',
        v === 'fail' && 'bg-destructive border-destructive text-white',
        v === 'insufficient' &&
          'text-muted-foreground border-dashed border-current'
      )}
    >
      <span
        aria-hidden='true'
        className={cn(
          'size-2.5',
          v === 'pass' && 'rounded-full bg-current',
          v === 'fail' && 'rounded-[1px] bg-current',
          v === 'insufficient' &&
            'rounded-full border-[1.5px] border-dashed border-current'
        )}
      />
      {verdictLabel[v]}
    </span>
  )

  let body = (
    <p className='text-muted-foreground text-[15px]'>{t('Loading prices…')}</p>
  )
  if (!props.isLoading && !props.model) {
    body = (
      <div className={card}>
        <strong className='text-[15px] font-semibold'>
          {t('This model is not on the list.')}
        </strong>
        <Link
          to='/pricing'
          className='text-accent-text text-sm underline underline-offset-3'
        >
          {t('See all models')}
        </Link>
      </div>
    )
  } else if (props.model) {
    const a = price && official ? pct(price.input, official.input) : null
    const b = price && official ? pct(price.output, official.output) : null
    body = (
      <div className='grid gap-6'>
        <section className={card} aria-labelledby='mt-m-price'>
          <h2 id='mt-m-price' className='text-lg leading-6 font-semibold'>
            {t('Price')}
          </h2>
          <dl className='m-0 grid gap-x-6 gap-y-3 sm:grid-cols-3'>
            <div>
              <dt className='text-muted-foreground font-mono text-xs'>
                {t('Input / 1M tokens')}
              </dt>
              <dd className='m-0 font-mono text-[28px] leading-8 font-medium tabular-nums'>
                {usd(price?.input)}
              </dd>
            </div>
            <div>
              <dt className='text-muted-foreground font-mono text-xs'>
                {t('Output / 1M tokens')}
              </dt>
              <dd className='m-0 font-mono text-[28px] leading-8 font-medium tabular-nums'>
                {usd(price?.output)}
              </dd>
            </div>
            {a != null && (
              <div>
                <dt className='text-muted-foreground font-mono text-xs'>
                  {t('vs official')}
                </dt>
                <dd className='m-0 font-mono text-[28px] leading-8 font-medium tabular-nums'>
                  {b != null && Math.abs(a - b) > 1
                    ? `${signedPercent(a)} / ${signedPercent(b)}`
                    : signedPercent(a)}
                </dd>
              </div>
            )}
          </dl>
          {official && (
            <p className='text-muted-foreground m-0 text-[13px]'>
              {t(
                'Official price {{input}} / {{output}} per 1M tokens on {{date}}, source: {{vendor}}.',
                {
                  input: usd(official.input),
                  output: usd(official.output),
                  date: date(official.as_of),
                  vendor: vendorName(official.vendor),
                }
              )}{' '}
              {official.source_url && (
                <a
                  href={official.source_url}
                  target='_blank'
                  rel='noreferrer'
                  className='text-accent-text underline underline-offset-3'
                >
                  {t('price page')}
                </a>
              )}
            </p>
          )}
          <p className='text-muted-foreground m-0 text-[13px]'>
            {t(
              'Prices follow router and official prices and change automatically; each request is charged at the price in effect when it is made.'
            )}
          </p>
        </section>

        {!reports.isError && (
          <section className={card} aria-labelledby='mt-m-check'>
            <h2 id='mt-m-check' className='text-lg leading-6 font-semibold'>
              {t('Verification')}
            </h2>
            {latest?.identity ? (
              <div className='grid justify-items-start gap-2'>
                {badge(latest.identity.result)}
                <p className='m-0 text-[17px] leading-7'>
                  {opening(latest.identity.result)}
                </p>
                <p className='text-muted-foreground m-0 font-mono text-xs'>
                  {t('Checked on {{date}}', { date: date(latest.checked_at) })}{' '}
                  ·{' '}
                  <a
                    href={`https://meteorite.run/laporan/${latest.id}`}
                    className='text-accent-text underline underline-offset-3'
                  >
                    {t('Open the report')}
                  </a>
                </p>
              </div>
            ) : (
              <p className='text-muted-foreground m-0 text-[15px]'>
                {t(
                  'No check is published for this model yet. The first check runs after a manual verification.'
                )}
              </p>
            )}
            {(reports.data?.length ?? 0) > 1 && (
              <ol className='border-border m-0 grid list-none border-t p-0'>
                {reports.data?.slice(1, 8).map((r) => (
                  <li
                    key={r.id}
                    className='border-border flex flex-wrap items-center justify-between gap-2 border-b py-2 last:border-b-0'
                  >
                    <span className='text-muted-foreground font-mono text-xs'>
                      {date(r.checked_at)}
                    </span>
                    {r.identity && (
                      <a
                        href={`https://meteorite.run/laporan/${r.id}`}
                        aria-label={t('Open the report')}
                      >
                        {badge(r.identity.result)}
                      </a>
                    )}
                  </li>
                ))}
              </ol>
            )}
            <a
              href='https://meteorite.run/cara-kami-mengecek'
              className='text-accent-text text-sm underline underline-offset-3'
            >
              {t('How we check, and what checks cannot prove')}
            </a>
          </section>
        )}

        {!pools.isError && (
          <section className={card} aria-labelledby='mt-m-free'>
            <h2 id='mt-m-free' className='text-lg leading-6 font-semibold'>
              {t('Free tokens')}
            </h2>
            <p className='m-0 text-[15px]'>
              {inPools.length > 0
                ? t('Free tokens cover this model, from the pools {{pools}}.', {
                    pools: inPools.map((p) => p.name).join(', '),
                  })
                : t(
                    'Free tokens do not cover this model. It is paid from your balance.'
                  )}
            </p>
            <Link
              to='/rewards'
              className='text-accent-text text-sm underline underline-offset-3'
            >
              {t('See tiers and pools')}
            </Link>
          </section>
        )}

        <section className={card} aria-labelledby='mt-m-setup'>
          <h2 id='mt-m-setup' className='text-lg leading-6 font-semibold'>
            {t('Set it up in your tool')}
          </h2>
          <Quickstart baseUrl={baseUrl} model={props.modelId} />
        </section>
      </div>
    )
  }

  return (
    <div className='bg-background text-foreground min-h-svh'>
      {signedIn ? <MeteoriteUserHeader /> : <MeteoritePublicHeader />}
      <main
        id='content'
        className='mx-auto box-border w-full max-w-[960px] px-8 pt-10 pb-16 max-lg:px-4 max-lg:pt-6'
      >
        <p className='m-0 mb-3 font-mono text-[13px]'>
          <Link
            to='/pricing'
            className='text-muted-foreground hover:text-foreground underline underline-offset-3'
          >
            {t('Models')}
          </Link>
          <span className='text-muted-foreground'> / {props.modelId}</span>
        </p>
        <div className='mb-8 grid gap-2'>
          <h1 className='m-0 font-mono text-[32px] leading-10 font-medium tracking-[-0.02em] break-all max-sm:text-2xl'>
            {props.modelId}
          </h1>
          {props.model?.vendor_name && (
            <p className='text-muted-foreground m-0 font-mono text-[13px]'>
              {props.model.vendor_name}
            </p>
          )}
          {props.model?.description && (
            <p className='text-muted-foreground m-0 max-w-[680px] text-[17px] leading-7'>
              {props.model.description}
            </p>
          )}
        </div>
        {body}
      </main>
    </div>
  )
}
