import { useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'

import {
  NativeSelect,
  NativeSelectOption,
} from '@/components/ui/native-select'
import { getApiKeys } from '@/features/keys/api'

// meteorite: the playground makes its request with one of the user's own API keys, so the key
// must be chosen before anything is sent (D-088).
export function ApiKeySelect(props: {
  value: number | null
  disabled?: boolean
  onChange: (id: number | null, group: string) => void
}) {
  const { t } = useTranslation()
  const keys = useQuery({
    queryKey: ['playground-api-keys'],
    queryFn: async () => (await getApiKeys({ p: 1, size: 100 })).data?.items ?? [],
    refetchOnWindowFocus: false,
  })
  const items = (keys.data ?? []).filter((k) => k.status === 1)
  return (
    <NativeSelect
      size='sm'
      className='min-w-0 max-w-48'
      disabled={props.disabled || keys.isLoading}
      aria-label={t('API key')}
      value={props.value == null ? '' : String(props.value)}
      onChange={(e) => {
        const id = e.target.value === '' ? null : Number(e.target.value)
        const key = items.find((k) => k.id === id)
        props.onChange(id, key?.group ?? '')
      }}
    >
      <NativeSelectOption value=''>{t('Choose an API key')}</NativeSelectOption>
      {items.map((k) => (
        <NativeSelectOption key={k.id} value={String(k.id)}>
          {k.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  )
}
