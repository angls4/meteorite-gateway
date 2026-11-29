import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { MultiSelect } from '@/components/multi-select'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useMeteoritePrices } from '@/features/meteorite-prices/api'
import { updateSystemOption } from '@/features/system-settings/api'
import { api } from '@/lib/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import type { PoolShapeName, RewardPool, RewardTier } from './api'

const SHAPES: PoolShapeName[] = ['sphere', 'field', 'hole']
const SHAPE_LABEL: Record<PoolShapeName, string> = {
  sphere: 'Glass sphere',
  field: 'Energy field',
  hole: 'Black hole',
}
const OPTION_KEYS = [
  'MeteoriteRewardTiers',
  'MeteoriteRewardPools',
  'MeteoriteFreeKeyRate',
  'MeteoriteSignupsPerDay',
] as const

type Options = Record<(typeof OPTION_KEYS)[number], string>

function parse<T>(text: string | undefined, fallback: T): T {
  try {
    return text ? (JSON.parse(text) as T) : fallback
  } catch {
    return fallback
  }
}

function useOptions() {
  return useQuery({
    queryKey: ['meteorite-reward-options'],
    queryFn: async () => {
      const res = await api.get<{
        success: boolean
        message?: string
        data: { key: string; value: string }[]
      }>('/api/option/')
      if (!res.data.success) throw new Error(res.data.message)
      const out = {} as Options
      for (const k of OPTION_KEYS) {
        out[k] = res.data.data.find((o) => o.key === k)?.value ?? ''
      }
      return out
    },
    refetchOnWindowFocus: false,
  })
}

function useSave() {
  const client = useQueryClient()
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async (v: { key: (typeof OPTION_KEYS)[number]; value: string }) =>
      requireServerSuccess(await updateSystemOption(v)),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['meteorite-reward-options'] })
      toast.success(t('Setting updated successfully'))
    },
    onError: (e: Error) => handleServerError(e, t('Failed to update setting')),
  })
}

function num(text: string): number {
  const n = Number(text)
  return Number.isFinite(n) ? n : 0
}

function TiersEditor(props: { initial: RewardTier[] }) {
  const { t } = useTranslation()
  const [tiers, setTiers] = useState(props.initial)
  const save = useSave()
  useEffect(() => setTiers(props.initial), [props.initial])
  const patch = (i: number, p: Partial<RewardTier>) =>
    setTiers(tiers.map((x, j) => (j === i ? { ...x, ...p } : x)))
  return (
    <section className='space-y-3'>
      <h3 className='font-medium'>{t('Tiers')}</h3>
      <p className='text-muted-foreground text-sm'>
        {t('A tier follows the top-ups of the last 30 days. The daily allowance resets at 00:00 UTC. The limits per minute apply to every key of a user in the tier; 0 means no limit.')}
      </p>
      <div className='overflow-x-auto'>
        <table className='w-full text-sm'>
          <thead>
            <tr className='text-muted-foreground border-b text-left'>
              <th className='py-2 pr-3 font-medium'>{t('Name')}</th>
              <th className='py-2 pr-3 font-medium'>{t('Top-ups from (USD)')}</th>
              <th className='py-2 pr-3 font-medium'>{t('Daily tokens')}</th>
              <th className='py-2 pr-3 font-medium'>{t('Requests per minute')}</th>
              <th className='py-2 pr-3 font-medium'>{t('Tokens per minute')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {tiers.map((tier, i) => (
              <tr key={tier.id} className='border-b'>
                <td className='py-1 pr-3'>
                  <Input
                    aria-label={t('Name')}
                    value={tier.name}
                    onChange={(e) => patch(i, { name: e.target.value })}
                  />
                </td>
                <td className='py-1 pr-3'>
                  <Input
                    aria-label={t('Top-ups from (USD)')}
                    inputMode='decimal'
                    value={String(tier.min_topup_usd)}
                    onChange={(e) =>
                      patch(i, { min_topup_usd: num(e.target.value) })
                    }
                  />
                </td>
                <td className='py-1 pr-3'>
                  <Input
                    aria-label={t('Daily tokens')}
                    inputMode='numeric'
                    value={String(tier.daily_tokens)}
                    onChange={(e) =>
                      patch(i, { daily_tokens: Math.round(num(e.target.value)) })
                    }
                  />
                </td>
                <td className='py-1 pr-3'>
                  <Input
                    aria-label={t('Requests per minute')}
                    inputMode='numeric'
                    placeholder='0'
                    value={String(tier.rpm_limit ?? 0)}
                    onChange={(e) =>
                      patch(i, { rpm_limit: Math.max(0, Math.round(num(e.target.value))) })
                    }
                  />
                </td>
                <td className='py-1 pr-3'>
                  <Input
                    aria-label={t('Tokens per minute')}
                    inputMode='numeric'
                    placeholder='0'
                    value={String(tier.tpm_limit ?? 0)}
                    onChange={(e) =>
                      patch(i, { tpm_limit: Math.max(0, Math.round(num(e.target.value))) })
                    }
                  />
                </td>
                <td className='py-1'>
                  <Button
                    variant='ghost'
                    size='sm'
                    onClick={() => setTiers(tiers.filter((_, j) => j !== i))}
                  >
                    {t('Remove')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className='flex gap-2'>
        <Button
          variant='outline'
          onClick={() =>
            setTiers([
              ...tiers,
              {
                id: Math.max(0, ...tiers.map((x) => x.id)) + 1,
                name: `T${tiers.length}`,
                min_topup_usd: 0,
                daily_tokens: 0,
                rpm_limit: 0,
                tpm_limit: 0,
              },
            ])
          }
        >
          {t('Add tier')}
        </Button>
        <Button
          disabled={save.isPending}
          onClick={() =>
            save.mutate({ key: 'MeteoriteRewardTiers', value: JSON.stringify(tiers) })
          }
        >
          {t('Save tiers')}
        </Button>
      </div>
    </section>
  )
}

// meteorite: D-153. Ending a pool stops it at once and keeps it, with a snapshot of what it gave, for the
// Rewards page's past pools. It saves on the server, so unsaved edits to other pools are reloaded.
function useEndPool() {
  const client = useQueryClient()
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async (id: number) =>
      requireServerSuccess(
        (await api.post(`/api/meteorite/pools/${id}/end`)).data
      ),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['meteorite-reward-options'] })
      toast.success(t('Pool ended'))
    },
    onError: (e: Error) => handleServerError(e, t('Failed to update setting')),
  })
}

// datetime-local works in the browser's time zone without seconds; the settings keep Unix seconds.
function toLocalInput(unix?: number) {
  if (!unix) return ''
  const d = new Date(unix * 1000)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

function fromLocalInput(value: string) {
  const ms = new Date(value).getTime()
  return value && Number.isFinite(ms) ? Math.floor(ms / 1000) : undefined
}

const QUICK_INTERVALS = [1, 7, 30]

// meteorite: R-088. The start, the end and the refill interval of one pool.
function ScheduleFields(props: {
  pool: RewardPool
  onChange: (p: Partial<RewardPool>) => void
}) {
  const { t } = useTranslation()
  const p = props.pool
  const legacy = p.interval_days === undefined
  return (
    <div className='grid gap-2 sm:grid-cols-3'>
      <label className='space-y-1 text-sm'>
        <span>{t('Starts')}</span>
        <Input
          type='datetime-local'
          value={toLocalInput(p.started_at)}
          onChange={(e) => props.onChange({ started_at: fromLocalInput(e.target.value) })}
        />
      </label>
      <label className='space-y-1 text-sm'>
        <span>{t('Ends (optional)')}</span>
        <Input
          type='datetime-local'
          value={toLocalInput(p.ends_at)}
          onChange={(e) => props.onChange({ ends_at: fromLocalInput(e.target.value) })}
        />
      </label>
      <div className='space-y-1 text-sm'>
        <label className='block space-y-1'>
          <span>{t('Refills every (days, 0 = never)')}</span>
          <Input
            inputMode='numeric'
            value={legacy ? '7' : String(p.interval_days)}
            onChange={(e) =>
              props.onChange({ interval_days: Math.min(366, Math.max(0, Math.round(num(e.target.value)))) })
            }
          />
        </label>
        <div className='flex gap-1'>
          {QUICK_INTERVALS.map((d) => (
            <Button key={d} type='button' variant='ghost' size='sm' onClick={() => props.onChange({ interval_days: d })}>
              {d === 1 ? t('1 day') : t('{{n}} days', { n: d })}
            </Button>
          ))}
        </div>
        {legacy && (
          <p className='text-muted-foreground text-xs'>
            {t('Saved before schedules: refills every Monday at 00:01 UTC until you change the interval.')}
          </p>
        )}
      </div>
    </div>
  )
}

function PoolsEditor(props: {
  initial: RewardPool[]
  tiers: RewardTier[]
  models: string[]
}) {
  const { t } = useTranslation()
  const [pools, setPools] = useState(props.initial)
  const save = useSave()
  const end = useEndPool()
  const dateOf = (unix?: number) =>
    unix ? new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(unix * 1000) : '–'
  useEffect(() => setPools(props.initial), [props.initial])
  const patch = (i: number, p: Partial<RewardPool>) =>
    setPools(pools.map((x, j) => (j === i ? { ...x, ...p } : x)))
  return (
    <section className='space-y-3'>
      <h3 className='font-medium'>{t('Pools')}</h3>
      <p className='text-muted-foreground text-sm'>
        {t('A pool is a shared amount of tokens for some models and some tiers. It gives tokens from its start until its end and refills to its full size every interval, counted from its start; with an interval of 0 it runs once and its size is the total. Times are in your browser\'s time zone. With no pool, no free tokens are given.')}
      </p>
      {pools.map((p, i) =>
        p.ended_at ? (
          <div key={p.id} className='text-muted-foreground space-y-1 rounded-lg border border-dashed p-3 text-sm'>
            <p className='text-foreground font-medium'>
              {p.name} · {t('Ended')}
            </p>
            <p>
              {dateOf(p.started_at)} – {dateOf(p.ended_at)} ·{' '}
              {t('{{tokens}} tokens given to {{users}} users', {
                tokens: (p.given_tokens ?? 0).toLocaleString(),
                users: (p.given_users ?? 0).toLocaleString(),
              })}
            </p>
          </div>
        ) : (
        <div key={p.id} className='space-y-2 rounded-lg border p-3'>
          <div className='grid gap-2 sm:grid-cols-3'>
            <label className='space-y-1 text-sm'>
              <span>{t('Name')}</span>
              <Input value={p.name} onChange={(e) => patch(i, { name: e.target.value })} />
            </label>
            <label className='space-y-1 text-sm'>
              <span>{t('Shape')}</span>
              <select
                className='border-input bg-background h-9 w-full rounded-md border px-2 text-sm'
                value={p.shape}
                onChange={(e) => patch(i, { shape: e.target.value as PoolShapeName })}
              >
                {SHAPES.map((s) => (
                  <option key={s} value={s}>
                    {t(SHAPE_LABEL[s])}
                  </option>
                ))}
              </select>
            </label>
            <label className='space-y-1 text-sm'>
              <span>{t('Size (tokens)')}</span>
              <Input
                inputMode='numeric'
                value={String(p.size_tokens)}
                onChange={(e) =>
                  patch(i, { size_tokens: Math.max(0, Math.round(num(e.target.value))) })
                }
              />
            </label>
          </div>
          <div className='space-y-1 text-sm'>
            <span>{t('Models')}</span>
            <MultiSelect
              options={[...new Set([...props.models, ...p.models])]
                .sort()
                .map((m) => ({ label: m, value: m }))}
              selected={p.models}
              onChange={(models) => patch(i, { models })}
              placeholder={t('Search models...')}
              emptyText={t('No matching models')}
            />
          </div>
          <fieldset className='flex flex-wrap items-center gap-3 text-sm'>
            <legend className='mb-1'>{t('Tiers that may use this pool')}</legend>
            {props.tiers.map((tier) => (
              <label key={tier.id} className='flex items-center gap-1'>
                <input
                  type='checkbox'
                  checked={p.tier_ids.includes(tier.id)}
                  onChange={(e) =>
                    patch(i, {
                      tier_ids: e.target.checked
                        ? [...p.tier_ids, tier.id]
                        : p.tier_ids.filter((id) => id !== tier.id),
                    })
                  }
                />
                {tier.name}
              </label>
            ))}
          </fieldset>
          <ScheduleFields pool={p} onChange={(x) => patch(i, x)} />
          <div className='flex flex-wrap gap-2'>
            <Button
              variant='outline'
              size='sm'
              disabled={end.isPending || !props.initial.some((x) => x.id === p.id)}
              onClick={() => {
                if (
                  window.confirm(
                    t('End {{name}}? It stops giving tokens now and moves to past pools. Unsaved changes to other pools are reloaded.', { name: p.name })
                  )
                ) {
                  end.mutate(p.id)
                }
              }}
            >
              {t('End pool')}
            </Button>
            <Button
              variant='ghost'
              size='sm'
              onClick={() => setPools(pools.filter((_, j) => j !== i))}
            >
              {t('Remove pool')}
            </Button>
          </div>
        </div>
        )
      )}
      <div className='flex gap-2'>
        <Button
          variant='outline'
          onClick={() =>
            setPools([
              ...pools,
              {
                id: Math.max(0, ...pools.map((x) => x.id)) + 1,
                name: `Pool ${pools.length + 1}`,
                shape: 'sphere',
                size_tokens: 100_000_000,
                models: [],
                tier_ids: props.tiers.map((x) => x.id),
                started_at: Math.floor(Date.now() / 1000),
                interval_days: 7,
              },
            ])
          }
        >
          {t('Add pool')}
        </Button>
        <Button
          disabled={save.isPending}
          onClick={() => {
            if (pools.some((p) => p.size_tokens <= 0)) {
              toast.error(t('A pool needs a size above zero'))
              return
            }
            if (pools.some((p) => !p.ended_at && p.ends_at && p.started_at && p.ends_at <= p.started_at)) {
              toast.error(t('A pool must end after it starts'))
              return
            }
            save.mutate({ key: 'MeteoriteRewardPools', value: JSON.stringify(pools) })
          }}
        >
          {t('Save pools')}
        </Button>
      </div>
    </section>
  )
}

function NumberOption(props: {
  optionKey: 'MeteoriteFreeKeyRate' | 'MeteoriteSignupsPerDay'
  title: string
  help: string
  initial: string
  min: number
}) {
  const { t } = useTranslation()
  const [value, setValue] = useState(props.initial)
  const save = useSave()
  useEffect(() => setValue(props.initial), [props.initial])
  return (
    <section className='space-y-3'>
      <h3 className='font-medium'>{props.title}</h3>
      <p className='text-muted-foreground text-sm'>{props.help}</p>
      <div className='flex max-w-xs gap-2'>
        <Input
          aria-label={props.title}
          inputMode='numeric'
          value={value}
          onChange={(e) => setValue(e.target.value)}
        />
        <Button
          disabled={save.isPending}
          onClick={() => {
            const n = Math.round(num(value))
            if (n < props.min) {
              toast.error(t('The number is too small'))
              return
            }
            save.mutate({ key: props.optionKey, value: String(n) })
          }}
        >
          {t('Save')}
        </Button>
      </div>
    </section>
  )
}

type KeyLimit = {
  token_id: number
  user_id: number
  name: string
  kind: string
  rpm_limit: number
  tpm_limit: number
}

// meteorite: the override of the limits per minute for one key (R-040); 0 and 0 clears it.
function KeyLimits() {
  const { t } = useTranslation()
  const client = useQueryClient()
  const list = useQuery({
    queryKey: ['meteorite-key-limits'],
    queryFn: async () => {
      const res = await api.get<{ success: boolean; message?: string; data: KeyLimit[] | null }>(
        '/api/meteorite/key_limits'
      )
      if (!res.data.success) throw new Error(res.data.message)
      return res.data.data ?? []
    },
    refetchOnWindowFocus: false,
  })
  const [form, setForm] = useState({ token: '', rpm: '0', tpm: '0' })
  const save = useMutation({
    mutationFn: async (v: { token_id: number; rpm_limit: number; tpm_limit: number }) => {
      const res = await api.put<{ success: boolean; message?: string }>(
        '/api/meteorite/key_limits',
        v
      )
      if (!res.data.success) throw new Error(res.data.message)
    },
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: ['meteorite-key-limits'] })
      toast.success(t('Setting updated successfully'))
    },
    onError: (e: Error) => handleServerError(e, t('Failed to update setting')),
  })
  const submit = (token: number, rpm: number, tpm: number) =>
    save.mutate({ token_id: token, rpm_limit: rpm, tpm_limit: tpm })
  return (
    <section className='space-y-3'>
      <h3 className='font-medium'>{t('Limits of one key')}</h3>
      <p className='text-muted-foreground text-sm'>
        {t('An override replaces the default of the tier for that key. 0 and 0 clears it.')}
      </p>
      <div className='flex flex-wrap items-end gap-2'>
        <label className='space-y-1 text-sm'>
          <span>{t('Key ID')}</span>
          <Input
            inputMode='numeric'
            value={form.token}
            onChange={(e) => setForm({ ...form, token: e.target.value })}
          />
        </label>
        <label className='space-y-1 text-sm'>
          <span>{t('Requests per minute')}</span>
          <Input
            inputMode='numeric'
            value={form.rpm}
            onChange={(e) => setForm({ ...form, rpm: e.target.value })}
          />
        </label>
        <label className='space-y-1 text-sm'>
          <span>{t('Tokens per minute')}</span>
          <Input
            inputMode='numeric'
            value={form.tpm}
            onChange={(e) => setForm({ ...form, tpm: e.target.value })}
          />
        </label>
        <Button
          disabled={save.isPending}
          onClick={() => {
            const id = Math.round(num(form.token))
            if (id <= 0) {
              toast.error(t('Enter the ID of a key'))
              return
            }
            submit(id, Math.max(0, Math.round(num(form.rpm))), Math.max(0, Math.round(num(form.tpm))))
          }}
        >
          {t('Save')}
        </Button>
      </div>
      {(list.data ?? []).length > 0 && (
        <table className='w-full text-sm'>
          <thead>
            <tr className='text-muted-foreground border-b text-left'>
              <th className='py-2 pr-3 font-medium'>{t('Key ID')}</th>
              <th className='py-2 pr-3 font-medium'>{t('Name')}</th>
              <th className='py-2 pr-3 font-medium'>{t('Requests per minute')}</th>
              <th className='py-2 pr-3 font-medium'>{t('Tokens per minute')}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {(list.data ?? []).map((k) => (
              <tr key={k.token_id} className='border-b'>
                <td className='py-2 pr-3 font-mono'>{k.token_id}</td>
                <td className='py-2 pr-3'>{k.name}</td>
                <td className='py-2 pr-3'>{k.rpm_limit}</td>
                <td className='py-2 pr-3'>{k.tpm_limit}</td>
                <td className='py-2'>
                  <Button variant='ghost' size='sm' onClick={() => submit(k.token_id, 0, 0)}>
                    {t('Clear')}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  )
}

// meteorite: the admin settings of free tokens (STAGE2-17, D-088). They are gateway options, so
// the next request uses a saved change.
export function RewardsSettings() {
  const { t } = useTranslation()
  const options = useOptions()
  const prices = useMeteoritePrices()
  const modelNames = useMemo(
    () => (prices.data ?? []).filter((m) => m.in_channel).map((m) => m.model_name),
    [prices.data]
  )
  const tiers = useMemo(
    () => parse<RewardTier[]>(options.data?.MeteoriteRewardTiers, []),
    [options.data]
  )
  const pools = useMemo(
    () => parse<RewardPool[]>(options.data?.MeteoriteRewardPools, []),
    [options.data]
  )
  if (options.isError) {
    return (
      <ErrorState
        description={options.error.message}
        onRetry={() => void options.refetch()}
      />
    )
  }
  if (!options.data) return <LoadingState />
  return (
    <div className='space-y-8'>
      <Alert>
        <AlertDescription>
          {t('Free tokens are drawn from the daily allowance of a tier and from pools. The admin limits the cost by the size of the pools.')}
        </AlertDescription>
      </Alert>
      <TiersEditor initial={tiers} />
      <PoolsEditor initial={pools} tiers={tiers} models={modelNames} />
      <KeyLimits />
      <NumberOption
        optionKey='MeteoriteFreeKeyRate'
        title={t('Free key rate limit')}
        help={t('Requests per minute for one free key.')}
        initial={options.data.MeteoriteFreeKeyRate || '20'}
        min={1}
      />
      <NumberOption
        optionKey='MeteoriteSignupsPerDay'
        title={t('Sign-ups per address per day')}
        help={t('How many accounts one source address may create in a day. 0 turns the limit off.')}
        initial={options.data.MeteoriteSignupsPerDay || '3'}
        min={0}
      />
    </div>
  )
}
