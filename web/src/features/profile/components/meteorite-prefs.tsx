// meteorite: the email choices, the time zone and the data download of the Observatory settings
// screen (SettingsScreen), saved through /api/meteorite/me/preferences and /export.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { toast } from 'sonner'

import { Button } from '@/components/ui/button'
import { api } from '@/lib/api'
import { cn } from '@/lib/utils'

type Prefs = {
  email_news: boolean
  email_promotions: boolean
  time_zone: string
}
type Reply<T> = { success: boolean; message?: string; data: T }

const PREFS_KEY = ['meteorite-prefs']

const card =
  'bg-card border-border grid content-start gap-4 rounded-lg border p-6 max-sm:p-4'

const ZONES = [
  { id: 'Asia/Jakarta', label: 'WIB · Asia/Jakarta' },
  { id: 'Asia/Makassar', label: 'WITA · Asia/Makassar' },
  { id: 'Asia/Jayapura', label: 'WIT · Asia/Jayapura' },
  { id: 'UTC', label: 'UTC' },
]

function usePrefs() {
  return useQuery({
    queryKey: PREFS_KEY,
    queryFn: async () => {
      const res = await api.get<Reply<Prefs>>('/api/meteorite/me/preferences')
      if (!res.data.success) {
        throw new Error(res.data.message ?? 'Request failed')
      }
      return res.data.data
    },
  })
}

function useSavePrefs() {
  const client = useQueryClient()
  const { t } = useTranslation()
  return useMutation({
    mutationFn: async (next: Prefs) => {
      const res = await api.put<Reply<Prefs>>(
        '/api/meteorite/me/preferences',
        next
      )
      if (!res.data.success) {
        throw new Error(res.data.message ?? 'Request failed')
      }
      return res.data.data
    },
    onSuccess: (data) => {
      client.setQueryData(PREFS_KEY, data)
      toast.success(t('Saved.'))
    },
    onError: () =>
      toast.error(t('Error: the change was not saved. Try again.')),
  })
}

export function MeteoriteEmailCard() {
  const { t } = useTranslation()
  const prefs = usePrefs()
  const save = useSavePrefs()
  if (!prefs.data) return null
  const current = prefs.data
  const choice = (
    key: 'email_news' | 'email_promotions',
    label: string,
    help: string
  ) => (
    <label className='border-border flex cursor-pointer items-start gap-3 border-t py-4 first:border-t-0'>
      <input
        type='checkbox'
        className='accent-foreground mt-0.5 size-5 shrink-0'
        checked={current[key]}
        disabled={save.isPending}
        onChange={(e) => save.mutate({ ...current, [key]: e.target.checked })}
      />
      <span className='grid gap-1'>
        <span className='font-medium'>{label}</span>
        <span className='text-muted-foreground text-[13px]'>{help}</span>
      </span>
    </label>
  )
  return (
    <section className={card} aria-labelledby='mt-settings-email'>
      <h2 id='mt-settings-email' className='text-lg leading-6 font-semibold'>
        {t('Email from meteorite')}
      </h2>
      <div className='grid'>
        {choice(
          'email_news',
          t('News and new free pools'),
          t('A short email when something changes. Off unless you turn it on.')
        )}
        {choice(
          'email_promotions',
          t('Promotions'),
          t('Offers of extra free tokens. Off unless you turn it on.')
        )}
      </div>
      <p className='text-muted-foreground m-0 text-[13px]'>
        {t('Receipts and sign-in emails are always sent.')}
      </p>
    </section>
  )
}

export function MeteoriteTimeZoneRow() {
  const { t } = useTranslation()
  const prefs = usePrefs()
  const save = useSavePrefs()
  if (!prefs.data) return null
  const current = prefs.data
  const browserZone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const options = ZONES.some((z) => z.id === browserZone)
    ? ZONES
    : [...ZONES, { id: browserZone, label: browserZone }]
  const all = options.some((z) => z.id === current.time_zone)
    ? options
    : [...options, { id: current.time_zone, label: current.time_zone }]
  return (
    <section className={card} aria-labelledby='mt-settings-zone'>
      <h2 id='mt-settings-zone' className='text-lg leading-6 font-semibold'>
        {t('Time zone')}
      </h2>
      <div className='grid gap-1'>
        <label htmlFor='mt-zone' className='font-medium'>
          {t('Show times in')}
        </label>
        <select
          id='mt-zone'
          className={cn(
            'border-input bg-muted text-foreground focus-visible:outline-ring min-h-10 w-full max-w-sm rounded-md border px-3 text-[15px] focus-visible:outline-2 focus-visible:outline-offset-2 max-sm:min-h-11'
          )}
          value={current.time_zone}
          disabled={save.isPending}
          onChange={(e) =>
            save.mutate({ ...current, time_zone: e.target.value })
          }
        >
          {all.map((z) => (
            <option key={z.id} value={z.id}>
              {z.label}
            </option>
          ))}
        </select>
        <p className='text-muted-foreground m-0 text-[13px]'>
          {t('Used for every reset time on the dashboard.')}
        </p>
      </div>
    </section>
  )
}

export function DownloadDataButton() {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const download = async () => {
    setBusy(true)
    try {
      const res = await api.get<Reply<unknown>>('/api/meteorite/me/export')
      if (!res.data.success) {
        throw new Error(res.data.message ?? 'Request failed')
      }
      const blob = new Blob([JSON.stringify(res.data.data, null, 2)], {
        type: 'application/json',
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = 'meteorite-data.json'
      a.click()
      URL.revokeObjectURL(url)
    } catch {
      toast.error(
        t('Error: the download did not start. Try again in a minute.')
      )
    } finally {
      setBusy(false)
    }
  }
  return (
    <Button
      type='button'
      variant='outline'
      size='sm'
      disabled={busy}
      onClick={() => void download()}
    >
      {busy ? t('Preparing…') : t('Download data')}
    </Button>
  )
}
