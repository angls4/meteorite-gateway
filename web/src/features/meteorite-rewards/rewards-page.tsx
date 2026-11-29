import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { SectionPageLayout } from '@/components/layout'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Switch } from '@/components/ui/switch'
import { ROLE } from '@/lib/roles'
import { useAuthStore } from '@/stores/auth-store'

import {
  useAckFreeKey,
  useClaimFreeKey,
  useFreeUsage,
  useMyRewards,
  useRevokeFreeKey,
  useRotateFreeKey,
  useSwitchFreeKey,
  type MyRewards,
} from './api'
import { PoolShape } from './pool-shape'
import { RewardsScreen } from './rewards-screen'

function tokens(n: number): string {
  return new Intl.NumberFormat().format(Math.max(0, Math.round(n)))
}

function Bar(props: { value: number; label: string }) {
  const pct = Math.min(100, Math.max(0, props.value))
  return (
    <div
      role='progressbar'
      aria-label={props.label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pct)}
      className='bg-muted h-2 w-full overflow-hidden rounded-full'
    >
      <div className='bg-primary h-full' style={{ width: `${pct}%` }} />
    </div>
  )
}

function limitText(
  limits: { rpm: number; tpm: number } | undefined,
  t: (key: string, options?: Record<string, unknown>) => string
): string {
  if (!limits || (limits.rpm === 0 && limits.tpm === 0)) {
    return t('No limit per minute on your keys.')
  }
  const parts = []
  if (limits.rpm > 0) {
    parts.push(t('{{n}} requests', { n: tokens(limits.rpm) }))
  }
  if (limits.tpm > 0) {
    parts.push(t('{{n}} tokens', { n: tokens(limits.tpm) }))
  }
  return t('Each key may use up to {{limits}} per minute.', {
    limits: parts.join(' and '),
  })
}

function TierCard(props: { me: MyRewards }) {
  const { t } = useTranslation()
  const { tier, next_tier: next, topup_total_usd: total } = props.me
  if (!tier) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{t('Your tier')}</CardTitle>
          <CardDescription>
            {t('No free tokens are set up yet.')}
          </CardDescription>
        </CardHeader>
      </Card>
    )
  }
  const left = Math.max(0, tier.daily_tokens - tier.used_today)
  const share = tier.daily_tokens > 0 ? (left / tier.daily_tokens) * 100 : 0
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {t('Your tier')}: {tier.name}
        </CardTitle>
        <CardDescription>
          {t('Top-ups of the last 30 days')}: ${total.toFixed(2)}
        </CardDescription>
      </CardHeader>
      <CardContent className='space-y-3'>
        <div className='flex items-baseline justify-between gap-2'>
          <span className='text-sm'>{t("Today's allowance left")}</span>
          <span className='font-mono text-sm'>
            {tokens(left)} / {tokens(tier.daily_tokens)}
          </span>
        </div>
        <Bar value={share} label={t("Today's allowance left")} />
        <p className='text-muted-foreground text-xs'>
          {t('The allowance resets every day at 00:00 UTC.')}
        </p>
        <p className='text-sm'>{limitText(props.me.limits, t)}</p>
        {next ? (
          <p className='text-sm'>
            {t(
              'Top up ${{amount}} more to reach {{tier}}: {{tokens}} tokens a day.',
              {
                amount: Math.max(0, next.min_topup_usd - total).toFixed(2),
                tier: next.name,
                tokens: tokens(next.daily_tokens),
              }
            )}
          </p>
        ) : (
          <p className='text-muted-foreground text-sm'>
            {t('You are in the highest tier.')}
          </p>
        )}
      </CardContent>
    </Card>
  )
}

function Secret(props: { secret: string; onDone: () => void }) {
  const { t } = useTranslation()
  return (
    <Alert>
      <AlertDescription className='space-y-2'>
        <div>{t('Copy the key now. It is not shown again.')}</div>
        <code className='block rounded border p-2 font-mono text-xs break-all'>
          {props.secret}
        </code>
        <div className='flex gap-2'>
          <Button
            variant='outline'
            size='sm'
            onClick={() => {
              void navigator.clipboard
                .writeText(props.secret)
                .then(() => toast.success(t('Copied')))
                .catch(() => toast.error(t('Copy failed')))
            }}
          >
            {t('Copy')}
          </Button>
          <Button variant='ghost' size='sm' onClick={props.onDone}>
            {t('I have copied it')}
          </Button>
        </div>
      </AlertDescription>
    </Alert>
  )
}

// MigrationBanner is the one notice for the owner of a former free key (D-038).
export function MigrationBanner() {
  const { t } = useTranslation()
  const me = useMyRewards()
  const ack = useAckFreeKey()
  if (!me.data?.free_key?.legacy) return null
  return (
    <Alert>
      <AlertDescription className='flex items-center justify-between gap-3'>
        <span>
          {t(
            "Your free key is now a regular key. It still uses free tokens first. You don't need to change anything."
          )}
        </span>
        <Button
          size='sm'
          variant='outline'
          disabled={ack.isPending}
          onClick={() => ack.mutate(undefined)}
        >
          {t('Got it')}
        </Button>
      </AlertDescription>
    </Alert>
  )
}

function FreeKeyCard(props: { me: MyRewards }) {
  const { t } = useTranslation()
  const { free_key: key, email_verified: verified } = props.me
  const [secret, setSecret] = useState<string | null>(null)
  const claim = useClaimFreeKey()
  const rotate = useRotateFreeKey()
  const revoke = useRevokeFreeKey()
  const change = useSwitchFreeKey()
  const fail = (e: Error) => toast.error(e.message)

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Default key')}</CardTitle>
        <CardDescription>
          {t('This key uses your free tokens first.')}
        </CardDescription>
      </CardHeader>
      <CardContent className='space-y-3'>
        {secret && <Secret secret={secret} onDone={() => setSecret(null)} />}
        <MigrationBanner />
        {!key && !verified && (
          <Alert>
            <AlertDescription>
              {t('Verify your email address to claim a free key.')}
            </AlertDescription>
          </Alert>
        )}
        {!key && (
          <Button
            disabled={!verified || claim.isPending}
            onClick={() =>
              claim.mutate(undefined, {
                onSuccess: (r) => setSecret(r.secret),
                onError: fail,
              })
            }
          >
            {t('Create default key')}
          </Button>
        )}
        {key && (
          <>
            <div className='flex flex-wrap items-center justify-between gap-2'>
              <code className='font-mono text-sm'>{key.masked}</code>
              <div className='flex gap-2'>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={rotate.isPending}
                  onClick={() =>
                    rotate.mutate(undefined, {
                      onSuccess: (r) => setSecret(r.secret),
                      onError: fail,
                    })
                  }
                >
                  {t('Rotate')}
                </Button>
                <Button
                  variant='outline'
                  size='sm'
                  disabled={revoke.isPending}
                  onClick={() => {
                    if (
                      !window.confirm(
                        t('Revoke the free key? It stops working at once.')
                      )
                    ) {
                      return
                    }
                    revoke.mutate(undefined, { onError: fail })
                  }}
                >
                  {t('Revoke')}
                </Button>
              </div>
            </div>
            <label className='flex items-center justify-between gap-3 text-sm'>
              <span>
                {t('When the allowance is used up, continue from the balance')}
              </span>
              <Switch
                checked={key.continue}
                disabled={change.isPending}
                onCheckedChange={(on) =>
                  change.mutate({ continue: on }, { onError: fail })
                }
              />
            </label>
            <p className='text-muted-foreground text-xs'>
              {t(
                'Off by default. When on, tokens beyond the allowance are charged from your balance.'
              )}
            </p>
          </>
        )}
      </CardContent>
    </Card>
  )
}

// meteorite: R-089, a pool's refill or end in the reader's zone
function poolTime(iso: string) {
  return new Intl.DateTimeFormat(undefined, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZoneName: 'short',
  }).format(Date.parse(iso))
}

function PoolsCard(props: { me: MyRewards }) {
  const { t } = useTranslation()
  const pools = props.me.pools
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Pools for your tier')}</CardTitle>
        <CardDescription>
          {t('Shared tokens. Each pool has its own schedule, shown on its card.')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {pools.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {t('No pool is open to your tier yet.')}
          </p>
        ) : (
          <div className='grid gap-6 sm:grid-cols-2 xl:grid-cols-3'>
            {pools.map((p) => {
              const share =
                p.size_tokens > 0
                  ? Math.max(0, 100 * (1 - p.used_tokens / p.size_tokens))
                  : 0
              const usedUp = p.used_tokens >= p.size_tokens
              return (
                <div key={p.id} className='text-center'>
                  <PoolShape
                    shape={p.shape}
                    share={share}
                    size={p.size_tokens}
                    label={`${p.name}: ${share.toFixed(1)}%`}
                  />
                  <div className='mt-2 font-medium'>{p.name}</div>
                  <div className='text-muted-foreground text-sm'>
                    {usedUp
                      ? t('Used up. Paused until the refill.')
                      : t('{{share}}% left', { share: share.toFixed(1) })}
                  </div>
                  {(p.next_refill_at || p.ends_at) && (
                    <div className='text-muted-foreground text-sm'>
                      {[
                        p.next_refill_at && t('Refills {{when}}.', { when: poolTime(p.next_refill_at) }),
                        p.ends_at && t('Ends {{when}}.', { when: poolTime(p.ends_at) }),
                      ]
                        .filter(Boolean)
                        .join(' ')}
                    </div>
                  )}
                  <div className='font-mono text-sm'>
                    {t('{{left}} of {{total}} tokens left', {
                      left: tokens(p.size_tokens - p.used_tokens),
                      total: tokens(p.size_tokens),
                    })}
                  </div>
                  <ul
                    className='mt-2 flex flex-wrap justify-center gap-1'
                    aria-label={t('Models')}
                  >
                    {(p.models ?? []).map((m) => (
                      <li
                        key={m}
                        className='bg-muted rounded px-1.5 py-0.5 font-mono text-xs'
                      >
                        {m}
                      </li>
                    ))}
                  </ul>
                </div>
              )
            })}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

function UsageCard() {
  const { t } = useTranslation()
  const usage = useFreeUsage()
  const rows = usage.data ?? []
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('Free token use')}</CardTitle>
        <CardDescription>
          {t('Your last 30 days, newest first.')}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rows.length === 0 ? (
          <p className='text-muted-foreground text-sm'>
            {t('No free token use yet.')}
          </p>
        ) : (
          <table className='w-full text-sm'>
            <thead>
              <tr className='text-muted-foreground border-b text-left'>
                <th className='py-2 pr-4 font-medium'>{t('Time')}</th>
                <th className='py-2 text-right font-medium'>{t('Tokens')}</th>
              </tr>
            </thead>
            <tbody>
              {[...rows].reverse().map((r) => (
                <tr key={r.Id} className='border-b'>
                  <td className='py-2 pr-4'>
                    {new Date(r.CreatedAt * 1000).toLocaleString()}
                  </td>
                  <td className='py-2 text-right font-mono'>
                    {tokens(r.Tokens)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </CardContent>
    </Card>
  )
}

// meteorite: the rewards page of a user (STAGE2-21, D-088). Non-admin users get the Observatory
// RewardsScreen; admins keep the page below.
export function Rewards() {
  const role = useAuthStore((state) => state.auth.user?.role)
  if (role !== undefined && role < ROLE.ADMIN) {
    return (
      <>
        <MigrationBanner />
        <RewardsScreen />
      </>
    )
  }
  return <RewardsAdmin />
}

// The gateway's rewards page for admins, unchanged.
function RewardsAdmin() {
  const { t } = useTranslation()
  const query = useMyRewards()
  return (
    <SectionPageLayout>
      <SectionPageLayout.Title>{t('Rewards')}</SectionPageLayout.Title>
      <SectionPageLayout.Content>
        <div className='mx-auto flex w-full max-w-5xl flex-col gap-4'>
          {query.isError && (
            <ErrorState
              description={query.error.message}
              onRetry={() => void query.refetch()}
            />
          )}
          {!query.data && !query.isError && <LoadingState />}
          {query.data && (
            <>
              <div className='grid gap-4 md:grid-cols-2'>
                <TierCard me={query.data} />
                <FreeKeyCard me={query.data} />
              </div>
              <PoolsCard me={query.data} />
              <UsageCard />
            </>
          )}
        </div>
      </SectionPageLayout.Content>
    </SectionPageLayout>
  )
}
