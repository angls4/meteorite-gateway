import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'

import { ErrorState } from '@/components/error-state'
import { LoadingState } from '@/components/loading-state'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Input } from '@/components/ui/input'
import { useMeteoritePrices } from '@/features/meteorite-prices/api'
import {
  formatUsd,
  isUniform,
  priceFromPercent,
  type ModelPrices,
} from '@/features/meteorite-prices/price-adjust'

function signed(p: number): string {
  return `${p > 0 ? '+' : ''}${p}%`
}

function percentText(m: ModelPrices): string {
  const a = m.adjustment
  if (isUniform(a)) return signed(a.input)
  return [a.input, a.output, a.cache, a.create_cache].map(signed).join(' / ')
}

function pair(input: number | undefined, output: number | undefined): string {
  return input === undefined
    ? '-'
    : `${formatUsd(input)} / ${formatUsd(output)}`
}

// meteorite: the three price layers of every model in one read-only table (D-072). The source
// price comes from the price sync, the default price is set under Model prices, and the
// adjustment is set per model under Models, Price adjustment.
export function ChargeSettings() {
  const { t } = useTranslation()
  const query = useMeteoritePrices()
  const [search, setSearch] = useState('')
  const rows = useMemo(() => {
    const needle = search.trim().toLowerCase()
    return (query.data ?? []).filter(
      (m) => m.in_channel && m.model_name.toLowerCase().includes(needle)
    )
  }, [query.data, search])

  if (query.isError) {
    return (
      <ErrorState
        description={query.error.message}
        onRetry={() => void query.refetch()}
      />
    )
  }
  if (!query.data) return <LoadingState />

  return (
    <div className='space-y-4'>
      <Alert>
        <AlertDescription className='space-y-1 text-sm'>
          <div>
            {t(
              'Read only. Source price is set by the price sync, default price under Model prices, and the adjustment per model under Models, Price adjustment.'
            )}
          </div>
          <div>
            {t(
              'Prices are USD per 1M tokens, input / output. Only models with a channel are listed.'
            )}
          </div>
        </AlertDescription>
      </Alert>
      <Input
        className='max-w-xs'
        placeholder={t('Search models...')}
        value={search}
        onChange={(e) => setSearch(e.target.value)}
      />
      <div className='overflow-x-auto'>
        <table className='w-full text-sm'>
          <thead>
            <tr className='text-muted-foreground border-b text-left'>
              <th className='py-2 pr-4 font-medium'>{t('Model')}</th>
              <th className='py-2 pr-4 font-medium'>{t('Source price')}</th>
              <th className='py-2 pr-4 font-medium'>{t('Default price')}</th>
              <th className='py-2 pr-4 font-medium'>{t('Adjustment')}</th>
              <th className='py-2 font-medium'>{t('Charged price')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((m) => {
              const base = m.default
              const a = m.adjustment
              const requestPrice = `${formatUsd(priceFromPercent(m.request_price ?? 0, a.input))} / ${t('request')}`
              let charged = '-'
              if (base) {
                charged = pair(
                  priceFromPercent(base.input, a.input),
                  priceFromPercent(base.output, a.output)
                )
              } else if (m.billing === 'request') {
                charged = requestPrice
              } else if (m.billing === 'tiered') {
                charged = `${t('expression')} ${percentText(m)}`
              }
              let defaultText = pair(base?.input, base?.output)
              if (m.billing === 'tiered') defaultText = t('expression')
              else if (m.billing === 'request') {
                defaultText = `${formatUsd(m.request_price)} / ${t('request')}`
              }
              return (
                <tr key={m.model_name} className='border-b'>
                  <td className='py-2 pr-4 font-mono'>{m.model_name}</td>
                  <td className='py-2 pr-4'>
                    {pair(m.source?.input, m.source?.output)}
                  </td>
                  <td className='py-2 pr-4'>{defaultText}</td>
                  <td className='py-2 pr-4'>{percentText(m)}</td>
                  <td className='py-2'>{charged}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </div>
  )
}
