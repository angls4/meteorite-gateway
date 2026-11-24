import { useMutation } from '@tanstack/react-query'
import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { updateSystemOption } from '@/features/system-settings/api'
import { handleServerError } from '@/lib/handle-server-error'
import { requireServerSuccess } from '@/lib/server-error-message'

import { useMeteoritePrices, useRefreshMeteoritePrices } from './api'
import {
  ADJUST_KEYS,
  buildOption,
  formatUsd,
  isUniform,
  percentFromPrice,
  priceFromPercent,
  validAdjustment,
  ZERO_ADJUSTMENT,
  type AdjustKey,
  type Adjustment,
  type ModelPrices,
} from './price-adjust'

const SLIDER_MIN = -100
const SLIDER_MAX = 300

const LABELS: Record<AdjustKey, string> = {
  input: 'Input',
  output: 'Output',
  cache: 'Cache read',
  create_cache: 'Cache write',
}

function baseOf(model: ModelPrices, key: AdjustKey): number | undefined {
  if (model.billing === 'request') return model.request_price
  return model.default?.[key]
}

function Row(props: {
  label: string
  base: number | undefined
  percent: number
  onPercent: (percent: number) => void
}) {
  const { t } = useTranslation()
  const { base, percent } = props
  const [edit, setEdit] = useState<{
    field: 'pct' | 'usd'
    text: string
  } | null>(null)
  const charged =
    base === undefined ? undefined : priceFromPercent(base, percent)
  const pctText =
    edit?.field === 'pct'
      ? edit.text
      : String(Math.round(percent * 10000) / 10000)
  let usdText = ''
  if (edit?.field === 'usd') {
    usdText = edit.text
  } else if (charged !== undefined) {
    usdText = String(Number(charged.toPrecision(6)))
  }
  return (
    <div className='grid grid-cols-1 items-center gap-3 sm:grid-cols-[7rem_1fr_6rem_8rem]'>
      <div className='text-sm'>
        <div className='font-medium'>{t(props.label)}</div>
        <div className='text-muted-foreground text-xs'>
          {t('Default')} {formatUsd(base)}
        </div>
      </div>
      <Slider
        min={SLIDER_MIN}
        max={SLIDER_MAX}
        step={1}
        value={[Math.min(SLIDER_MAX, Math.max(SLIDER_MIN, percent))]}
        onValueChange={(value) => {
          const next = Array.isArray(value) ? value[0] : value
          setEdit(null)
          props.onPercent(next)
        }}
        aria-label={`${t(props.label)} %`}
      />
      <div className='flex items-center gap-1'>
        <Input
          type='number'
          step='any'
          min={SLIDER_MIN}
          value={pctText}
          aria-label={`${t(props.label)} %`}
          onChange={(e) => {
            setEdit({ field: 'pct', text: e.target.value })
            const n = Number(e.target.value)
            if (e.target.value !== '' && Number.isFinite(n)) props.onPercent(n)
          }}
          onBlur={() => setEdit(null)}
        />
        <span className='text-muted-foreground text-sm'>%</span>
      </div>
      <div className='flex items-center gap-1'>
        <span className='text-muted-foreground text-sm'>$</span>
        <Input
          type='number'
          step='any'
          min={0}
          disabled={base === undefined || !(base > 0)}
          value={usdText}
          aria-label={`${t(props.label)} USD`}
          onChange={(e) => {
            setEdit({ field: 'usd', text: e.target.value })
            if (base === undefined) return
            const next = percentFromPrice(base, Number(e.target.value))
            if (e.target.value !== '' && next !== null) props.onPercent(next)
          }}
          onBlur={() => setEdit(null)}
        />
      </div>
    </div>
  )
}

// meteorite: the price layer an admin sets per model from the metadata drawer (D-072). The
// percentage moves the default price: below 0 is a discount, above 0 a markup.
export function PriceAdjustmentPanel(props: {
  modelName: string
  onDirtyChange?: (dirty: boolean) => void
}) {
  const { t } = useTranslation()
  const query = useMeteoritePrices()
  const refresh = useRefreshMeteoritePrices()
  const model = useMemo(
    () => query.data?.find((m) => m.model_name === props.modelName),
    [query.data, props.modelName]
  )
  const saved = model?.adjustment ?? ZERO_ADJUSTMENT
  const [draft, setDraft] = useState<Adjustment>(saved)
  const [perComponent, setPerComponent] = useState(false)
  const savedKey = JSON.stringify(saved)
  useEffect(() => {
    setDraft(saved)
    setPerComponent(!isUniform(saved))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedKey, props.modelName])

  const dirty = JSON.stringify(draft) !== savedKey
  const { onDirtyChange } = props
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange])

  const save = useMutation({
    mutationFn: async () => {
      if (!validAdjustment(draft)) {
        throw new Error(t('A price cannot go below -100%'))
      }
      requireServerSuccess(
        await updateSystemOption({
          key: 'MeteoriteAdjustment',
          value: JSON.stringify(
            buildOption(query.data ?? [], props.modelName, draft)
          ),
        })
      )
    },
    onSuccess: async () => {
      await refresh()
      toast.success(t('Saved'))
    },
    onError: (error) => handleServerError(error),
  })

  if (query.isError) {
    return (
      <ErrorState
        description={query.error.message}
        onRetry={() => void query.refetch()}
      />
    )
  }
  if (!query.data) return <LoadingState />

  const known: ModelPrices = model ?? {
    model_name: props.modelName,
    in_channel: false,
    billing: 'token',
    adjustment: ZERO_ADJUSTMENT,
  }
  const tokenKeys = ADJUST_KEYS.filter(
    (key) => known.billing === 'token' && baseOf(known, key) !== undefined
  )
  const canSplit = known.billing === 'token' && tokenKeys.length > 1
  const setAll = (percent: number) =>
    setDraft({
      input: percent,
      output: percent,
      cache: percent,
      create_cache: percent,
    })

  return (
    <div className='flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4'>
      <Alert>
        <AlertDescription className='space-y-1 text-sm'>
          <div>
            {t(
              'The charged price is the default price moved by this percentage. Below 0 is a discount, above 0 is a markup, 0 charges the default price.'
            )}
          </div>
          <div>
            {t('The default price is set under Billing, Model Pricing.')}
          </div>
        </AlertDescription>
      </Alert>

      {known.source && (
        <div className='text-muted-foreground text-sm'>
          {t('Source price')}: {formatUsd(known.source.input)} {t('input')},{' '}
          {formatUsd(known.source.output)} {t('output')}
        </div>
      )}

      {known.billing === 'tiered' && (
        <p className='text-muted-foreground text-sm'>
          {t(
            'This model is priced by an expression. The percentage applies to the whole result.'
          )}
        </p>
      )}
      {known.billing === 'token' && !known.default && (
        <p className='text-muted-foreground text-sm'>
          {t(
            'This model has no default price yet, so there is nothing to adjust. Run the price sync or set a price under Billing, Model Pricing.'
          )}
        </p>
      )}

      {canSplit && (
        <label className='flex items-center gap-2 text-sm'>
          <Switch
            checked={perComponent}
            onCheckedChange={(on) => {
              setPerComponent(on)
              if (!on) setAll(draft.input)
            }}
          />
          {t('Different percentage for input, output and cache')}
        </label>
      )}

      {canSplit && perComponent ? (
        <div className='space-y-4'>
          {tokenKeys.map((key) => (
            <Row
              key={key}
              label={LABELS[key]}
              base={baseOf(known, key)}
              percent={draft[key]}
              onPercent={(p) => setDraft({ ...draft, [key]: p })}
            />
          ))}
        </div>
      ) : (
        <div className='space-y-4'>
          <Row
            label={known.billing === 'request' ? 'Per request' : 'All prices'}
            base={baseOf(known, 'input')}
            percent={draft.input}
            onPercent={setAll}
          />
          {known.billing === 'token' && tokenKeys.length > 0 && (
            <ul className='text-muted-foreground space-y-1 text-sm'>
              {tokenKeys.map((key) => {
                const base = baseOf(known, key) ?? 0
                return (
                  <li key={key}>
                    {t(LABELS[key])}: {formatUsd(base)} {'->'}{' '}
                    {formatUsd(priceFromPercent(base, draft[key]))}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}

      <div className='flex gap-2'>
        <Button
          onClick={() => save.mutate()}
          disabled={!dirty || save.isPending}
        >
          {t('Save changes')}
        </Button>
        <Button
          variant='outline'
          onClick={() => setDraft(ZERO_ADJUSTMENT)}
          disabled={save.isPending}
        >
          {t('Charge the default price')}
        </Button>
      </div>
    </div>
  )
}
