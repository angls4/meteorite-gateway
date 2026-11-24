import { ChevronDown, ChevronUp } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'

import { useMyRewards } from './api'

// meteorite: the pools one key draws on and the order it tries them (D-003). The value is the
// ids joined by commas, like "3,1"; empty means every pool of the tier, tried in the pool order.

function parse(value: string): number[] {
  return value
    .split(',')
    .map((part) => Number.parseInt(part.trim(), 10))
    .filter((id) => Number.isInteger(id))
}

export function PoolOrderEditor(props: {
  value: string
  onChange: (value: string) => void
}) {
  const { t } = useTranslation()
  const rewards = useMyRewards()
  const pools = rewards.data?.pools ?? []
  if (pools.length === 0) {
    return (
      <p className='text-muted-foreground text-sm'>
        {t('No free pools are open to you yet.')}
      </p>
    )
  }
  const names = new Map(pools.map((p) => [p.id, p.name]))
  const chosen = parse(props.value).filter((id) => names.has(id))
  const rest = pools.filter((p) => !chosen.includes(p.id)).map((p) => p.id)
  const emit = (ids: number[]) => props.onChange(ids.join(','))
  const move = (index: number, by: number) => {
    const next = [...chosen]
    const target = index + by
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    emit(next)
  }
  return (
    <div className='flex flex-col gap-2'>
      <ol
        className='flex flex-col gap-1'
        aria-label={t('Pools in the order tried')}
      >
        {chosen.map((id, index) => (
          <li
            key={id}
            className='flex items-center gap-2 rounded-md border px-2 py-1.5'
          >
            <Checkbox
              checked
              aria-label={t('Use {{name}}', { name: names.get(id) })}
              onCheckedChange={() => emit(chosen.filter((x) => x !== id))}
            />
            <span className='flex-1 text-sm'>{names.get(id)}</span>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              disabled={index === 0}
              aria-label={t('Move {{name}} up', { name: names.get(id) })}
              onClick={() => move(index, -1)}
            >
              <ChevronUp className='size-4' />
            </Button>
            <Button
              type='button'
              variant='ghost'
              size='icon'
              disabled={index === chosen.length - 1}
              aria-label={t('Move {{name}} down', { name: names.get(id) })}
              onClick={() => move(index, 1)}
            >
              <ChevronDown className='size-4' />
            </Button>
          </li>
        ))}
      </ol>
      {rest.length > 0 && (
        <ul className='flex flex-col gap-1'>
          {rest.map((id) => (
            <li
              key={id}
              className='text-muted-foreground flex items-center gap-2 px-2 py-1'
            >
              <Checkbox
                checked={false}
                aria-label={t('Use {{name}}', { name: names.get(id) })}
                onCheckedChange={() => emit([...chosen, id])}
              />
              <span className='text-sm'>{names.get(id)}</span>
            </li>
          ))}
        </ul>
      )}
      <p className='text-muted-foreground text-xs'>
        {chosen.length === 0
          ? t(
              'Nothing ticked: every pool you can use is tried, in the usual order.'
            )
          : t(
              'Only the ticked pools are used. When one is used up, the next one is tried.'
            )}
      </p>
    </div>
  )
}
