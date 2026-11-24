import { useTranslation } from 'react-i18next'

import { useMeteoritePrices } from './api'
import { formatUsd, isUniform, priceFromPercent } from './price-adjust'

function signed(p: number): string {
  return `${p > 0 ? '+' : ''}${p}%`
}

// meteorite: what a model is charged, for the model list (D-072).
export function ChargedPriceCell(props: { modelName: string }) {
  const { t } = useTranslation()
  const query = useMeteoritePrices()
  const model = query.data?.find((m) => m.model_name === props.modelName)
  if (!model) {
    return (
      <span className='text-muted-foreground text-xs'>{t('Unset price')}</span>
    )
  }
  const a = model.adjustment
  const adjust = isUniform(a)
    ? signed(a.input)
    : [a.input, a.output, a.cache, a.create_cache].map(signed).join(' / ')
  if (model.billing === 'tiered') {
    return (
      <span className='text-xs'>
        {t('expression')} {adjust}
      </span>
    )
  }
  if (model.billing === 'request') {
    return (
      <span className='text-xs'>
        {formatUsd(priceFromPercent(model.request_price ?? 0, a.input))} /{' '}
        {t('request')} ({adjust})
      </span>
    )
  }
  if (!model.default) {
    return (
      <span className='text-muted-foreground text-xs'>{t('Unset price')}</span>
    )
  }
  return (
    <div className='text-xs leading-tight'>
      <div>
        {t('Input')} {formatUsd(priceFromPercent(model.default.input, a.input))}{' '}
        {t('Output')}{' '}
        {formatUsd(priceFromPercent(model.default.output, a.output))}
      </div>
      <div className='text-muted-foreground'>
        {t('USD / 1M tokens')} ({adjust})
      </div>
    </div>
  )
}

// meteorite: a second line under the default price in the model list when the model is charged
// more or less than that price (D-072).
export function AdjustmentNote(props: { modelName: string }) {
  const { t } = useTranslation()
  const query = useMeteoritePrices()
  const model = query.data?.find((m) => m.model_name === props.modelName)
  if (!model || model.billing !== 'token' || !model.default) return null
  const a = model.adjustment
  if ([a.input, a.output, a.cache, a.create_cache].every((p) => p === 0)) {
    return null
  }
  return (
    <div className='text-muted-foreground text-xs'>
      {t('Charged')} {formatUsd(priceFromPercent(model.default.input, a.input))}{' '}
      / {formatUsd(priceFromPercent(model.default.output, a.output))}
    </div>
  )
}
