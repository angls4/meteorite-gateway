// meteorite: the user settings screen of the Observatory design system
// (SettingsScreen): account, sign-in, language and data. The sign-in and
// deletion flows are the security feature's own dialogs and bindings, reused
// unchanged. Admins keep the gateway's profile page.
import { useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Button } from '@/components/ui/button'
import { AccountBindings } from '@/features/security/components/account-bindings'
import { ChangePasswordDialog } from '@/features/security/components/dialogs/change-password-dialog'
import { DeleteAccountDialog } from '@/features/security/components/dialogs/delete-account-dialog'
import { cn } from '@/lib/utils'

import type { UserProfile } from '../types'
import { LanguagePreferencesCard } from './language-preferences-card'
import {
  DownloadDataButton,
  MeteoriteEmailCard,
  MeteoriteTimeZoneRow,
} from './meteorite-prefs'

const card =
  'bg-card border-border grid content-start gap-4 rounded-lg border p-6 max-sm:p-4'

type SettingsRowProps = {
  label: string
  value: string
  mono?: boolean
  description?: string
  action?: ReactNode
}

function SettingsRow(props: SettingsRowProps) {
  return (
    <div className='border-border grid grid-cols-1 items-center gap-x-4 gap-y-1 border-t py-4 first:border-t-0 sm:grid-cols-[160px_minmax(0,1fr)_auto]'>
      <dt className='font-medium'>{props.label}</dt>
      <dd
        className={cn(
          'text-muted-foreground m-0 min-w-0 break-all',
          props.mono && 'text-foreground font-mono text-[13px]'
        )}
      >
        {props.value}
        {props.description && (
          <span className='mt-1 block text-[13px]'>{props.description}</span>
        )}
      </dd>
      {props.action && (
        <div className='justify-self-start sm:justify-self-end'>
          {props.action}
        </div>
      )}
    </div>
  )
}

type MeteoriteSettingsProps = {
  profile: UserProfile | null
  loading: boolean
  onProfileUpdate: () => void
}

export function MeteoriteSettings(props: MeteoriteSettingsProps) {
  const { t } = useTranslation()
  const [passwordOpen, setPasswordOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const profile = props.profile

  if (props.loading) {
    return (
      <p role='status' className='text-muted-foreground p-8 text-sm'>
        {t('Loading settings…')}
      </p>
    )
  }

  if (!profile) {
    return (
      <p role='alert' className='text-fail-text p-8 text-sm'>
        {t('Error: Settings could not load. Reload the page.')}
      </p>
    )
  }

  const hasPassword = profile.has_password !== false

  return (
    <div className='mx-auto box-border w-full max-w-[760px] overflow-y-auto px-8 pt-8 pb-12 text-sm max-lg:px-4 max-lg:pt-6'>
      <div className='mb-6'>
        <h1 className='text-2xl leading-8 font-semibold tracking-[-0.01em]'>
          {t('Settings')}
        </h1>
        <p className='text-muted-foreground mt-1 text-[13px]'>
          {t('Your account, sign-in methods, language and data.')}
        </p>
      </div>

      <div className='grid gap-6'>
        <section className={card} aria-labelledby='mt-settings-account'>
          <h2
            id='mt-settings-account'
            className='text-lg leading-6 font-semibold'
          >
            {t('Account')}
          </h2>
          <dl className='m-0 grid'>
            <SettingsRow
              label={t('Email')}
              value={profile.email || t('Not set')}
              mono
            />
            <SettingsRow label={t('Username')} value={profile.username} mono />
          </dl>
        </section>

        <section className={card} aria-labelledby='mt-settings-sign-in'>
          <h2
            id='mt-settings-sign-in'
            className='text-lg leading-6 font-semibold'
          >
            {t('Sign-in methods')}
          </h2>
          <dl className='m-0 grid'>
            <SettingsRow
              label={t('Password')}
              value={hasPassword ? t('Set') : t('Not set')}
              action={
                <Button
                  type='button'
                  variant='outline'
                  size='sm'
                  onClick={() => setPasswordOpen(true)}
                >
                  {hasPassword ? t('Change password') : t('Set password')}
                </Button>
              }
            />
          </dl>
          <AccountBindings profile={profile} onUpdate={props.onProfileUpdate} />
        </section>

        <LanguagePreferencesCard
          profile={profile}
          onProfileUpdate={props.onProfileUpdate}
        />

        <MeteoriteTimeZoneRow />

        <MeteoriteEmailCard />

        <section
          className={cn(card, 'border-destructive/40')}
          aria-labelledby='mt-settings-data'
        >
          <h2 id='mt-settings-data' className='text-lg leading-6 font-semibold'>
            {t('Data and account')}
          </h2>
          <dl className='m-0 grid'>
            <SettingsRow
              label={t('Download data')}
              value={t(
                'Your account, keys, 90 days of usage, free-token use and top-ups, as one JSON file.'
              )}
              action={<DownloadDataButton />}
            />
            <SettingsRow
              label={t('Delete account')}
              value={t(
                'Your account, keys and usage history are deleted. The balance left is lost.'
              )}
              action={
                <Button
                  type='button'
                  variant='destructive'
                  size='sm'
                  onClick={() => setDeleteOpen(true)}
                >
                  {t('Delete account')}
                </Button>
              }
            />
          </dl>
        </section>
      </div>

      <ChangePasswordDialog
        open={passwordOpen}
        onOpenChange={setPasswordOpen}
        username={profile.username}
        hasPassword={profile.has_password}
        onSuccess={props.onProfileUpdate}
      />
      <DeleteAccountDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        username={profile.username}
      />
    </div>
  )
}
