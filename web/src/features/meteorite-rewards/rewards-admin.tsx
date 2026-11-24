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

function PoolsEditor(props: {
  initial: RewardPool[]
  tiers: RewardTier[]
  models: string[]
}) {
  const { t } = useTranslation()
  const [pools, setPools] = useState(props.initial)
  const save = useSave()
  useEffect(() => setPools(props.initial), [props.initial])
  const patch = (i: number, p: Partial<RewardPool>) =>
    setPools(pools.map((x, j) => (j === i ? { ...x, ...p } : x)))
  return (
    <section className='space-y-3'>
      <h3 className='font-medium'>{t('Pools')}</h3>
      <p className='text-muted-foreground text-sm'>
        {t('A pool is a shared weekly amount of tokens for some models and some tiers. It refills on Monday at 00:01 UTC. With no pool, no free tokens are given.')}
      </p>
      {pools.map((p, i) => (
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
          <Button
            variant='ghost'
            size='sm'
            onClick={() => setPools(pools.filter((_, j) => j !== i))}
          >
            {t('Remove pool')}
          </Button>
        </div>
      ))}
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
